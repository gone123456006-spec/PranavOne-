import { Router } from 'express'
import { requireAuth } from '../db/authMiddleware.js'
import { authRateLimit } from '../auth/rateLimit.js'
import {
  ensureTenantForUser,
  getSubscriptionByUserId,
  issueTokenPair,
  revokeAllRefreshTokensForUser,
  revokeRefreshToken,
  rotateRefreshToken,
  signInWithGoogle,
  updateUserProfile,
} from '../auth/userStore.js'
import {
  endUserSession,
  linkVisitorToTenant,
  recordUserLoginSession,
} from '../db/analyticsStore.js'
import { verifyFirebaseIdToken } from '../firebaseAdmin.js'
import { isMongoEnabled } from '../db/mongo.js'

export const authRouter = Router()

const REFRESH_COOKIE = 'bv_refresh'

authRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

function clientIp(req) {
  return req.ip || req.socket?.remoteAddress || ''
}

function refreshCookieOptions(maxAge) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER),
    sameSite: 'lax',
    path: '/api/auth',
    ...(maxAge ? { maxAge } : {}),
  }
}

function readRefreshCookie(req) {
  const cookies = String(req.headers.cookie || '').split(';')
  const entry = cookies.find((cookie) => cookie.trim().startsWith(`${REFRESH_COOKIE}=`))
  if (!entry) return ''
  const value = entry.trim().slice(REFRESH_COOKIE.length + 1)
  try {
    return decodeURIComponent(value)
  } catch {
    return ''
  }
}

function setRefreshCookie(res, tokens) {
  const expiresAt = new Date(tokens.refreshExpiresAt).getTime()
  const maxAge = Math.max(0, expiresAt - Date.now())
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, refreshCookieOptions(maxAge))
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE, refreshCookieOptions())
}

/** Never leak SQL / infra wording to clients. */
function userFacingAuthError(error, fallback = 'Something went wrong. Please try again.') {
  const raw = String(error?.message || '')
  const code = error?.code

  // Keep intentional auth guidance messages
  if (
    /Google sign-in|Google did not provide a valid account|linked to a different account|account is unavailable|verified Google account/i.test(
      raw,
    )
  ) {
    return {
      status: error?.status && error.status >= 400 ? error.status : 400,
      message: raw,
    }
  }

  if (
    code === '23505' ||
    /duplicate key|unique constraint|tenants_email|users_email|users_phone/i.test(
      raw,
    )
  ) {
    return {
      status: 409,
      message: /phone/i.test(raw)
        ? 'This mobile number is already registered. Please Sign In.'
        : 'This Gmail is already registered. Please Sign In.',
    }
  }
  if (error?.status && error.status >= 400 && error.status < 500) {
    if (/constraint|duplicate key|ECONN|postgres|SQLSTATE|violates/i.test(raw)) {
      return { status: error.status, message: fallback }
    }
    return { status: error.status, message: raw || fallback }
  }
  return { status: 500, message: fallback }
}

function publicUser(user, tenantId, subscription) {
  return {
    id: user.id,
    userId: user.id,
    uid: user.id,
    tenantId,
    email: user.email,
    name: user.name,
    phone: user.phone,
    picture: user.picture || null,
    location: user.location || null,
    emailVerified: Boolean(user.emailVerified),
    provider: user.provider || 'local',
    status: user.status || 'active',
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt,
    subscription,
  }
}

authRouter.get('/status', (_req, res) => {
  res.json({
    configured: true,
    provider: 'firebase-google',
    database: isMongoEnabled() ? 'mongodb' : 'none',
    signIn: 'verified Google account',
    accessTokenTtl: process.env.ACCESS_TOKEN_TTL || '15m',
    isolation: 'per-user-database',
  })
})

async function completeAuth(req, res, authFn) {
  try {
    const { user, tenantId, created, subscription: authSub } = await authFn({
      name: req.body?.name,
      email: req.body?.email,
      phone: req.body?.phone,
      location: req.body?.location,
    })

    const [tokens, subscription] = await Promise.all([
      issueTokenPair(user, {
        userAgent: req.headers['user-agent'],
        ip: clientIp(req),
      }),
      authSub
        ? Promise.resolve(authSub)
        : getSubscriptionByUserId(user.id),
    ])
    setRefreshCookie(res, tokens)

    const sessionId = String(req.body?.sessionId || '').trim() || undefined
    const visitorId = String(req.body?.visitorId || '').trim() || null
    void recordUserLoginSession({
      tenantId,
      sessionId,
      userAgent: req.headers['user-agent'],
      ip: clientIp(req),
      path: '/',
    }).catch(() => undefined)
    if (visitorId) {
      void linkVisitorToTenant(visitorId, tenantId).catch(() => undefined)
    }

    return res.status(created ? 201 : 200).json({
      message: created ? 'Account created.' : 'Signed in.',
      user: publicUser(user, tenantId, subscription),
      subscription,
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn,
    })
  } catch (error) {
    console.error('Auth failed:', error.message)
    const facing = userFacingAuthError(
      error,
      'Could not continue. Please try signing in again.',
    )
    return res.status(facing.status).json({ message: facing.message })
  }
}

/** POST /api/auth/google — verify Firebase Google identity and issue app session */
authRouter.post('/google', authRateLimit(), (req, res) =>
  completeAuth(req, res, async () => {
    const identity = await verifyFirebaseIdToken(req.body?.idToken)
    if (
      identity.firebase?.sign_in_provider !== 'google.com' ||
      identity.email_verified !== true
    ) {
      const error = new Error(
        'Please use a verified Google account to sign in.',
      )
      error.status = 401
      throw error
    }
    return signInWithGoogle({
      uid: identity.uid,
      email: identity.email,
      name: identity.name,
      picture: identity.picture,
    })
  }),
)

/** POST /api/auth/refresh — rotate refresh token, issue new access token */
authRouter.post('/refresh', authRateLimit({ maxPerIp: 60 }), async (req, res) => {
  try {
    const refreshToken = readRefreshCookie(req)
    if (!refreshToken || !req.body?.idToken) {
      clearRefreshCookie(res)
      return res.status(401).json({ message: 'Session expired. Please sign in again.' })
    }
    const identity = await verifyFirebaseIdToken(req.body.idToken)
    if (
      identity.firebase?.sign_in_provider !== 'google.com' ||
      identity.email_verified !== true
    ) {
      clearRefreshCookie(res)
      return res.status(401).json({ message: 'Please use a verified Google account to sign in.' })
    }
    const rotated = await rotateRefreshToken(refreshToken, {
      userAgent: req.headers['user-agent'],
      ip: clientIp(req),
    }, identity)
    setRefreshCookie(res, rotated)
    const tenantId = await ensureTenantForUser(rotated.user)
    const subscription = await getSubscriptionByUserId(rotated.user.id)
    return res.json({
      user: publicUser(rotated.user, tenantId, subscription),
      subscription,
      accessToken: rotated.accessToken,
      expiresIn: rotated.expiresIn,
    })
  } catch (error) {
    clearRefreshCookie(res)
    console.error('Session refresh failed:', error.message)
    const status = error.status && error.status < 500 ? error.status : 503
    return res.status(status).json({
      message: status === 401
        ? 'Session expired. Please sign in again.'
        : 'Could not refresh your session. Please try again.',
    })
  }
})

/** POST /api/auth/logout — revoke refresh token (and optional all sessions) */
authRouter.post('/logout', async (req, res) => {
  try {
    const refreshToken =
      readRefreshCookie(req) ||
      String(req.body?.refreshToken || '').trim()
    if (refreshToken) await revokeRefreshToken(refreshToken)

    // If access token present, optionally revoke all sessions
    const header = req.headers.authorization || ''
    const access = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
    if (access && req.body?.allDevices) {
      try {
        const { verifyAccessToken } = await import('../auth/tokens.js')
        const decoded = await verifyAccessToken(access)
        await revokeAllRefreshTokensForUser(decoded.userId)
      } catch {
        // ignore invalid access on logout
      }
    }

    const sessionId = String(req.body?.sessionId || '').trim()
    // Best-effort analytics end — need auth for tenant; skip if anonymous logout
    if (req.auth?.tenantId && sessionId) {
      await endUserSession({
        tenantId: req.auth.tenantId,
        sessionId,
      }).catch(() => undefined)
    }

    clearRefreshCookie(res)
    return res.json({ ok: true })
  } catch (error) {
    clearRefreshCookie(res)
    console.error('Logout failed:', error.message)
    return res.status(500).json({ message: 'Could not complete sign out.' })
  }
})

/** GET /api/auth/me — current user (backend-loaded subscription) */
authRouter.get('/me', requireAuth, async (req, res) => {
  try {
    const subscription = await getSubscriptionByUserId(req.auth.userId)
    return res.json({
      user: publicUser(
        {
          id: req.auth.userId,
          email: req.auth.email,
          name: req.auth.name,
          phone: req.auth.phone,
          location: req.auth.location,
          picture: req.auth.picture,
          emailVerified: req.auth.emailVerified,
          provider: req.auth.provider,
          status: 'active',
        },
        req.auth.tenantId,
        subscription,
      ),
      subscription,
      isolation: {
        mode: 'per-user-database',
        tenantId: req.auth.tenantId,
        userId: req.auth.userId,
      },
    })
  } catch (error) {
    console.error('Auth profile load failed:', error.message)
    const status = error.status && error.status < 500 ? error.status : 503
    return res.status(status).json({
      message: status === 401
        ? 'Session expired. Please sign in again.'
        : 'Could not load your profile. Please try again.',
    })
  }
})

/** PATCH /api/auth/me — update name/phone without changing userId */
authRouter.patch('/me', requireAuth, async (req, res) => {
  try {
    const user = await updateUserProfile(req.auth.userId, {
      name: req.body?.name,
      phone: req.body?.phone,
      location: req.body?.location,
    })
    const subscription = await getSubscriptionByUserId(req.auth.userId)
    return res.json({
      user: publicUser(user, req.auth.tenantId, subscription),
      subscription,
    })
  } catch (error) {
    console.error('Auth profile update failed:', error.message)
    const status = error.status && error.status < 500 ? error.status : 503
    return res.status(status).json({
      message: status < 500
        ? error.message
        : 'Could not update your profile. Please try again.',
    })
  }
})

/** GET /api/auth/subscription — authoritative subscription status */
authRouter.get('/subscription', requireAuth, async (req, res) => {
  try {
    const subscription = await getSubscriptionByUserId(req.auth.userId)
    return res.json({
      userId: req.auth.userId,
      subscription,
    })
  } catch (error) {
    console.error('Subscription load failed:', error.message)
    const status = error.status && error.status < 500 ? error.status : 503
    return res.status(status).json({
      message: status === 401
        ? 'Session expired. Please sign in again.'
        : 'Could not load your subscription. Please try again.',
    })
  }
})
