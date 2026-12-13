import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createExternalJobDocument,
  createJobDocument,
  JOB_LIFETIME_MS,
  toJob,
} from '../src/db/jobsStore.js'

const validSubtitle =
  'Support financial operations by maintaining accurate records, processing invoices, reconciling accounts, preparing reports, coordinating with colleagues, and ensuring timely documentation in accordance with company policies and established accounting procedures every business day.'

test('job listings expire seven days after they are added', () => {
  const createdAt = new Date('2026-12-03T12:00:00.000Z')
  const job = createJobDocument(
    {
      title: 'Accounts Executive',
      subtitle: validSubtitle,
      category: 'Accounting & Finance',
      url: 'https://www.example.com/jobs/accounts-executive',
    },
    createdAt,
  )

  assert.equal(job.createdAt.getTime(), createdAt.getTime())
  assert.equal(job.expiresAt.getTime() - job.createdAt.getTime(), JOB_LIFETIME_MS)
  assert.equal(job.source, 'example.com')
  assert.match(job._id, /^[0-9a-f-]{36}$/i)
  assert.equal(job.category, 'Accounting & Finance')
  assert.equal(job.applyUrl, job.url)
  assert.equal(job.directApply, true)
})

test('job listing creation rejects non-HTTPS and credential-bearing links', () => {
  const baseJob = {
    title: 'Accounts Executive',
    subtitle: validSubtitle,
  }

  assert.throws(
    () => createJobDocument({ ...baseJob, url: 'http://example.com/jobs' }),
    { status: 400 },
  )
  assert.throws(
    () => createJobDocument({ ...baseJob, url: 'https://user:pass@example.com/jobs' }),
    { status: 400 },
  )
})

test('job application email enables the on-site form without exposing the address', () => {
  const job = createJobDocument({
    title: 'Accounts Executive',
    subtitle: validSubtitle,
    url: 'https://example.com/jobs/accounts-executive',
    applicationEmail: ' Careers@Example.com ',
  })

  assert.equal(job.applicationEmail, 'careers@example.com')
  assert.equal(toJob(job).platformApply, true)
  assert.equal(toJob(job).applicationEmail, undefined)
  assert.throws(
    () => createJobDocument({
      title: 'Accounts Executive',
      subtitle: validSubtitle,
      url: 'https://example.com/jobs/accounts-executive',
      applicationEmail: 'not-an-email',
    }),
    { status: 400 },
  )
})

test('external listings keep their source link and expire seven days after publication', () => {
  const now = new Date('2026-12-03T12:00:00.000Z')
  const publishedAt = new Date('2026-12-01T12:00:00.000Z')
  const job = createExternalJobDocument(
    'jobicy',
    {
      id: 123,
      jobTitle: 'Remote Accounts Executive',
      jobExcerpt: 'Manage accounting operations for a distributed team.',
      jobGeo: 'APAC',
      jobIndustry: ['Accounting & Finance'],
      pubDate: publishedAt.toISOString(),
      url: 'https://jobicy.com/jobs/123-remote-accounts-executive',
      application_email: 'Hiring@Example.com',
    },
    now,
  )

  assert.equal(job.source, 'Jobicy')
  assert.equal(job.url, 'https://jobicy.com/jobs/123-remote-accounts-executive')
  assert.equal(job.sourceUrl, job.url)
  assert.equal(job.category, 'Accounting & Finance')
  assert.equal(job.directApply, false)
  assert.equal(job.applicationEmail, 'hiring@example.com')
  assert.equal(toJob(job).platformApply, true)
  assert.equal(toJob(job).applicationEmail, undefined)
  assert.equal(job.publishedAt.getTime(), publishedAt.getTime())
  assert.equal(job.expiresAt.getTime() - publishedAt.getTime(), JOB_LIFETIME_MS)
})

test('Remote OK listings preserve source attribution and sanitize descriptions', () => {
  const now = new Date('2026-12-03T12:00:00.000Z')
  const publishedAt = new Date('2026-12-02T12:00:00.000Z')
  const job = createExternalJobDocument(
    'remoteok',
    {
      id: '456',
      position: 'Remote Support Specialist',
      description: '<p>Help customers resolve account questions.</p>',
      location: 'Worldwide',
      apply_url: 'https://remoteok.com/remote-jobs/456-support-specialist',
      epoch: publishedAt.getTime() / 1000,
      url: 'https://remoteok.com/remote-jobs/456-support-specialist',
    },
    now,
  )

  assert.equal(job.source, 'Remote OK')
  assert.equal(job.sourceUrl, 'https://remoteok.com/')
  assert.equal(job.applyUrl, job.url)
  assert.equal(job.directApply, false)
  assert.equal(job.subtitle, 'Help customers resolve account questions.')
  assert.equal(job.publishedAt.getTime(), publishedAt.getTime())
})

test('external application URLs are exposed only when the feed provides one', () => {
  const now = new Date('2026-12-03T12:00:00.000Z')
  const job = createExternalJobDocument(
    'remoteok',
    {
      id: '789',
      position: 'Remote Accounting Specialist',
      description: 'Support accounting operations.',
      location: 'Worldwide',
      epoch: Math.floor((now.getTime() - 60 * 60 * 1000) / 1000),
      url: 'https://remoteok.com/remote-jobs/789-accounting-specialist',
      apply_url: 'https://careers.example.com/jobs/789',
    },
    now,
  )

  assert.equal(job.applyUrl, 'https://careers.example.com/jobs/789')
  assert.equal(job.directApply, true)
})

test('external listings reject non-source links and omit jobs outside the seven-day window', () => {
  const now = new Date('2026-12-03T12:00:00.000Z')
  const baseJob = {
    id: 123,
    jobTitle: 'Remote Accounts Executive',
    jobExcerpt: 'Manage accounting operations for a distributed team.',
    pubDate: '2026-12-02T12:00:00.000Z',
    url: 'https://jobicy.com/jobs/123-remote-accounts-executive',
  }

  assert.equal(
    createExternalJobDocument(
      'jobicy',
      { ...baseJob, url: 'https://example.com/jobs/123' },
      now,
    ),
    null,
  )
  assert.equal(
    createExternalJobDocument(
      'jobicy',
      { ...baseJob, pubDate: '2026-11-25T12:00:00.000Z' },
      now,
    ),
    null,
  )
})

test('job listing creation rejects missing and overlong fields', () => {
  assert.throws(
    () => createJobDocument({ title: '', subtitle: '', url: 'https://example.com/jobs' }),
    { status: 400 },
  )
  assert.throws(
    () =>
      createJobDocument({
        title: 'A'.repeat(121),
        subtitle: validSubtitle,
        url: 'https://example.com/jobs',
      }),
    { status: 400 },
  )
})

test('admin job subtitles must contain between 30 and 35 words', () => {
  const words = validSubtitle.split(/\s+/)
  const subtitleWithWordCount = (wordCount) =>
    [...words, ...Array(Math.max(0, wordCount - words.length)).fill('extra')]
      .slice(0, wordCount)
      .join(' ')
  const baseJob = {
    title: 'Accounts Executive',
    url: 'https://example.com/jobs',
  }

  for (const wordCount of [30, 35]) {
    const job = createJobDocument({
      ...baseJob,
      subtitle: subtitleWithWordCount(wordCount),
    })
    assert.equal(job.subtitle.split(/\s+/).length, wordCount)
  }

  for (const wordCount of [29, 36]) {
    assert.throws(
      () =>
        createJobDocument({
          ...baseJob,
          subtitle: subtitleWithWordCount(wordCount),
        }),
      { status: 400, message: 'Job subtitle must be between 30 and 35 words.' },
    )
  }
})
