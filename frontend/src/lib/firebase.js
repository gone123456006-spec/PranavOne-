import { getApp, getApps, initializeApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export const isFirebaseConfigured = Object.values(firebaseConfig).every(
  (value) => Boolean(String(value || '').trim()),
)

const app = isFirebaseConfigured
  ? getApps().length
    ? getApp()
    : initializeApp(firebaseConfig)
  : null

const firebaseAuth = app ? getAuth(app) : null
const googleProvider = new GoogleAuthProvider()
googleProvider.setCustomParameters({ prompt: 'select_account' })

export async function signInWithGooglePopup() {
  if (!firebaseAuth) {
    throw new Error('Google sign-in is not configured. Please try again later.')
  }
  return signInWithPopup(firebaseAuth, googleProvider)
}

export async function getCurrentGoogleIdToken(forceRefresh = false) {
  if (!firebaseAuth) return null

  const user =
    firebaseAuth.currentUser ||
    (await new Promise((resolve, reject) => {
      const unsubscribe = onAuthStateChanged(
        firebaseAuth,
        (currentUser) => {
          unsubscribe()
          resolve(currentUser)
        },
        (error) => {
          unsubscribe()
          reject(error)
        },
      )
    }))

  if (!user?.providerData.some(({ providerId }) => providerId === 'google.com')) {
    return null
  }
  return user.getIdToken(forceRefresh)
}

export async function signOutFromFirebase() {
  if (firebaseAuth) await signOut(firebaseAuth)
}
