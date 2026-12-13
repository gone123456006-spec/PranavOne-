import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { optionalAuth, requireAuth } from '../db/authMiddleware.js'
import {
  createJobApplication,
  updateJobApplicationDelivery,
} from '../db/jobApplicationsStore.js'
import { getJobAccessByUserId, hasPaidJobAccess } from '../db/jobsPaymentsStore.js'
import { getJobById, listJobs } from '../db/jobsStore.js'
import { isMongoEnabled } from '../db/mongo.js'
import {
  isJobApplicationEmailConfigured,
  sendJobApplicationEmail,
} from '../jobApplicationEmail.js'
import {
  listSavedJobsForUser,
  removeSavedJobForUser,
  saveJobForUser,
} from '../db/savedJobsStore.js'
import { getExternalJobs } from '../jobsFeed.js'

export const jobsRouter = Router()
const jobApplicationRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many applications. Please try again later.' },
})

function getPageValue(value, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed)
    ? Math.max(1, Math.min(maximum, parsed))
    : fallback
}

const INDIA_LOCATION_RE =
  /india|patna|delhi|mumbai|bangalore|bengaluru|hyderabad|pune|chennai|kolkata|noida|gurgaon|gurugram|ahmedabad|jaipur|lucknow|chandigarh|bhopal|indore|surat|kochi/i
const GLOBAL_LOCATION_RE = /apac|anywhere|worldwide|global/i
const FREE_JOB_COUNT = 3

function getLocationPriority(location) {
  const value = String(location || '')
  if (INDIA_LOCATION_RE.test(value) && value !== 'India (Remote)') return 3
  if (value === 'India (Remote)' || GLOBAL_LOCATION_RE.test(value)) return 2
  return 1
}

function paginateFeedJobs(jobs, query, category, location, page, pageSize) {
  const search = String(query || '').trim().toLowerCase().slice(0, 100)
  const selectedCategory = String(category || '').trim().toLowerCase()
  const selectedLocation = String(location || '').trim().toLowerCase().slice(0, 100)
  const matches = jobs
    .filter((job) => {
      const matchesSearch = !search ||
        [
          job.title,
          job.subtitle,
          job.source,
          job.companyName,
          job.location,
          job.category,
        ]
          .filter(Boolean)
          .some((value) => value.toLowerCase().includes(search))
      const matchesCategory = !selectedCategory ||
        job.category
          .split(',')
          .some((value) => value.trim().toLowerCase() === selectedCategory)
      const jobLocation = String(job.location || '')
      const matchesLocation = !selectedLocation ||
        (selectedLocation === 'india'
          ? INDIA_LOCATION_RE.test(jobLocation)
          : jobLocation.toLowerCase().includes(selectedLocation))

      return matchesSearch && matchesCategory && matchesLocation
    })
    .sort((left, right) => {
      const priorityDiff = getLocationPriority(right.location) - getLocationPriority(left.location)
      if (priorityDiff !== 0) return priorityDiff
      return new Date(right.publishedAt).getTime() - new Date(left.publishedAt).getTime()
    })
  const categories = [
    ...new Set(
      jobs
        .flatMap((job) => job.category.split(','))
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ].sort((left, right) => left.localeCompare(right))

  const offset = (page - 1) * pageSize
  return {
    jobs: matches.slice(offset, offset + pageSize),
    total: matches.length,
    page,
    pageSize,
    totalPages: Math.ceil(matches.length / pageSize),
    categories,
  }
}

function restrictLockedApplications(result, hasPaidAccess, freeJobIds) {
  return {
    ...result,
    jobs: result.jobs.map((job) => {
      if (hasPaidAccess || freeJobIds.has(String(job.id))) {
        return {
          ...job,
          platformApply: Boolean(
            job.platformApply &&
            isJobApplicationEmailConfigured() &&
            isMongoEnabled(),
          ),
          locked: false,
        }
      }
      return {
        ...job,
        url: null,
        applyUrl: null,
        sourceUrl: null,
        directApply: false,
        platformApply: false,
        locked: true,
      }
    }),
  }
}

async function hasPaidJobsAccess(userId) {
  if (!userId || !isMongoEnabled()) return false
  const access = await getJobAccessByUserId(userId)
  return hasPaidJobAccess(access)
}

async function getFreeJobIds(hasPaidAccess) {
  if (hasPaidAccess) return new Set()
  const result = await listJobs({ page: 1, pageSize: FREE_JOB_COUNT })
  return new Set(result.jobs.map((job) => String(job.id)))
}

jobsRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

jobsRouter.get('/saved', requireAuth, async (req, res, next) => {
  try {
    const savedJobs = await listSavedJobsForUser(req.auth.userId)
    const hasPaidAccess = await hasPaidJobsAccess(req.auth.userId)
    const freeJobIds = await getFreeJobIds(hasPaidAccess)
    const result = restrictLockedApplications(
      { jobs: savedJobs },
      hasPaidAccess,
      freeJobIds,
    )
    return res.json({ jobs: result.jobs, total: result.jobs.length })
  } catch (error) {
    return next(error)
  }
})

jobsRouter.post('/saved', requireAuth, async (req, res, next) => {
  try {
    const result = await saveJobForUser(req.auth.userId, req.body?.jobId)
    if (!result) {
      return res.status(404).json({ message: 'This job is no longer available.' })
    }
    return res.status(result.created ? 201 : 200).json({
      saved: true,
      jobId: result.job.id,
    })
  } catch (error) {
    return next(error)
  }
})

jobsRouter.delete('/saved/:jobId', requireAuth, async (req, res, next) => {
  try {
    await removeSavedJobForUser(req.auth.userId, req.params.jobId)
    return res.json({ saved: false, jobId: req.params.jobId })
  } catch (error) {
    return next(error)
  }
})

jobsRouter.post('/applications', requireAuth, jobApplicationRateLimit, async (req, res, next) => {
  try {
    if (!isMongoEnabled()) {
      return res.status(503).json({
        message: 'Job applications are temporarily unavailable. Please try again later.',
      })
    }

    const job = await getJobById(req.body?.jobId)
    if (!job) {
      return res.status(404).json({ message: 'This job is no longer available.' })
    }
    if (!job.applicationEmail) {
      return res.status(409).json({
        message: 'This listing requires you to apply through its employer or source link.',
      })
    }
    if (!isJobApplicationEmailConfigured()) {
      return res.status(503).json({
        message: 'Online application email is not configured. Please use the employer link.',
      })
    }

    const hasPaidAccess = await hasPaidJobsAccess(req.auth.userId)
    if (!hasPaidAccess) {
      const freeJobIds = await getFreeJobIds(false)
      if (!freeJobIds.has(job.id)) {
        return res.status(403).json({
          message: 'Unlock job application access before applying for this listing.',
        })
      }
    }

    const application = await createJobApplication({
      userId: req.auth.userId,
      job,
      name: req.body?.name,
      email: req.auth.email,
      phone: req.body?.phone,
      resumeUrl: req.body?.resumeUrl,
      coverLetter: req.body?.coverLetter,
      consent: req.body?.consent,
    })
    try {
      await sendJobApplicationEmail({
        to: job.applicationEmail,
        application,
      })
    } catch (deliveryError) {
      await updateJobApplicationDelivery(application.id, 'failed')
      console.error('[job-applications] employer email delivery failed.')
      return res.status(deliveryError.status || 502).json({
        message: deliveryError.message || 'Could not deliver this application. Please try again.',
      })
    }
    const markedSent = await updateJobApplicationDelivery(application.id, 'sent')
    if (!markedSent) {
      throw new Error('Job application email was sent but delivery status could not be saved.')
    }
    return res.status(201).json({
      sent: true,
      applicationId: application.id,
    })
  } catch (error) {
    return next(error)
  }
})

jobsRouter.get('/', optionalAuth, async (req, res, next) => {
  try {
    if (!isMongoEnabled()) {
      const externalJobs = await getExternalJobs()
      const page = getPageValue(req.query.page, 1)
      const pageSize = getPageValue(req.query.pageSize, 25, 100)
      const freeJobIds = new Set(
        paginateFeedJobs(externalJobs, '', '', '', 1, FREE_JOB_COUNT).jobs.map(
          (job) => String(job.id),
        ),
      )
      const result = paginateFeedJobs(
        externalJobs,
        req.query.q,
        req.query.category,
        req.query.location,
        page,
        pageSize,
      )
      return res.json(restrictLockedApplications(result, false, freeJobIds))
    }

    const listParams = {
      query: req.query.q,
      category: req.query.category,
      location: req.query.location,
      page: req.query.page,
      pageSize: req.query.pageSize,
    }

    const result = await listJobs(listParams)
    const hasPaidAccess = await hasPaidJobsAccess(req.auth?.userId)
    const freeJobIds = await getFreeJobIds(hasPaidAccess)
    const hasFilter = Boolean(
      String(req.query.q || '').trim() ||
      String(req.query.category || '').trim() ||
      String(req.query.location || '').trim(),
    )

    if (result.total > 0 || hasFilter) {
      // Refresh external feeds in the background without blocking the response.
      void getExternalJobs().catch((err) => {
        console.warn('[jobs] Background feed refresh failed:', err.message)
      })
      return res.json(restrictLockedApplications(result, hasPaidAccess, freeJobIds))
    }

    // Cold start with empty DB: wait once for external feeds, then query MongoDB again.
    try {
      await getExternalJobs()
    } catch (err) {
      console.warn('[jobs] Initial feed refresh failed:', err.message)
    }
    const refreshed = await listJobs(listParams)
    const refreshedFreeJobIds = await getFreeJobIds(hasPaidAccess)
    res.json(restrictLockedApplications(refreshed, hasPaidAccess, refreshedFreeJobIds))
  } catch (error) {
    next(error)
  }
})
