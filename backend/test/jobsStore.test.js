import assert from 'node:assert/strict'
import test from 'node:test'
import { createJobDocument, JOB_LIFETIME_MS } from '../src/db/jobsStore.js'

test('job listings expire seven days after they are added', () => {
  const createdAt = new Date('2026-12-03T12:00:00.000Z')
  const job = createJobDocument(
    {
      title: 'Accounts Executive',
      subtitle: 'Maintain company accounts and reports.',
      url: 'https://www.example.com/jobs/accounts-executive',
    },
    createdAt,
  )

  assert.equal(job.createdAt.getTime(), createdAt.getTime())
  assert.equal(job.expiresAt.getTime() - job.createdAt.getTime(), JOB_LIFETIME_MS)
  assert.equal(job.source, 'example.com')
})

test('job listing creation rejects non-HTTPS and credential-bearing links', () => {
  const baseJob = {
    title: 'Accounts Executive',
    subtitle: 'Maintain company accounts and reports.',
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

test('job listing creation rejects missing and overlong fields', () => {
  assert.throws(
    () => createJobDocument({ title: '', subtitle: '', url: 'https://example.com/jobs' }),
    { status: 400 },
  )
  assert.throws(
    () =>
      createJobDocument({
        title: 'A'.repeat(121),
        subtitle: 'A current opportunity.',
        url: 'https://example.com/jobs',
      }),
    { status: 400 },
  )
})
