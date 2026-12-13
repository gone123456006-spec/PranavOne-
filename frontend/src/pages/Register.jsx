import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FilePdf, DownloadSimple } from '@phosphor-icons/react'
import { apiUrl } from '../lib/api.js'
import IndianFlag from '../components/IndianFlag.jsx'
import AdmissionCongratulations from '../components/AdmissionReceipt.jsx'
import SEOHead from '../components/SEOHead.jsx'
import '../App.css'
import './GetAdmission.css'
import './Register.css'

const COURSE_MODES = [
  { id: 'online', label: 'Online' },
]

const REGISTRATION_FEE_RUPEES = 499
const PAYMENT_OPTIONS = [
  { id: 'registration', label: 'Registration' },
  { id: 'direct', label: 'Direct admission' },
]

function FieldIcon({ filled, children }) {
  if (filled) {
    return (
      <span className="pill-check" aria-hidden="true">
        <svg viewBox="0 0 24 24" focusable="false">
          <path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z" />
        </svg>
      </span>
    )
  }
  return (
    <span className="pill-icon" aria-hidden="true">
      {children}
    </span>
  )
}

function loadRazorpayScript() {
  return new Promise((resolve, reject) => {
    if (window.Razorpay) {
      resolve(window.Razorpay)
      return
    }
    const existing = document.querySelector('script[data-razorpay="1"]')
    if (existing) {
      existing.addEventListener('load', () => resolve(window.Razorpay), { once: true })
      existing.addEventListener('error', () => reject(new Error('Failed to load Razorpay.')), {
        once: true,
      })
      return
    }
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.dataset.razorpay = '1'
    script.onload = () => resolve(window.Razorpay)
    script.onerror = () => reject(new Error('Failed to load Razorpay.'))
    document.body.appendChild(script)
  })
}

export default function Register() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [courseMode, setCourseMode] = useState('online')
  const [paymentOption, setPaymentOption] = useState('registration')
  const [consent, setConsent] = useState(false)
  const [status, setStatus] = useState('idle')
  const [message, setMessage] = useState('')
  const [registered, setRegistered] = useState(null)
  const [pricing, setPricing] = useState({
    amountRupees: 1500,
    amountLabel: '₹1,500',
    originalAmountRupees: 12000,
    originalAmountLabel: '₹12,000',
    registrationFeeRupees: REGISTRATION_FEE_RUPEES,
    registrationFeeLabel: `₹${REGISTRATION_FEE_RUPEES}`,
  })

  useEffect(() => {
    let active = true
    fetch(apiUrl('/api/admissions/pricing'))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          setPricing((prev) => ({
            ...prev,
            amountRupees: data.amountRupees ?? prev.amountRupees,
            amountLabel: data.amountLabel || prev.amountLabel,
            originalAmountRupees: data.originalAmountRupees ?? prev.originalAmountRupees,
            originalAmountLabel: data.originalAmountLabel || prev.originalAmountLabel,
            registrationFeeRupees: data.registrationFeeRupees ?? prev.registrationFeeRupees,
            registrationFeeLabel: data.registrationFeeLabel || prev.registrationFeeLabel,
          }))
        }
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  const remainingRupees = Math.max(0, Number(pricing.amountRupees) - Number(pricing.registrationFeeRupees))
  const remainingLabel = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(remainingRupees)

  function handleClose() {
    const idx = window.history.state?.idx
    if (typeof idx === 'number' && idx > 0) {
      navigate(-1)
      return
    }
    navigate('/')
  }

  useEffect(() => {
    function onKey(event) {
      if (event.key === 'Escape' && status !== 'loading') handleClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [status])

  async function handleRegister(event) {
    event.preventDefault()
    setMessage('')

    if (!name.trim() || name.trim().length < 2) {
      setStatus('error')
      setMessage('Please enter your full name.')
      return
    }
    if (phone.length !== 10) {
      setStatus('error')
      setMessage('Please enter a valid 10-digit mobile number.')
      return
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setStatus('error')
      setMessage('Please enter a valid email address.')
      return
    }
    if (!courseMode) {
      setStatus('error')
      setMessage('Please select Online or Offline course mode.')
      return
    }
    if (!consent) {
      setStatus('error')
      setMessage('Please agree to the Terms & Conditions to proceed.')
      return
    }

    setStatus('loading')
    try {
      const isRegistration = paymentOption === 'registration'
      const orderRes = await fetch(
        apiUrl(isRegistration
          ? '/api/admissions/create-registration-order'
          : '/api/admissions/create-order'),
        {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone,
          email: email.trim(),
          courseMode,
        }),
        },
      )
      const orderData = await orderRes.json().catch(() => ({}))
      if (!orderRes.ok) {
        throw new Error(orderData.message || 'Could not initiate registration.')
      }

      const Razorpay = await loadRazorpayScript()
      if (!Razorpay) throw new Error('Razorpay failed to load.')

      await new Promise((resolve, reject) => {
        const checkout = new Razorpay({
          key: orderData.keyId,
          amount: orderData.order.amount,
          currency: orderData.order.currency || 'INR',
          name: 'Pranav One',
          description: isRegistration
            ? 'Registration · Online Course'
            : 'Tally + Computer Course Admission',
          order_id: orderData.order.id,
          prefill: {
            name: name.trim(),
            email: email.trim(),
            contact: phone,
          },
          notes: {
            registrationId: orderData.registration?.id,
            admissionId: orderData.admission?.id,
            courseMode,
          },
          theme: { color: '#1f7a4d' },
          handler: async (response) => {
            try {
              const verifyRes = await fetch(
                apiUrl(isRegistration
                  ? '/api/admissions/verify-registration'
                  : '/api/admissions/verify'),
                {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify(response),
                },
              )
              const verifyData = await verifyRes.json().catch(() => ({}))
              if (!verifyRes.ok || verifyData.ok !== true) {
                throw new Error(verifyData.message || 'Registration verification failed.')
              }
              const payment = isRegistration ? verifyData.registration : verifyData.admission
              setRegistered(isRegistration
                ? {
                    ...payment,
                    admissionNumber: payment.registrationNumber || payment.admissionNumber,
                    amountLabel: `${payment.amountLabel} (Registration)`,
                  }
                : payment)
              setStatus('success')
              setMessage(isRegistration
                ? 'Registration confirmed. Your seat is reserved.'
                : 'Payment successful. Your admission is confirmed.')
              resolve()
            } catch (err) {
              setStatus('error')
              setMessage(err.message || 'Registration verification failed.')
              reject(err)
            }
          },
          modal: {
            ondismiss: () => {
              setStatus('idle')
              setMessage('Payment cancelled. You can complete your registration whenever you are ready.')
              resolve()
            },
          },
        })
        checkout.on('payment.failed', (response) => {
          setStatus('error')
          setMessage(response?.error?.description || 'Payment failed. Please try again.')
          reject(new Error(response?.error?.description || 'Payment failed'))
        })
        checkout.open()
      })
    } catch (error) {
      setStatus('error')
      setMessage(error.message || 'Something went wrong. Please try again.')
    }
  }

  return (
    <div className="popup-overlay join-form-overlay get-admission-page" role="presentation">
      <SEOHead
        title="Course Registration — ₹499 or Direct Admission ₹1,500 | Pranav One Institute Patna"
        description="Reserve your seat for ₹499 or choose direct admission for ₹1,500 to the TallyPrime &amp; Computer Course at Pranav One Institute Patna."
        canonical="https://pranavone.in/register"
      />
      <div
        className="join-form-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="register-form-title"
      >
        <button
          type="button"
          className="join-form-close"
          aria-label="Close form"
          onClick={handleClose}
        >
          ×
        </button>

        <div className="join-card">
          {status === 'success' && registered ? null : (
            <>
              <h2 id="register-form-title">Course Registration</h2>
              <p className="join-sub">
                {paymentOption === 'registration'
                  ? `Reserve your seat with a ${pricing.registrationFeeLabel} registration fee, credited toward your ${pricing.amountLabel} course tuition at admission.`
                  : `Pay ${pricing.amountLabel} for direct admission to the course.`}
              </p>

              <form className="join-form" onSubmit={handleRegister} noValidate autoComplete="on">
                <label className="pill-field">
                  <span className="sr-only">Full name</span>
                  <input
                    type="text"
                    name="name"
                    autoComplete="name"
                    placeholder="Full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                  <FieldIcon filled={name.trim().length > 0}>
                    <svg viewBox="0 0 24 24" focusable="false">
                      <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                    </svg>
                  </FieldIcon>
                </label>

                <label className="pill-field pill-phone">
                  <span className="phone-label">Mobile</span>
                  <span className="phone-prefix" aria-hidden="true">
                    <IndianFlag width={22} height={15} />
                    +91
                  </span>
                  <input
                    type="tel"
                    name="phone"
                    autoComplete="tel"
                    inputMode="numeric"
                    pattern="[0-9]{10}"
                    maxLength={10}
                    placeholder="10-digit mobile number"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    required
                  />
                  <FieldIcon filled={phone.trim().length > 0}>
                    <svg viewBox="0 0 24 24" focusable="false">
                      <path d="M6.62 10.79a15.15 15.15 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 011 1V20a1 1 0 01-1 1C10.4 21 3 13.6 3 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.57a1 1 0 01-.25 1.02l-2.2 2.2z" />
                    </svg>
                  </FieldIcon>
                </label>

                <label className="pill-field">
                  <span className="sr-only">Email address</span>
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    placeholder="Email address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                  <FieldIcon filled={email.trim().length > 0}>
                    <svg viewBox="0 0 24 24" focusable="false">
                      <path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z" />
                    </svg>
                  </FieldIcon>
                </label>

                <fieldset className="admission-mode admission-mode--join">
                  <legend>Learning mode</legend>
                  <div className="admission-mode-options">
                    {COURSE_MODES.map((mode) => (
                      <label
                        key={mode.id}
                        className={`admission-mode-option ${courseMode === mode.id ? 'is-selected' : ''}`}
                      >
                        <input
                          type="radio"
                          name="courseMode"
                          value={mode.id}
                          checked={courseMode === mode.id}
                          onChange={() => setCourseMode(mode.id)}
                        />
                        {mode.label}
                      </label>
                    ))}
                  </div>
                </fieldset>

                <section className="admission-course-card" aria-label="Course details and curriculum">
                  <h3>Course details &amp; curriculum</h3>
                  <p>
                    Build job-ready accounting and computer skills with a structured curriculum covering TallyPrime, GST workflows, and essential office tools with placement assistance.
                  </p>
                  <ul>
                    <li>
                      <strong>Duration:</strong> 3 months
                    </li>
                    <li>
                      <strong>Career assistance:</strong> 100% job placement support
                    </li>
                    <li className="admission-fee-row">
                      <strong>Course tuition:</strong>
                      <span className="admission-fee-original">{pricing.originalAmountLabel}</span>
                      <span className="admission-fee-offer">{pricing.amountLabel}</span>
                    </li>
                    <li className="admission-fee-row">
                      <strong>{paymentOption === 'registration' ? 'Registration fee:' : 'Direct admission:'}</strong>
                      <span className="admission-fee-offer">
                        {paymentOption === 'registration' ? pricing.registrationFeeLabel : pricing.amountLabel}
                      </span>
                      <span className="reg-fee-credit">(Payable now)</span>
                    </li>
                    {paymentOption === 'registration' ? (
                      <li className="admission-fee-row">
                        <strong>Remaining at admission:</strong>
                        <span className="admission-fee-offer">{remainingLabel}</span>
                        <span className="reg-fee-credit">({pricing.amountLabel} − {pricing.registrationFeeLabel})</span>
                      </li>
                    ) : null}
                  </ul>

                  <a
                    href="/course-brochure.html"
                    target="_blank"
                    rel="noreferrer"
                    className="reg-brochure-link"
                  >
                    <FilePdf size={18} weight="fill" className="reg-brochure-icon" aria-hidden="true" />
                    <span className="reg-brochure-text">
                      <strong>Course Brochure (PDF)</strong>
                      <small>View or download syllabus &amp; details</small>
                    </span>
                    <DownloadSimple size={15} weight="bold" className="reg-brochure-arrow" aria-hidden="true" />
                  </a>
                </section>

                {status === 'error' && message ? (
                  <p className="form-error" role="alert">
                    {message}
                  </p>
                ) : null}
                {status === 'idle' && message ? (
                  <p className="join-sub" role="status" style={{ marginBottom: 0 }}>
                    {message}
                  </p>
                ) : null}

                <fieldset className="admission-mode admission-mode--join admission-mode--payment">
                  <legend>Choose payment option</legend>
                  <div className="admission-mode-options">
                    {PAYMENT_OPTIONS.map((option) => (
                      <label
                        key={option.id}
                        className={`admission-mode-option ${paymentOption === option.id ? 'is-selected' : ''}`}
                      >
                        <input
                          type="radio"
                          name="paymentOption"
                          value={option.id}
                          checked={paymentOption === option.id}
                          onChange={() => setPaymentOption(option.id)}
                        />
                        <span className="payment-option-name">{option.label}</span>
                        <span className="payment-option-price">
                          {option.id === 'registration'
                            ? pricing.registrationFeeLabel
                            : pricing.amountLabel}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <button className="btn-trial" type="submit" disabled={status === 'loading'}>
                  {status === 'loading'
                    ? 'Processing…'
                    : paymentOption === 'registration'
                      ? `Pay ${pricing.registrationFeeLabel} & Reserve Seat`
                      : `Pay ${pricing.amountLabel} & Confirm Admission`}
                </button>

                <label className="consent consent--compact">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  <span>
                    I agree to the{' '}
                    <Link className="form-terms-link" to="/terms" target="_blank" rel="noreferrer">
                      Terms &amp; Conditions
                    </Link>
                  </span>
                </label>

              </form>
            </>
          )}
        </div>

        {status === 'success' && registered ? (
          <AdmissionCongratulations
            paid={registered}
            onClose={handleClose}
          />
        ) : null}
      </div>
    </div>
  )
}
