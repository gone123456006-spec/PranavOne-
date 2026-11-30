import { Router } from 'express'
import {
  attachRazorpayOrder,
  attachRazorpayOrderToRegistration,
  createAdmissionDraft,
  createRegistrationDraft,
  getAdmissionById,
  getAdmissionByOrderId,
  getRegistrationById,
  getRegistrationByOrderId,
  markAdmissionFailed,
  markAdmissionPaid,
  markRegistrationFailed,
  markRegistrationPaid,
} from '../db/admissionsStore.js'
import {
  createRazorpayOrder,
  createRazorpayRegistrationOrder,
  getAdmissionPricing,
  getRazorpayKeyId,
  isRazorpayConfigured,
  verifyRazorpaySignature,
} from '../razorpay.js'

export const admissionsRouter = Router()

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

admissionsRouter.post('/create-order', async (req, res, next) => {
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
        name: admission.name,
        email: admission.email,
        phone: admission.phone,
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

admissionsRouter.post('/verify', async (req, res, next) => {
  try {
    const orderId = String(req.body?.razorpay_order_id || '').trim()
    const paymentId = String(req.body?.razorpay_payment_id || '').trim()
    const signature = String(req.body?.razorpay_signature || '').trim()

    if (!orderId || !paymentId || !signature) {
      return res.status(400).json({ message: 'Missing Razorpay payment details.' })
    }

    const existing = await getAdmissionByOrderId(orderId)
    if (!existing) {
      return res.status(404).json({ message: 'Admission order not found.' })
    }
    if (existing.status === 'paid') {
      return res.json({
        ok: true,
        alreadyPaid: true,
        admission: await getAdmissionById(existing._id),
      })
    }

    const valid = verifyRazorpaySignature({ orderId, paymentId, signature })
    if (!valid) {
      await markAdmissionFailed(orderId)
      return res.status(400).json({ message: 'Payment verification failed.' })
    }

    const admission = await markAdmissionPaid({ orderId, paymentId, signature })
    return res.json({ ok: true, admission })
  } catch (error) {
    next(error)
  }
})

// ─── Registration Routes (₹499) ───────────────────────────────────────────────

admissionsRouter.post('/create-registration-order', async (req, res, next) => {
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
        name: registration.name,
        email: registration.email,
        phone: registration.phone,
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

admissionsRouter.post('/verify-registration', async (req, res, next) => {
  try {
    const orderId = String(req.body?.razorpay_order_id || '').trim()
    const paymentId = String(req.body?.razorpay_payment_id || '').trim()
    const signature = String(req.body?.razorpay_signature || '').trim()

    if (!orderId || !paymentId || !signature) {
      return res.status(400).json({ message: 'Missing Razorpay payment details.' })
    }

    const existing = await getRegistrationByOrderId(orderId)
    if (!existing) {
      return res.status(404).json({ message: 'Registration order not found.' })
    }
    if (existing.status === 'paid') {
      return res.json({
        ok: true,
        alreadyPaid: true,
        registration: await getRegistrationById(existing._id),
      })
    }

    const valid = verifyRazorpaySignature({ orderId, paymentId, signature })
    if (!valid) {
      await markRegistrationFailed(orderId)
      return res.status(400).json({ message: 'Payment verification failed.' })
    }

    const registration = await markRegistrationPaid({ orderId, paymentId, signature })
    return res.json({ ok: true, registration })
  } catch (error) {
    next(error)
  }
})
