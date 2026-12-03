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

test('public jobs endpoint is mounted, uncached, and reports missing database', async () => {
  const response = await fetch(`${baseUrl}/api/jobs`)
  const body = await response.json()

  assert.equal(response.status, 503)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.match(body.message, /Database is not connected/)
})

test('admin job management route is mounted behind authentication', async () => {
  const response = await fetch(`${baseUrl}/api/admin/jobs`)

  assert.notEqual(response.status, 404)
  assert.ok([401, 503].includes(response.status))
})
