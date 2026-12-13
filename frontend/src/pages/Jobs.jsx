import { useEffect, useState } from 'react'
import { ArrowUpRight, LinkedinLogo, MagnifyingGlass, MapPin, Money, X } from '@phosphor-icons/react'
import { Link } from 'react-router-dom'
import SEOHead from '../components/SEOHead.jsx'
import { apiUrl } from '../lib/api.js'
import './Jobs.css'

const PAGE_SIZE = 100
const MAX_SUBTITLE_WORDS = 35
const INDIA_PLACE_RE =
  /india|patna|delhi|mumbai|bangalore|bengaluru|hyderabad|pune|chennai|kolkata|noida|gurgaon|gurugram|ahmedabad|jaipur|lucknow|chandigarh|bhopal|indore|surat|kochi/i

function isIndianPlaceJob(job) {
  const loc = String(job?.location || '')
  return INDIA_PLACE_RE.test(loc) && loc !== 'India (Remote)'
}

function formatDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unknown'
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function formatSubtitle(value) {
  const plain = String(value ?? '')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/<[^>]*>?/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const words = plain.split(/\s+/).filter(Boolean)
  return words.length > MAX_SUBTITLE_WORDS
    ? `${words.slice(0, MAX_SUBTITLE_WORDS).join(' ')}…`
    : words.join(' ')
}

function getDisplaySalary(job) {
  if (job?.salary) return job.salary
  const title = String(job?.title || '').toLowerCase()
  if (/\b(intern|internship|trainee|apprentice)\b/.test(title)) {
    return 'Approx. ₹10,000 - ₹25,000 / month'
  }
  if (/\b(director|vp|head|chief|principal|architect|lead)\b/.test(title)) {
    return 'Approx. ₹90,000 - ₹2,20,000 / month'
  }
  if (/\b(senior|sr\.?|manager|specialist)\b/.test(title)) {
    return 'Approx. ₹45,000 - ₹1,10,000 / month'
  }
  if (/\b(junior|jr\.?|associate|assistant|executive|support|analyst|accountant)\b/.test(title)) {
    return 'Approx. ₹22,000 - ₹50,000 / month'
  }
  return 'Approx. ₹30,000 - ₹75,000 / month'
}

export default function Jobs() {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [categories, setCategories] = useState([])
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
      category,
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
        setCategories(Array.isArray(data.categories) ? data.categories : [])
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
  }, [category, page, query, retry])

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

  function updateCategory(value) {
    setCategory(value)
    setPage(1)
    setJobs([])
    setTotal(0)
    setError('')
    setLoading(true)
  }

  return (
    <div className="jobs-page">
      <SEOHead
        title="Career Opportunities & Jobs | Pranav One Institute Patna"
        description="Browse current free job listings from Jobicy, Remote OK, Remotive, Arbeitnow, and Himalayas, along with opportunities added by Pranav One."
        canonical="https://pranavone.in/"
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
          <Link className="jobs-home-link" to="/course">
            Tally Course &amp; Admission
          </Link>
        </div>
      </header>

      <main className="jobs-main">
        <section className="jobs-heading" aria-labelledby="jobs-title">
          <p className="jobs-eyebrow">Career opportunities</p>
          <h1 id="jobs-title">Find your next opportunity</h1>
          <p>
            Search current openings from trusted job feeds and listings shared by Pranav One.
          </p>
        </section>

        <div className="jobs-controls">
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
            <div className="jobs-category-filter">
              <label className="sr-only" htmlFor="job-category">
                Job category
              </label>
              <select
                id="job-category"
                aria-label="Job category"
                value={category}
                onChange={(event) => updateCategory(event.target.value)}
              >
                <option value="">Category</option>
                {categories.map((jobCategory) => (
                  <option key={jobCategory} value={jobCategory}>
                    {jobCategory}
                  </option>
                ))}
              </select>
            </div>
          </form>
        </div>

        <section className="jobs-listing" aria-labelledby="jobs-list-title">
          <div className="jobs-listing-heading">
            <h2 id="jobs-list-title">
              {query.trim() ? 'Search results' : 'Job opportunities'}
            </h2>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              {loading && page === 1 ? 'Loading…' : `${total} ${total === 1 ? 'listing' : 'listings'}`}
              <a
                href={`https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(query.trim() || 'Tally Accountant')}&location=India`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Search jobs on LinkedIn"
                title="Search on LinkedIn"
                style={{ display: 'inline-flex', alignItems: 'center', color: '#0a66c2' }}
              >
                <LinkedinLogo size={20} weight="fill" aria-hidden="true" />
              </a>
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
            (() => {
              const indiaPlaceJobs = jobs.filter(isIndianPlaceJob)
              const otherJobs = jobs.filter((job) => !isIndianPlaceJob(job))
              const renderCard = (job) => (
                <article className="jobs-card" key={job.id}>
                  <div className="jobs-card-top">
                    <div className="jobs-card-heading">
                      <h3>{job.title}</h3>
                      <p className="jobs-card-company">
                        {job.companyName || job.source || 'Hiring Company'}
                      </p>
                    </div>
                  </div>

                  <p className="jobs-card-description">{formatSubtitle(job.subtitle)}</p>

                  <div className="jobs-card-meta-list">
                    {job.location ? (
                      <p className="jobs-card-meta-item">
                        <MapPin size={15} weight="fill" aria-hidden="true" />
                        <span>{job.location}</span>
                      </p>
                    ) : null}
                    <p className="jobs-card-meta-item">
                      <Money size={15} weight="duotone" aria-hidden="true" />
                      <span>{getDisplaySalary(job)}</span>
                    </p>
                  </div>

                  <div className="jobs-card-tags">
                    <span className="jobs-card-tag">
                      {/remote/i.test(job.location) ? 'Work from Home' : 'On-site / Hybrid'}
                    </span>
                    <span className="jobs-card-tag">{job.jobType || 'Full Time'}</span>
                    {job.category ? (
                      <span className="jobs-card-tag">{job.category.split(',')[0].trim()}</span>
                    ) : null}
                  </div>

                  <div className="jobs-card-footer">
                    <span className="jobs-card-dates">
                      Posted {formatDate(job.publishedAt || job.createdAt)} ·{' '}
                      <span className="jobs-card-expires">
                        Expires {formatDate(job.expiresAt)}
                      </span>
                    </span>
                    <a
                      className="jobs-apply-button"
                      href={job.applyUrl || job.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={job.directApply
                        ? `Apply for ${job.title} on the employer's website`
                        : `View ${job.title} on ${job.source}`}
                    >
                      {job.directApply
                        ? 'Apply on employer site'
                        : `View on ${job.source}`}
                      <ArrowUpRight size={17} weight="bold" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              )

              return (
                <>
                  {indiaPlaceJobs.length ? (
                    <div className="jobs-list" aria-live="polite">
                      {indiaPlaceJobs.map(renderCard)}
                    </div>
                  ) : null}
                  {indiaPlaceJobs.length && otherJobs.length ? (
                    <hr style={{ border: 0, borderTop: '1px solid var(--jobs-border)', margin: '24px 0' }} />
                  ) : null}
                  {otherJobs.length ? (
                    <div className="jobs-list" aria-live="polite">
                      {otherJobs.map(renderCard)}
                    </div>
                  ) : null}
                </>
              )
            })()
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
        <Link to="/course">Pranav One Institute</Link>
        <a href="mailto:support@gmail.com">Questions? Contact us</a>
      </footer>
    </div>
  )
}
