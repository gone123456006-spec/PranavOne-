import { isMongoEnabled } from './db/mongo.js'
import { createExternalJobDocument, syncExternalJobs, toJob } from './db/jobsStore.js'

const JOBICY_API = 'https://jobicy.com/api/jobs'
const REMOTE_OK_API = 'https://remoteok.com/api'
const REMOTIVE_API = 'https://remotive.com/api/remote-jobs?limit=50'
const ARBEITNOW_API = 'https://www.arbeitnow.com/api/job-board-api'
const HIMALAYAS_API = 'https://himalayas.app/jobs/api?limit=50'
const JOBS_FEED_INTERVAL_MS = 6 * 60 * 60 * 1000
const FEED_CACHE_TTL_MS = 15 * 60 * 1000
const REQUEST_TIMEOUT_MS = 15_000
const PROVIDERS = ['jobicy', 'remoteok', 'remotive', 'arbeitnow', 'himalayas']
const fetchers = {
  jobicy: fetchJobicyListings,
  remoteok: fetchRemoteOkListings,
  remotive: fetchRemotiveListings,
  arbeitnow: fetchArbeitnowListings,
  himalayas: fetchHimalayasListings,
}

const feedCache = Object.fromEntries(
  PROVIDERS.map((provider) => [
    provider,
    {
      jobs: [],
      rawJobs: [],
      fetchedAt: 0,
      loaded: false,
      lastError: '',
      lastPersistedAt: 0,
      refreshing: null,
      persisting: null,
    },
  ]),
)

let syncTimer = null
let syncInProgress = false

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

function retryDelay(response, attempt) {
  const retryAfter = Number(response.headers.get('retry-after'))
  return Number.isFinite(retryAfter) && retryAfter > 0
    ? retryAfter * 1000
    : (attempt + 1) * 2000
}

async function fetchJson(url, source) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'PranavOneJobs/1.0 (https://pranavone.in/jobs)',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })

    if (response.status === 429 && attempt < 2) {
      await wait(retryDelay(response, attempt))
      continue
    }

    if (!response.ok) {
      throw new Error(`${source} returned HTTP ${response.status}.`)
    }

    const contentType = response.headers.get('content-type') || ''
    if (!contentType.toLowerCase().includes('application/json')) {
      throw new Error(`${source} returned a non-JSON response.`)
    }

    try {
      return await response.json()
    } catch {
      throw new Error(`${source} returned invalid JSON.`)
    }
  }

  throw new Error(`${source} rate limit persisted after retries.`)
}

async function fetchJobicyListings() {
  const jobs = []
  const seenCursors = new Set()
  let cursor = ''

  while (true) {
    const url = new URL(JOBICY_API)
    url.searchParams.set('count', '100')
    url.searchParams.set('geo', 'apac,anywhere')
    url.searchParams.set('order', 'newest')
    if (cursor) {
      url.searchParams.set('cursor', cursor)
    }

    const data = await fetchJson(url, 'Jobicy')
    if (data.success !== true || !Array.isArray(data.jobs)) {
      throw new Error('Jobicy returned an unexpected feed response.')
    }

    jobs.push(...data.jobs)
    const nextCursor = typeof data.nextCursor === 'string' ? data.nextCursor : ''
    if (!nextCursor) {
      break
    }
    if (seenCursors.has(nextCursor)) {
      throw new Error('Jobicy returned a repeated pagination cursor.')
    }

    seenCursors.add(nextCursor)
    cursor = nextCursor
    await wait(1000)
  }

  const activeJobs = []
  for (let start = 0; start < jobs.length; start += 100) {
    const batch = jobs.slice(start, start + 100)
    const ids = batch
      .map((job) => String(job.id ?? ''))
      .filter((id) => /^\d+$/.test(id))
    if (!ids.length) {
      continue
    }

    const statusUrl = new URL('https://jobicy.com/api/jobs/status')
    statusUrl.searchParams.set('ids', ids.join(','))
    const statusData = await fetchJson(statusUrl, 'Jobicy status check')
    if (!Array.isArray(statusData.jobs)) {
      throw new Error('Jobicy returned an unexpected status response.')
    }

    const activeIds = new Set(
      statusData.jobs
        .filter((status) => status.status === 'active')
        .map((status) => String(status.id)),
    )
    activeJobs.push(...batch.filter((job) => activeIds.has(String(job.id))))
    if (start + 100 < jobs.length) {
      await wait(100)
    }
  }

  return activeJobs
}

async function fetchRemoteOkListings() {
  const data = await fetchJson(REMOTE_OK_API, 'Remote OK')
  if (!Array.isArray(data)) {
    throw new Error('Remote OK returned an unexpected feed response.')
  }

  return data.filter(
    (listing) =>
      listing &&
      listing.id !== undefined &&
      listing.id !== null &&
      listing.legal === undefined,
  )
}

async function fetchRemotiveListings() {
  const data = await fetchJson(REMOTIVE_API, 'Remotive')
  if (!Array.isArray(data?.jobs)) {
    throw new Error('Remotive returned an unexpected feed response.')
  }
  return data.jobs
}

async function fetchArbeitnowListings() {
  const pages = await Promise.all(
    [1, 2, 3, 4, 5].map((page) =>
      fetchJson(`${ARBEITNOW_API}?page=${page}`, `Arbeitnow page ${page}`).catch(
        () => ({ data: [] }),
      ),
    ),
  )
  const jobs = pages.flatMap((data) => (Array.isArray(data?.data) ? data.data : []))
  if (!jobs.length) {
    throw new Error('Arbeitnow returned an unexpected feed response.')
  }
  return jobs
}

async function fetchHimalayasListings() {
  const offsets = [0, 20, 40, 60, 80, 100, 120, 140, 160, 180]
  const pages = await Promise.all(
    offsets.map((offset) =>
      fetchJson(`${HIMALAS_URL(offset)}`, `Himalayas offset ${offset}`).catch(
        () => ({ jobs: [] }),
      ),
    ),
  )
  const jobs = pages.flatMap((data) => (Array.isArray(data?.jobs) ? data.jobs : []))
  if (!jobs.length) {
    throw new Error('Himalayas returned an unexpected feed response.')
  }
  return jobs
}

function HIMALAS_URL(offset) {
  return `${HIMALAYAS_API}&offset=${offset}`
}

async function refreshProvider(provider, force = false) {
  const state = feedCache[provider]
  if (
    !force &&
    state.loaded &&
    Date.now() - state.fetchedAt < FEED_CACHE_TTL_MS
  ) {
    return state
  }
  if (state.refreshing) {
    return state.refreshing
  }

  state.refreshing = (async () => {
    try {
      const rawJobs = await fetchers[provider]()
      const fetchedAt = new Date()
      state.rawJobs = rawJobs
      state.jobs = rawJobs
        .map((job) => createExternalJobDocument(provider, job, fetchedAt))
        .filter(Boolean)
      state.fetchedAt = fetchedAt.getTime()
      state.loaded = true
      state.lastError = ''
      state.lastPersistedAt = 0
      console.info(`[jobs-feed] ${provider}: fetched ${state.jobs.length} active listings.`)
    } catch (error) {
      state.lastError = error.message
      console.error(`[jobs-feed] ${provider} refresh failed:`, error.message)
      if (!state.loaded) {
        throw error
      }
    } finally {
      state.refreshing = null
    }

    return state
  })()

  return state.refreshing
}

async function persistProvider(provider) {
  const state = feedCache[provider]
  if (
    !isMongoEnabled() ||
    !state.loaded ||
    state.lastError ||
    state.lastPersistedAt >= state.fetchedAt
  ) {
    return
  }
  if (state.persisting) {
    return state.persisting
  }

  state.persisting = (async () => {
    try {
      await syncExternalJobs(provider, state.rawJobs, new Date(state.fetchedAt))
      state.lastPersistedAt = state.fetchedAt
    } catch (error) {
      console.error(`[jobs-feed] ${provider} database sync failed:`, error.message)
    } finally {
      state.persisting = null
    }
  })()
  return state.persisting
}

export async function getExternalJobs() {
  const results = await Promise.allSettled(
    PROVIDERS.map((provider) => refreshProvider(provider)),
  )
  await Promise.all(PROVIDERS.map((provider) => persistProvider(provider)))

  const loaded = PROVIDERS.some((provider) => feedCache[provider].loaded)
  if (!loaded) {
    const details = results
      .filter((result) => result.status === 'rejected')
      .map((result) => result.reason.message)
      .join(' ')
    const error = new Error(
      details ? `Job feeds are unavailable. ${details}` : 'Job feeds are unavailable.',
    )
    error.status = 502
    throw error
  }

  const now = Date.now()
  return PROVIDERS.flatMap((provider) => feedCache[provider].jobs)
    .filter((job) => job.expiresAt.getTime() > now)
    .map(toJob)
    .sort(
      (left, right) =>
        new Date(right.publishedAt).getTime() -
        new Date(left.publishedAt).getTime(),
    )
}

export function startJobsFeedSync() {
  if (syncTimer) {
    return syncTimer
  }

  const runSync = async () => {
    if (syncInProgress) {
      return
    }

    syncInProgress = true
    try {
      await Promise.allSettled(
        PROVIDERS.map((provider) => refreshProvider(provider, true)),
      )
      await Promise.all(PROVIDERS.map((provider) => persistProvider(provider)))
    } finally {
      syncInProgress = false
    }
  }

  void runSync()
  syncTimer = setInterval(() => {
    void runSync()
  }, JOBS_FEED_INTERVAL_MS)
  syncTimer.unref()
  return syncTimer
}

export function stopJobsFeedSync() {
  if (syncTimer) {
    clearInterval(syncTimer)
    syncTimer = null
  }
}
