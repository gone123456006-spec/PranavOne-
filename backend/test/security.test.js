import assert from 'node:assert/strict'
import { once } from 'node:events'
import test, { after } from 'node:test'
import { createHmac } from 'node:crypto'
import { SignJWT } from 'jose'
import { createApp } from '../src/app.js'
import { verifyAccessToken } from '../src/auth/tokens.js'
import {
  isRazorpayPaymentForOrder,
  verifyRazorpaySignature,
} from '../src/razorpay.js'

const jwtSecret = 'security-test-secret-with-at-least-32-bytes'
process.env.AUTH_JWT_SECRET = jwtSecret

const server = createApp().listen(0, '127.0.0.1')
await once(server, 'listening')
const address = server.address()
const baseUrl = `http://127.0.0.1:${address.port}`

after(() => new Promise((resolve, reject) => {
  server.close((error) => (error ? reject(error) : resolve()))
}))

test('only verified Google sign-in is exposed', async () => {
  const statusResponse = await fetch(`${baseUrl}/api/auth/status`)
  const status = await statusResponse.json()

  assert.equal(statusResponse.status, 200)
  assert.equal(status.provider, 'firebase-google')
  assert.equal(status.signIn, 'verified Google account')

  for (const path of ['register', 'login', 'continue']) {
    const response = await fetch(`${baseUrl}/api/auth/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'person@example.com', phone: '1234567890' }),
    })
    assert.equal(response.status, 404)
  }
})

test('refresh requires both the HttpOnly cookie and a Google ID token', async () => {
  const response = await fetch(`${baseUrl}/api/auth/refresh`, {
    method: 'POST',
    headers: {
      Cookie: 'bv_refresh=opaque-refresh-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  })

  assert.equal(response.status, 401)
  assert.match(response.headers.get('set-cookie') || '', /HttpOnly/i)
  assert.match(response.headers.get('set-cookie') || '', /Path=\/api\/auth/i)
  assert.match(response.headers.get('set-cookie') || '', /SameSite=Lax/i)
})

test('invalid course payment payloads are rejected before database access', async () => {
  for (const path of ['/api/admissions/verify', '/api/admissions/verify-registration']) {
    const response = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: 'not-an-order',
        razorpay_payment_id: 'not-a-payment',
        razorpay_signature: 'invalid',
      }),
    })
    assert.equal(response.status, 400)
    assert.equal(response.headers.get('cache-control'), 'no-store')
  }
})

test('protected account and payment routes reject unauthenticated requests', async () => {
  const requests = [
    fetch(`${baseUrl}/api/profile/me`),
    fetch(`${baseUrl}/api/jobs/saved`),
    fetch(`${baseUrl}/api/jobs/payment/status`),
    fetch(`${baseUrl}/api/jobs/payment/create`, { method: 'POST' }),
    fetch(`${baseUrl}/api/jobs/payment/verify`, { method: 'POST' }),
  ]

  for (const response of await Promise.all(requests)) {
    assert.equal(response.status, 401)
  }
})

test('unlisted subdomains are rejected by CORS and security headers are present', async () => {
  const response = await fetch(`${baseUrl}/api/auth/status`, {
    headers: { Origin: 'https://untrusted.pranavone.in' },
  })

  assert.equal(response.status, 403)
  assert.equal(response.headers.get('x-frame-options'), 'DENY')
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
})

test('access tokens require an explicit access-token type', async () => {
  const legacyToken = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject('user-123')
    .setIssuer('bizvyapar')
    .setIssuedAt()
    .setExpirationTime('1m')
    .sign(new TextEncoder().encode(jwtSecret))

  await assert.rejects(verifyAccessToken(legacyToken), {
    message: 'Invalid access token.',
  })

  const accessToken = await new SignJWT({ typ: 'access' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject('user-123')
    .setIssuer('bizvyapar')
    .setIssuedAt()
    .setExpirationTime('1m')
    .sign(new TextEncoder().encode(jwtSecret))

  assert.equal((await verifyAccessToken(accessToken)).userId, 'user-123')
})

test('Razorpay payment details must match the order, amount, and currency', () => {
  const payment = {
    order_id: 'order_test123',
    amount: 150_000,
    currency: 'INR',
    status: 'captured',
  }
  const order = { orderId: 'order_test123', amountPaise: 150_000 }

  assert.equal(isRazorpayPaymentForOrder(payment, order), true)
  assert.equal(
    isRazorpayPaymentForOrder({ ...payment, order_id: 'order_other' }, order),
    false,
  )
  assert.equal(
    isRazorpayPaymentForOrder({ ...payment, amount: 100 }, order),
    false,
  )
  assert.equal(
    isRazorpayPaymentForOrder({ ...payment, currency: 'USD' }, order),
    false,
  )
})

test('Razorpay signatures are verified using the server secret', () => {
  const secret = 'razorpay-test-secret'
  const orderId = 'order_test123'
  const paymentId = 'pay_test456'
  process.env.RAZORPAY_KEY_ID = 'rzp_test_key'
  process.env.RAZORPAY_KEY_SECRET = secret
  const signature = createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex')

  assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature }), true)
  assert.equal(verifyRazorpaySignature({ orderId, paymentId, signature: 'invalid' }), false)
})
