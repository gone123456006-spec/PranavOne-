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

  globalThis.fetch = async (input, options) => {
    const url = new URL(input)
    if (url.hostname === 'jobicy.com' && url.pathname === '/api/jobs/status') {
      return jsonResponse({ jobs: [{ id: 1001, status: 'active' }] })
    }
    if (url.hostname === 'jobicy.com' && url.pathname === '/api/jobs') {
      return jsonResponse({
        success: true,
        jobs: [jobicyJob],
        nextCursor: null,
      })
    }
    if (url.hostname === 'remoteok.com' && url.pathname === '/api') {
      return jsonResponse([{ legal: 'API terms' }, remoteOkJob])
    }
    return originalFetch(input, options)
  }

  try {
    const response = await originalFetch(`${baseUrl}/api/jobs`)
    const body = await response.json()

    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(body.total, 2)
    assert.deepEqual(
      body.jobs.map((job) => job.source).sort(),
      ['Jobicy', 'Remote OK'],
    )
    assert.ok(body.categories.includes('Accounting & Finance'))

    const categoryResponse = await originalFetch(
      `${baseUrl}/api/jobs?category=${encodeURIComponent('Accounting & Finance')}`,
    )
    const categoryBody = await categoryResponse.json()
    assert.equal(categoryResponse.status, 200)
    assert.equal(categoryBody.total, 2)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('admin job management route is mounted behind authentication', async () => {
  const response = await fetch(`${baseUrl}/api/admin/jobs`)

  assert.notEqual(response.status, 404)
  assert.ok([401, 503].includes(response.status))
})
