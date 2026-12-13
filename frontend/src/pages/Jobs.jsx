import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Briefcase,
  BookmarkSimple,
  CheckCircle,
  LinkedinLogo,
  Lock,
  MagnifyingGlass,
  MapPin,
  Money,
  X,
} from '@phosphor-icons/react'
import { Link, useLocation } from 'react-router-dom'
import SEOHead from '../components/SEOHead.jsx'
import { getAccessToken, useAuth } from '../context/AuthContext.jsx'
import { apiUrl } from '../lib/api.js'
import { JOBS_PAGE_SCHEMAS } from '../lib/seoSchemas.js'
import './Jobs.css'

const PAGE_SIZE = 25
const JOBS_SEO_TITLE = 'Pranav One Job Finder | Jobs in Patna, India & Remote'
const JOBS_SEO_DESCRIPTION =
  'Pranav One Job Finder brings current listings into one place. Search jobs in Patna, India and remote. Apply on Pranav One when an employer email is configured, or follow the listing source.'
const INDIA_PLACE_RE =
  /india|patna|delhi|mumbai|bangalore|bengaluru|hyderabad|pune|chennai|kolkata|noida|gurgaon|gurugram|ahmedabad|jaipur|lucknow|chandigarh|bhopal|indore|surat|kochi/i

async function jobsApiRequest(path, { method = 'GET', body, signal } = {}, refreshAccessToken) {
  let token = await getAccessToken()
  const send = () => fetch(apiUrl(path), {
    method,
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...(signal ? { signal } : {}),
    cache: 'no-store',
  })

  let response = await send()
  if (response.status === 401 && token && refreshAccessToken) {
    const refreshed = await refreshAccessToken()
    if (refreshed) {
      token = await getAccessToken()
      response = await send()
    }
  }

  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.message || 'Could not complete the request. Please try again.')
  }
  return data
}

function loadRazorpayScript() {
  return new Promise((resolve, reject) => {
    const resolveCheckout = () => {
      if (window.Razorpay) resolve(window.Razorpay)
      else reject(new Error('Secure payment checkout is unavailable. Please try again.'))
    }

    if (window.Razorpay) {
      resolve(window.Razorpay)
      return
    }
    const existing = document.querySelector('script[data-razorpay="1"]')
    if (existing) {
      existing.addEventListener('load', resolveCheckout, { once: true })
      existing.addEventListener(
        'error',
        () => reject(new Error('Could not load secure payment checkout.')),
        { once: true },
      )
      return
    }
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.dataset.razorpay = '1'
    script.onload = resolveCheckout
    script.onerror = () => reject(new Error('Could not load secure payment checkout.'))
    document.body.appendChild(script)
  })
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.42 38.1 46.98 31.9 46.98 24.55Z" />
      <path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.54 2.56 10.78l7.97-6.19Z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.14 1.44-4.89 2.3-8.18 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
    </svg>
  )
}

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

function JobCompanyLogo({ name, src }) {
  const [imageFailed, setImageFailed] = useState(false)
  const initials = String(name || 'Company')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()

  return (
    <div className="jobs-card-logo" aria-hidden="true">
      {src && !imageFailed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  )
}

export default function Jobs() {
  const { pathname } = useLocation()
  const isBucketPage = pathname === '/bucket'
  const {
    user,
    loading: authLoading,
    signingIn,
    isFirebaseConfigured,
    signInWithGoogle,
    signOut,
    updateProfile,
    refreshAccessToken,
  } = useAuth()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [location, setLocation] = useState('')
  const [categories, setCategories] = useState([])
  const [jobs, setJobs] = useState([])
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [savedJobIds, setSavedJobIds] = useState(() => new Set())
  const [bucketSort, setBucketSort] = useState('recently-saved')
  const [savingJobId, setSavingJobId] = useState('')
  const [savedJobsError, setSavedJobsError] = useState('')
  const [pendingSaveJob, setPendingSaveJob] = useState(null)
  const [pendingApplyJob, setPendingApplyJob] = useState(null)
  const [applicationJob, setApplicationJob] = useState(null)
  const [applicationDraft, setApplicationDraft] = useState({
    name: '',
    phone: '',
    resumeUrl: '',
    coverLetter: '',
    consent: false,
  })
  const [applicationBusy, setApplicationBusy] = useState(false)
  const [applicationError, setApplicationError] = useState('')
  const [retry, setRetry] = useState(0)
  const [loginError, setLoginError] = useState('')
  const [googleConsentOpen, setGoogleConsentOpen] = useState(false)
  const autoOpenedGoogleConsent = useRef(false)
  const profileMenuRef = useRef(null)
  const [jobsAccess, setJobsAccess] = useState(null)
  const [jobsAccessLoaded, setJobsAccessLoaded] = useState(false)
  const [jobsAccessError, setJobsAccessError] = useState('')
  const [jobsPaymentBusy, setJobsPaymentBusy] = useState(false)
  const [jobsGate, setJobsGate] = useState('')
  const [lockedJobTitle, setLockedJobTitle] = useState('')
  const [completionNotice, setCompletionNotice] = useState('')
  const [profileEditorOpen, setProfileEditorOpen] = useState(false)
  const [dismissedProfileUserId, setDismissedProfileUserId] = useState(null)
  const [profileDraft, setProfileDraft] = useState({
    userId: null,
    name: '',
    phone: '',
  })
  const [profileError, setProfileError] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)

  const userId = user?.userId || user?.uid || null
  const savedJobCount = savedJobIds.size
  const jobsAccessLoading = Boolean(userId && !jobsAccessLoaded)
  const hasActiveFilters =
    !isBucketPage && Boolean(query.trim() || category || location.trim())
  const bucketJobs = isBucketPage
    ? [...jobs].sort((left, right) => {
        if (bucketSort === 'newest-posted') {
        const leftPosted = Date.parse(left.publishedAt || left.createdAt || '')
        const rightPosted = Date.parse(right.publishedAt || right.createdAt || '')
          return (
          (Number.isNaN(rightPosted) ? 0 : rightPosted) -
          (Number.isNaN(leftPosted) ? 0 : leftPosted)
          )
        }
        if (bucketSort === 'expiring-soon') {
          const leftExpiry = Date.parse(left.expiresAt || '')
          const rightExpiry = Date.parse(right.expiresAt || '')
          return (
            (Number.isNaN(leftExpiry) ? Number.MAX_SAFE_INTEGER : leftExpiry) -
            (Number.isNaN(rightExpiry) ? Number.MAX_SAFE_INTEGER : rightExpiry)
          )
        }
        return 0
      })
    : jobs
  const profilePhoneDigits = String(user?.phone || '')
    .replace(/\D/g, '')
    .slice(-10)
  const profileName =
    profileDraft.userId === userId ? profileDraft.name : user?.name || ''
  const profilePhone =
    profileDraft.userId === userId ? profileDraft.phone : profilePhoneDigits
  const profileIncomplete = Boolean(
    user && (!user.name?.trim() || profilePhoneDigits.length !== 10),
  )
  const showProfileEditor = Boolean(
    user &&
      !authLoading &&
    !completionNotice &&
    !applicationJob &&
      (profileEditorOpen ||
        (profileIncomplete && dismissedProfileUserId !== userId)),
  )

  useEffect(() => {
    if (
      authLoading ||
      user ||
      isBucketPage ||
      !isFirebaseConfigured ||
      autoOpenedGoogleConsent.current
    ) {
      return
    }

    autoOpenedGoogleConsent.current = true
    setGoogleConsentOpen(true)
  }, [authLoading, isBucketPage, isFirebaseConfigured, user])

  useEffect(() => {
    let active = true
    if (!userId) {
      setSavedJobIds(new Set())
      setSavedJobsError('')
      return () => {
        active = false
      }
    }

    jobsApiRequest('/api/jobs/payment/status', {}, refreshAccessToken)
      .then((data) => {
        if (active) {
          setJobsAccess(data)
          setJobsAccessLoaded(true)
          setJobsAccessError('')
        }
      })
      .catch((error) => {
        if (active) {
          setJobsAccessLoaded(true)
          setJobsAccessError(error.message)
        }
      })

    return () => {
      active = false
    }
  }, [userId, refreshAccessToken])

  useEffect(() => {
    let active = true
    if (!userId || isBucketPage) {
      return () => {
        active = false
      }
    }

    setSavedJobsError('')
    jobsApiRequest('/api/jobs/saved', {}, refreshAccessToken)
      .then((data) => {
        if (active && Array.isArray(data.jobs)) {
          setSavedJobIds(new Set(data.jobs.map((job) => job.id)))
        }
      })
      .catch((requestError) => {
        if (active) {
          setSavedJobsError(requestError.message || 'Could not load saved jobs.')
        }
      })

    return () => {
      active = false
    }
  }, [isBucketPage, refreshAccessToken, userId])

  function openGoogleConsent() {
    setGoogleConsentOpen(true)
  }

  function closeGoogleConsent() {
    setGoogleConsentOpen(false)
    setPendingSaveJob(null)
    setPendingApplyJob(null)
  }

  async function handleGoogleSignIn() {
    setLoginError('')
    setProfileError('')
    try {
      const signedInUser = await signInWithGoogle()
      setGoogleConsentOpen(false)
      setJobsGate('')
      if (pendingSaveJob) {
        setSavingJobId(pendingSaveJob.id)
        try {
          await jobsApiRequest(
            '/api/jobs/saved',
            { method: 'POST', body: { jobId: pendingSaveJob.id } },
            refreshAccessToken,
          )
          setSavedJobIds((current) => new Set([...current, pendingSaveJob.id]))
          setSavedJobsError('')
        } catch (saveError) {
          setSavedJobsError(saveError.message || 'Could not save this job.')
        } finally {
          setPendingSaveJob(null)
          setSavingJobId('')
        }
      }
      if (pendingApplyJob) {
        const signedInPhone = String(signedInUser?.phone || '')
          .replace(/\D/g, '')
          .slice(-10)
        setApplicationDraft({
          name: signedInUser?.name || '',
          phone: signedInPhone,
          resumeUrl: '',
          coverLetter: '',
          consent: false,
        })
        setApplicationError('')
        setApplicationJob(pendingApplyJob)
        setPendingApplyJob(null)
      } else {
        setCompletionNotice('login')
      }
    } catch (signInError) {
      setLoginError(signInError.message || 'Could not sign in with Google.')
    }
  }

  function openApplication(job) {
    if (!userId) {
      setPendingApplyJob(job)
      setGoogleConsentOpen(true)
      return
    }

    setApplicationDraft({
      name: user?.name || '',
      phone: profilePhoneDigits,
      resumeUrl: '',
      coverLetter: '',
      consent: false,
    })
    setApplicationError('')
    setApplicationJob(job)
  }

  async function submitJobApplication(event) {
    event.preventDefault()
    if (!applicationJob) return

    setApplicationBusy(true)
    setApplicationError('')
    try {
      await jobsApiRequest(
        '/api/jobs/applications',
        {
          method: 'POST',
          body: {
            jobId: applicationJob.id,
            name: applicationDraft.name,
            phone: applicationDraft.phone,
            resumeUrl: applicationDraft.resumeUrl,
            coverLetter: applicationDraft.coverLetter,
            consent: applicationDraft.consent,
          },
        },
        refreshAccessToken,
      )
      setApplicationJob(null)
      setCompletionNotice('application')
    } catch (submitError) {
      setApplicationError(submitError.message || 'Could not submit this application.')
    } finally {
      setApplicationBusy(false)
    }
  }

  async function toggleSavedJob(job) {
    setSavedJobsError('')
    if (!userId) {
      setPendingSaveJob(job)
      setGoogleConsentOpen(true)
      return
    }

    const alreadySaved = savedJobIds.has(job.id)
    setSavingJobId(job.id)
    try {
      if (alreadySaved) {
        await jobsApiRequest(
          `/api/jobs/saved/${encodeURIComponent(job.id)}`,
          { method: 'DELETE' },
          refreshAccessToken,
        )
        setSavedJobIds((current) => {
          const next = new Set(current)
          next.delete(job.id)
          return next
        })
        if (isBucketPage) {
          setJobs((current) => current.filter((savedJob) => savedJob.id !== job.id))
          setTotal((current) => Math.max(0, current - 1))
        }
      } else {
        await jobsApiRequest(
          '/api/jobs/saved',
          { method: 'POST', body: { jobId: job.id } },
          refreshAccessToken,
        )
        setSavedJobIds((current) => new Set([...current, job.id]))
      }
    } catch (saveError) {
      setSavedJobsError(saveError.message || 'Could not update your saved jobs.')
    } finally {
      setSavingJobId('')
    }
  }

  function openLockedJob(job) {
    if (user && jobsAccess?.active) {
      setRetry((current) => current + 1)
      return
    }
    setJobsAccessError('')
    setLockedJobTitle(job.title)
    setJobsGate(user ? 'payment' : 'signin')
  }

  async function startJobsPayment() {
    setJobsPaymentBusy(true)
    setJobsAccessError('')
    try {
      const checkoutDetails = await jobsApiRequest(
        '/api/jobs/payment/create',
        { method: 'POST', body: {} },
        refreshAccessToken,
      )
      if (checkoutDetails.active) {
        setJobsAccess(checkoutDetails)
        setJobsAccessLoaded(true)
        setJobsGate('')
        setCompletionNotice('payment')
        setRetry((current) => current + 1)
        setJobsPaymentBusy(false)
        return
      }

      const Razorpay = await loadRazorpayScript()
      const checkout = new Razorpay({
        key: checkoutDetails.keyId,
        order_id: checkoutDetails.orderId,
        name: 'Pranav One',
        description: 'One-time job application access',
        prefill: {
          name: user?.name || '',
          email: user?.email || '',
          contact: user?.phone || '',
        },
        theme: { color: '#174789' },
        handler: async (paymentResponse) => {
          try {
            const result = await jobsApiRequest(
              '/api/jobs/payment/verify',
              { method: 'POST', body: paymentResponse },
              refreshAccessToken,
            )
            if (!result.active) {
              throw new Error(
                result.message || 'Payment is being confirmed. Please try again shortly.',
              )
            }
            setJobsAccess(result)
            setJobsAccessLoaded(true)
            setJobsGate('')
            setCompletionNotice('payment')
            setRetry((current) => current + 1)
          } catch (error) {
            setJobsAccessError(error.message)
          } finally {
            setJobsPaymentBusy(false)
          }
        },
        modal: {
          ondismiss: () => setJobsPaymentBusy(false),
        },
      })
      checkout.on('payment.failed', (paymentResponse) => {
        setJobsAccessError(
          paymentResponse?.error?.description || 'Payment failed. Please try again.',
        )
        setJobsPaymentBusy(false)
      })
      checkout.open()
    } catch (error) {
      setJobsAccessError(error.message)
      setJobsPaymentBusy(false)
    }
  }

  function closeProfileEditor() {
    setProfileEditorOpen(false)
    if (userId) setDismissedProfileUserId(userId)
  }

  async function handleProfileSave(event) {
    event.preventDefault()
    const name = profileName.trim()
    const phone = profilePhone.replace(/\D/g, '').slice(-10)
    if (name.length < 2) {
      setProfileError('Please enter your name.')
      return
    }
    if (phone.length !== 10) {
      setProfileError('Enter a valid 10-digit mobile number.')
      return
    }

    setProfileSaving(true)
    setProfileError('')
    try {
      await updateProfile({ name, phone })
      setProfileEditorOpen(false)
      setDismissedProfileUserId(userId)
    } catch (saveError) {
      setProfileError(saveError.message || 'Could not save your profile.')
    } finally {
      setProfileSaving(false)
    }
  }

  useEffect(() => {
    setPage(1)
    setJobs([])
    setTotal(0)
    setError('')
    setLoading(true)
  }, [isBucketPage])

  useEffect(() => {
    const controller = new AbortController()
    if (isBucketPage && !userId) {
      setJobs([])
      setTotal(0)
      setError('')
      setLoading(false)
      return () => controller.abort()
    }

    const params = new URLSearchParams({
      q: query.trim(),
      category,
      location: location.trim(),
      page: String(page),
      pageSize: String(PAGE_SIZE),
    })

    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError('')
      try {
        const data = await jobsApiRequest(
          isBucketPage ? '/api/jobs/saved' : `/api/jobs?${params}`,
          { signal: controller.signal },
          refreshAccessToken,
        )
        if (!Array.isArray(data.jobs) || !Number.isFinite(data.total)) {
          throw new Error('The jobs service returned an invalid response.')
        }

        setJobs((current) => (page === 1 ? data.jobs : [...current, ...data.jobs]))
        setTotal(data.total)
        setCategories(Array.isArray(data.categories) ? data.categories : [])
        if (isBucketPage) {
          setSavedJobIds(new Set(data.jobs.map((job) => job.id)))
        }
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
  }, [
    category,
    isBucketPage,
    location,
    page,
    query,
    retry,
    refreshAccessToken,
    userId,
  ])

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

  function updateLocation(value) {
    setLocation(value)
    setPage(1)
    setJobs([])
    setTotal(0)
    setError('')
    setLoading(true)
  }

  function clearFilters() {
    setQuery('')
    setCategory('')
    setLocation('')
    setPage(1)
    setJobs([])
    setTotal(0)
    setError('')
    setLoading(true)
  }

  return (
    <div className={`jobs-page${isBucketPage ? ' jobs-bucket-page' : ''}`}>
      <SEOHead
        title={isBucketPage
          ? 'Your Job Bucket | Pranav One Institute Patna'
          : JOBS_SEO_TITLE}
        description={isBucketPage
          ? 'Review jobs you saved to your Pranav One Bucket.'
          : JOBS_SEO_DESCRIPTION}
        canonical={isBucketPage ? 'https://pranavone.in/bucket' : 'https://pranavone.in/'}
        jsonLd={isBucketPage ? undefined : JOBS_PAGE_SCHEMAS}
        noIndex={isBucketPage}
      />

      <header className="jobs-site-header">
        <div className="jobs-header-inner">
          <Link className="jobs-brand" to="/" aria-label="Pranav One home">
            <img src="/images/pranavone-logo-green.png" alt="" />
          </Link>
          <div className="jobs-header-actions">
            <Link className="jobs-home-link" to="/course">
              Explore Course
            </Link>
            {authLoading ? (
              <span className="jobs-auth-loading">Loading profile…</span>
            ) : user ? (
              <details ref={profileMenuRef} className="jobs-profile">
                <summary aria-label={`Signed in as ${user.name || user.email}`}>
                  {user.picture ? (
                    <img src={user.picture} alt="" />
                  ) : (
                    <span className="jobs-profile-initial">
                      {(user.name || user.email || 'U').charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span className="jobs-profile-name">
                    {user.name || user.email}
                  </span>
                </summary>
                <div className="jobs-profile-popover">
                  <strong>{user.name || 'Your profile'}</strong>
                  <span>{user.email}</span>
                  {profileIncomplete ? (
                    <span className="jobs-profile-incomplete">
                      Add your name and mobile number
                    </span>
                  ) : null}
                  {jobsAccess?.active ? (
                    <span>All job applications unlocked with your one-time payment.</span>
                  ) : null}
                  {jobsAccessError ? (
                    <span className="jobs-profile-incomplete" role="alert">
                      {jobsAccessError}
                    </span>
                  ) : null}
                  <div className="jobs-profile-actions">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileDraft({
                          userId,
                          name: user.name || '',
                          phone: profilePhoneDigits,
                        })
                        setProfileError('')
                        setProfileEditorOpen(true)
                      }}
                    >
                      Edit profile
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginError('')
                        setProfileError('')
                        setProfileEditorOpen(false)
                        setDismissedProfileUserId(null)
                        setJobsAccess(null)
                        setJobsAccessLoaded(false)
                        setJobsAccessError('')
                        void signOut()
                      }}
                    >
                      Sign out
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (profileMenuRef.current) {
                          profileMenuRef.current.open = false
                        }
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </details>
            ) : isFirebaseConfigured ? (
              <div className="jobs-login-wrap">
                <button
                  className="jobs-google-signin"
                  type="button"
                  aria-expanded={googleConsentOpen}
                  aria-controls="jobs-google-consent"
                  onClick={() => {
                    setLoginError('')
                    openGoogleConsent()
                  }}
                >
                  <GoogleMark />
                  Sign in
                </button>
              </div>
            ) : null}
            <Link
              className="jobs-bucket-link"
              to="/bucket"
              aria-label={savedJobCount > 0
                ? `Open saved jobs bucket, ${savedJobCount} saved ${savedJobCount === 1 ? 'job' : 'jobs'}`
                : 'Open your saved jobs bucket'}
              title={savedJobCount > 0 ? `${savedJobCount} saved jobs` : 'Saved jobs bucket'}
            >
              <BookmarkSimple size={19} weight="regular" aria-hidden="true" />
              {userId && savedJobCount > 0 ? (
                <span className="jobs-bucket-count" aria-hidden="true">
                  {savedJobCount > 99 ? '99+' : savedJobCount}
                </span>
              ) : null}
            </Link>
            {loginError && !googleConsentOpen ? (
              <span className="jobs-login-error" role="alert">
                {loginError}
              </span>
            ) : null}
          </div>
        </div>
      </header>

      <main className="jobs-main">
        <section className="jobs-hero" aria-labelledby="jobs-title">
          <div className="jobs-hero-inner">
            <div className="jobs-hero-copy">
              <h1 id="jobs-title">Pranav One Job Finder</h1>
              <p>
                One place to discover current job openings in Patna, across India and remote.
                Search by title, category or location, compare company and posting details, then
                apply on Pranav One where an employer email is configured, or follow the listing source.
              </p>
            </div>
            <div className="jobs-hero-art" aria-hidden="true">
              <span className="jobs-hero-arm" />
              <span className="jobs-hero-hand" />
              <span className="jobs-hero-bag">✦</span>
            </div>
          </div>
        </section>

        <div className="jobs-controls">
          <form
            className="jobs-search"
            role="search"
            onSubmit={(event) => event.preventDefault()}
          >
            <div className="jobs-search-query">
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
            </div>
            <div className="jobs-location-filter">
              <label className="sr-only" htmlFor="job-location">
                Filter jobs by location
              </label>
              <MapPin size={16} weight="regular" aria-hidden="true" />
              <input
                id="job-location"
                type="search"
                placeholder="Location"
                value={location}
                onChange={(event) => updateLocation(event.target.value)}
              />
              {location ? (
                <button
                  className="jobs-search-clear"
                  type="button"
                  aria-label="Clear location"
                  onClick={() => updateLocation('')}
                >
                  <X size={15} weight="bold" aria-hidden="true" />
                </button>
              ) : null}
            </div>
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
              {isBucketPage
                ? 'Bucket'
                : hasActiveFilters
                  ? 'Search results'
                  : 'Job opportunities'}
            </h2>
            <div className="jobs-listing-actions">
              {isBucketPage && userId && jobs.length > 0 ? (
                <label className="jobs-bucket-sort">
                  <span>Sort by</span>
                  <select
                    aria-label="Sort saved jobs"
                    value={bucketSort}
                    onChange={(event) => setBucketSort(event.target.value)}
                  >
                    <option value="recently-saved">Recently saved</option>
                    <option value="newest-posted">Latest posted</option>
                    <option value="expiring-soon">Expiring soon</option>
                  </select>
                </label>
              ) : null}
              {hasActiveFilters ? (
                <button
                  className="jobs-clear-filters"
                  type="button"
                  onClick={clearFilters}
                >
                  Clear filters
                </button>
              ) : null}
              <span className="jobs-listings-count">
                {loading && page === 1
                  ? 'Loading…'
                  : `${total} ${total === 1 ? 'listing' : 'listings'}`}
                {!isBucketPage ? (
                  <a
                    href={`https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(query.trim() || 'Tally Accountant')}&location=${encodeURIComponent(location.trim() || 'India')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Search jobs on LinkedIn"
                    title="Search on LinkedIn"
                  >
                    <LinkedinLogo size={20} weight="fill" aria-hidden="true" />
                  </a>
                ) : null}
              </span>
            </div>
          </div>

          {savedJobsError ? (
            <p className="jobs-saved-error" role="alert">{savedJobsError}</p>
          ) : null}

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
              const renderCard = (job) => (
                <article className="jobs-card" key={job.id}>
                  <div className="jobs-card-top">
                    <div className="jobs-card-heading">
                      <h3>{job.title}</h3>
                      <p className="jobs-card-company">
                        {job.companyName || job.source || 'Hiring Company'}
                      </p>
                    </div>
                    <JobCompanyLogo
                      name={job.companyName || job.source}
                      src={job.companyLogo}
                    />
                  </div>

                  <div className="jobs-card-meta-list">
                    <p className="jobs-card-meta-item">
                      <Briefcase size={15} weight="fill" aria-hidden="true" />
                      <span>{job.jobType || 'Full Time'}</span>
                    </p>
                    <p className="jobs-card-meta-item">
                      <Money size={15} weight="duotone" aria-hidden="true" />
                      <span>{getDisplaySalary(job)}</span>
                    </p>
                    {job.location ? (
                      <p className="jobs-card-meta-item">
                        <MapPin size={15} weight="fill" aria-hidden="true" />
                        <span>{job.location}</span>
                      </p>
                    ) : null}
                  </div>

                  <div className="jobs-card-tags">
                    <span className="jobs-card-tag">
                      {/remote/i.test(job.location) ? 'Work from Home' : 'On-site / Hybrid'}
                    </span>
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
                    <div className="jobs-card-actions">
                      <button
                        type="button"
                        className={`jobs-save-button${savedJobIds.has(job.id) ? ' is-saved' : ''}`}
                        onClick={() => void toggleSavedJob(job)}
                        disabled={savingJobId === job.id}
                        aria-pressed={savedJobIds.has(job.id)}
                        aria-label={savedJobIds.has(job.id)
                          ? `Remove ${job.title} from your bucket`
                          : `Save ${job.title} for later`}
                      >
                        <BookmarkSimple
                          size={17}
                          weight={savedJobIds.has(job.id) ? 'fill' : 'regular'}
                          aria-hidden="true"
                        />
                        {savingJobId === job.id
                          ? 'Saving…'
                          : savedJobIds.has(job.id)
                            ? 'Saved'
                            : 'Save'}
                      </button>
                      {job.locked ? (
                        <button
                          type="button"
                          className="jobs-apply-button jobs-apply-button-locked"
                          onClick={() => openLockedJob(job)}
                          aria-label={`Unlock applications to apply for ${job.title}`}
                        >
                          <Lock size={16} weight="bold" aria-hidden="true" />
                          Unlock to apply
                        </button>
                      ) : job.platformApply ? (
                        <button
                          type="button"
                          className="jobs-apply-button"
                          onClick={() => openApplication(job)}
                          aria-label={`Apply for ${job.title} on Pranav One`}
                        >
                          Apply on Pranav One
                          <Briefcase size={17} weight="bold" aria-hidden="true" />
                        </button>
                      ) : (
                        <a
                          className="jobs-apply-button"
                          href={job.applyUrl || job.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Apply for ${job.title} through its listing source`}
                        >
                          {job.directApply ? 'Apply on employer site' : 'Apply now'}
                          <ArrowUpRight size={17} weight="bold" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              )

              if (isBucketPage) {
                return (
                  <div className="jobs-list" aria-live="polite">
                    {bucketJobs.map(renderCard)}
                  </div>
                )
              }

              const indiaPlaceJobs = jobs.filter(isIndianPlaceJob)
              const otherJobs = jobs.filter((job) => !isIndianPlaceJob(job))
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
              <h3>
                {isBucketPage
                  ? userId
                    ? 'Your bucket is empty'
                    : 'Sign in to see your bucket'
                  : query.trim()
                    ? 'No matching jobs'
                    : 'No active jobs right now'}
              </h3>
              <p>
                {isBucketPage
                  ? userId
                    ? 'Save a job to keep it here and apply later.'
                    : 'Sign in to view the jobs you have saved.'
                  : query.trim()
                    ? 'Try another job title or description.'
                    : 'Please check back later for new listings.'}
              </p>
              {isBucketPage && !userId ? (
                <button type="button" onClick={openGoogleConsent}>
                  Sign in
                </button>
              ) : isBucketPage ? (
                <Link className="jobs-empty-browse" to="/">
                  Browse jobs
                </Link>
              ) : query.trim() ? (
                <button type="button" onClick={() => updateQuery('')}>
                  Clear search
                </button>
              ) : null}
            </div>
          ) : null}

          {loading && page > 1 ? <p className="jobs-loading-more">Loading more listings…</p> : null}
          {!isBucketPage && !error && jobs.length < total ? (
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

      {isBucketPage ? (
        <Link className="jobs-bucket-back" to="/" aria-label="Go back to the jobs page">
          <ArrowLeft size={21} weight="bold" aria-hidden="true" />
        </Link>
      ) : null}

      {googleConsentOpen ? (
        <div
          className="jobs-profile-backdrop jobs-google-consent-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeGoogleConsent()
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') closeGoogleConsent()
          }}
        >
          <section
            className="jobs-google-consent jobs-google-consent-modal"
            id="jobs-google-consent"
            role="dialog"
            aria-modal="true"
            aria-labelledby="jobs-google-consent-title"
          >
            <header className="jobs-google-consent-header">
              <div>
                <GoogleMark />
                <h2 id="jobs-google-consent-title">
                  Sign in to Pranav One with Google
                </h2>
              </div>
              <button
                className="jobs-profile-close"
                type="button"
                aria-label="Close Google sign-in"
                onClick={() => {
                  closeGoogleConsent()
                  setLoginError('')
                }}
              >
                <X size={18} weight="bold" aria-hidden="true" />
              </button>
            </header>
            <div className="jobs-google-consent-content">
              {pendingSaveJob ? (
                <p className="jobs-google-consent-save-note">
                  Sign in to save “{pendingSaveJob.title}” to your Bucket.
                </p>
              ) : null}
              {pendingApplyJob ? (
                <p className="jobs-google-consent-save-note">
                  Sign in to apply for “{pendingApplyJob.title}” on Pranav One.
                </p>
              ) : null}
              <button
                className="jobs-google-consent-continue"
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={signingIn}
              >
                <GoogleMark />
                {signingIn ? 'Connecting…' : 'Continue with Google'}
              </button>
              <p>
                By clicking “Continue with Google”, you agree to Pranav One’s{' '}
                <Link to="/terms" target="_blank" rel="noreferrer">
                  Terms &amp; Conditions
                </Link>
                . If you don’t already have an account, we’ll create one using
                the email address associated with your Google account.
              </p>
              {loginError ? (
                <p className="jobs-profile-error" role="alert">
                  {loginError}
                </p>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}

      {completionNotice ? (
        <div
          className="jobs-profile-backdrop jobs-gate-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setCompletionNotice('')
          }}
        >
          <section
            className="jobs-profile-dialog jobs-gate-dialog jobs-completion-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="jobs-completion-title"
          >
            <button
              className="jobs-profile-close"
              type="button"
              aria-label="Close confirmation"
              onClick={() => setCompletionNotice('')}
            >
              <X size={20} weight="bold" aria-hidden="true" />
            </button>
            <CheckCircle
              className="jobs-completion-icon"
              size={46}
              weight="fill"
              aria-hidden="true"
            />
            <h2 id="jobs-completion-title">
              {completionNotice === 'login'
                ? 'Login completed'
                : completionNotice === 'application'
                  ? 'Application received'
                  : 'Payment completed'}
            </h2>
            <p className="jobs-profile-description">
              {completionNotice === 'login'
                ? 'You are signed in. You can now continue to your job applications.'
                : completionNotice === 'application'
                  ? 'Your application was sent to the employer email configured for this listing.'
                  : 'Your one-time payment was confirmed. You can now apply to current listings using their configured employer email or original listing link.'}
            </p>
            <button
              className="jobs-profile-save jobs-gate-action jobs-gate-primary-action"
              type="button"
              onClick={() => setCompletionNotice('')}
            >
              Continue
            </button>
          </section>
        </div>
      ) : null}

      {jobsGate ? (
        <div
          className="jobs-profile-backdrop jobs-gate-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setJobsGate('')
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setJobsGate('')
          }}
        >
          <section
            className="jobs-profile-dialog jobs-gate-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="jobs-gate-title"
          >
            <button
              className="jobs-profile-close"
              type="button"
              aria-label="Close"
              onClick={() => setJobsGate('')}
            >
              <X size={20} weight="bold" aria-hidden="true" />
            </button>
            <h2 id="jobs-gate-title">
              {jobsGate === 'signin' ? 'Account required' : 'Job application access'}
            </h2>
            <p className="jobs-profile-description">
              {jobsGate === 'signin'
                ? `Sign in with Google to continue with “${lockedJobTitle}”. The first three jobs are free.`
                : `Pay once to apply for “${lockedJobTitle}” and every other listing.`}
            </p>
            {jobsGate === 'signin' ? (
              <>
                <button
                  className="jobs-profile-save jobs-gate-action jobs-gate-primary-action"
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={signingIn}
                >
                  <GoogleMark />
                  {signingIn ? 'Connecting…' : 'Continue with Google'}
                </button>
                <p className="jobs-gate-terms">
                  By continuing, you agree to our <Link to="/terms">Terms &amp; Conditions</Link>.
                </p>
              </>
            ) : (
              <>
                <div className="jobs-gate-price">
                  <strong>₹299</strong>
                  <span>one-time payment</span>
                </div>
                <p className="jobs-gate-terms">
                  Pay once to unlock applications for all current listings. Use the Pranav One
                  form where an employer email is configured; other listings use their original
                  application link. No recurring charges.
                </p>
                <button
                  className="jobs-profile-save jobs-gate-action"
                  type="button"
                  onClick={() => void startJobsPayment()}
                  disabled={jobsPaymentBusy || jobsAccessLoading}
                >
                  {jobsAccessLoading
                    ? 'Checking payment access…'
                    : jobsPaymentBusy
                    ? 'Opening secure checkout…'
                    : 'Pay ₹299 once'}
                </button>
              </>
            )}
            {jobsAccessError ? (
              <p className="jobs-profile-error jobs-gate-error" role="alert">
                {jobsAccessError}
              </p>
            ) : null}
          </section>
        </div>
      ) : null}

      {applicationJob ? (
        <div
          className="jobs-profile-backdrop jobs-application-backdrop"
          onMouseDown={(event) => {
            if (!applicationBusy && event.target === event.currentTarget) {
              setApplicationJob(null)
            }
          }}
          onKeyDown={(event) => {
            if (!applicationBusy && event.key === 'Escape') setApplicationJob(null)
          }}
        >
          <section
            className="jobs-profile-dialog jobs-application-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="jobs-application-title"
          >
            <button
              className="jobs-profile-close"
              type="button"
              aria-label="Close application form"
              disabled={applicationBusy}
              onClick={() => setApplicationJob(null)}
            >
              <X size={20} weight="bold" aria-hidden="true" />
            </button>
            <p className="jobs-profile-eyebrow">Pranav One application</p>
            <h2 id="jobs-application-title">Apply for {applicationJob.title}</h2>
            <p className="jobs-profile-description">
              Your details will be emailed to the employer address configured for this listing.
              Pranav One temporarily stores submissions to complete delivery and prevent
              duplicates.
            </p>
            <form className="jobs-profile-form" onSubmit={submitJobApplication}>
              <label>
                <span>Full name</span>
                <input
                  autoComplete="name"
                  maxLength={120}
                  value={applicationDraft.name}
                  onChange={(event) => setApplicationDraft((current) => ({
                    ...current,
                    name: event.target.value,
                  }))}
                  required
                />
              </label>
              <label>
                <span>Google account email</span>
                <input type="email" value={user?.email || ''} readOnly />
              </label>
              <label>
                <span>Mobile number</span>
                <div className="jobs-profile-phone">
                  <span>+91</span>
                  <input
                    type="tel"
                    autoComplete="tel-national"
                    inputMode="numeric"
                    maxLength={10}
                    value={applicationDraft.phone}
                    onChange={(event) => setApplicationDraft((current) => ({
                      ...current,
                      phone: event.target.value.replace(/\D/g, '').slice(0, 10),
                    }))}
                    placeholder="10-digit mobile number"
                    required
                  />
                </div>
              </label>
              <label>
                <span>Resume or portfolio link (optional)</span>
                <input
                  type="url"
                  inputMode="url"
                  maxLength={2048}
                  value={applicationDraft.resumeUrl}
                  onChange={(event) => setApplicationDraft((current) => ({
                    ...current,
                    resumeUrl: event.target.value,
                  }))}
                  placeholder="https://"
                />
              </label>
              <label>
                <span>Cover note (optional)</span>
                <textarea
                  maxLength={2000}
                  rows={4}
                  value={applicationDraft.coverLetter}
                  onChange={(event) => setApplicationDraft((current) => ({
                    ...current,
                    coverLetter: event.target.value,
                  }))}
                />
              </label>
              <label className="jobs-application-consent">
                <input
                  type="checkbox"
                  checked={applicationDraft.consent}
                  onChange={(event) => setApplicationDraft((current) => ({
                    ...current,
                    consent: event.target.checked,
                  }))}
                  required
                />
                <span>
                  I consent to send these details to the employer for this job by email. Pranav
                  One may temporarily store them to deliver the application and prevent duplicate
                  submissions.
                </span>
              </label>
              {applicationError ? (
                <p className="jobs-profile-error" role="alert">{applicationError}</p>
              ) : null}
              <div className="jobs-application-actions">
                <button
                  className="jobs-profile-save"
                  type="submit"
                  disabled={applicationBusy}
                >
                  {applicationBusy ? 'Submitting…' : 'Submit application'}
                </button>
                <button
                  className="jobs-profile-skip"
                  type="button"
                  onClick={() => setApplicationJob(null)}
                  disabled={applicationBusy}
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}

      {showProfileEditor ? (
        <div
          className="jobs-profile-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeProfileEditor()
          }}
        >
          <section
            className="jobs-profile-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="jobs-profile-title"
          >
            <button
              className="jobs-profile-close"
              type="button"
              aria-label="Close profile form"
              onClick={closeProfileEditor}
            >
              <X size={20} weight="bold" aria-hidden="true" />
            </button>
            <p className="jobs-profile-eyebrow">Google account connected</p>
            <h2 id="jobs-profile-title">Complete your profile</h2>
            <p className="jobs-profile-description">
              Enter your name and mobile number to finish setting up your job profile.
            </p>
            <form className="jobs-profile-form" onSubmit={handleProfileSave}>
              <label>
                <span>Your name</span>
                <input
                  autoComplete="name"
                  maxLength={120}
                  value={profileName}
                  onChange={(event) =>
                    setProfileDraft({
                      userId,
                      name: event.target.value,
                      phone: profilePhone,
                    })
                  }
                  required
                />
              </label>
              <label>
                <span>Mobile number</span>
                <div className="jobs-profile-phone">
                  <span>+91</span>
                  <input
                    type="tel"
                    autoComplete="tel-national"
                    inputMode="numeric"
                    maxLength={10}
                    value={profilePhone}
                    onChange={(event) =>
                      setProfileDraft({
                        userId,
                        name: profileName,
                        phone: event.target.value.replace(/\D/g, '').slice(0, 10),
                      })
                    }
                    placeholder="10-digit mobile number"
                    required
                  />
                </div>
              </label>
              {profileError ? (
                <p className="jobs-profile-error" role="alert">
                  {profileError}
                </p>
              ) : null}
              <button
                className="jobs-profile-save"
                type="submit"
                disabled={profileSaving}
              >
                {profileSaving ? 'Saving…' : 'Save profile'}
              </button>
              <button
                className="jobs-profile-skip"
                type="button"
                onClick={closeProfileEditor}
                disabled={profileSaving}
              >
                Complete later
              </button>
            </form>
          </section>
        </div>
      ) : null}
    </div>
  )
}
