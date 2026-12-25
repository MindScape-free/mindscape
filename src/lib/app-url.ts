const DEFAULT_PRODUCTION_URL = 'https://mindscape-free.vercel.app';

function normalizeOrigin(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

function isLocalhostUrl(raw: string): boolean {
  try {
    const { hostname } = new URL(raw);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  } catch {
    return false;
  }
}

/**
 * Resolve the canonical public app origin for sitemaps, robots.txt, and metadata.
 * Ignores accidental localhost values in production and falls back to Vercel's
 * production domain or the default production URL.
 */
export function getPublicAppUrl(env: {
  nextPublicAppUrl?: string;
  vercelProductionUrl?: string;
  nodeEnv?: string;
} = {
  nextPublicAppUrl: process.env.NEXT_PUBLIC_APP_URL,
  vercelProductionUrl: process.env.VERCEL_PROJECT_PRODUCTION_URL,
  nodeEnv: process.env.NODE_ENV,
}): string {
  const configured = env.nextPublicAppUrl ? normalizeOrigin(env.nextPublicAppUrl) : '';
  const isProd = env.nodeEnv === 'production' || Boolean(env.vercelProductionUrl);

  if (configured && !(isProd && isLocalhostUrl(configured))) {
    return configured;
  }

  const vercelHost = env.vercelProductionUrl ? normalizeOrigin(env.vercelProductionUrl) : '';
  if (vercelHost) {
    return vercelHost.startsWith('http://') || vercelHost.startsWith('https://')
      ? vercelHost
      : `https://${vercelHost}`;
  }

  return DEFAULT_PRODUCTION_URL;
}
