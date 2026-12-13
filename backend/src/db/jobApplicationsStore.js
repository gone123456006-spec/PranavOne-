import { randomUUID } from 'node:crypto'
import { col } from './mongo.js'

const MAX_COVER_LETTER_LENGTH = 2000
const DELIVERY_LOCK_MS = 3 * 60 * 1000

function httpError(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

function normalizeText(value, maxLength) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
}

function normalizePhone(value) {
  let digits = String(value ?? '').replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2)
  return /^\d{10}$/.test(digits) ? digits : null
}

function normalizeResumeUrl(value) {
  const input = String(value ?? '').trim()
  if (!input) return ''
  if (input.length > 2048) {
    throw httpError(400, 'Resume link must be 2048 characters or fewer.')
  }
  try {
    const url = new URL(input)
    if (url.protocol !== 'https:' || url.username || url.password) {
      throw new Error('Invalid URL')
    }
    return url.toString()
  } catch {
    throw httpError(400, 'Resume link must be a valid HTTPS URL.')
  }
}

function mapApplication(document) {
  return {
    id: String(document._id),
    name: document.name,
    email: document.email,
    phone: document.phone,
    jobId: document.jobId,
    jobTitle: document.jobTitle,
    companyName: document.companyName,
    location: document.location,
    source: document.source,
    sourceUrl: document.sourceUrl,
    resumeUrl: document.resumeUrl,
    coverLetter: document.coverLetter,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  }
}

export async function createJobApplication(
  { userId, job, name, email, phone, resumeUrl, coverLetter, consent },
  now = new Date(),
) {
  const cleanUserId = String(userId ?? '').trim()
  const cleanName = normalizeText(name, 120)
  const cleanEmail = String(email ?? '').trim().toLowerCase()
  const cleanPhone = normalizePhone(phone)
  const cleanCoverLetter = String(coverLetter ?? '').trim()

  if (!cleanUserId || !job?.id) {
    throw httpError(400, 'A valid account and job are required.')
  }
  if (cleanName.length < 2) {
    throw httpError(400, 'Enter your full name.')
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 254) {
    throw httpError(400, 'A valid account email is required.')
  }
  if (!cleanPhone) {
    throw httpError(400, 'Enter a valid 10-digit mobile number.')
  }
  if (cleanCoverLetter.length > MAX_COVER_LETTER_LENGTH) {
    throw httpError(400, 'Cover note must be 2000 characters or fewer.')
  }
  if (consent !== true) {
    throw httpError(400, 'Confirm how your application will be used.')
  }

  const application = {
    _id: randomUUID(),
    userId: cleanUserId,
    jobId: String(job.id),
    jobTitle: normalizeText(job.title, 120),
    companyName: normalizeText(job.companyName, 160),
    location: normalizeText(job.location, 160),
    source: normalizeText(job.source, 80),
    sourceUrl: String(job.applyUrl || job.url || ''),
    name: cleanName,
    email: cleanEmail,
    phone: cleanPhone,
    resumeUrl: normalizeResumeUrl(resumeUrl),
    coverLetter: cleanCoverLetter,
    applicationEmail: String(job.applicationEmail || ''),
    deliveryStatus: 'sending',
    deliveryAttempts: 1,
    consentedAt: now,
    createdAt: now,
    updatedAt: now,
  }
  const applications = col('job_applications')
  const existing = await applications.findOne({
    userId: cleanUserId,
    jobId: String(job.id),
  })

  if (existing) {
    if (existing.deliveryStatus === 'sent') {
      throw httpError(409, 'You have already applied for this job.')
    }
    const updatedAt = new Date(existing.updatedAt || existing.createdAt || 0)
    if (
      existing.deliveryStatus === 'sending' &&
      now.getTime() - updatedAt.getTime() < DELIVERY_LOCK_MS
    ) {
      throw httpError(409, 'Your application is already being sent.')
    }

    const retryFilter = {
      _id: existing._id,
      deliveryStatus: existing.deliveryStatus ?? { $exists: false },
      updatedAt: existing.updatedAt ?? { $exists: false },
    }
    const { _id, createdAt, ...retryFields } = application
    const result = await applications.updateOne(
      retryFilter,
      {
        $set: { ...retryFields, updatedAt: now },
        $inc: { deliveryAttempts: 1 },
        $unset: { sentAt: '' },
      },
    )
    if (!result.matchedCount) {
      throw httpError(409, 'Your application is already being sent.')
    }
    return mapApplication({
      ...existing,
      ...retryFields,
      createdAt: existing.createdAt || createdAt,
      updatedAt: now,
      deliveryAttempts: (existing.deliveryAttempts || 0) + 1,
    })
  }

  try {
    await applications.insertOne(application)
  } catch (error) {
    if (error.code === 11000) {
      throw httpError(409, 'Your application is already being sent.')
    }
    throw error
  }

  return mapApplication(application)
}

export async function updateJobApplicationDelivery(id, status, now = new Date()) {
  if (status !== 'sent' && status !== 'failed') {
    throw new TypeError('Invalid job application delivery status.')
  }

  const applications = col('job_applications')
  const update = status === 'sent'
    ? {
        $set: { deliveryStatus: 'sent', sentAt: now, updatedAt: now },
        $unset: {
          name: '',
          email: '',
          phone: '',
          resumeUrl: '',
          coverLetter: '',
          applicationEmail: '',
          companyName: '',
          location: '',
          source: '',
          sourceUrl: '',
        },
      }
    : { $set: { deliveryStatus: 'failed', updatedAt: now } }
  const result = await applications.updateOne(
    { _id: String(id), deliveryStatus: 'sending' },
    update,
  )
  return result.matchedCount === 1
}
