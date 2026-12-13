const SITE_URL = 'https://pranavone.in'
const ORGANIZATION_ID = `${SITE_URL}/#organization`
const WEBSITE_ID = `${SITE_URL}/#website`
const LOGO_URL = `${SITE_URL}/images/pranavone-logo-green.png`

export const ORGANIZATION_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'EducationalOrganization',
  '@id': ORGANIZATION_ID,
  name: 'Pranav One Institute',
  url: SITE_URL,
  logo: LOGO_URL,
  telephone: '+919155560423',
  address: {
    '@type': 'PostalAddress',
    streetAddress: '206 Verma Center, Boring Road Chauraha',
    addressLocality: 'Patna',
    addressRegion: 'Bihar',
    postalCode: '800001',
    addressCountry: 'IN',
  },
}

export const WEBSITE_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  '@id': WEBSITE_ID,
  url: SITE_URL,
  name: 'Pranav One',
  inLanguage: 'en-IN',
  publisher: { '@id': ORGANIZATION_ID },
}

export const JOBS_PAGE_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'CollectionPage',
  '@id': `${SITE_URL}/#jobs`,
  url: SITE_URL,
  name: 'Pranav One Job Finder',
  description:
    'Pranav One Job Finder brings current listings into one place. Search jobs in Patna, India, and remote. Apply on Pranav One when an employer email is configured, or follow the listing source.',
  inLanguage: 'en-IN',
  isPartOf: { '@id': WEBSITE_ID },
  publisher: { '@id': ORGANIZATION_ID },
  about: [
    { '@type': 'Thing', name: 'Job finder in Patna, Bihar' },
    { '@type': 'Thing', name: 'Job opportunities across India and remote' },
  ],
}

export const COURSE_PAGE_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'Course',
  '@id': `${SITE_URL}/course#course`,
  name: 'TallyPrime and Computer Course',
  description:
    'Classroom (offline) and online training in TallyPrime, GST, accounting, and computer skills at Pranav One Institute in Patna, Bihar.',
  url: `${SITE_URL}/course`,
  inLanguage: 'en-IN',
  provider: { '@id': ORGANIZATION_ID },
}

export const JOBS_PAGE_SCHEMAS = [
  ORGANIZATION_SCHEMA,
  WEBSITE_SCHEMA,
  JOBS_PAGE_SCHEMA,
]

export const COURSE_PAGE_SCHEMAS = [
  ORGANIZATION_SCHEMA,
  WEBSITE_SCHEMA,
  COURSE_PAGE_SCHEMA,
]
