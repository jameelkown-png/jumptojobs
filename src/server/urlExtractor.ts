import dns from 'node:dns/promises';
import net from 'node:net';
import * as cheerio from 'cheerio';

export interface UrlExtractionResult {
  ok: boolean;
  sourceMethod: 'direct_jsonld' | 'direct_html' | 'blocked';
  normalizedUrl: string;
  extractedText?: string;
  pageTitle?: string;
  reason?: string;
}

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80:') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:169.254.') ||
      lower.startsWith('::ffff:192.168.')
    ) {
      return true;
    }
    return false;
  }

  return true;
}

export function normalizeJobUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const parsed = new URL(trimmed);
  parsed.hash = '';
  const trackingParams = [
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_term',
    'utm_content',
    'trk',
    'trkInfo',
    'refId',
    'trackingId',
    'fbclid',
    'gclid',
  ];
  for (const param of trackingParams) {
    parsed.searchParams.delete(param);
  }
  return parsed.toString().replace(/\/$/, '');
}

async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format. Please enter a valid https:// job link.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP and HTTPS job URLs are supported.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Internal or local network addresses are not permitted.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Private or reserved IP addresses are not permitted.');
    }
    return parsed;
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records.length) {
    throw new Error('Could not resolve job website domain.');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('Job URL resolved to a restricted network address.');
    }
  }

  return parsed;
}

function stripHtmlTags(text: string): string {
  return text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractJobPostingJsonLd($: cheerio.CheerioAPI): string | null {
  const scripts = $('script[type="application/ld+json"]');
  for (let i = 0; i < scripts.length; i++) {
    const raw = $(scripts[i]).html();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const candidates = Array.isArray(parsed)
        ? parsed
        : parsed['@graph'] && Array.isArray(parsed['@graph'])
          ? parsed['@graph']
          : [parsed];

      for (const item of candidates) {
        if (!item || typeof item !== 'object') continue;
        const typeVal = item['@type'];
        const isJob =
          typeVal === 'JobPosting' ||
          (Array.isArray(typeVal) && typeVal.includes('JobPosting'));
        if (!isJob) continue;

        const lines: string[] = [];
        if (item.title) lines.push(`Job Title: ${item.title}`);
        if (item.hiringOrganization?.name) {
          lines.push(`Company: ${item.hiringOrganization.name}`);
        }
        if (item.employmentType) {
          lines.push(`Employment Type: ${Array.isArray(item.employmentType) ? item.employmentType.join(', ') : item.employmentType}`);
        }
        if (item.jobLocationType) {
          lines.push(`Work Mode: ${item.jobLocationType}`);
        }
        if (item.jobLocation) {
          const locs = Array.isArray(item.jobLocation) ? item.jobLocation : [item.jobLocation];
          const locNames = locs
            .map((loc: Record<string, unknown>) => {
              const addr = (loc?.address || {}) as Record<string, string>;
              return [addr.addressLocality, addr.addressRegion, addr.addressCountry]
                .filter(Boolean)
                .join(', ');
            })
            .filter(Boolean);
          if (locNames.length) lines.push(`Location: ${locNames.join(' / ')}`);
        }
        if (item.baseSalary) {
          lines.push(`Salary Details: ${JSON.stringify(item.baseSalary)}`);
        }
        if (item.description) {
          lines.push(`\nJob Description:\n${stripHtmlTags(String(item.description))}`);
        }
        const combined = lines.join('\n').trim();
        if (combined.length >= 220) {
          return combined;
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return null;
}

const BLOCKED_MARKERS = [
  'sign in to view',
  'join linkedin',
  'authwall',
  'security check',
  'enable javascript and cookies',
  'just a moment',
  'verify you are human',
  'captcha',
  'access denied',
  'please log in',
];

export async function fetchJobPageContent(rawUrl: string): Promise<UrlExtractionResult> {
  const safeUrl = await assertPublicHttpUrl(rawUrl);
  const normalizedUrl = normalizeJobUrl(safeUrl.toString());

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 11000);

  try {
    const response = await fetch(safeUrl.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    if (response.url) {
      await assertPublicHttpUrl(response.url);
    }

    if (!response.ok) {
      return {
        ok: false,
        sourceMethod: 'blocked',
        normalizedUrl,
        reason: `The job site returned HTTP ${response.status} and blocked automated access. Please paste the job description text directly.`,
      };
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('text/plain')) {
      return {
        ok: false,
        sourceMethod: 'blocked',
        normalizedUrl,
        reason: 'This URL did not return a readable job webpage. Please paste the job description text directly.',
      };
    }

    const html = (await response.text()).slice(0, 1_500_000);
    const $ = cheerio.load(html);
    const pageTitle = $('title').first().text().trim();

    // 1. Prefer structured JobPosting JSON-LD if available
    const jsonLdText = extractJobPostingJsonLd($);
    if (jsonLdText) {
      return {
        ok: true,
        sourceMethod: 'direct_jsonld',
        normalizedUrl,
        extractedText: jsonLdText.slice(0, 18000),
        pageTitle,
      };
    }

    // 2. Clean HTML extraction
    $('script, style, noscript, iframe, svg, nav, footer, header, form').remove();
    const mainCandidate =
      $('main, article, [role="main"], .job-description, #job-details, .description').first().text() ||
      $('body').text();

    const cleaned = mainCandidate.replace(/\s+/g, ' ').trim();
    const lowerSample = (pageTitle + ' ' + cleaned.slice(0, 1000)).toLowerCase();

    const looksBlocked =
      cleaned.length < 300 ||
      (cleaned.length < 1200 && BLOCKED_MARKERS.some((marker) => lowerSample.includes(marker)));

    if (looksBlocked) {
      return {
        ok: false,
        sourceMethod: 'blocked',
        normalizedUrl,
        pageTitle,
        reason:
          'This job board requires login, JavaScript rendering, or anti-bot verification. Please copy and paste the job description text directly so your resume is tailored from the exact posting.',
      };
    }

    return {
      ok: true,
      sourceMethod: 'direct_html',
      normalizedUrl,
      extractedText: `${pageTitle ? `Page Title: ${pageTitle}\n\n` : ''}${cleaned}`.slice(0, 18000),
      pageTitle,
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      sourceMethod: 'blocked',
      normalizedUrl,
      reason: isTimeout
        ? 'The job site took too long to respond. Please paste the job description text directly.'
        : 'Could not retrieve the job posting automatically. Please paste the job description text directly.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
