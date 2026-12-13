import { Router } from 'express'
import { listJobs } from '../db/jobsStore.js'
import { isMongoEnabled } from '../db/mongo.js'
import { getExternalJobs } from '../jobsFeed.js'

export const jobsRouter = Router()

function getPageValue(value, fallback, maximum = Number.MAX_SAFE_INTEGER) {
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed)
    ? Math.max(1, Math.min(maximum, parsed))
    : fallback
}

const INDIA_LOCATION_RE =
  /india|patna|delhi|mumbai|bangalore|bengaluru|hyderabad|pune|chennai|kolkata|noida|gurgaon|gurugram|ahmedabad|jaipur|lucknow|chandigarh|bhopal|indore|surat|kochi/i
const GLOBAL_LOCATION_RE = /apac|anywhere|worldwide|global/i

function getLocationPriority(location) {
  const value = String(location || '')
  if (INDIA_LOCATION_RE.test(value) && value !== 'India (Remote)') return 3
  if (value === 'India (Remote)' || GLOBAL_LOCATION_RE.test(value)) return 2
  return 1
}

function paginateFeedJobs(jobs, query, category, page, pageSize) {
  const search = String(query || '').trim().toLowerCase().slice(0, 100)
  const selectedCategory = String(category || '').trim().toLowerCase()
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

      return matchesSearch && matchesCategory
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

jobsRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

jobsRouter.get('/', async (req, res, next) => {
  try {
    if (!isMongoEnabled()) {
      const externalJobs = await getExternalJobs()
      const page = getPageValue(req.query.page, 1)
      const pageSize = getPageValue(req.query.pageSize, 25, 100)
      return res.json(
        paginateFeedJobs(
          externalJobs,
          req.query.q,
          req.query.category,
          page,
          pageSize,
        ),
      )
    }

    const listParams = {
      query: req.query.q,
      category: req.query.category,
      page: req.query.page,
      pageSize: req.query.pageSize,
    }

    const result = await listJobs(listParams)
    const hasFilter = Boolean(String(req.query.q || '').trim() || String(req.query.category || '').trim())

    if (result.total > 0 || hasFilter) {
      // Refresh external feeds in the background without blocking the response.
      void getExternalJobs().catch((err) => {
        console.warn('[jobs] Background feed refresh failed:', err.message)
      })
      return res.json(result)
    }

    // Cold start with empty DB: wait once for external feeds, then query MongoDB again.
    try {
      await getExternalJobs()
    } catch (err) {
      console.warn('[jobs] Initial feed refresh failed:', err.message)
    }
    const refreshed = await listJobs(listParams)
    res.json(refreshed)
  } catch (error) {
    next(error)
  }
})
