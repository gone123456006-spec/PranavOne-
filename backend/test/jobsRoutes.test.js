import assert from 'node:assert/strict'
import { once } from 'node:events'
import test, { after } from 'node:test'
import { createApp } from '../src/app.js'

const server = createApp().listen(0, '127.0.0.1')
await once(server, 'listening')
const address = server.address()
const baseUrl = `http://127.0.0.1:${address.port}`

after(() => new Promise((resolve, reject) => {
  server.close((error) => (error ? reject(error) : resolve()))
}))

test('public jobs endpoint serves cached external listings without MongoDB', async () => {
  const originalFetch = globalThis.fetch
  const publishedAt = new Date(Date.now() - 60 * 60 * 1000)
  const jobicyJob = {
    id: 1001,
    jobTitle: 'APAC Accounts Assistant',
    jobExcerpt: 'Support remote accounting operations.',
    jobGeo: 'APAC',
    jobIndustry: ['Accounting & Finance'],
    pubDate: publishedAt.toISOString(),
    url: 'https://jobicy.com/jobs/1001-apac-accounts-assistant',
  }
  const olderJobicyJobs = [1002, 1003].map((id, index) => {
    const title = `APAC Billing Clerk ${index + 1}`
    return {
      id,
      jobTitle: title,
      jobExcerpt: 'Support remote accounting operations.',
      jobGeo: 'APAC',
      jobIndustry: ['Accounting & Finance'],
      pubDate: new Date(publishedAt.getTime() - (index + 1) * 60 * 60 * 1000).toISOString(),
      url: `https://jobicy.com/jobs/${id}-apac-billing-clerk`,
    }
  })
  const remoteOkJob = {
    id: '2001',
    position: 'Worldwide Billing Executive',
    description: '<p>Prepare accurate customer invoices.</p>',
    tags: ['Accounting & Finance'],
    location: 'Worldwide',
    epoch: Math.floor(publishedAt.getTime() / 1000),
    url: 'https://remoteok.com/remote-jobs/2001-worldwide-billing-executive',
  }
  const jsonResponse = (body) =>
    new Response(JSON.stringify(body), {
      headers: { 'Content-Type': 'application/json' },
    })

  globalThis.fetch = async (input) => {
    const url = new URL(input)
    if (url.hostname === 'jobicy.com' && url.pathname === '/api/jobs/status') {
      return jsonResponse({
        jobs: [1001, 1002, 1003].map((id) => ({ id, status: 'active' })),
      })
    }
    if (url.hostname === 'jobicy.com' && url.pathname === '/api/jobs') {
      return jsonResponse({
        success: true,
        jobs: [jobicyJob, ...olderJobicyJobs],
        nextCursor: null,
      })
    }
    if (url.hostname === 'remoteok.com' && url.pathname === '/api') {
      return jsonResponse([{ legal: 'API terms' }, remoteOkJob])
    }
    if (url.hostname === 'remotive.com') {
      return jsonResponse({ jobs: [] })
    }
    if (url.hostname === 'www.arbeitnow.com') {
      return jsonResponse({ data: [] })
    }
    if (url.hostname === 'himalayas.app') {
      return jsonResponse({ jobs: [] })
    }
    throw new Error(`Unexpected job-feed request to ${url.hostname}.`)
  }

  try {
    const response = await originalFetch(`${baseUrl}/api/jobs`)
    const body = await response.json()

    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(body.total, 4)
    assert.equal(body.jobs.filter((job) => !job.locked).length, 3)
    assert.equal(body.jobs.filter((job) => job.locked).length, 1)
    assert.ok(body.jobs.every((job) => job.applicationEmail === undefined))
    assert.ok(body.categories.includes('Accounting & Finance'))

    const filteredLockedJob = await originalFetch(
      `${baseUrl}/api/jobs?q=${encodeURIComponent('APAC Billing Clerk 2')}`,
    )
    const filteredBody = await filteredLockedJob.json()
    assert.equal(filteredLockedJob.status, 200)
    assert.equal(filteredBody.jobs.length, 1)
    assert.equal(filteredBody.jobs[0].locked, true)
    assert.equal(filteredBody.jobs[0].url, null)

    const locationResponse = await originalFetch(
      `${baseUrl}/api/jobs?location=India`,
    )
    const locationBody = await locationResponse.json()
    assert.equal(locationResponse.status, 200)
    assert.equal(locationBody.total, 4)
    assert.ok(locationBody.jobs.every((job) => job.location.includes('India')))

    const categoryResponse = await originalFetch(
      `${baseUrl}/api/jobs?category=${encodeURIComponent('Accounting & Finance')}`,
    )
    const categoryBody = await categoryResponse.json()
    assert.equal(categoryResponse.status, 200)
    assert.equal(categoryBody.total, 4)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('job admin routes are mounted behind admin authentication', async () => {
  const responses = await Promise.all([
    fetch(`${baseUrl}/api/admin/jobs`),
    fetch(`${baseUrl}/api/admin/job-subscribers`),
  ])

  for (const response of responses) {
    assert.notEqual(response.status, 404)
    assert.ok([401, 503].includes(response.status))
  }
})

test('job applications are not exposed through the admin API', async () => {
  const response = await fetch(`${baseUrl}/api/admin/job-applications`)
  assert.equal(response.status, 404)
})

test('saved jobs routes require an authenticated account', async () => {
  const requests = [
    fetch(`${baseUrl}/api/jobs/saved`),
    fetch(`${baseUrl}/api/jobs/saved`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: 'job-123' }),
    }),
    fetch(`${baseUrl}/api/jobs/saved/job-123`, { method: 'DELETE' }),
  ]

  for (const response of await Promise.all(requests)) {
    assert.equal(response.status, 401)
    assert.match((await response.json()).message, /sign in/i)
  }
})

test('job application submission requires an authenticated account', async () => {
  const response = await fetch(`${baseUrl}/api/jobs/applications`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jobId: 'remoteok:12345',
      name: 'Test Applicant',
      phone: '9155555555',
      consent: true,
    }),
  })

  assert.equal(response.status, 401)
  assert.match((await response.json()).message, /sign in/i)
})
