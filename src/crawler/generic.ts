import crypto from 'node:crypto';
import * as cheerio from 'cheerio';
import type { CrawlResult, CrawledJob } from './types.js';
import {
  canonicalizeUrl,
  canonicalizeUrlForIdentity,
  isSpecificJobUrl,
  normalizeLocation,
  normalizeTitle,
  normalizeWhitespace,
} from '../jobs/normalize.js';

type CheerioSelection = ReturnType<($: cheerio.CheerioAPI) => ReturnType<typeof $>>;
type CheerioElement = Extract<NonNullable<CheerioSelection[0]>, { tagName: string }>;

const ROLE_NOUN =
  /\b(engineer|developer|programmer|architect|designer|manager|director|head|lead|principal|intern|trainee|apprentice|executive|officer|analyst|specialist|consultant|advisor|administrator|coordinator|representative|associate|assistant|accountant|auditor|recruiter|controller|technician|operator|supervisor|strategist|planner|writer|copywriter|editor|producer|researcher|scientist|scrum master|product owner|tester|devops|qa|sre)\b/i;

const TECH_DISCIPLINE_ALONE =
  /^(?:qa|quality assurance|devops|sre|ui\/ux|ui\/ux design|full[- ]?stack|front[- ]?end|back[- ]?end)$/i;

const JOB_URL_HINT =
  /\b(jobs?|careers?|vacanc(?:y|ies)|positions?|openings?|apply|awsm_job_openings|job-postings?)\b/i;

const JOB_DETAIL_URL_HINT =
  /(?:\/(?:jobs?|job-postings?|careers?|vacanc(?:y|ies)|positions?|openings?|awsm_job_openings)\/(?:detail\/)?[^/?#]+|[?&](?:job_?id|gh_jid|vacancy_?id|opening_?id|position_?id)=|#(?:role|job|position|opening|vacancy)-?[a-z0-9_-]+)/i;

const JOB_CONTEXT =
  /\b(vacanc(?:y|ies)|deadline|apply\s+(?:now|here|online|before|by)|full[ -]?time|part[ -]?time|remote|hybrid|on[ -]?site|employment|responsibilities|requirements|salary|qualifications|\d+\+?\s*years?\s*(?:of\s+)?experience|experience\s*:)\b/i;

const LISTING_HEADING =
  /^(open positions?|current openings?|job openings?|join the team!?|we are hiring|careers?|available positions?|current vacancies)$/i;

const NO_OPENINGS =
  /\b(no (?:current )?(?:job |career )?(?:opening|openings|vacancy|vacancies|position|positions)|currently no (?:openings|vacancies|positions)|no jobs? available|we are not hiring)\b/i;

const DISQUALIFIED_TITLE_PATTERNS = [
  /\b(we are|we're|join us|looking for|our team|about us|who we are|what we do|requirements|responsibilities|benefits|perks|founded by|meet our|our culture)\b/i,
  /(?<!\b(?:sr|jr|asst|assoc|dept|mgr|exec|rep|eng|dev|st|dr|mr|ms|prof|no|inc|ltd|co))\.\s+[A-Za-z]|[!?]\s+[A-Za-z]/i,
  /\b(privacy policy|terms of service|all rights reserved|cookie policy|contact us|learn more|read more|see details|click here|apply now|why join us|view all jobs|job details)\b/i,
  /\b(management system|point of sales?|knowledge network|developer center|product support|customer support portal|talk to sales|get in touch|book a demo|request a demo|submit new support tickets)\b/i,
];

const BOILERPLATE_CLASS_OR_ID =
  /(?:^|[\s_-])(?:navbar|nav-menu|mega-menu|megamenu|dropdown-menu|site-header|main-header|top-header|site-footer|main-footer|social-links?|breadcrumbs?|cookie-banner|cookie-consent|cookies)(?:$|[\s_-])/i;

const BOUNDARY_TAGS = new Set(['body', 'html', 'main', 'header', 'footer', 'nav', 'aside']);
const BLOCK_TAGS = new Set([
  'div',
  'p',
  'li',
  'tr',
  'td',
  'th',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'section',
  'article',
  'header',
  'footer',
  'aside',
  'br',
  'hr',
  'dt',
  'dd',
]);

const NON_JOB_PATH_SEGMENTS = new Set([
  'cdn-cgi',
  'login',
  'signin',
  'sign-in',
  'signup',
  'sign-up',
  'register',
  'logout',
  'auth',
  'oauth',
  'sso',
  'cart',
  'checkout',
  'wishlist',
  'shop',
  'store',
  'product',
  'products',
  'pricing',
  'plans',
  'offers',
  'pc-builder',
  'orders',
  'account',
  'about',
  'about-us',
  'contact',
  'contact-us',
  'support',
  'customercare',
  'help',
  'docs',
  'documentation',
  'developer',
  'developers',
  'blog',
  'news',
  'newsletter',
  'newslatter',
  'press',
  'media',
  'gallery',
  'video-gallery',
  'photo-gallery',
  'wiki',
  'faq',
  'privacy',
  'privacy-policy',
  'policy',
  'terms',
  'terms-of-service',
  'cookie',
  'cookie-policy',
  'legal',
  'investor',
  'investors',
  'investor-relation',
  'shareholding',
  'shareholding-status',
  'unclaimed-cash-dividend',
  'clients',
  'portfolio',
  'case-study',
  'case-studies',
  'training',
  'payment',
  'payment-method',
  'branding',
  'meeting',
  'demo',
  'book-demo',
  'all-brands',
  'gift-card',
  'iso-certifications',
  'notice-board',
  'corporate-brief',
]);

const SOCIAL_AND_NON_JOB_HOSTS = new Set([
  'facebook.com',
  'fb.com',
  'instagram.com',
  'twitter.com',
  'x.com',
  'youtube.com',
  'youtu.be',
  'tiktok.com',
  'pinterest.com',
  'wa.me',
  'whatsapp.com',
  't.me',
  'discord.gg',
  'discord.com',
  'medium.com',
  'github.com',
  'vimeo.com',
]);

const KNOWN_ATS_OR_JOB_HOSTS = [
  'greenhouse.io',
  'lever.co',
  'ashbyhq.com',
  'workable.com',
  'bamboohr.com',
  'smartrecruiters.com',
  'recruitee.com',
  'jazzhr.com',
  'breezy.hr',
  'jobvite.com',
  'icims.com',
  'myworkdayjobs.com',
  'taleo.net',
  'successfactors.com',
  'freshteam.com',
  'zohorecruit.com',
  'keka.com',
  'darwinbox.com',
  'bdjobs.com',
  'shomvob.com',
  'indeed.com',
  'glassdoor.com',
  'wellfound.com',
  'angel.co',
  'ycombinator.com',
  'linkedin.com',
];

const BROWSER_HEADERS = {
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
  accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
  'accept-language': 'en-US,en;q=0.9',
};

function isDisqualifiedTitle(value: string): boolean {
  return DISQUALIFIED_TITLE_PATTERNS.some((pattern) => pattern.test(value));
}

function absoluteUrl(base: string, href: string): string | null {
  if (/^(mailto:|tel:|javascript:|data:|#)/i.test(href.trim())) return null;
  try {
    const url = new URL(href, base);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    return canonicalizeUrl(url.toString());
  } catch {
    return null;
  }
}

function registrableDomain(hostname: string): string {
  const parts = hostname
    .toLowerCase()
    .replace(/^www\./, '')
    .split('.')
    .filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const secondLast = parts[parts.length - 2];
  if (parts.length >= 3 && /^(com|org|net|edu|gov|ac|co)$/.test(secondLast)) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

function isKnownJobHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return KNOWN_ATS_OR_JOB_HOSTS.some((domain) => lower === domain || lower.endsWith(`.${domain}`));
}

export function isNonJobUrl(urlStr: string, sourceUrl: string): boolean {
  try {
    const url = new URL(urlStr);
    if (!['http:', 'https:'].includes(url.protocol)) return true;

    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    const pathLower = url.pathname.toLowerCase();

    if (
      /\.(?:jpg|jpeg|png|gif|svg|webp|ico|css|js|mjs|woff2?|ttf|eot|mp4|webm|mp3|zip|rar|tar|gz)$/i.test(
        pathLower,
      )
    ) {
      return true;
    }

    const hostReg = registrableDomain(host);
    if (SOCIAL_AND_NON_JOB_HOSTS.has(host) || SOCIAL_AND_NON_JOB_HOSTS.has(hostReg)) {
      return true;
    }

    if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
      if (!/^\/jobs(?:\/|$)/i.test(pathLower)) return true;
    }

    const segments = pathLower.split('/').filter(Boolean);
    const hasHardNonJobPrefix = segments.some((seg) =>
      /^(?:cdn-cgi|login|signin|sign-in|signup|sign-up|register|logout|cart|checkout|wishlist|shop|web)$/i.test(
        seg,
      ),
    );
    if (hasHardNonJobPrefix) return true;

    const isExplicitJobSubpath =
      /^\/(?:[a-z]{2}(?:_[A-Z]{2})?\/)?(?:jobs?|job-postings?|positions?|openings?|vacancies)\/[^/]+/i.test(
        pathLower,
      );
    if (!isExplicitJobSubpath) {
      if (segments.some((seg) => NON_JOB_PATH_SEGMENTS.has(seg))) return true;
      if (
        segments.some(
          (seg) =>
            /-(?:report|policy|gallery|statements?|certifications?)$/i.test(seg) &&
            !JOB_URL_HINT.test(pathLower),
        )
      ) {
        return true;
      }
    }

    const sourceHost = new URL(sourceUrl).hostname.toLowerCase().replace(/^www\./, '');
    if (registrableDomain(sourceHost) !== hostReg && !isKnownJobHost(host)) {
      if (!JOB_DETAIL_URL_HINT.test(url.pathname + url.search)) {
        return true;
      }
    }

    return false;
  } catch {
    return true;
  }
}

function actionComparable(value: string): string {
  return normalizeWhitespace(value)
    .replace(/[→›»>]+/g, '')
    .replace(/[.:\-–—|]+$/g, '')
    .trim()
    .toLowerCase();
}

function isActionOnly(value: string): boolean {
  return /^(apply|apply now|apply here|apply online|view|view details?|see job details?|job details?|details?|read more|learn more|career|careers|jobs?|vacancies|open positions?|more details?)$/.test(
    actionComparable(value),
  );
}

function roleLike(value: string, allowTechAlone = false): boolean {
  const text = normalizeTitle(value);
  if (text.length < 3 || text.length > 90) return false;
  if (text.split(/\s+/).length > 12) return false;
  if (isActionOnly(text) || isDisqualifiedTitle(text)) return false;
  if (ROLE_NOUN.test(text)) return true;
  return allowTechAlone && TECH_DISCIPLINE_ALONE.test(text);
}

function extractSpacedText(
  $: cheerio.CheerioAPI,
  root: CheerioSelection | ReturnType<CheerioSelection['parent']>,
): string {
  const parts: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const n = node as { type?: string; data?: string; tagName?: string; children?: unknown[] };
    if (n.type === 'text') {
      const data = n.data ?? '';
      if (data) {
        const prev = parts[parts.length - 1] ?? '';
        if (prev && /[a-z0-9.)]$/.test(prev) && /^[A-Z0-9(]/.test(data)) {
          parts.push(' ');
        }
        parts.push(data);
      }
      return;
    }
    if (n.type === 'tag') {
      const tag = n.tagName?.toLowerCase() ?? '';
      if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'svg') return;
      if (tag === 'br' || tag === 'hr') {
        parts.push(' ');
        return;
      }
      const isBlock = BLOCK_TAGS.has(tag);
      if (isBlock) parts.push(' ');
      for (const child of n.children ?? []) {
        walk(child);
      }
      if (isBlock) parts.push(' ');
      else if (parts.length) {
        const last = parts[parts.length - 1];
        if (last && !/\s$/.test(last)) parts.push(' ');
      }
    }
  };
  root.each((_, el) => walk(el));
  return normalizeWhitespace(parts.join(''));
}

function isInBoilerplateChrome($: cheerio.CheerioAPI, el: CheerioElement): boolean {
  let node = $(el).parent();
  while (node.length) {
    const domEl = node.get(0);
    if (!domEl || domEl.type !== 'tag') break;
    const tag = domEl.tagName?.toLowerCase();
    if (tag === 'body' || tag === 'html') break;
    if (tag === 'nav' || tag === 'footer' || tag === 'aside' || tag === 'form') return true;

    const role = (node.attr('role') ?? '').toLowerCase();
    if (role === 'navigation' || role === 'banner' || role === 'contentinfo' || role === 'search') {
      return true;
    }

    const classAndId = `${node.attr('class') ?? ''} ${node.attr('id') ?? ''}`;
    if (BOILERPLATE_CLASS_OR_ID.test(classAndId)) return true;

    if (tag === 'header') {
      const insideJobContainer =
        node.closest(
          'article,[class*=job],[class*=career],[class*=opening],[class*=position],[class*=vacancy]',
        ).length > 0;
      if (!insideJobContainer || node.find('nav').length > 0) return true;
    }

    node = node.parent();
  }
  return false;
}

function distinctAnchorCount($: cheerio.CheerioAPI, node: cheerio.Cheerio<CheerioElement>): number {
  const urls = new Set<string>();
  node.find('a[href]').each((_, a) => {
    const href = ($(a).attr('href') ?? '').trim();
    if (href && !href.startsWith('#')) urls.add(href);
  });
  return urls.size;
}

function nearestJobContainer(
  $: cheerio.CheerioAPI,
  el: CheerioElement,
): cheerio.Cheerio<CheerioElement> | null {
  let node = $(el).parent();
  let best: cheerio.Cheerio<CheerioElement> | null = null;

  for (let i = 0; i < 4 && node.length; i += 1) {
    const domEl = node.get(0);
    if (!domEl || domEl.type !== 'tag') break;
    const tag = domEl.tagName?.toLowerCase();
    if (BOUNDARY_TAGS.has(tag)) break;
    if ((node.attr('role') ?? '').toLowerCase() === 'main') break;

    const text = extractSpacedText($, node);
    if (text.length > 1500) break;

    const headingCount = node.find('h1,h2,h3,h4,h5,h6').length;
    const linkCount = distinctAnchorCount($, node);
    if (headingCount > 3 || linkCount > 5) break;

    best = node;
    const heading = extractSpacedText(
      $,
      node.find('h1,h2,h3,h4,h5,h6,strong,.title,.job-title,.position-title').first(),
    );
    if (JOB_CONTEXT.test(text) || roleLike(heading)) return node;
    node = node.parent();
  }

  return best;
}

function precedingSiblingContext(
  $: cheerio.CheerioAPI,
  anchor: CheerioElement,
): { heading: string; contextText: string } {
  const siblings = $(anchor).parent().children().toArray();
  const idx = siblings.indexOf(anchor);
  if (idx === -1) return { heading: '', contextText: '' };

  let heading = '';
  const chunks: string[] = [];

  for (let i = idx - 1; i >= 0; i -= 1) {
    const sib = siblings[i];
    if (sib.type !== 'tag') continue;
    const tag = sib.tagName?.toLowerCase();
    if (tag === 'a' || tag === 'hr') break;
    const text = extractSpacedText($, $(sib));
    chunks.unshift(text);
    if (/^h[1-6]$/.test(tag) || $(sib).is('strong,.title,.job-title,.position-title')) {
      if (roleLike(text)) {
        heading = normalizeTitle(text);
      }
      break;
    }
  }

  for (let i = idx + 1; i < siblings.length; i += 1) {
    const sib = siblings[i];
    if (sib.type !== 'tag') continue;
    const tag = sib.tagName?.toLowerCase();
    if (/^h[1-6]$/.test(tag) || tag === 'a' || tag === 'hr') break;
    chunks.push(extractSpacedText($, $(sib)));
  }

  return { heading, contextText: normalizeWhitespace(chunks.join(' ')) };
}

function bestTitle(
  $: cheerio.CheerioAPI,
  anchor: CheerioElement,
  cardContainer: cheerio.Cheerio<CheerioElement> | null,
): string {
  const $anchor = $(anchor);

  const innerTitle = extractSpacedText(
    $,
    $anchor
      .find('h1,h2,h3,h4,h5,h6,[class*=title],[class*=role],[class*=position]')
      .filter((_, node) => roleLike(extractSpacedText($, $(node))))
      .first(),
  );
  if (innerTitle) return normalizeTitle(innerTitle);

  if ($anchor.children('div,p,span,strong,b').length > 1) {
    const childCandidate = $anchor
      .children('div,p,span,strong,b')
      .map((_, node) => extractSpacedText($, $(node)))
      .get()
      .find((t) => roleLike(t));
    if (childCandidate) return normalizeTitle(childCandidate);
  }

  const direct = extractSpacedText($, $anchor);
  if (direct && !isActionOnly(direct)) {
    return normalizeTitle(direct);
  }

  if (cardContainer) {
    const heading = extractSpacedText(
      $,
      cardContainer
        .find('h1,h2,h3,h4,h5,h6,strong,.title,.job-title,.position-title')
        .filter((_, node) => roleLike(extractSpacedText($, $(node))))
        .first(),
    );
    if (heading) return normalizeTitle(heading);
  }

  const sibling = precedingSiblingContext($, anchor);
  if (sibling.heading) return sibling.heading;

  return '';
}

function nearbyLocation(
  $: cheerio.CheerioAPI,
  cardContainer: cheerio.Cheerio<CheerioElement> | null,
): string | undefined {
  if (!cardContainer) return undefined;
  const location = extractSpacedText(
    $,
    cardContainer.find('[class*=location], [data-location], address').first(),
  );
  return location || undefined;
}

export function parseDeadlineFromText(text: string): Date | null {
  const numMatch = text.match(
    /(?:deadline|apply before|apply by|last date(?:\s+of application)?)\s*:?\s*(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})/i,
  );
  if (numMatch) {
    const raw = numMatch[1].trim();
    const timestamp = Date.parse(raw);
    if (!Number.isNaN(timestamp)) {
      const date = new Date(timestamp);
      date.setHours(23, 59, 59, 999);
      return date;
    }
  }

  const match = text.match(
    /(?:deadline|apply before|apply by|last date(?:\s+of application)?)\s*:?\s*([0-9]{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]+\s*,?\s+[0-9]{4}|[A-Za-z]+\s+[0-9]{1,2}(?:st|nd|rd|th)?\s*,?\s+[0-9]{4})/i,
  );
  if (!match) return null;

  const cleaned = match[1]
    .replace(/(\d)(st|nd|rd|th)\b/gi, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  const timestamp = Date.parse(cleaned);
  if (Number.isNaN(timestamp)) return null;

  const date = new Date(timestamp);
  date.setHours(23, 59, 59, 999);
  return date;
}

function isExpired(text: string, now = new Date()): boolean {
  const deadline = parseDeadlineFromText(text);
  return deadline ? deadline.getTime() < now.getTime() : false;
}

class JobDeduplicator {
  readonly jobs: CrawledJob[] = [];
  private readonly urlIndex = new Map<string, number>();
  private readonly titleIndex = new Map<string, number[]>();

  add(job: CrawledJob, sourceUrl: string, allowTechAlone = false): void {
    const title = normalizeTitle(job.title);
    if (!roleLike(title, allowTechAlone)) return;
    if (isNonJobUrl(job.applicationUrl, sourceUrl)) return;

    const identityUrl = canonicalizeUrlForIdentity(job.applicationUrl);
    const isSpecific = isSpecificJobUrl(job.applicationUrl, sourceUrl);
    const titleKey = title.toLowerCase();
    const normalizedLoc = normalizeLocation(job.location)?.toLowerCase();

    if (isSpecific && this.urlIndex.has(identityUrl)) {
      this.mergeInto(this.urlIndex.get(identityUrl)!, { ...job, title });
      return;
    }

    const existingForTitle = this.titleIndex.get(titleKey) ?? [];
    for (const idx of existingForTitle) {
      const existing = this.jobs[idx];
      const existingIdentityUrl = canonicalizeUrlForIdentity(existing.applicationUrl);
      const existingIsSpecific = isSpecificJobUrl(existing.applicationUrl, sourceUrl);
      const existingLoc = normalizeLocation(existing.location)?.toLowerCase();

      if (existingIdentityUrl === identityUrl) {
        this.mergeInto(idx, { ...job, title });
        return;
      }

      if (existingIsSpecific && !isSpecific) {
        this.mergeInto(idx, { ...job, title });
        return;
      }

      if (!existingIsSpecific && isSpecific) {
        this.jobs[idx] = {
          ...existing,
          applicationUrl: job.applicationUrl,
          location: existing.location ?? job.location,
          description: existing.description ?? job.description,
          deadline: existing.deadline ?? job.deadline,
        };
        this.urlIndex.set(identityUrl, idx);
        return;
      }

      if (
        !isSpecific &&
        !existingIsSpecific &&
        (!normalizedLoc || !existingLoc || normalizedLoc === existingLoc)
      ) {
        this.mergeInto(idx, { ...job, title });
        return;
      }
    }

    const idx = this.jobs.length;
    this.jobs.push({ ...job, title });
    if (isSpecific) this.urlIndex.set(identityUrl, idx);
    this.titleIndex.set(titleKey, [...existingForTitle, idx]);
  }

  private mergeInto(idx: number, incoming: CrawledJob): void {
    const existing = this.jobs[idx];
    this.jobs[idx] = {
      ...existing,
      location: existing.location ?? incoming.location,
      description:
        incoming.description &&
        (!existing.description || incoming.description.length > existing.description.length)
          ? incoming.description
          : existing.description,
      deadline: existing.deadline ?? incoming.deadline,
    };
  }
}

function extractSchemaOrgJobs(
  $: cheerio.CheerioAPI,
  companyId: string,
  sourceUrl: string,
  dedup: JobDeduplicator,
): void {
  $('script[type="application/ld+json"]').each((_, script) => {
    const rawText = $(script).text();
    if (!rawText.trim()) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return;
    }

    const items: unknown[] = [];
    if (Array.isArray(parsed)) {
      items.push(...parsed);
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj['@graph'])) items.push(...obj['@graph']);
      else items.push(obj);
    }

    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const jobPosting = item as Record<string, unknown>;
      const type = jobPosting['@type'];
      const isJobPosting =
        type === 'JobPosting' || (Array.isArray(type) && type.includes('JobPosting'));
      if (!isJobPosting) continue;

      const rawTitle =
        typeof jobPosting.title === 'string'
          ? jobPosting.title
          : typeof jobPosting.name === 'string'
            ? jobPosting.name
            : '';
      const title = normalizeTitle(rawTitle);
      if (!title || !roleLike(title, true)) continue;

      let applicationUrl = sourceUrl;
      if (typeof jobPosting.url === 'string' && jobPosting.url.trim()) {
        const resolved = absoluteUrl(sourceUrl, jobPosting.url);
        if (resolved) applicationUrl = resolved;
      }

      let location: string | undefined;
      const jobLoc = jobPosting.jobLocation;
      if (jobLoc && typeof jobLoc === 'object') {
        const locObj = jobLoc as Record<string, unknown>;
        const address = locObj.address;
        if (typeof address === 'string') {
          location = normalizeWhitespace(address);
        } else if (address && typeof address === 'object') {
          const addrObj = address as Record<string, unknown>;
          const locality =
            typeof addrObj.addressLocality === 'string' ? addrObj.addressLocality : '';
          const region = typeof addrObj.addressRegion === 'string' ? addrObj.addressRegion : '';
          const country = typeof addrObj.addressCountry === 'string' ? addrObj.addressCountry : '';
          location = [locality, region, country].filter(Boolean).join(', ') || undefined;
        }
      }

      let deadline: Date | null = null;
      if (typeof jobPosting.validThrough === 'string') {
        const timestamp = Date.parse(jobPosting.validThrough);
        if (!Number.isNaN(timestamp)) deadline = new Date(timestamp);
      }

      let description: string | undefined;
      if (typeof jobPosting.description === 'string' && jobPosting.description.trim()) {
        description = normalizeWhitespace(jobPosting.description).slice(0, 5000);
      }

      dedup.add(
        {
          companyId,
          title,
          location,
          applicationUrl,
          sourceUrl,
          deadline,
          description,
        },
        sourceUrl,
        true,
      );
    }
  });
}

function extractAnchorJobs(
  $: cheerio.CheerioAPI,
  companyId: string,
  sourceUrl: string,
  dedup: JobDeduplicator,
): void {
  $('a[href]').each((_, el) => {
    if (isInBoilerplateChrome($, el)) return;

    const href = $(el).attr('href');
    if (!href) return;

    const applicationUrl = absoluteUrl(sourceUrl, href);
    if (!applicationUrl) return;
    if (isNonJobUrl(applicationUrl, sourceUrl)) return;
    if (!isSpecificJobUrl(applicationUrl, sourceUrl)) return;

    const cardContainer = nearestJobContainer($, el);
    const title = bestTitle($, el, cardContainer);
    if (!roleLike(title)) return;

    const sibling = precedingSiblingContext($, el);
    const context = cardContainer ? extractSpacedText($, cardContainer) : sibling.contextText;

    let urlPathAndQuery = '';
    try {
      const parsed = new URL(applicationUrl);
      urlPathAndQuery = parsed.pathname + parsed.search + parsed.hash;
    } catch {
      urlPathAndQuery = applicationUrl;
    }

    const strongUrlSignal =
      JOB_DETAIL_URL_HINT.test(urlPathAndQuery) || isKnownJobHost(new URL(applicationUrl).hostname);
    const strongContextSignal =
      JOB_CONTEXT.test(context) &&
      (JOB_URL_HINT.test(urlPathAndQuery) ||
        isActionOnly(extractSpacedText($, $(el))) ||
        cardContainer !== null);

    if (!strongUrlSignal && !strongContextSignal) return;
    if (isExpired(context)) return;

    const deadline = parseDeadlineFromText(context);
    dedup.add(
      {
        companyId,
        title,
        location: nearbyLocation($, cardContainer),
        applicationUrl,
        sourceUrl,
        deadline,
      },
      sourceUrl,
    );
  });
}

function extractTableJobs(
  $: cheerio.CheerioAPI,
  companyId: string,
  sourceUrl: string,
  dedup: JobDeduplicator,
): void {
  $('tr').each((_, row) => {
    if (isInBoilerplateChrome($, row)) return;
    const cells = $(row).find('td');
    if (!cells.length) return;

    const title = normalizeTitle(extractSpacedText($, $(cells[0])));
    if (!roleLike(title, true) || title.length > 80) return;

    const rowText = extractSpacedText($, $(row));
    const hasJobContext = JOB_CONTEXT.test(rowText);
    if (isExpired(rowText)) return;

    const href = $(row).find('a[href]').first().attr('href');
    let applicationUrl = sourceUrl;
    if (href) {
      const resolved = absoluteUrl(sourceUrl, href);
      if (resolved) {
        if (isNonJobUrl(resolved, sourceUrl)) return;
        applicationUrl = resolved;
      } else if (href.startsWith('#')) {
        try {
          const anchorUrl = new URL(sourceUrl);
          anchorUrl.hash = href;
          applicationUrl = anchorUrl.toString();
        } catch {
          applicationUrl = sourceUrl;
        }
      }
    }

    if (applicationUrl === sourceUrl && !hasJobContext) return;

    const deadline = parseDeadlineFromText(rowText);
    dedup.add(
      {
        companyId,
        title,
        applicationUrl,
        sourceUrl,
        description: rowText || undefined,
        deadline,
      },
      sourceUrl,
      true,
    );
  });
}

function extractListingSectionJobs(
  $: cheerio.CheerioAPI,
  companyId: string,
  sourceUrl: string,
  dedup: JobDeduplicator,
): void {
  const roots: Array<CheerioSelection | ReturnType<CheerioSelection['parent']>> = [];

  $('h1,h2,h3,h4,h5,h6').each((_, heading) => {
    if (isInBoilerplateChrome($, heading)) return;
    const text = extractSpacedText($, $(heading));
    if (!LISTING_HEADING.test(text)) return;

    const section = $(heading).closest('section');
    roots.push(section.length ? section : $(heading).parent());
  });

  for (const root of roots) {
    root.find('h2,h3,h4,h5,h6,[class*=job-title],[class*=position-title]').each((_, el) => {
      if (isInBoilerplateChrome($, el)) return;
      const title = normalizeTitle(extractSpacedText($, $(el)));
      if (LISTING_HEADING.test(title)) return;
      if (!roleLike(title, true) || title.length > 80) return;

      const container = nearestJobContainer($, el);
      const context = container ? extractSpacedText($, container) : '';
      const hasPerItemCue = JOB_CONTEXT.test(context);

      const anchor = container
        ? container
            .find('a[href]')
            .filter((_, a) => {
              const value = $(a).attr('href') ?? '';
              return JOB_URL_HINT.test(value) || /apply/i.test(extractSpacedText($, $(a)));
            })
            .first()
        : $();

      const href = anchor.attr('href');
      let applicationUrl = sourceUrl;
      if (href) {
        const resolved = absoluteUrl(sourceUrl, href);
        if (resolved) {
          if (isNonJobUrl(resolved, sourceUrl)) return;
          applicationUrl = resolved;
        } else if (href.startsWith('#')) {
          try {
            const anchorUrl = new URL(sourceUrl);
            anchorUrl.hash = href;
            applicationUrl = anchorUrl.toString();
          } catch {
            applicationUrl = sourceUrl;
          }
        }
      } else if (container) {
        const containerId = container.attr('id') || $(el).attr('id');
        if (containerId) {
          try {
            const anchorUrl = new URL(sourceUrl);
            anchorUrl.hash = `#${containerId}`;
            applicationUrl = anchorUrl.toString();
          } catch {
            applicationUrl = sourceUrl;
          }
        }
      }

      if (applicationUrl === sourceUrl && !hasPerItemCue) return;
      if (isExpired(context)) return;

      const deadline = parseDeadlineFromText(context);
      dedup.add(
        {
          companyId,
          title,
          location: nearbyLocation($, container),
          applicationUrl,
          sourceUrl,
          deadline,
        },
        sourceUrl,
        true,
      );
    });
  }
}

interface AtsTarget {
  type: 'greenhouse' | 'lever' | 'ashby' | 'workable';
  apiUrl: string;
  boardToken: string;
  sourceUrl: string;
}

function detectAtsTarget(urlStr: string): AtsTarget | null {
  try {
    const url = new URL(urlStr);
    const host = url.hostname.toLowerCase();
    const pathname = url.pathname.replace(/\/+$/, '');
    const parts = pathname.split('/').filter(Boolean);

    if (
      host === 'boards.greenhouse.io' ||
      host === 'job-boards.greenhouse.io' ||
      host === 'boards.eu.greenhouse.io'
    ) {
      const token = url.searchParams.get('for')?.trim() || (parts[0] !== 'embed' ? parts[0] : '');
      if (token) {
        return {
          type: 'greenhouse',
          apiUrl: `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`,
          boardToken: token,
          sourceUrl: urlStr,
        };
      }
    }

    if (host === 'jobs.lever.co' && parts[0]) {
      return {
        type: 'lever',
        apiUrl: `https://api.lever.co/v0/postings/${encodeURIComponent(parts[0])}?mode=json`,
        boardToken: parts[0],
        sourceUrl: urlStr,
      };
    }

    if (host === 'jobs.ashbyhq.com' && parts[0]) {
      return {
        type: 'ashby',
        apiUrl: `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(parts[0])}`,
        boardToken: parts[0],
        sourceUrl: urlStr,
      };
    }

    if (host === 'apply.workable.com' && parts[0]) {
      return {
        type: 'workable',
        apiUrl: `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(parts[0])}`,
        boardToken: parts[0],
        sourceUrl: urlStr,
      };
    }

    return null;
  } catch {
    return null;
  }
}

function detectEmbeddedAtsTarget($: cheerio.CheerioAPI, baseUrl: string): AtsTarget | null {
  const candidates = [
    ...$('iframe[src]')
      .map((_, el) => $(el).attr('src'))
      .get(),
    ...$('script[src]')
      .map((_, el) => $(el).attr('src'))
      .get(),
    ...$('a[href]')
      .map((_, el) => $(el).attr('href'))
      .get(),
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const resolved = raw.startsWith('//') ? `https:${raw}` : new URL(raw, baseUrl).toString();
      const target = detectAtsTarget(resolved);
      if (target) return target;
    } catch {
      // Ignore invalid embed URL
    }
  }
  return null;
}

async function fetchAtsJobs(companyId: string, target: AtsTarget): Promise<CrawledJob[]> {
  const res = await fetch(target.apiUrl, {
    method: target.type === 'ashby' ? 'POST' : 'GET',
    headers: {
      accept: 'application/json, text/plain, */*',
      'user-agent': BROWSER_HEADERS['user-agent'],
      ...(target.type === 'ashby' ? { 'content-type': 'application/json' } : {}),
    },
    ...(target.type === 'ashby' ? { body: '{}' } : {}),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`ATS HTTP ${res.status}`);
  const data = (await res.json()) as Record<string, unknown>;
  const list = Array.isArray(data)
    ? data
    : Array.isArray(data?.jobs)
      ? data.jobs
      : Array.isArray(data?.results)
        ? data.results
        : [];

  const dedup = new JobDeduplicator();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const rawTitle =
      typeof item.title === 'string' ? item.title : typeof item.text === 'string' ? item.text : '';
    const title = normalizeTitle(rawTitle);
    if (!title || title.length < 3) continue;

    const rawUrl =
      (typeof item.absolute_url === 'string' && item.absolute_url) ||
      (typeof item.hostedUrl === 'string' && item.hostedUrl) ||
      (typeof item.jobUrl === 'string' && item.jobUrl) ||
      (typeof item.url === 'string' && item.url) ||
      `${target.sourceUrl}#${String(item.shortcode ?? item.id ?? '')}`;

    let applicationUrl = rawUrl;
    try {
      applicationUrl = canonicalizeUrl(rawUrl);
    } catch {
      // Keep rawUrl
    }

    let location: string | undefined;
    if (typeof item.location === 'string') location = normalizeLocation(item.location);
    else if (item.location && typeof item.location === 'object') {
      const loc = item.location as Record<string, unknown>;
      location = normalizeLocation(
        typeof loc.name === 'string'
          ? loc.name
          : [loc.city, loc.region, loc.country].filter(Boolean).join(', '),
      );
    } else if (item.categories && typeof item.categories === 'object') {
      const cat = item.categories as Record<string, unknown>;
      location = normalizeLocation(typeof cat.location === 'string' ? cat.location : undefined);
    }

    dedup.add(
      {
        companyId,
        title,
        location,
        applicationUrl,
        sourceUrl: target.sourceUrl,
      },
      target.sourceUrl,
      true,
    );
  }
  return dedup.jobs.slice(0, 150);
}

export async function crawlGeneric(companyId: string, careerUrl: string): Promise<CrawlResult> {
  const started = performance.now();
  const directAts = detectAtsTarget(careerUrl);
  if (directAts) {
    const jobs = await fetchAtsJobs(companyId, directAts);
    return {
      companyId,
      requestedUrl: careerUrl,
      finalUrl: directAts.apiUrl,
      httpStatus: 200,
      pageHash: crypto.createHash('sha256').update(JSON.stringify(jobs)).digest('hex'),
      noOpeningsSignal: jobs.length === 0,
      crawlerType: `ATS: ${directAts.type.toUpperCase()}`,
      durationMs: Math.round(performance.now() - started),
      jobs,
    };
  }

  const response = await fetch(careerUrl, {
    headers: BROWSER_HEADERS,
    redirect: 'follow',
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const html = await response.text();
  const $ = cheerio.load(html);

  const embeddedAts = detectEmbeddedAtsTarget($, response.url);
  if (embeddedAts) {
    try {
      const embeddedJobs = await fetchAtsJobs(companyId, embeddedAts);
      if (embeddedJobs.length > 0) {
        return {
          companyId,
          requestedUrl: careerUrl,
          finalUrl: embeddedAts.apiUrl,
          httpStatus: 200,
          pageHash: crypto.createHash('sha256').update(JSON.stringify(embeddedJobs)).digest('hex'),
          noOpeningsSignal: false,
          crawlerType: `ATS Embedded: ${embeddedAts.type.toUpperCase()}`,
          durationMs: Math.round(performance.now() - started),
          jobs: embeddedJobs,
        };
      }
    } catch {
      // Fall back to DOM parsing
    }
  }

  const pageText = normalizeWhitespace($('body').text()).slice(0, 100_000);
  const noOpeningsSignal = NO_OPENINGS.test(pageText);
  const dedup = new JobDeduplicator();

  if (!noOpeningsSignal) {
    extractSchemaOrgJobs($, companyId, response.url, dedup);
    extractAnchorJobs($, companyId, response.url, dedup);
    extractTableJobs($, companyId, response.url, dedup);
    extractListingSectionJobs($, companyId, response.url, dedup);
  }

  return {
    companyId,
    requestedUrl: careerUrl,
    finalUrl: response.url,
    httpStatus: response.status,
    pageHash: crypto.createHash('sha256').update(html).digest('hex'),
    noOpeningsSignal,
    crawlerType: 'Generic HTML',
    durationMs: Math.round(performance.now() - started),
    jobs: dedup.jobs.slice(0, 150),
  };
}
