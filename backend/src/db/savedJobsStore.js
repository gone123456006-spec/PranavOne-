import { randomUUID } from 'node:crypto'
import { col } from './mongo.js'
import { isValidJobId, toJob } from './jobsStore.js'

function requireUserId(userId) {
  const cleanUserId = String(userId || '').trim()
  if (!cleanUserId) {
    throw new TypeError('A user is required to save jobs.')
  }
  return cleanUserId
}

function validateJobId(jobId) {
  if (!isValidJobId(jobId)) {
    const error = new Error('Invalid job ID.')
    error.status = 400
    throw error
  }
  return jobId
}

export async function listSavedJobsForUser(userId) {
  const cleanUserId = requireUserId(userId)
  const savedRecords = await col('saved_jobs')
    .find({ userId: cleanUserId })
    .sort({ createdAt: -1 })
    .toArray()
  if (!savedRecords.length) return []

  const jobDocuments = await col('jobs')
    .find({
      _id: { $in: savedRecords.map((record) => record.jobId) },
      expiresAt: { $gt: new Date() },
      suppressed: { $ne: true },
    })
    .toArray()
  const jobsById = new Map(
    jobDocuments.map((document) => [String(document._id), toJob(document)]),
  )

  return savedRecords
    .map((record) => jobsById.get(record.jobId))
    .filter(Boolean)
}

export async function saveJobForUser(userId, jobId) {
  const cleanUserId = requireUserId(userId)
  const cleanJobId = validateJobId(jobId)
  const now = new Date()
  const job = await col('jobs').findOne({
    _id: cleanJobId,
    expiresAt: { $gt: now },
    suppressed: { $ne: true },
  })
  if (!job) return null

  const result = await col('saved_jobs').updateOne(
    { userId: cleanUserId, jobId: cleanJobId },
    {
      $setOnInsert: {
        _id: randomUUID(),
        userId: cleanUserId,
        jobId: cleanJobId,
        createdAt: now,
      },
    },
    { upsert: true },
  )

  return { job: toJob(job), created: result.upsertedCount === 1 }
}

export async function removeSavedJobForUser(userId, jobId) {
  const cleanUserId = requireUserId(userId)
  const cleanJobId = validateJobId(jobId)
  const result = await col('saved_jobs').deleteOne({
    userId: cleanUserId,
    jobId: cleanJobId,
  })
  return result.deletedCount === 1
}
