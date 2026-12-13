import { useEffect, useState } from 'react'
import { adminFetch, formatDate } from './adminApi.js'
import { Pagination } from './ui.jsx'

const PAGE_SIZE = 20
const MIN_SUBTITLE_WORDS = 30
const MAX_SUBTITLE_WORDS = 35
const INITIAL_FORM = {
  title: '',
  subtitle: '',
  category: '',
  url: '',
  applicationEmail: '',
}

function countWords(value) {
  return value.trim().split(/\s+/).filter(Boolean).length
}

export function JobsAdminSection({ token, onAuthError }) {
  const [form, setForm] = useState(INITIAL_FORM)
  const [data, setData] = useState({ jobs: [], page: 1, totalPages: 1, total: 0 })
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [removingId, setRemovingId] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const subtitleWordCount = countWords(form.subtitle)

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: String(PAGE_SIZE),
        })
        const result = await adminFetch(`/api/admin/jobs?${params}`, { token })
        if (!active) return
        setData(result)
        setError('')
      } catch (requestError) {
        if (!active) return
        if (requestError.status === 401) onAuthError?.()
        else setError(requestError.message || 'Could not load active job listings.')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [onAuthError, page, refresh, token])

  async function addJob(event) {
    event.preventDefault()
    if (
      subtitleWordCount < MIN_SUBTITLE_WORDS ||
      subtitleWordCount > MAX_SUBTITLE_WORDS
    ) {
      setError('Job subtitle must be between 30 and 35 words.')
      setMessage('')
      return
    }

    setSaving(true)
    setMessage('')
    setError('')
    try {
      const result = await adminFetch('/api/admin/jobs', {
        token,
        method: 'POST',
        body: form,
      })
      setForm(INITIAL_FORM)
      setPage(1)
      setLoading(true)
      setRefresh((current) => current + 1)
      setMessage(`Added “${result.job.title}”. It expires seven days after posting.`)
    } catch (requestError) {
      if (requestError.status === 401) onAuthError?.()
      else setError(requestError.message || 'Could not add this job listing.')
    } finally {
      setSaving(false)
    }
  }

  async function removeJob(job) {
    if (!window.confirm(`Remove “${job.title}” from the jobs page?`)) return
    setRemovingId(job.id)
    setMessage('')
    setError('')
    try {
      await adminFetch(`/api/admin/jobs/${encodeURIComponent(job.id)}`, {
        token,
        method: 'DELETE',
      })
      setLoading(true)
      setRefresh((current) => current + 1)
      setMessage('Job listing removed.')
    } catch (requestError) {
      if (requestError.status === 401) onAuthError?.()
      else setError(requestError.message || 'Could not remove this job listing.')
    } finally {
      setRemovingId('')
    }
  }

  function updateField(event) {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  function changePage(nextPage) {
    setLoading(true)
    setPage(nextPage)
  }

  return (
    <section className="td-section">
      <div className="td-section-head">
        <div>
          <h2>Manage Jobs</h2>
          <p className="td-muted">
            Jobicy and Remote OK remote listings sync automatically. You can also add current jobs
            from other sources here; listings disappear seven days after publication or posting.
          </p>
        </div>
      </div>

      <form className="td-card td-job-form" onSubmit={addJob}>
        <h3>Add a job listing</h3>
        <p className="td-muted">
          Only add listings that are still open. Use the original employer or job-portal URL; the
          form validates HTTPS format but cannot guarantee the external page remains available.
          Add an employer application email to enable the on-site application form.
        </p>

        <label className="td-label" htmlFor="td-job-title">Job title</label>
        <input
          id="td-job-title"
          className="td-input"
          name="title"
          value={form.title}
          onChange={updateField}
          minLength={2}
          maxLength={120}
          placeholder="e.g. Accounts Executive"
          required
        />

        <label className="td-label" htmlFor="td-job-subtitle">Subtitle</label>
        <textarea
          id="td-job-subtitle"
          className="td-input td-jobs-subtitle"
          name="subtitle"
          value={form.subtitle}
          onChange={updateField}
          minLength={2}
          maxLength={500}
          aria-describedby="td-job-subtitle-help"
          aria-invalid={
            form.subtitle.length > 0 &&
            (subtitleWordCount < MIN_SUBTITLE_WORDS ||
              subtitleWordCount > MAX_SUBTITLE_WORDS)
          }
          placeholder="Briefly describe the role"
          required
        />
        <p className="td-muted td-job-word-count" id="td-job-subtitle-help">
          Use 30–35 words. {subtitleWordCount} words entered.
        </p>

        <label className="td-label" htmlFor="td-job-category">Category (optional)</label>
        <input
          id="td-job-category"
          className="td-input td-job-category-input"
          name="category"
          value={form.category}
          onChange={updateField}
          maxLength={80}
          placeholder="e.g. Accounting & Finance"
        />

        <label className="td-label" htmlFor="td-job-url">Original job link (HTTPS)</label>
        <input
          id="td-job-url"
          className="td-input"
          type="url"
          name="url"
          value={form.url}
          onChange={updateField}
          placeholder="https://example.com/jobs/..."
          required
        />

        <label className="td-label" htmlFor="td-job-application-email">
          Employer application email (optional)
        </label>
        <input
          id="td-job-application-email"
          className="td-input"
          type="email"
          name="applicationEmail"
          value={form.applicationEmail}
          onChange={updateField}
          maxLength={254}
          placeholder="careers@example.com"
        />
        <p className="td-muted">
          Applicants use the on-site form only when a valid employer email and SMTP delivery are configured.
          Otherwise they follow the original listing link.
        </p>

        {error ? <p className="td-error" role="alert">{error}</p> : null}
        {message ? <p className="td-success" role="status">{message}</p> : null}

        <button className="td-btn td-btn--primary" type="submit" disabled={saving}>
          {saving ? 'Adding…' : 'Add job'}
        </button>
      </form>

      <div className="td-section-head td-jobs-list-head">
        <div>
          <h2>Active listings</h2>
          <p className="td-muted">{data.total} active {data.total === 1 ? 'job' : 'jobs'}</p>
        </div>
      </div>

      {error && !data.jobs.length ? <p className="td-error" role="alert">{error}</p> : null}
      {loading && !data.jobs.length ? <p className="td-muted">Loading listings…</p> : null}
      {!loading && !data.jobs.length && !error ? (
        <div className="td-card">
          <p className="td-muted">No active job listings. Add one using the form above.</p>
        </div>
      ) : null}

      <div className="td-job-admin-list">
        {data.jobs.map((job) => (
          <article className="td-card td-job-admin-row" key={job.id}>
            <div className="td-job-admin-copy">
              <h3>{job.title}</h3>
              {job.category ? <p className="td-muted">{job.category}</p> : null}
              <p className="td-muted">{job.subtitle}</p>
              <p className="td-meta">
                {job.platformApply ? 'Employer application email configured' : 'Apply through listing source'}
              </p>
              <a
                className="td-link td-job-admin-url"
                href={job.sourceUrl || job.url}
                target="_blank"
                rel="noopener"
              >
                Source: {job.source}
              </a>
              <p className="td-meta">
                Posted {formatDate(job.publishedAt || job.createdAt)} · Expires {formatDate(job.expiresAt)}
              </p>
            </div>
            <button
              className="td-btn td-btn--ghost td-btn--compact"
              type="button"
              disabled={removingId === job.id}
              onClick={() => void removeJob(job)}
            >
              {removingId === job.id ? 'Removing…' : 'Remove'}
            </button>
          </article>
        ))}
      </div>

      <Pagination
        page={page}
        totalPages={data.totalPages}
        onChange={changePage}
      />
    </section>
  )
}
