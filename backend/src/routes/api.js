import { Router } from 'express'
import { waitlistRouter } from './waitlist.js'
import { authRouter } from './auth.js'
import { profileRouter } from './profile.js'
import { adminRouter } from './admin.js'
import { admissionsRouter } from './admissions.js'
import { publicSettingsRouter } from './publicSettings.js'
import { trackRouter } from './track.js'
import { jobsRouter } from './jobs.js'
import { jobsPaymentsRouter } from './jobsPayments.js'

export const apiRouter = Router()

apiRouter.get('/', (_req, res) => {
  res.json({
    name: 'Pranav One API',
    version: '0.0.0',
    message: 'Backend is ready.',
    isolation: 'per-user-database',
  })
})

apiRouter.use('/auth', authRouter)
apiRouter.use('/profile', profileRouter)
apiRouter.use('/waitlist', waitlistRouter)
apiRouter.use('/admissions', admissionsRouter)
apiRouter.use('/admin', adminRouter)
apiRouter.use('/public/settings', publicSettingsRouter)
apiRouter.use('/track', trackRouter)
apiRouter.use('/jobs', jobsRouter)
apiRouter.use('/jobs/payment', jobsPaymentsRouter)
