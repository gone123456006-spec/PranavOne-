import { randomUUID } from 'node:crypto';
import { getDb } from './mongo.js';

const COLLECTION = 'jobs';
export const JOB_LIFETIME_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_TITLE_LENGTH = 120;
const MAX_SUBTITLE_LENGTH = 500;
const MIN_SUBTITLE_WORDS = 30;
const MAX_SUBTITLE_WORDS = 35;
const MAX_URL_LENGTH = 2048;
const INDIA_LOCATION_PATTERN =
  'india|patna|delhi|mumbai|bangalore|bengaluru|hyderabad|pune|chennai|kolkata|noida|gurgaon|gurugram|ahmedabad|jaipur|lucknow|chandigarh|bhopal|indore|surat|kochi';
const EXTERNAL_SOURCES = {
  jobicy: {
    hostname: 'jobicy.com',
    source: 'Jobicy',
    sourceUrl: 'https://jobicy.com/',
  },
  remoteok: {
    hostname: 'remoteok.com',
    source: 'Remote OK',
    sourceUrl: 'https://remoteok.com/',
  },
  remotive: {
    hostname: 'remotive.com',
    source: 'Remotive',
    sourceUrl: 'https://remotive.com/',
  },
  arbeitnow: {
    hostname: 'arbeitnow.com',
    source: 'Arbeitnow',
    sourceUrl: 'https://www.arbeitnow.com/',
  },
  himalayas: {
    hostname: 'himalayas.app',
    source: 'Himalayas',
    sourceUrl: 'https://himalayas.app/',
  },
};

function collection() {
  return getDb().collection(COLLECTION);
}

function httpError(statusCode, message) {
  const error = new Error(message);
  error.status = statusCode;
  error.statusCode = statusCode;
  return error;
}

function normalizeText(value, maxLength) {
  const decodeEntities = (str) =>
    str
      .replace(/&nbsp;|&#160;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&hellip;/gi, '...');

  const decoded = decodeEntities(decodeEntities(String(value ?? '')));
  return decoded
    .replace(/<[^>]*>?/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function normalizeApplicationEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : '';
}

function countWords(value) {
  return value.trim().split(/\s+/).filter(Boolean).length;
}

function normalizeHttpsUrl(value, allowedHostname) {
  if (typeof value !== 'string' || value.length > MAX_URL_LENGTH) {
    return null;
  }

  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      (allowedHostname &&
        url.hostname !== allowedHostname &&
        !url.hostname.endsWith(`.${allowedHostname}`))
    ) {
      return null;
    }

    return url;
  } catch {
    return null;
  }
}

function parseDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getExternalPublicationDate(provider, input) {
  if (provider === 'jobicy') {
    return parseDate(input.pubDate);
  }

  if (provider === 'remotive') {
    return parseDate(input.publication_date);
  }

  if (provider === 'arbeitnow') {
    const createdAt = Number(input.created_at);
    return Number.isFinite(createdAt) ? new Date(createdAt * 1000) : null;
  }

  if (provider === 'himalayas') {
    const pubDate = Number(input.pubDate);
    return Number.isFinite(pubDate) ? new Date(pubDate * 1000) : null;
  }

  if (input.epoch !== undefined && input.epoch !== null) {
    const epoch = Number(input.epoch);
    return Number.isFinite(epoch) ? new Date(epoch * 1000) : null;
  }

  return parseDate(input.date);
}

function getExternalDescription(provider, input) {
  if (provider === 'jobicy') {
    return normalizeText(input.jobExcerpt, MAX_SUBTITLE_LENGTH);
  }

  if (provider === 'himalayas') {
    const excerpt = normalizeText(input.excerpt, MAX_SUBTITLE_LENGTH);
    if (excerpt) return excerpt;
  }

  const description = normalizeText(input.description, MAX_SUBTITLE_LENGTH);
  if (description) {
    return description;
  }

  return Array.isArray(input.tags)
    ? normalizeText(input.tags.join(', '), MAX_SUBTITLE_LENGTH)
    : '';
}

function getExternalUrl(provider, input) {
  const source = EXTERNAL_SOURCES[provider];
  if (!source) {
    return null;
  }

  const rawUrl = provider === 'himalayas' ? (input.guid || input.applicationLink) : input.url;
  return normalizeHttpsUrl(rawUrl, source.hostname);
}

function formatExternalSalary(provider, input) {
  if (provider === 'remotive' && typeof input.salary === 'string' && input.salary.trim()) {
    return normalizeText(input.salary, 80);
  }
  const min = Number(
    input.minSalary ?? input.salary_min ?? input.annualSalaryMin,
  );
  const max = Number(
    input.maxSalary ?? input.salary_max ?? input.annualSalaryMax,
  );
  const currency = normalizeText(input.currency ?? input.salaryCurrency ?? 'USD', 10) || 'USD';
  const hasMin = Number.isFinite(min) && min > 0;
  const hasMax = Number.isFinite(max) && max > 0;
  if (!hasMin && !hasMax) return '';
  const fmt = (n) => n.toLocaleString('en-IN');
  const period = input.salaryPeriod ? ` / ${normalizeText(input.salaryPeriod, 20)}` : '';
  if (hasMin && hasMax && min !== max) {
    return `${currency} ${fmt(min)} - ${fmt(max)}${period}`;
  }
  return `${currency} ${fmt(hasMin ? min : max)}${period}`;
}

function getExternalJobType(provider, input) {
  const raw =
    input.employmentType ??
    input.job_type ??
    (Array.isArray(input.jobType) ? input.jobType[0] : input.jobType) ??
    (Array.isArray(input.job_types) ? input.job_types[0] : '');
  const text = normalizeText(raw, 40).replace(/[_-]+/g, ' ');
  return text || 'Full Time';
}

function getExternalCompanyLogo(input) {
  const raw = input.companyLogo ?? input.company_logo ?? input.logo;
  const url = normalizeHttpsUrl(raw);
  return url ? url.toString() : '';
}

function getExternalId(provider, input) {
  if (provider === 'arbeitnow') {
    return String(input.slug ?? '').trim();
  }
  if (provider === 'himalayas') {
    const guid = String(input.guid ?? '').trim();
    const segment = guid.split('/').filter(Boolean).pop() || '';
    return segment;
  }
  return String(input.id ?? '').trim();
}

export function createJobDocument(input, now = new Date()) {
  const rawTitle = typeof input?.title === 'string' ? input.title.trim() : '';
  const rawSubtitle = typeof input?.subtitle === 'string' ? input.subtitle.trim() : '';
  const title = normalizeText(input?.title, MAX_TITLE_LENGTH);
  const subtitle = normalizeText(input?.subtitle, MAX_SUBTITLE_LENGTH);
  const subtitleWordCount = countWords(rawSubtitle);
  const category = normalizeText(input?.category, 80);
  const url = normalizeHttpsUrl(input?.url);
  const rawApplicationEmail = String(input?.applicationEmail ?? '').trim();
  const applicationEmail = normalizeApplicationEmail(rawApplicationEmail);

  if (
    input?.category !== undefined &&
    typeof input.category !== 'string'
  ) {
    throw httpError(400, 'Job category must be a text value.');
  }

  if (title.length < 2 || rawTitle.length > MAX_TITLE_LENGTH) {
    throw httpError(400, 'Job title must be between 2 and 120 characters.');
  }

  if (subtitle.length < 2 || rawSubtitle.length > MAX_SUBTITLE_LENGTH) {
    throw httpError(400, 'Job subtitle must be between 2 and 500 characters.');
  }

  if (
    subtitleWordCount < MIN_SUBTITLE_WORDS ||
    subtitleWordCount > MAX_SUBTITLE_WORDS
  ) {
    throw httpError(400, 'Job subtitle must be between 30 and 35 words.');
  }

  if (typeof input?.category === 'string' && input.category.trim().length > 80) {
    throw httpError(400, 'Job category must be 80 characters or fewer.');
  }

  if (!url) {
    throw httpError(400, 'Job link must be a valid HTTPS URL.');
  }
  if (rawApplicationEmail && !applicationEmail) {
    throw httpError(400, 'Employer application email must be valid.');
  }

  return {
    _id: randomUUID(),
    title,
    subtitle,
    url: url.toString(),
    applyUrl: url.toString(),
    applicationEmail,
    directApply: true,
    source: url.hostname.replace(/^www\./, ''),
    sourceUrl: url.origin,
    provider: 'admin',
    companyName: '',
    location: '',
    category,
    publishedAt: now,
    createdAt: now,
    expiresAt: new Date(now.getTime() + JOB_LIFETIME_MS),
  };
}

export function createExternalJobDocument(provider, input, now = new Date()) {
  const source = EXTERNAL_SOURCES[provider];
  if (!source || !input || typeof input !== 'object') {
    return null;
  }

  const externalId = getExternalId(provider, input);
  const title = normalizeText(
    input.jobTitle ?? input.position ?? input.title,
    MAX_TITLE_LENGTH,
  );
  const subtitle = getExternalDescription(provider, input);
  const url = getExternalUrl(provider, input);
  const applyUrl =
    provider === 'remoteok'
      ? normalizeHttpsUrl(input.apply_url) || url
      : provider === 'himalayas'
        ? normalizeHttpsUrl(input.applicationLink) || url
        : url;
  const applicationEmail = normalizeApplicationEmail(
    input.applicationEmail ??
        input.application_email ??
        input.applyEmail ??
        input.apply_email,
  );
  const publishedAt = getExternalPublicationDate(provider, input);
  const companyName = normalizeText(
    input.companyName ?? input.company ?? input.company_name,
    120,
  );
  const rawLocation = normalizeText(
    input.jobGeo ??
      input.location ??
      input.candidate_required_location ??
      (Array.isArray(input.locationRestrictions) && input.locationRestrictions.length
        ? input.locationRestrictions.join(', ')
        : ''),
    120,
  );
  const isIndiaSpecific =
    /india|patna|delhi|mumbai|bangalore|bengaluru|hyderabad|pune|chennai|kolkata|noida|gurgaon|gurugram|ahmedabad|jaipur|lucknow|chandigarh|bhopal|indore|surat|kochi/i.test(
      rawLocation,
    );
  const isIndiaEligibleRemote =
    !rawLocation ||
    /apac|anywhere|worldwide|global/i.test(rawLocation);

  const location = isIndiaSpecific
    ? rawLocation
    : isIndiaEligibleRemote
      ? 'India (Remote)'
      : rawLocation;
  const category = normalizeText(
    Array.isArray(input.jobIndustry)
      ? input.jobIndustry.join(', ')
      : Array.isArray(input.categories)
        ? input.categories.map((c) => String(c).replace(/-/g, ' ')).slice(0, 4).join(', ')
        : typeof input.category === 'string' && input.category.trim()
          ? input.category
          : Array.isArray(input.tags)
            ? input.tags.join(', ')
            : '',
    160,
  );

  if (
    !/^[a-zA-Z0-9_-]{1,180}$/.test(externalId) ||
    title.length < 2 ||
    subtitle.length < 2 ||
    !url ||
    !applyUrl ||
    !publishedAt ||
    publishedAt > now ||
    publishedAt <= new Date(now.getTime() - JOB_LIFETIME_MS)
  ) {
    return null;
  }

  const expiresAt = new Date(publishedAt.getTime() + JOB_LIFETIME_MS);
  if (provider === 'jobicy' && input.expiryDate) {
    const sourceExpiry = parseDate(input.expiryDate);
    if (sourceExpiry && sourceExpiry < expiresAt) {
      expiresAt.setTime(sourceExpiry.getTime());
    }
  } else if (provider === 'himalayas' && input.expiryDate) {
    const expiryEpoch = Number(input.expiryDate);
    if (Number.isFinite(expiryEpoch)) {
      const sourceExpiry = new Date(expiryEpoch * 1000);
      if (sourceExpiry < expiresAt) {
        expiresAt.setTime(sourceExpiry.getTime());
      }
    }
  }

  if (expiresAt <= now) {
    return null;
  }

  return {
    _id: `${provider}:${externalId}`,
    title,
    subtitle,
    url: url.toString(),
    applyUrl: applyUrl.toString(),
    applicationEmail,
    directApply:
      provider === 'remoteok' &&
      applyUrl.hostname !== 'remoteok.com' &&
      !applyUrl.hostname.endsWith('.remoteok.com'),
    source: source.source,
    sourceUrl: provider === 'jobicy' ? url.toString() : source.sourceUrl,
    provider,
    externalId,
    companyName,
    companyLogo: getExternalCompanyLogo(input),
    location,
    salary: formatExternalSalary(provider, input),
    jobType: getExternalJobType(provider, input),
    category,
    publishedAt,
    createdAt: publishedAt,
    expiresAt,
    lastSeenAt: now,
  };
}

export function toJob(document) {
  return {
    id: String(document._id),
    title: document.title,
    subtitle: document.subtitle,
    url: document.url,
    applyUrl: document.applyUrl ?? document.url,
    directApply: document.directApply ?? false,
    platformApply: Boolean(document.applicationEmail),
    source: document.source,
    sourceUrl: document.sourceUrl,
    provider: document.provider ?? 'admin',
    companyName: document.companyName ?? '',
    companyLogo: document.companyLogo ?? '',
    location: document.location ?? '',
    salary: document.salary ?? '',
    jobType: document.jobType ?? '',
    category: document.category ?? '',
    publishedAt: document.publishedAt ?? document.createdAt,
    createdAt: document.createdAt,
    expiresAt: document.expiresAt,
  };
}

export async function createJob(input, now = new Date()) {
  const job = createJobDocument(input, now);
  const result = await collection().insertOne(job);
  return toJob({ ...job, _id: result.insertedId });
}

export async function syncExternalJobs(provider, inputJobs, now = new Date()) {
  if (!EXTERNAL_SOURCES[provider] || !Array.isArray(inputJobs)) {
    throw new TypeError('Invalid external job feed.');
  }

  const jobs = inputJobs
    .map((input) => createExternalJobDocument(provider, input, now))
    .filter(Boolean);
  const jobsCollection = collection();
  const jobIds = jobs.map((job) => job._id);

  const suppressedJobs = jobIds.length
    ? await jobsCollection
        .find(
          { _id: { $in: jobIds }, suppressed: true },
          { projection: { _id: 1 } },
        )
        .toArray()
    : [];
  const suppressedIds = new Set(suppressedJobs.map((job) => job._id));
  const jobsToUpsert = jobs.filter((job) => !suppressedIds.has(job._id));

  if (jobsToUpsert.length) {
    await jobsCollection.bulkWrite(
      jobsToUpsert.map(({ _id, ...job }) => ({
        updateOne: {
          filter: { _id },
          update: {
            $set: job,
            $setOnInsert: { _id },
          },
          upsert: true,
        },
      })),
      { ordered: false },
    );
  }

  await jobsCollection.deleteMany({
    provider,
    suppressed: { $ne: true },
    lastSeenAt: { $lt: now },
  });

  return {
    received: inputJobs.length,
    stored: jobsToUpsert.length,
    skipped: inputJobs.length - jobs.length,
    suppressed: suppressedIds.size,
  };
}

export async function listJobs({
  search,
  query,
  category,
  location,
  page = 1,
  limit,
  pageSize,
  now = new Date(),
}) {
  const normalizedSearch = String(search ?? query ?? '').trim().slice(0, 100);
  const normalizedCategory = String(category ?? '').trim().slice(0, 80);
  const normalizedLocation = String(location ?? '').trim().slice(0, 100);
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(
    100,
    Math.max(1, Number.parseInt(limit ?? pageSize, 10) || 10),
  );
  const filter = {
    expiresAt: { $gt: now },
    suppressed: { $ne: true },
  };

  if (normalizedSearch) {
    const escapedSearch = normalizedSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const searchRegex = new RegExp(escapedSearch, 'i');
    filter.$or = [
      { title: searchRegex },
      { subtitle: searchRegex },
      { source: searchRegex },
      { companyName: searchRegex },
      { location: searchRegex },
      { category: searchRegex },
    ];
  }
  if (normalizedLocation) {
    const locationPattern = normalizedLocation.toLowerCase() === 'india'
      ? INDIA_LOCATION_PATTERN
      : normalizedLocation.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.location = new RegExp(locationPattern, 'i');
  }
  const jobsCollection = collection();
  const escapedCategory = normalizedCategory.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const categoryFilter = normalizedCategory
    ? new RegExp(`(^|,\\s*)${escapedCategory}(?=,|$)`, 'i')
    : null
  if (categoryFilter) {
    filter.category = categoryFilter;
  }

  const total = await jobsCollection.countDocuments(filter);
  const categoryDocuments = await jobsCollection
    .find(
      {
        expiresAt: { $gt: now },
        suppressed: { $ne: true },
        category: { $type: 'string', $ne: '' },
      },
      { projection: { category: 1 } },
    )
    .toArray()
  const normalizedCategories = [
    ...new Set(
      categoryDocuments
        .flatMap((document) => String(document.category).split(','))
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ].sort((left, right) => left.localeCompare(right))

  const jobs = await jobsCollection
    .aggregate([
      { $match: filter },
      {
        $addFields: {
          isIndiaLocation: {
            $cond: [
              {
                $and: [
                  {
                    $regexMatch: {
                      input: { $ifNull: ['$location', ''] },
                      regex: INDIA_LOCATION_PATTERN,
                      options: 'i',
                    },
                  },
                  {
                    $not: [
                      {
                        $eq: [{ $ifNull: ['$location', ''] }, 'India (Remote)'],
                      },
                    ],
                  },
                ],
              },
              3,
              {
                $cond: [
                  {
                    $regexMatch: {
                      input: { $ifNull: ['$location', ''] },
                      regex: 'india \\(remote\\)|apac|anywhere|worldwide|global',
                      options: 'i',
                    },
                  },
                  2,
                  1,
                ],
              },
            ],
          },
        },
      },
      { $sort: { isIndiaLocation: -1, publishedAt: -1, createdAt: -1 } },
      { $skip: (safePage - 1) * safeLimit },
      { $limit: safeLimit },
    ])
    .toArray();

  return {
    jobs: jobs.map(toJob),
    total,
    page: safePage,
    pageSize: safeLimit,
    totalPages: Math.ceil(total / safeLimit),
    categories: normalizedCategories,
  };
}

export async function getJobById(id, now = new Date()) {
  if (!isValidJobId(id)) return null
  const document = await collection().findOne({
    _id: id,
    expiresAt: { $gt: now },
    suppressed: { $ne: true },
  })
  return document
    ? { ...toJob(document), applicationEmail: document.applicationEmail || '' }
    : null
}

export function isValidJobId(id) {
  return typeof id === 'string' &&
    (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) ||
      /^(jobicy|remoteok|remotive|arbeitnow|himalayas):[a-zA-Z0-9_-]+$/.test(id))
}

export async function deleteJob(id) {
  if (!isValidJobId(id)) {
    throw httpError(400, 'Invalid job ID.');
  }

  const jobsCollection = collection();
  const job = await jobsCollection.findOne(
    { _id: id },
    { projection: { provider: 1 } },
  );
  if (!job) {
    throw httpError(404, 'Job not found.');
  }

  if (job.provider && job.provider !== 'admin') {
    await jobsCollection.updateOne(
      { _id: id },
      { $set: { suppressed: true, updatedAt: new Date() } },
    );
    return { deleted: true };
  }

  await jobsCollection.deleteOne({ _id: id });
  return { deleted: true };
}
