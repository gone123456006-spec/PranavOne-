import { Router } from 'express'
import { requireAuth } from '../db/authMiddleware.js'
import {
  getJobAccessByUserId,
  hasPaidJobAccess,
  markJobPaymentPaid,
  publicJobAccess,
  saveJobOrderForUser,
} from '../db/jobsPaymentsStore.js'
import {
  createRazorpayJobsOrder,
  fetchRazorpayPayment,
  getRazorpayKeyId,
  isRazorpayConfigured,
  verifyRazorpaySignature,
} from '../razorpay.js'

export const jobsPaymentsRouter = Router()

jobsPaymentsRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

jobsPaymentsRouter.get('/status', requireAuth, async (req, res, next) => {
  try {
    const access = await getJobAccessByUserId(req.auth.userId)
    return res.json({
      active: hasPaidJobAccess(access),
      payment: publicJobAccess(access),
      amountRupees: 299,
      currency: 'INR',
      billing: 'one-time',
    })
  } catch (error) {
    return next(error)
  }
})

jobsPaymentsRouter.post('/create', requireAuth, async (req, res, next) => {
  try {
    if (!isRazorpayConfigured()) {
      return res.status(503).json({
        message: 'One-time job payments are not configured. Please try again later.',
      })
    }

    const existing = await getJobAccessByUserId(req.auth.userId)
    if (hasPaidJobAccess(existing)) {
      return res.json({
        active: true,
        payment: publicJobAccess(existing),
      })
    }

    const order = await createRazorpayJobsOrder({ userId: req.auth.userId })
    await saveJobOrderForUser(req.auth.userId, order)
    return res.status(201).json({
      orderId: order.id,
      amount: 29900,
      currency: 'INR',
      keyId: getRazorpayKeyId(),
    })
  } catch (error) {
    return next(error)
  }
})

jobsPaymentsRouter.post('/verify', requireAuth, async (req, res, next) => {
  try {
    const orderId = String(req.body?.razorpay_order_id || '').trim()
    const paymentId = String(req.body?.razorpay_payment_id || '').trim()
    const signature = String(req.body?.razorpay_signature || '').trim()
    if (!orderId || !paymentId || !signature) {
      return res.status(400).json({ message: 'Missing Razorpay payment details.' })
    }

    const existing = await getJobAccessByUserId(req.auth.userId)
    if (existing?.razorpayOrderId !== orderId) {
      return res.status(404).json({ message: 'Job payment order was not found.' })
    }
    if (hasPaidJobAccess(existing)) {
      return res.json({
        active: true,
        payment: publicJobAccess(existing),
      })
    }
    if (!verifyRazorpaySignature({ orderId, paymentId, signature })) {
      return res.status(400).json({ message: 'Payment verification failed.' })
    }

    const payment = await fetchRazorpayPayment(paymentId)
    if (
      payment.order_id !== orderId ||
      Number(payment.amount) !== 29900 ||
      payment.currency !== 'INR'
    ) {
      return res.status(400).json({ message: 'Payment details do not match this order.' })
    }
    if (payment.status !== 'captured') {
      return res.status(202).json({
        active: false,
        status: payment.status,
        message: 'Payment received. Waiting for Razorpay to confirm it.',
      })
    }

    const access = await markJobPaymentPaid(req.auth.userId, { orderId, paymentId })
    if (!hasPaidJobAccess(access)) {
      return res.status(409).json({ message: 'Could not unlock job applications.' })
    }
    return res.json({
      active: true,
      payment: publicJobAccess(access),
    })
  } catch (error) {
    return next(error)
  }
})
