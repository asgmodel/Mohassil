import { URL } from 'url';

// Set TLS bypass locally to prevent SSL certificate validation failures for scraper
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

interface CrawlResult {
  url: string;
  title: string;
  markdown: string;
}

/**
 * Utility to sleep for a given duration
 */
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Normalizes and cleans a URL, removing fragments and trailing slashes
 */
function normalizeUrl(urlString: string, baseUrl: string): string | null {
  try {
    const resolved = new URL(urlString, baseUrl);
    resolved.hash = ''; // Remove fragment identifiers
    // Strip trailing slashes to treat them as same page
    let normalized = resolved.toString();
    if (normalized.endsWith('/')) {
      normalized = normalized.slice(0, -1);
    }
    return normalized;
  } catch (e) {
    return null;
  }
}

/**
 * Clean HTML and convert to markdown
 */
function cleanHtmlToMarkdown(rawHtml: string): { title: string, markdown: string } {
  // Extract Title
  let title = 'Untitled Page';
  const titleMatch = rawHtml.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch && titleMatch[1]) {
    title = titleMatch[1].trim();
  }

  // Remove non-content blocks entirely
  let text = rawHtml
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<head\b[^<]*(?:(?!<\/head>)<[^<]*)*<\/head>/gi, '')
    .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '')
    .replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, '') // Strip footer
    .replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, '') // Strip nav bars
    .replace(/<!--[\s\S]*?-->/g, ''); // Strip comments

  // Convert key HTML elements to structured Markdown-like text
  text = text
    .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, '\n\n# $1\n\n')
    .replace(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi, '\n\n## $1\n\n')
    .replace(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi, '\n\n### $1\n\n')
    .replace(/<h4\b[^>]*>([\s\S]*?)<\/h4>/gi, '\n\n#### $1\n\n')
    .replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, '\n\n$1\n\n')
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, '\n* $1')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi, '\n$1')
    .replace(/<td\b[^>]*>([\s\S]*?)<\/td>/gi, ' | $1 ')
    .replace(/<th\b[^>]*>([\s\S]*?)<\/th>/gi, ' | **$1** ');

  // Strip remaining HTML tags
  text = text.replace(/<[^>]*>/g, ' ');

  // Unescape standard HTML entities
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—');

  // Split into lines, trim each, and collapse empty lines nicely
  const lines = text.split('\n').map(line => line.trim());
  const resultLines: string[] = [];
  let emptyLineCount = 0;
  for (const line of lines) {
    if (line === '') {
      emptyLineCount++;
      if (emptyLineCount <= 1) {
        resultLines.push('');
      }
    } else {
      emptyLineCount = 0;
      resultLines.push(line);
    }
  }
  
  const markdown = resultLines.join('\n').trim();
  return { title, markdown };
}

/**
 * Extracts links from raw HTML that belong to the same hostname
 */
function extractInternalLinks(rawHtml: string, baseUrl: string, originHost: string): string[] {
  const links: string[] = [];
  const linkRegex = /<a\b[^>]*\bhref=["']([^"']+)["']/gi;
  let match;

  const avoidKeywords = [
    'login', 'logout', 'signin', 'signout', 'register', 'signup', 'admin',
    'password', 'cart', 'checkout', 'profile', 'settings', 'telemetry', 'logs'
  ];

  const avoidExtensions = [
    '.png', '.jpg', '.jpeg', '.gif', '.svg', '.mp4', '.mp3', '.pdf', '.zip',
    '.rar', '.7z', '.tar', '.gz', '.dmg', '.exe', '.dll', '.bin', '.epub', '.docx', '.xlsx'
  ];

  while ((match = linkRegex.exec(rawHtml)) !== null) {
    const href = match[1];
    const normalized = normalizeUrl(href, baseUrl);
    if (!normalized) continue;

    try {
      const urlObj = new URL(normalized);
      // Ensure same hostname
      if (urlObj.hostname === originHost) {
        const pathLower = urlObj.pathname.toLowerCase();
        
        // Skip links containing auth/admin keywords
        const matchesAvoidWord = avoidKeywords.some(kw => pathLower.includes(kw));
        // Skip media or document extensions
        const matchesAvoidExt = avoidExtensions.some(ext => pathLower.endsWith(ext));

        if (!matchesAvoidWord && !matchesAvoidExt) {
          links.push(normalized);
        }
      }
    } catch (e) {}
  }

  return [...new Set(links)]; // Deduplicate links
}

/**
 * Crawls a website recursively up to maxDepth or maxPages
 */
export async function crawlWebsite(
  startUrl: string,
  maxDepth: number = 2,
  maxPages: number = 15
): Promise<CrawlResult[]> {
  const results: CrawlResult[] = [];
  const visited = new Set<string>();
  const queue: { url: string; depth: number }[] = [];

  let startNormalized = normalizeUrl(startUrl, startUrl);
  if (!startNormalized) {
    throw new Error('Invalid starting URL');
  }

  const startUrlObj = new URL(startNormalized);
  const originHost = startUrlObj.hostname;

  queue.push({ url: startNormalized, depth: 1 });

  while (queue.length > 0 && results.length < maxPages) {
    const current = queue.shift()!;
    
    if (visited.has(current.url)) continue;
    if (current.depth > maxDepth) continue;

    visited.add(current.url);
    console.log(`Crawler: Fetching page (${results.length + 1}/${maxPages}): ${current.url}`);

    try {
      const response = await fetch(current.url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.5'
        }
      });

      if (!response.ok) {
        console.warn(`Crawler failed to fetch ${current.url}: Status ${response.status}`);
        continue;
      }

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
        console.log(`Crawler skipping non-HTML content type (${contentType}) for: ${current.url}`);
        continue;
      }

      const rawHtml = await response.text();
      const { title, markdown } = cleanHtmlToMarkdown(rawHtml);

      if (markdown.length > 50) {
        results.push({
          url: current.url,
          title: title || 'Page Title',
          markdown: markdown
        });
      }

      // Add delay to be respectful of servers
      await delay(250);

      // Extract internal links and add to queue
      if (current.depth < maxDepth) {
        const nextLinks = extractInternalLinks(rawHtml, current.url, originHost);
        for (const link of nextLinks) {
          if (!visited.has(link) && !queue.some(item => item.url === link)) {
            queue.push({ url: link, depth: current.depth + 1 });
          }
        }
      }

    } catch (e: any) {
      console.error(`Crawler error on page ${current.url}:`, e.message);
    }
  }

  // Knowledge Processing Pipeline step: Compress & Deduplicate repeated sentences/boilerplate blocks
  // For simplicity and quality, we run a paragraph-level deduplication across pages
  // If a paragraph of length > 30 characters appears in more than 50% of the pages, it's boilerplate (like nav, copyrights, social links)
  if (results.length > 2) {
    const paragraphCounts = new Map<string, number>();
    
    // Count occurrences
    results.forEach(res => {
      const paragraphs = res.markdown.split('\n\n');
      const uniqueParagraphs = [...new Set(paragraphs)];
      uniqueParagraphs.forEach(p => {
        const trimmed = p.trim();
        if (trimmed.length > 40) {
          paragraphCounts.set(trimmed, (paragraphCounts.get(trimmed) || 0) + 1);
        }
      });
    });

    const threshold = results.length * 0.4; // If it appears on 40%+ of pages, remove it
    const boilerplateParagraphs = new Set<string>();
    paragraphCounts.forEach((count, para) => {
      if (count >= threshold) {
        boilerplateParagraphs.add(para);
      }
    });

    if (boilerplateParagraphs.size > 0) {
      console.log(`Crawler Pipeline: Removing ${boilerplateParagraphs.size} boilerplate repeat paragraphs.`);
      results.forEach(res => {
        const paragraphs = res.markdown.split('\n\n');
        const filtered = paragraphs.filter(p => !boilerplateParagraphs.has(p.trim()));
        res.markdown = filtered.join('\n\n').trim();
      });
    }
  }

  return results;
}
