import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
} from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

function getFirebaseAuth() {
  const existing = getApps().find((app) => app.name === 'pranavone-auth')
  if (existing) return getAuth(existing)

  let credential = applicationDefault()
  const serviceAccountJson = String(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '',
  ).trim()
  const projectId = String(
    process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '',
  ).trim()

  if (serviceAccountJson) {
    try {
      credential = cert(JSON.parse(serviceAccountJson))
    } catch {
      const error = new Error(
        'Google sign-in is currently unavailable. Please try again later.',
      )
      error.status = 503
      throw error
    }
  }

  try {
    const app = initializeApp(
      { credential, ...(projectId ? { projectId } : {}) },
      'pranavone-auth',
    )
    return getAuth(app)
  } catch {
    const error = new Error(
      'Google sign-in is currently unavailable. Please try again later.',
    )
    error.status = 503
    throw error
  }
}

export async function verifyFirebaseIdToken(idToken) {
  const token = String(idToken || '').trim()
  if (!token) {
    const error = new Error('Missing Google sign-in token.')
    error.status = 400
    throw error
  }

  try {
    return await getFirebaseAuth().verifyIdToken(token, true)
  } catch (error) {
    if (error.status) throw error

    const knownInvalidTokenCodes = new Set([
      'auth/argument-error',
      'auth/id-token-expired',
      'auth/id-token-revoked',
      'auth/invalid-id-token',
      'auth/user-disabled',
    ])
    const invalidToken = knownInvalidTokenCodes.has(error.code)
    const authError = new Error(
      invalidToken
        ? 'Google sign-in token is invalid. Please try again.'
        : 'Google sign-in is currently unavailable. Please try again later.',
    )
    authError.status = invalidToken ? 401 : 503
    throw authError
  }
}
