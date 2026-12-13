import nodemailer from 'nodemailer'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function getSmtpConfig() {
  const host = String(process.env.SMTP_HOST || '').trim()
  const port = Number(process.env.SMTP_PORT || 587)
  const user = String(process.env.SMTP_USER || '').trim()
  const pass = String(process.env.SMTP_PASS || '')
  const from = String(process.env.SMTP_FROM || '').trim()
  const hasAuth = Boolean(user && pass)

  if (
    !host ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !EMAIL_RE.test(from) ||
    /[\r\n]/.test(from) ||
    Boolean(user) !== Boolean(pass)
  ) {
    return null
  }

  return {
    host,
    port,
    secure: process.env.SMTP_SECURE === 'true' || (process.env.SMTP_SECURE !== 'false' && port === 465),
    auth: hasAuth ? { user, pass } : undefined,
    from,
  }
}

export function isJobApplicationEmailConfigured() {
  return Boolean(getSmtpConfig())
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character])
}

export async function sendJobApplicationEmail({ to, application }) {
  const config = getSmtpConfig()
  if (!config) {
    const error = new Error('Online application email is not configured.')
    error.status = 503
    throw error
  }

  const jobTitle = String(application.jobTitle || 'Job application')
  const name = String(application.name || '')
  const email = String(application.email || '')
  const phone = String(application.phone || '')
  const companyName = String(application.companyName || '')
  const location = String(application.location || '')
  const sourceUrl = String(application.sourceUrl || '')
  const resumeUrl = String(application.resumeUrl || '')
  const coverLetter = String(application.coverLetter || '')
  const text = [
    `Application for: ${jobTitle}`,
    companyName ? `Company: ${companyName}` : '',
    location ? `Location: ${location}` : '',
    sourceUrl ? `Listing: ${sourceUrl}` : '',
    `Applicant: ${name}`,
    `Email: ${email}`,
    `Phone: ${phone}`,
    resumeUrl ? `Resume or portfolio: ${resumeUrl}` : '',
    coverLetter ? `Cover note:\n${coverLetter}` : '',
  ].filter(Boolean).join('\n')
  const html = [
    `<h2>Application for ${escapeHtml(jobTitle)}</h2>`,
    companyName ? `<p><strong>Company:</strong> ${escapeHtml(companyName)}</p>` : '',
    location ? `<p><strong>Location:</strong> ${escapeHtml(location)}</p>` : '',
    sourceUrl
      ? `<p><strong>Listing:</strong> <a href="${escapeHtml(sourceUrl)}">${escapeHtml(sourceUrl)}</a></p>`
      : '',
    `<p><strong>Applicant:</strong> ${escapeHtml(name)}</p>`,
    `<p><strong>Email:</strong> ${escapeHtml(email)}</p>`,
    `<p><strong>Phone:</strong> ${escapeHtml(phone)}</p>`,
    resumeUrl
      ? `<p><strong>Resume or portfolio:</strong> <a href="${escapeHtml(resumeUrl)}">${escapeHtml(resumeUrl)}</a></p>`
      : '',
    coverLetter
      ? `<p><strong>Cover note:</strong></p><p>${escapeHtml(coverLetter).replace(/\n/g, '<br>')}</p>`
      : '',
  ].filter(Boolean).join('')

  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.auth,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    })
    await transporter.sendMail({
      from: config.from,
      to,
      replyTo: email,
      subject: `Application for ${jobTitle}`.slice(0, 180),
      text,
      html,
      messageId: `<${application.id}@pranavone.in>`,
    })
  } catch {
    const error = new Error('Could not send your application to the employer. Please try again.')
    error.status = 502
    throw error
  }
}
