import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { rateLimit, createRateLimitResponse, getClientIdentifier } from '@/lib/rate-limit';
import { safeFetch, isSafeOutboundUrl } from '@/lib/ssrf-guard';
import { getVideoLink, VIDEO_UNREADABLE } from '@/lib/video-link';
import { extractPublicVideo } from '@/lib/video-link-source';
import { extractArticleFromHtml } from '@/lib/article-extractor';
import { jsonSafe } from '@/lib/api-wrapper';
import { verifyApiUser } from '@/lib/supabase-server';

const PAGE_UNREADABLE = 'Could not read this page. Try pasting the relevant text.';

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024; // 5 MB cap

const ScrapeUrlSchema = z.object({
  url: z.string().trim().min(1, 'URL is required').max(2048, 'URL is too long'),
});

const PRIVATE_IP_PATTERNS = [
  /^127\./,
  /^10\./,
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^224\./,
  /^240\./,
  /^localhost$/i,
  /^metadata$/i,
];

const BLOCKED_HOSTNAMES = [
  'metadata.google',
  'metadata.internal',
  '169.254.169.254',
  'metadata.aws',
];

function isPrivateIp(hostname: string): boolean {
  return PRIVATE_IP_PATTERNS.some(pattern => pattern.test(hostname));
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return BLOCKED_HOSTNAMES.some(blocked => lower === blocked || lower.endsWith(`.${blocked}`));
}

function validateUrl(urlString: string): { valid: boolean; url: string; error?: string } {
  try {
    let targetUrl = urlString.trim();
    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
      targetUrl = `https://${targetUrl}`;
    }

    const url = new URL(targetUrl);
    
    if (!['http:', 'https:'].includes(url.protocol)) {
      return { valid: false, url: targetUrl, error: 'Only HTTP and HTTPS protocols are allowed' };
    }

    if (url.username || url.password) {
      return { valid: false, url: targetUrl, error: 'URLs with embedded credentials are not allowed' };
    }
    
    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    
    if (isPrivateIp(hostname)) {
      return { valid: false, url: targetUrl, error: 'Access to private IPs is not allowed' };
    }
    
    if (isBlockedHostname(hostname)) {
      return { valid: false, url: targetUrl, error: 'Access to metadata services is not allowed' };
    }
    
    if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)) {
      return { valid: false, url: targetUrl, error: 'Direct IP addresses are not allowed' };
    }
    
    return { valid: true, url: targetUrl };
  } catch {
    return { valid: false, url: urlString, error: 'Invalid URL format' };
  }
}

export const POST = jsonSafe(async (req: NextRequest) => {
  const auth = await verifyApiUser(req);
  if (!auth.authorized || !auth.uid) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const clientId = auth.uid || getClientIdentifier(req);
  const rateLimitResult = await rateLimit(clientId, 'scrape');
  
  const rateLimitResponse = createRateLimitResponse(rateLimitResult);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = ScrapeUrlSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'URL is required' },
      { status: 400 }
    );
  }
  const rawUrl = parsed.data.url;

    const validation = validateUrl(rawUrl);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const url = validation.url;

    // P0 SSRF: DNS-resolution-backed validation (replaces hostname-pattern-only
    // checks, which DNS-rebinding could bypass). Runs as a final gate before
    // any outbound fetch, on top of the fast-path validateUrl() above.
    const dnsSafe = await isSafeOutboundUrl(url);
    if (!dnsSafe) {
      return NextResponse.json({ error: 'Access to private or internal addresses is not allowed' }, { status: 400 });
    }

    const video = getVideoLink(url);
    if (video) {
      const extracted = await extractPublicVideo(video);
      if (!extracted) return NextResponse.json({ error: VIDEO_UNREADABLE }, { status: 422 });
      return NextResponse.json({ ...extracted, sourceType: 'website' });
    }

    // --- YouTube Support ---
    const isYouTube = url.includes('youtube.com/') || url.includes('youtu.be/');
    if (isYouTube) {
      try {
        const { getVideoId } = await import('@/utils/youtube/extract-id');
        const { fetchTranscript, getVideoMetadata } = await import('@/utils/youtube/transcript');
        const videoId = getVideoId(url);
        if (videoId) {
          const [transcript, metadata] = await Promise.all([
            fetchTranscript(videoId).catch(() => null),
            getVideoMetadata(videoId).catch(() => null)
          ]);
          
          if (transcript || (metadata && metadata.description)) {
            return NextResponse.json({
              title: metadata?.title || 'YouTube Video',
              content: transcript ? `[TRANSCRIPT]\n${transcript}` : `[DESCRIPTION]\n${metadata?.description}`,
              sourceType: 'youtube'
            });
          }
        }
      } catch (err) {
        console.warn('⚠️ YouTube specific scraping failed, falling back to general scrape:', err);
      }
    }

    const res = await fetch(`https://r.jina.ai/${url}`, {
      headers: {
        'Accept': 'application/json'
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      console.warn(`⚠️ Jina.ai extraction failed for ${url}, falling back to internal extractor.`);
      try {
        const basicRes = await safeFetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
          },
          signal: AbortSignal.timeout(10000),
        });
        
        if (!basicRes.ok) throw new Error(`Basic fetch failed: ${basicRes.statusText}`);

        const declaredLen = Number(basicRes.headers?.get?.('content-length') || 0);
        if (declaredLen > MAX_RESPONSE_BYTES) {
          throw new Error('Page content exceeds maximum allowed size');
        }

        let html = '';
        if (basicRes.body && typeof basicRes.body.getReader === 'function') {
          const reader = basicRes.body.getReader();
          const decoder = new TextDecoder();
          let totalBytes = 0;
          try {
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              totalBytes += value.byteLength;
              if (totalBytes > MAX_RESPONSE_BYTES) {
                await reader.cancel().catch(() => {});
                throw new Error('Page content exceeds maximum allowed size');
              }
              html += decoder.decode(value, { stream: true });
            }
            html += decoder.decode();
          } finally {
            reader.releaseLock?.();
          }
        } else {
          html = await basicRes.text();
          if (html.length > MAX_RESPONSE_BYTES) {
            throw new Error('Page content exceeds maximum allowed size');
          }
        }
        
        // Direct article extraction — no self-fetch to an internal endpoint
        // (removes the self-fetch SSRF/fragility vector).
        const article = await extractArticleFromHtml(html, url);
        if (article?.textContent?.trim()) {
          return NextResponse.json({
            title: article.title || url,
            content: article.textContent.trim(),
            isFallback: true
          });
        }

        return NextResponse.json({ error: PAGE_UNREADABLE }, { status: 422 });
      } catch (err: any) {
        console.warn('⚠️ Scrape fallback failed:', err?.message || err);
        return NextResponse.json({ error: PAGE_UNREADABLE }, { status: 422 });
      }
    }

    const jinaLen = Number(res.headers?.get?.('content-length') || 0);
    if (jinaLen > 512 * 1024) {
      return NextResponse.json({ error: 'Extracted page content is too large' }, { status: 413 });
    }
    let data: any;
    if (typeof res.text === 'function') {
      const rawJina = await res.text();
      if (rawJina.length > 512 * 1024) {
        return NextResponse.json({ error: 'Extracted page content is too large' }, { status: 413 });
      }
      data = JSON.parse(rawJina);
    } else {
      data = await res.json();
    }
    const content = data?.data?.content;
    if (typeof content !== 'string' || !content.trim()) {
      return NextResponse.json({ error: PAGE_UNREADABLE }, { status: 422 });
    }
    const truncatedContent = content.slice(0, 100_000);
    data.data.content = truncatedContent;
    return NextResponse.json({ title: data.data?.title || url, content: truncatedContent });

});
