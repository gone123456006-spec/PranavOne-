import { Router } from 'express'
import { listJobs } from '../db/jobsStore.js'

export const jobsRouter = Router()

jobsRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

jobsRouter.get('/', async (req, res, next) => {
  try {
    const result = await listJobs({
      query: req.query.q,
      page: req.query.page,
      pageSize: req.query.pageSize,
    })
    res.json(result)
  } catch (error) {
    next(error)
  }
})
