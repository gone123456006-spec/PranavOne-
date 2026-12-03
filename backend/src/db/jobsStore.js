import { randomUUID } from 'node:crypto'
import { col, isMongoEnabled } from './mongo.js'

export const JOB_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000

const MAX_TITLE_LENGTH = 120
const MAX_SUBTITLE_LENGTH = 500
const MAX_PAGE_SIZE = 50
const MAX_PAGE = 10_000

function httpError(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

function assertDb() {
  if (!isMongoEnabled()) {
    throw httpError(503, 'Database is not connected. Set MONGODB_URI on the server.')
  }
}

function requiredText(value, label, maxLength) {
  const text = String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  if (text.length < 2) throw httpError(400, `Enter a job ${label}.`)
  if (text.length > maxLength) {
    throw httpError(400, `Job ${label} must be ${maxLength} characters or fewer.`)
  }
  return text
}

function parsePage(value, fallback) {
  const parsed = Number.parseInt(value, 10)
  if (!Number.isSafeInteger(parsed) || parsed < 1) return fallback
  return Math.min(parsed, MAX_PAGE)
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function createJobDocument(input = {}, now = new Date()) {
  const title = requiredText(input.title, 'title', MAX_TITLE_LENGTH)
  const subtitle = requiredText(input.subtitle, 'subtitle', MAX_SUBTITLE_LENGTH)

  const rawUrl = String(input.url ?? '').trim()
  if (rawUrl.length > 2048) throw httpError(400, 'Job listing URL is too long.')
  let url
  try {
    url = new URL(rawUrl)
  } catch {
    throw httpError(400, 'Enter a valid job listing URL.')
  }

  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
    throw httpError(400, 'Job listing links must be secure HTTPS URLs.')
  }

  const createdAt = new Date(now)
  if (Number.isNaN(createdAt.getTime())) {
    throw new TypeError('Job creation time must be a valid date.')
  }

  return {
    _id: randomUUID(),
    title,
    subtitle,
    url: url.toString(),
    source: url.hostname.replace(/^www\./i, ''),
    createdAt,
    expiresAt: new Date(createdAt.getTime() + JOB_LIFETIME_MS),
  }
}

function toJob(doc) {
  return {
    id: doc._id,
    title: doc.title,
    subtitle: doc.subtitle,
    url: doc.url,
    source: doc.source,
    createdAt: doc.createdAt,
    expiresAt: doc.expiresAt,
  }
}

export async function createJob(input) {
  assertDb()
  const doc = createJobDocument(input)
  await col('jobs').insertOne(doc)
  return toJob(doc)
}

export async function listJobs({ query = '', page = 1, pageSize = 25 } = {}) {
  assertDb()
  const currentPage = parsePage(page, 1)
  const limit = Math.min(parsePage(pageSize, 25), MAX_PAGE_SIZE)
  const now = new Date()
  const filter = { expiresAt: { $gt: now } }
  const search = String(query ?? '')
    .trim()
    .replace(/\s+/g, ' ')
  if (search.length > 100) throw httpError(400, 'Search must be 100 characters or fewer.')

  if (search) {
    const matcher = new RegExp(escapeRegex(search), 'i')
    filter.$or = [
      { title: matcher },
      { subtitle: matcher },
      { source: matcher },
    ]
  }

  const jobsCollection = col('jobs')
  const [total, docs] = await Promise.all([
    jobsCollection.countDocuments(filter),
    jobsCollection
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((currentPage - 1) * limit)
      .limit(limit)
      .toArray(),
  ])

  return {
    jobs: docs.map(toJob),
    page: currentPage,
    pageSize: limit,
    total,
    totalPages: Math.ceil(total / limit),
  }
}

export async function deleteJob(id) {
  assertDb()
  if (!/^[\da-f-]{36}$/i.test(String(id))) {
    throw httpError(400, 'Invalid job listing ID.')
  }

  const result = await col('jobs').deleteOne({ _id: String(id) })
  if (!result.deletedCount) throw httpError(404, 'Job listing not found.')
  return { id: String(id) }
}
