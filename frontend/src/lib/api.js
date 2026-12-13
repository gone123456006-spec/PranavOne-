/**
 * API base URL helper.
 * - Local dev: empty base → /api goes through the Vite proxy to the local backend
 * - Production build: use the same-origin Vercel API rewrite so auth cookies stay first-party
 */
const RAW_BASE = import.meta.env.PROD
  ? ''
  : String(import.meta.env.VITE_API_BASE_URL || '').trim()

export function getApiBaseUrl() {
  return RAW_BASE.replace(/\/$/, '')
}

export function apiUrl(path) {
  const normalized = path.startsWith('/') ? path : `/${path}`
  const base = getApiBaseUrl()
  return base ? `${base}${normalized}` : normalized
}
