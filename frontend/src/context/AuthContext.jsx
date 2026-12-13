import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { apiUrl } from '../lib/api.js'
import {
  getCurrentGoogleIdToken,
  isFirebaseConfigured,
  signInWithGooglePopup,
  signOutFromFirebase,
} from '../lib/firebase.js'
import { getTrackingIds } from '../lib/visitorTracking.js'

const AuthContext = createContext(null)
let currentAccessToken = null

function clearLegacySessionStorage() {
  try {
    localStorage.removeItem('bv_access_token')
    localStorage.removeItem('bv_refresh_token')
    localStorage.removeItem('bv_auth_user')
  } catch {
    return false
  }
}

function mapUserPayload(data) {
  const u = data.user || {}
  const userId = u.userId || u.id || u.uid || null
  return {
    userId,
    uid: userId,
    email: u.email || null,
    name: u.name || null,
    phone: u.phone || null,
    location: u.location || null,
    picture: u.picture || null,
    emailVerified: Boolean(u.emailVerified),
    provider: u.provider || 'local',
    tenantId: u.tenantId || null,
    subscription: data.subscription || u.subscription || null,
  }
}

function toUserAuthMessage(raw, fallback = 'Something went wrong. Please try again.') {
  const msg = String(raw || '').trim()
  if (!msg) return fallback
  if (
    /valid email|valid 10-digit|full name|Mobile number/i.test(
      msg,
    )
  ) {
    return msg
  }
  // Never show raw database or infrastructure errors to users.
  if (/password|duplicate key|unique constraint|tenants_email|users_email|SQLSTATE|ECONN|postgres|violates|constraint/i.test(msg)) {
    return 'Could not continue. Please try signing in again.'
  }
  if (/internal server|stack|at Object\./i.test(msg)) {
    return fallback
  }
  if (msg.length > 140) return fallback
  return msg
}

export async function getAccessToken() {
  return currentAccessToken
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [signingIn, setSigningIn] = useState(false)
  const [error, setError] = useState('')
  const refreshTimerRef = useRef(null)
  const refreshPromiseRef = useRef(null)
  const refreshAccessTokenRef = useRef(null)

  const clearSession = useCallback(() => {
    if (refreshTimerRef.current) {
      clearTimeout(refreshTimerRef.current)
      refreshTimerRef.current = null
    }
    currentAccessToken = null
    clearLegacySessionStorage()
    setUser(null)
  }, [])

  const applySession = useCallback((accessToken, nextUser) => {
    currentAccessToken = accessToken || null
    setUser(nextUser)
  }, [])

  const scheduleRefresh = useCallback((expiresInSeconds) => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
    const ms = Math.max(
      30_000,
      (Number(expiresInSeconds) || 900) * 1000 - 60_000,
    )
    refreshTimerRef.current = setTimeout(() => {
      void refreshAccessTokenRef.current?.().catch(() => undefined)
    }, ms)
  }, [])

  const refreshAccessToken = useCallback(async () => {
    if (refreshPromiseRef.current) return refreshPromiseRef.current
    const pending = (async () => {
      const idToken = await getCurrentGoogleIdToken()
      if (!idToken) {
        clearSession()
        return null
      }

      const res = await fetch(apiUrl('/api/auth/refresh'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
      })

      if (!res.ok) {
        clearSession()
        return null
      }

      const data = await res.json()
      if (!data.accessToken || !data.user?.userId) {
        clearSession()
        return null
      }

      const nextUser = mapUserPayload(data)
      applySession(data.accessToken, nextUser)
      scheduleRefresh(data.expiresIn)
      return nextUser
    })()
    refreshPromiseRef.current = pending
    try {
      return await pending
    } finally {
      if (refreshPromiseRef.current === pending) {
        refreshPromiseRef.current = null
      }
    }
  }, [applySession, clearSession, scheduleRefresh])

  useEffect(() => {
    refreshAccessTokenRef.current = refreshAccessToken
  }, [refreshAccessToken])

  const refreshProfile = useCallback(async () => {
    let token = currentAccessToken
    if (!token) {
      const refreshed = await refreshAccessToken()
      if (!refreshed) return null
      token = currentAccessToken
    }
    if (!token) {
      setUser(null)
      return null
    }

    let res = await fetch(apiUrl('/api/auth/me'), {
      credentials: 'include',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })

    if (res.status === 401) {
      const refreshed = await refreshAccessToken()
      if (!refreshed) return null
      token = currentAccessToken
      res = await fetch(apiUrl('/api/auth/me'), {
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
    }

    if (!res.ok) {
      clearSession()
      return null
    }

    const data = await res.json()
    const nextUser = mapUserPayload(data)
    applySession(token, nextUser)
    return nextUser
  }, [applySession, clearSession, refreshAccessToken])

  useEffect(() => {
    let cancelled = false
    clearLegacySessionStorage()
    ;(async () => {
      try {
        await refreshProfile()
      } catch {
        if (!cancelled) clearSession()
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
    }
  }, [refreshProfile, clearSession])

  const authRequest = useCallback(async (path, body) => {
    setSigningIn(true)
    setError('')
    try {
      const ids = getTrackingIds()
      let res
      try {
        res = await fetch(apiUrl(path), {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...body,
            sessionId: ids.sessionId,
            visitorId: ids.visitorId,
          }),
        })
      } catch {
        throw new Error(
          'Could not reach the server. Check your internet connection and try again.',
        )
      }

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(
          toUserAuthMessage(
            data.message,
            res.status === 404
              ? 'Please sign in with a verified Google account.'
              : res.status === 409
                ? 'This Google account is linked to a different account. Contact support.'
                : res.status === 401
                  ? 'Please use a verified Google account to sign in.'
                : 'Something went wrong. Please try again.',
          ),
        )
      }

      const userId = data.user?.userId || data.user?.uid || data.user?.id
      if (!data.accessToken || !userId) {
        throw new Error('Something went wrong. Please try again.')
      }

      const nextUser = mapUserPayload(data)
      applySession(data.accessToken, nextUser)
      scheduleRefresh(data.expiresIn)
      setError('')
      return nextUser
    } catch (err) {
      const message = toUserAuthMessage(
        err.message,
        'Something went wrong. Please try again.',
      )
      setError(message)
      throw new Error(message)
    } finally {
      setSigningIn(false)
    }
  }, [applySession, scheduleRefresh])

  const updateProfile = useCallback(async ({ name, phone, location }) => {
    let token = currentAccessToken
    if (!token) {
      await refreshAccessToken()
      token = currentAccessToken
    }
    if (!token) throw new Error('Please sign in to update your profile.')

    let response
    try {
      response = await fetch(apiUrl('/api/auth/me'), {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name, phone, location }),
      })
    } catch {
      throw new Error('Could not reach the server. Please try again.')
    }

    if (response.status === 401) {
      const refreshed = await refreshAccessToken()
      if (!refreshed) throw new Error('Session expired. Please sign in again.')
      token = currentAccessToken
      try {
        response = await fetch(apiUrl('/api/auth/me'), {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ name, phone, location }),
        })
      } catch {
        throw new Error('Could not reach the server. Please try again.')
      }
    }

    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      throw new Error(
        toUserAuthMessage(data.message, 'Could not save your profile. Please try again.'),
      )
    }

    const nextUser = mapUserPayload(data)
    applySession(token, nextUser)
    return nextUser
  }, [applySession, refreshAccessToken])

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true)
    setError('')
    let credential
    try {
      credential = await signInWithGooglePopup()
    } catch (err) {
      const message =
        err.code === 'auth/popup-closed-by-user'
          ? 'Google sign-in was cancelled.'
          : err.code === 'auth/popup-blocked'
            ? 'Allow pop-ups to continue with Google.'
            : err.code === 'auth/unauthorized-domain'
              ? 'This site is not authorized for Google sign-in.'
              : toUserAuthMessage(err.message)
      setError(message)
      setSigningIn(false)
      throw new Error(message)
    }

    setSigningIn(false)
    let idToken
    try {
      idToken = await credential.user.getIdToken()
    } catch (err) {
      const message = toUserAuthMessage(err.message)
      setError(message)
      throw new Error(message)
    }
    return authRequest('/api/auth/google', { idToken })
  }, [authRequest])

  const signOut = useCallback(async () => {
    try {
      const token = currentAccessToken
      const ids = getTrackingIds()
      void fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sessionId: ids.sessionId,
        }),
        keepalive: true,
      }).catch(() => null)
    } finally {
      clearSession()
      setError('')
      try {
        await signOutFromFirebase()
      } catch (err) {
        console.warn('[auth] Could not sign out from Firebase.', err)
      }
    }
  }, [clearSession])

  const value = useMemo(
    () => ({
      user,
      loading,
      signingIn,
      error,
      updateProfile,
      signInWithGoogle,
      signOut,
      refreshProfile,
      refreshAccessToken,
      isConfigured: true,
      isFirebaseConfigured,
    }),
    [
      user,
      loading,
      signingIn,
      error,
      updateProfile,
      signInWithGoogle,
      signOut,
      refreshProfile,
      refreshAccessToken,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
