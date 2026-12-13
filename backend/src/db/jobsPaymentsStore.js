import { randomUUID } from 'node:crypto'
import { col } from './mongo.js'

export function hasPaidJobAccess(record) {
  return record?.status === 'paid'
}

export async function getJobAccessByUserId(userId) {
  return col('job_unlocks').findOne({ userId: String(userId) })
}

export async function saveJobOrderForUser(userId, order) {
  const cleanUserId = String(userId || '').trim()
  if (!cleanUserId || !order?.id) {
    throw new TypeError('A user and Razorpay order are required.')
  }

  const now = new Date()
  await col('job_unlocks').updateOne(
    { userId: cleanUserId },
    {
      $set: {
        razorpayOrderId: String(order.id),
        status: 'pending',
        amount: Number(order.amount),
        currency: String(order.currency || 'INR'),
        updatedAt: now,
      },
      $setOnInsert: {
        _id: randomUUID(),
        userId: cleanUserId,
        createdAt: now,
      },
    },
    { upsert: true },
  )

  return getJobAccessByUserId(cleanUserId)
}

export async function markJobPaymentPaid(userId, { orderId, paymentId }) {
  const cleanUserId = String(userId || '').trim()
  const cleanOrderId = String(orderId || '').trim()
  const cleanPaymentId = String(paymentId || '').trim()
  if (!cleanUserId || !cleanOrderId || !cleanPaymentId) {
    throw new TypeError('A user, order, and payment are required.')
  }

  const paidAt = new Date()
  const result = await col('job_unlocks').updateOne(
    { userId: cleanUserId, razorpayOrderId: cleanOrderId },
    {
      $set: {
        status: 'paid',
        razorpayPaymentId: cleanPaymentId,
        paidAt,
        updatedAt: paidAt,
      },
    },
  )
  if (result.matchedCount !== 1) return null
  return getJobAccessByUserId(cleanUserId)
}

export function publicJobAccess(record) {
  if (!record) return null
  return {
    paidAt: record.paidAt instanceof Date ? record.paidAt.toISOString() : null,
  }
}

function toIsoDate(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export async function listJobSubscribersAdmin({
  q = '',
  status = 'all',
  sort = 'newest',
  from,
  to,
  page = 1,
  pageSize = 20,
} = {}) {
  const requestedSize = Number(pageSize)
  const size = Math.min(
    100,
    Math.max(1, Number.isFinite(requestedSize) ? Math.floor(requestedSize) : 20),
  )
  const requestedPage = Number(page)
  const current = Math.max(
    1,
    Number.isFinite(requestedPage) ? Math.floor(requestedPage) : 1,
  )
  const match = {}
  if (status === 'paid' || status === 'pending') match.status = status

  const createdAt = {}
  if (from) {
    const date = new Date(from)
    if (!Number.isNaN(date.getTime())) createdAt.$gte = date
  }
  if (to) {
    const date = new Date(to)
    if (!Number.isNaN(date.getTime())) {
      date.setUTCHours(23, 59, 59, 999)
      createdAt.$lte = date
    }
  }
  if (Object.keys(createdAt).length) match.createdAt = createdAt

  const search = String(q || '').trim().slice(0, 80)
  const queryMatch = search
    ? {
        $or: [
          { 'account.name': new RegExp(escapeRegex(search), 'i') },
          { 'account.email': new RegExp(escapeRegex(search), 'i') },
          { 'account.phone': new RegExp(escapeRegex(search), 'i') },
          { razorpayOrderId: new RegExp(escapeRegex(search), 'i') },
          { razorpayPaymentId: new RegExp(escapeRegex(search), 'i') },
        ],
      }
    : null
  const sortSpec =
    sort === 'oldest'
      ? { createdAt: 1 }
      : sort === 'amount'
        ? { amount: -1, createdAt: -1 }
        : { createdAt: -1 }

  const pipeline = []
  if (Object.keys(match).length) pipeline.push({ $match: match })
  pipeline.push(
    {
      $lookup: {
        from: 'users',
        localField: 'userId',
        foreignField: '_id',
        as: 'account',
      },
    },
    { $unwind: { path: '$account', preserveNullAndEmptyArrays: true } },
  )
  if (queryMatch) pipeline.push({ $match: queryMatch })
  pipeline.push({
    $facet: {
      rows: [
        { $sort: sortSpec },
        { $skip: (current - 1) * size },
        { $limit: size },
      ],
      total: [{ $count: 'count' }],
      stats: [
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            paid: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, 1, 0] } },
            pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
            revenuePaise: {
              $sum: {
                $cond: [
                  { $eq: ['$status', 'paid'] },
                  { $ifNull: ['$amount', 0] },
                  0,
                ],
              },
            },
          },
        },
      ],
    },
  })

  const [result = {}] = await col('job_unlocks').aggregate(pipeline).toArray()
  const total = result.total?.[0]?.count || 0
  const stats = result.stats?.[0] || {}

  return {
    jobSubscribers: (result.rows || []).map((record) => ({
      id: String(record._id),
      userId: String(record.userId || ''),
      name: record.account?.name || '',
      email: record.account?.email || '',
      phone: record.account?.phone || '',
      emailVerified: Boolean(record.account?.emailVerified),
      status: record.status || 'pending',
      amountPaise: Number(record.amount) || 0,
      currency: record.currency || 'INR',
      orderId: record.razorpayOrderId || '',
      paymentId: record.razorpayPaymentId || '',
      createdAt: toIsoDate(record.createdAt),
      updatedAt: toIsoDate(record.updatedAt),
      paidAt: toIsoDate(record.paidAt),
    })),
    total,
    page: current,
    pageSize: size,
    totalPages: Math.max(1, Math.ceil(total / size)),
    stats: {
      total: stats.total || 0,
      paid: stats.paid || 0,
      pending: stats.pending || 0,
      revenuePaise: stats.revenuePaise || 0,
    },
  }
}
