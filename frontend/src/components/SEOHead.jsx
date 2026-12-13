import { useEffect } from 'react'

const SITE_URL = 'https://pranavone.in'
const DEFAULT_IMAGE = `${SITE_URL}/images/pranavone-logo-green.png`
const SITE_NAME = 'Pranav One Institute'

/**
 * SEOHead — sets page-level <title>, <meta>, <link rel="canonical"> and
 * per-page JSON-LD dynamically. No external library required.
 *
 * Props:
 *   title        {string}  Full <title> text
 *   description  {string}  <meta name="description">
 *   canonical    {string}  Canonical URL (full https://...)
 *   image        {string}  OG image URL (optional, defaults to logo)
 *   type         {string}  OG type (default: "website")
 *   jsonLd       {object|object[]} Optional extra JSON-LD to inject
 *   noIndex      {boolean} If true, adds noindex
 */
export default function SEOHead({
  title,
  description,
  canonical,
  image = DEFAULT_IMAGE,
  type = 'website',
  jsonLd,
  noIndex = false,
}) {
  useEffect(() => {
    // Title
    if (title) document.title = title

    const setMeta = (selector, attr, value) => {
      let el = document.querySelector(selector)
      if (!el) {
        el = document.createElement('meta')
        const [attrName, attrValue] = selector
          .replace('meta[', '')
          .replace(']', '')
          .split('="')
        el.setAttribute(attrName, attrValue.replace('"', ''))
        document.head.appendChild(el)
      }
      el.setAttribute(attr, value)
    }

    if (description) {
      setMeta('meta[name="description"]', 'content', description)
      setMeta('meta[property="og:description"]', 'content', description)
      setMeta('meta[name="twitter:description"]', 'content', description)
    }

    if (title) {
      setMeta('meta[property="og:title"]', 'content', title)
      setMeta('meta[name="twitter:title"]', 'content', title)
      setMeta('meta[property="og:image:alt"]', 'content', title)
    }

    if (image) {
      setMeta('meta[property="og:image"]', 'content', image)
      setMeta('meta[name="twitter:image"]', 'content', image)
    }

    setMeta('meta[property="og:site_name"]', 'content', SITE_NAME)
    setMeta('meta[property="og:locale"]', 'content', 'en_IN')
    setMeta('meta[name="twitter:card"]', 'content', 'summary_large_image')

    if (canonical) {
      setMeta('meta[property="og:url"]', 'content', canonical)
      let link = document.querySelector('link[rel="canonical"]')
      if (!link) {
        link = document.createElement('link')
        link.setAttribute('rel', 'canonical')
        document.head.appendChild(link)
      }
      link.setAttribute('href', canonical)
    }

    if (type) {
      setMeta('meta[property="og:type"]', 'content', type)
    }

    if (noIndex) {
      setMeta('meta[name="robots"]', 'content', 'noindex, nofollow')
    } else {
      setMeta(
        'meta[name="robots"]',
        'content',
        'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1',
      )
    }

    // Per-page JSON-LD
    if (jsonLd) {
      const schemas = Array.isArray(jsonLd) ? jsonLd : [jsonLd]
      schemas.forEach((schema, i) => {
        const id = `seo-jsonld-page-${i}`
        let el = document.getElementById(id)
        if (!el) {
          el = document.createElement('script')
          el.type = 'application/ld+json'
          el.id = id
          document.head.appendChild(el)
        }
        el.textContent = JSON.stringify(schema)
      })
    }

    return () => {
      // Cleanup per-page JSON-LD on unmount
      if (jsonLd) {
        const schemas = Array.isArray(jsonLd) ? jsonLd : [jsonLd]
        schemas.forEach((_, i) => {
          const el = document.getElementById(`seo-jsonld-page-${i}`)
          if (el) el.remove()
        })
      }
    }
  }, [title, description, canonical, image, type, jsonLd, noIndex])

  return null
}
