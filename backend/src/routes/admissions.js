import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import {
  attachRazorpayOrder,
  attachRazorpayOrderToRegistration,
  createAdmissionDraft,
  createRegistrationDraft,
  getAdmissionByOrderId,
  getRegistrationByOrderId,
  markAdmissionPaid,
  markRegistrationPaid,
  mapAdmission,
  mapRegistration,
} from '../db/admissionsStore.js'
import {
  createRazorpayOrder,
  createRazorpayRegistrationOrder,
  fetchRazorpayPayment,
  getAdmissionPricing,
  getRazorpayKeyId,
  isRazorpayConfigured,
  isRazorpayPaymentForOrder,
  verifyRazorpaySignature,
} from '../razorpay.js'

export const admissionsRouter = Router()

admissionsRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

const paymentRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many payment attempts. Please try again later.' },
})

admissionsRouter.get('/pricing', async (_req, res, next) => {
  try {
    const pricing = await getAdmissionPricing()
    res.json({
      ...pricing,
      razorpayReady: isRazorpayConfigured(),
    })
  } catch (error) {
    next(error)
  }
})

admissionsRouter.post('/create-order', paymentRateLimit, async (req, res, next) => {
  try {
    if (!isRazorpayConfigured()) {
      return res.status(503).json({
        message:
          'Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server.',
      })
    }

    const pricing = await getAdmissionPricing()
    const admission = await createAdmissionDraft(req.body || {}, {
      amountPaise: pricing.amountPaise,
    })
    const order = await createRazorpayOrder({
      receipt: admission.admissionNumber || admission.id,
      notes: {
        admissionId: admission.id,
        admissionNumber: admission.admissionNumber,
        courseMode: admission.courseMode,
      },
    })

    const updated = await attachRazorpayOrder(admission.id, order.id)

    return res.status(201).json({
      admission: updated,
      order: {
        id: order.id,
        amount: order.amount,
        currency: order.currency,
      },
      keyId: getRazorpayKeyId(),
      pricing,
    })
  } catch (error) {
    next(error)
  }
})

admissionsRouter.post('/verify', paymentRateLimit, async (req, res, next) => {
  try {
    const orderId = String(req.body?.razorpay_order_id || '').trim()
    const paymentId = String(req.body?.razorpay_payment_id || '').trim()
    const signature = String(req.body?.razorpay_signature || '').trim()

    if (
      !/^order_[A-Za-z0-9]+$/.test(orderId) ||
      !/^pay_[A-Za-z0-9]+$/.test(paymentId) ||
      !/^[a-fA-F0-9]{64}$/.test(signature)
    ) {
      return res.status(400).json({ message: 'Invalid Razorpay payment details.' })
    }

    const existing = await getAdmissionByOrderId(orderId)
    if (!existing) {
      return res.status(404).json({ message: 'Admission order not found.' })
    }
    const valid = verifyRazorpaySignature({ orderId, paymentId, signature })
    if (!valid) {
      return res.status(400).json({ message: 'Payment verification failed.' })
    }

    const payment = await fetchRazorpayPayment(paymentId)
    if (
      !isRazorpayPaymentForOrder(payment, {
        orderId,
        amountPaise: existing.amountPaise,
      })
    ) {
      return res.status(400).json({ message: 'Payment details do not match this order.' })
    }
    if (payment.status !== 'captured') {
      return res.status(202).json({
        ok: false,
        status: payment.status,
        message: 'Payment is not captured yet. Please try again shortly.',
      })
    }
    if (existing.status === 'paid') {
      if (existing.razorpayPaymentId !== paymentId) {
        return res.status(409).json({ message: 'This order was paid with a different payment.' })
      }
      return res.json({ ok: true, alreadyPaid: true, admission: mapAdmission(existing) })
    }

    const admission = await markAdmissionPaid({ orderId, paymentId })
    return res.json({ ok: true, admission })
  } catch (error) {
    next(error)
  }
})

// ─── Registration Routes (₹499) ───────────────────────────────────────────────

admissionsRouter.post('/create-registration-order', paymentRateLimit, async (req, res, next) => {
  try {
    if (!isRazorpayConfigured()) {
      return res.status(503).json({
        message: 'Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server.',
      })
    }

    const pricing = await getAdmissionPricing()
    const registration = await createRegistrationDraft(req.body || {}, {
      amountPaise: pricing.registrationFeePaise,
    })
    const order = await createRazorpayRegistrationOrder({
      receipt: registration.registrationNumber || registration.id,
      notes: {
        registrationId: registration.id,
        registrationNumber: registration.registrationNumber,
        courseMode: registration.courseMode,
        type: 'registration',
      },
    })

    const updated = await attachRazorpayOrderToRegistration(registration.id, order.id)

    return res.status(201).json({
      registration: updated,
      order: { id: order.id, amount: order.amount, currency: order.currency },
      keyId: getRazorpayKeyId(),
      pricing,
    })
  } catch (error) {
    next(error)
  }
})

admissionsRouter.post('/verify-registration', paymentRateLimit, async (req, res, next) => {
  try {
    const orderId = String(req.body?.razorpay_order_id || '').trim()
    const paymentId = String(req.body?.razorpay_payment_id || '').trim()
    const signature = String(req.body?.razorpay_signature || '').trim()

    if (
      !/^order_[A-Za-z0-9]+$/.test(orderId) ||
      !/^pay_[A-Za-z0-9]+$/.test(paymentId) ||
      !/^[a-fA-F0-9]{64}$/.test(signature)
    ) {
      return res.status(400).json({ message: 'Invalid Razorpay payment details.' })
    }

    const existing = await getRegistrationByOrderId(orderId)
    if (!existing) {
      return res.status(404).json({ message: 'Registration order not found.' })
    }
    const valid = verifyRazorpaySignature({ orderId, paymentId, signature })
    if (!valid) {
      return res.status(400).json({ message: 'Payment verification failed.' })
    }

    const payment = await fetchRazorpayPayment(paymentId)
    if (
      !isRazorpayPaymentForOrder(payment, {
        orderId,
        amountPaise: existing.amountPaise,
      })
    ) {
      return res.status(400).json({ message: 'Payment details do not match this order.' })
    }
    if (payment.status !== 'captured') {
      return res.status(202).json({
        ok: false,
        status: payment.status,
        message: 'Payment is not captured yet. Please try again shortly.',
      })
    }
    if (existing.status === 'paid') {
      if (existing.razorpayPaymentId !== paymentId) {
        return res.status(409).json({ message: 'This order was paid with a different payment.' })
      }
      return res.json({ ok: true, alreadyPaid: true, registration: mapRegistration(existing) })
    }

    const registration = await markRegistrationPaid({ orderId, paymentId })
    return res.json({ ok: true, registration })
  } catch (error) {
    next(error)
  }
})
