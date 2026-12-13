/**
 * MongoDB connection for Pranav One durable data.
 * Uses the Stable API (same options as the Atlas “Connect” sample).
 * Set MONGODB_URI (and optionally MONGODB_DB) in env — never commit the real URI.
 */
import dns from 'node:dns'
import { MongoClient, ServerApiVersion } from 'mongodb'

/** Some routers/ISPs return broken SRV answers (querySrv EBADRESP) for mongodb+srv URIs. */
const FALLBACK_DNS = ['8.8.8.8', '1.1.1.1']
let usingFallbackDns = false

let client = null
let db = null
let connecting = null
let mongoReady = false

export function getMongoUri() {
  return String(
    process.env.MONGODB_URI || process.env.MONGO_URI || '',
  ).trim()
}

/** URI present in env (may still fail to connect). */
export function isMongoConfigured() {
  return Boolean(getMongoUri())
}

/** True only after a successful connection. */
export function isMongoEnabled() {
  return mongoReady && Boolean(db)
}

export function isMongoReady() {
  return isMongoEnabled()
}

export function getMongoDbName() {
  const fromEnv = String(process.env.MONGODB_DB || '').trim()
  if (fromEnv) return fromEnv
  try {
    const uri = getMongoUri()
    if (!uri) return 'bizvyapar'
    const path = new URL(uri).pathname.replace(/^\//, '')
    return path && path !== '' ? path.split('/')[0] : 'bizvyapar'
  } catch {
    return 'bizvyapar'
  }
}

export async function initMongo() {
  if (!isMongoConfigured()) return { enabled: false }
  if (db && mongoReady) return { enabled: true, db }

  if (!connecting) {
    connecting = (async () => {
      const uri = getMongoUri()
      // Atlas Connect sample options + Stable API
      client = new MongoClient(uri, {
        serverApi: {
          version: ServerApiVersion.v1,
          strict: true,
          deprecationErrors: true,
        },
        maxPoolSize: Number(process.env.MONGO_POOL_MAX || 10),
        serverSelectionTimeoutMS: 15_000,
      })
      await client.connect()
      // Ping admin (Atlas sample), then use app database
      await client.db('admin').command({ ping: 1 })
      db = client.db(getMongoDbName())
      await ensureMongoIndexes(db)
      mongoReady = true
      console.log(
        `[db] MongoDB Atlas connected — ping ok (${getMongoDbName()})`,
      )
      return db
    })().catch((error) => {
      mongoReady = false
      db = null
      connecting = null
      if (client) {
        void client.close().catch(() => undefined)
        client = null
      }
      if (!usingFallbackDns && /querySrv|queryTxt|EBADRESP/.test(error.message || '')) {
        usingFallbackDns = true
        dns.setServers(FALLBACK_DNS)
        console.warn(`[db] DNS lookup failed (${error.message}) — retrying with ${FALLBACK_DNS.join(', ')}`)
        return initMongo().then((result) => result.db)
      }
      throw error
    })
  }

  await connecting
  return { enabled: true, db }
}

export function getDb() {
  if (!db || !mongoReady) {
    const error = new Error('MongoDB is not connected.')
    error.status = 503
    throw error
  }
  return db
}

export function col(name) {
  return getDb().collection(name)
}

async function ensureMongoIndexes(database) {
  try {
    await database.collection('users').dropIndex('users_phone')
  } catch {
    // old non-unique index may not exist
  }
  try {
    await database.collection('users').createIndexes([
      { key: { email: 1 }, unique: true, name: 'users_email_unique' },
      {
        key: { phone: 1 },
        unique: true,
        sparse: true,
        name: 'users_phone_unique',
      },
    ])
  } catch (error) {
    console.warn('[mongo] users phone unique index skipped:', error.message)
    await database
      .collection('users')
      .createIndexes([
        { key: { email: 1 }, unique: true, name: 'users_email_unique' },
        { key: { phone: 1 }, name: 'users_phone' },
      ])
      .catch(() => undefined)
  }
  await Promise.all([
    database.collection('refresh_tokens').createIndexes([
      { key: { tokenHash: 1 }, unique: true, name: 'refresh_token_hash_unique' },
      { key: { userId: 1 }, name: 'refresh_tokens_user' },
      { key: { expiresAt: 1 }, name: 'refresh_tokens_expires' },
    ]),
    database.collection('subscriptions').createIndexes([
      { key: { userId: 1 }, unique: true, name: 'subscriptions_user_unique' },
      { key: { status: 1 }, name: 'subscriptions_status' },
    ]),
    database.collection('job_unlocks').createIndexes([
      { key: { userId: 1 }, unique: true, name: 'job_unlocks_user_unique' },
      {
        key: { razorpayOrderId: 1 },
        unique: true,
        name: 'job_unlocks_razorpay_order_unique',
      },
      {
        key: { razorpayPaymentId: 1 },
        unique: true,
        sparse: true,
        name: 'job_unlocks_razorpay_payment_unique',
      },
      { key: { status: 1 }, name: 'job_unlocks_status' },
    ]),
    database.collection('profiles').createIndexes([
      { key: { tenantId: 1 }, unique: true, name: 'profiles_tenant_unique' },
      { key: { email: 1 }, name: 'profiles_email' },
      { key: { uid: 1 }, name: 'profiles_uid' },
    ]),
    database.collection('registrations').createIndexes([
      {
        key: { tenantId: 1, email: 1 },
        unique: true,
        name: 'registrations_tenant_email',
      },
      { key: { email: 1 }, name: 'registrations_email' },
    ]),
    database.collection('settings').createIndexes([
      { key: { key: 1 }, unique: true, name: 'settings_key_unique' },
    ]),
    database.collection('activity').createIndexes([
      { key: { tenantId: 1, at: -1 }, name: 'activity_tenant_at' },
    ]),
    database.collection('leads').createIndexes([
      { key: { phone: 1 }, unique: true, name: 'leads_phone_unique' },
      { key: { status: 1, updatedAt: -1 }, name: 'leads_status_updated' },
      { key: { status: 1, reminderAt: 1 }, name: 'leads_status_reminder' },
      { key: { convertedAt: -1 }, name: 'leads_converted_at' },
    ]),
    database.collection('admissions').createIndexes([
      { key: { createdAt: -1 }, name: 'admissions_created' },
      { key: { status: 1, createdAt: -1 }, name: 'admissions_status_created' },
      { key: { email: 1 }, name: 'admissions_email' },
      { key: { phone: 1 }, name: 'admissions_phone' },
      {
        key: { razorpayOrderId: 1 },
        unique: true,
        sparse: true,
        name: 'admissions_order_unique',
      },
    ]),
    database.collection('analytics_sessions').createIndexes([
      { key: { sessionId: 1 }, name: 'analytics_session_id' },
      { key: { tenantId: 1 }, name: 'analytics_tenant' },
      { key: { visitorId: 1 }, name: 'analytics_visitor' },
    ]),
    database.collection('jobs').createIndexes([
      { key: { expiresAt: 1 }, expireAfterSeconds: 0, name: 'jobs_expires_at_ttl' },
      { key: { createdAt: -1 }, name: 'jobs_created_at' },
      { key: { publishedAt: -1, createdAt: -1 }, name: 'jobs_published_created' },
    ]),
    database.collection('saved_jobs').createIndexes([
      {
        key: { userId: 1, jobId: 1 },
        unique: true,
        name: 'saved_jobs_user_job_unique',
      },
      { key: { userId: 1, createdAt: -1 }, name: 'saved_jobs_user_created' },
    ]),
    database.collection('job_applications').createIndexes([
      {
        key: { userId: 1, jobId: 1 },
        unique: true,
        name: 'job_applications_user_job_unique',
      },
      {
        key: { createdAt: 1 },
        expireAfterSeconds: 90 * 24 * 60 * 60,
        name: 'job_applications_created_ttl',
      },
    ]),
  ])
}

export async function closeMongo() {
  connecting = null
  mongoReady = false
  db = null
  if (client) {
    await client.close().catch(() => undefined)
    client = null
  }
}
