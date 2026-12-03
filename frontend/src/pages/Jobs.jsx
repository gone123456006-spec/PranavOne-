import { useEffect, useState } from 'react'
import { ArrowUpRight, MagnifyingGlass, X } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import SEOHead from '../components/SEOHead.jsx'
import { apiUrl } from '../lib/api.js'
import './Jobs.css'

const PAGE_SIZE = 25

function formatDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unknown'
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export default function Jobs() {
  const [query, setQuery] = useState('')
  const [jobs, setJobs] = useState([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({
      q: query.trim(),
      page: String(page),
      pageSize: String(PAGE_SIZE),
    })

    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError('')
      try {
        const response = await fetch(apiUrl(`/api/jobs?${params}`), {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
        let data
        try {
          data = await response.json()
        } catch {
          throw new Error(
            response.ok
              ? 'The jobs service returned an invalid response.'
              : 'The jobs service is unavailable right now.',
          )
        }
        if (!response.ok) {
          throw new Error(data.message || 'Could not load job listings.')
        }
        if (!Array.isArray(data.jobs) || !Number.isFinite(data.total)) {
          throw new Error('The jobs service returned an invalid response.')
        }

        setJobs((current) => (page === 1 ? data.jobs : [...current, ...data.jobs]))
        setTotal(data.total)
      } catch (requestError) {
        if (requestError.name !== 'AbortError') {
          setError(requestError.message || 'Could not load job listings.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, query.trim() && page === 1 ? 250 : 0)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [page, query, retry])

  function updateQuery(value) {
    setQuery(value)
    setPage(1)
    setJobs([])
    setTotal(0)
    setError('')
    setLoading(true)
  }

  function retryLoading() {
    setPage(1)
    setJobs([])
    setLoading(true)
    setRetry((current) => current + 1)
  }

  return (
    <div className="jobs-page">
      <SEOHead
        title="Career Opportunities & Jobs | Pranav One Institute Patna"
        description="Browse current job opportunities shared by Pranav One. Listings expire seven days after they are added."
        canonical="https://pranavone.in/jobs"
      />

      <header className="jobs-site-header">
        <div className="jobs-header-inner">
          <Link className="jobs-brand" to="/" aria-label="Pranav One home">
            <img src="/images/pranavone-logo-green.png" alt="" />
            <span>
              <strong>Pranav One</strong>
              <small>Career opportunities</small>
            </span>
          </Link>
          <Link className="jobs-home-link" to="/">
            Back to home
          </Link>
        </div>
      </header>

      <main className="jobs-main">
        <section className="jobs-heading" aria-labelledby="jobs-title">
          <p className="jobs-eyebrow">Career opportunities</p>
          <h1 id="jobs-title">Find your next opportunity</h1>
          <p>
            Search current job listings shared by Pranav One across India.
          </p>
        </section>

        <form className="jobs-search" role="search" onSubmit={(event) => event.preventDefault()}>
          <MagnifyingGlass size={20} weight="regular" aria-hidden="true" />
          <label className="sr-only" htmlFor="job-search">
            Search jobs by title or description
          </label>
          <input
            id="job-search"
            type="search"
            placeholder="Search job title or description"
            value={query}
            onChange={(event) => updateQuery(event.target.value)}
          />
          {query ? (
            <button
              className="jobs-search-clear"
              type="button"
              aria-label="Clear job search"
              onClick={() => updateQuery('')}
            >
              <X size={17} weight="bold" aria-hidden="true" />
            </button>
          ) : null}
        </form>

        <p className="jobs-availability-note">
          Listings expire seven days after an admin adds them. Apply opens the
          original job listing.
        </p>

        <section className="jobs-listing" aria-labelledby="jobs-list-title">
          <div className="jobs-listing-heading">
            <h2 id="jobs-list-title">
              {query.trim() ? 'Search results' : 'Job opportunities'}
            </h2>
            <span>
              {loading && page === 1 ? 'Loading…' : `${total} ${total === 1 ? 'listing' : 'listings'}`}
            </span>
          </div>

          {error ? (
            <div className="jobs-empty" role="alert">
              <h3>Could not load jobs</h3>
              <p>{error}</p>
              <button type="button" onClick={retryLoading}>
                Try again
              </button>
            </div>
          ) : null}

          {!error && jobs.length ? (
            <div className="jobs-list" aria-live="polite">
              {jobs.map((job) => (
                <article className="jobs-card" key={job.id}>
                  <div className="jobs-card-heading">
                    <p className="jobs-card-category">{job.source}</p>
                    <h3>{job.title}</h3>
                  </div>
                  <p className="jobs-card-description">{job.subtitle}</p>
                  <div className="jobs-card-footer">
                    <span className="jobs-card-dates">
                      Added {formatDate(job.createdAt)} · Expires {formatDate(job.expiresAt)}
                    </span>
                    <a
                      className="jobs-apply-button"
                      href={job.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`View ${job.title} and apply on ${job.source}`}
                    >
                      View &amp; apply
                      <ArrowUpRight size={17} weight="bold" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          ) : null}

          {!error && !loading && jobs.length === 0 ? (
            <div className="jobs-empty" role="status">
              <h3>{query.trim() ? 'No matching jobs' : 'No active jobs right now'}</h3>
              <p>
                {query.trim()
                  ? 'Try another job title or description.'
                  : 'Please check back later for new listings.'}
              </p>
              {query.trim() ? (
                <button type="button" onClick={() => updateQuery('')}>
                  Clear search
                </button>
              ) : null}
            </div>
          ) : null}

          {loading && page > 1 ? <p className="jobs-loading-more">Loading more listings…</p> : null}
          {!error && jobs.length < total ? (
            <button
              className="jobs-load-more"
              type="button"
              disabled={loading}
              onClick={() => setPage((current) => current + 1)}
            >
              {loading ? 'Loading…' : 'Load more jobs'}
            </button>
          ) : null}
        </section>
      </main>

      <footer className="jobs-footer">
        <Link to="/">Pranav One Institute</Link>
        <a href="mailto:support@gmail.com">Questions? Contact us</a>
      </footer>
    </div>
  )
}
