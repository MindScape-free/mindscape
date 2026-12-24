
import type { NextConfig } from 'next';

function getSupabaseCspOrigins(): string[] {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!raw) {
    return ['https://*.supabase.co', 'wss://*.supabase.co'];
  }
  try {
    const parsed = new URL(raw);
    const wsProtocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return [parsed.origin, `${wsProtocol}//${parsed.host}`];
  } catch {
    return ['https://*.supabase.co', 'wss://*.supabase.co'];
  }
}

const isDev = process.env.NODE_ENV === 'development';
const lowMemoryDev = isDev && process.env.MINDSCAPE_LOW_MEMORY_DEV === '1';
const supabaseOrigins = getSupabaseCspOrigins().join(' ');

// Runtime assets loaded by the version pinned in package-lock.json.
const voiceRuntimeOrigin = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/';
const securityHeaders = [
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      `script-src 'self' 'wasm-unsafe-eval' 'unsafe-inline' ${voiceRuntimeOrigin}${isDev ? " 'unsafe-eval'" : ''}`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https://*.supabase.co https://placehold.co https://picsum.photos https://image.pollinations.ai https://gen.pollinations.ai https://pollinations.ai https://*.pollinations.ai https://*.googleusercontent.com https://grainy-gradients.vercel.app",
      `connect-src 'self' https://huggingface.co https://cas-bridge.xethub.hf.co https://cdn-lfs.huggingface.co https://cdn-lfs-us-1.hf.co https://us.aws.cdn.hf.co ${voiceRuntimeOrigin} ${supabaseOrigins} https://gen.pollinations.ai https://image.pollinations.ai https://pollinations.ai https://*.pollinations.ai https://r.jina.ai`,
      "worker-src 'self' blob:",
      "media-src 'self' blob:",
      "frame-src 'self' blob: data: https:",
      "child-src 'self' blob: data: https:",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  },
  {
    key: 'X-Frame-Options',
    value: 'DENY',
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    key: 'Referrer-Policy',
    value: 'strict-origin-when-cross-origin',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=()',
  },
  {
    key: 'Cross-Origin-Opener-Policy',
    value: 'same-origin-allow-popups',
  },
  {
    key: 'X-DNS-Prefetch-Control',
    value: 'on',
  },
];

const nextConfig: NextConfig = {
  experimental: {
    // Keep memory-saving options local to the opt-in development command.
    ...(lowMemoryDev && { cpus: 1, turbopackMemoryEviction: 'full', webpackMemoryOptimizations: true }),
    serverActions: {
      bodySizeLimit: '50mb',
    },
  },

  async redirects() {
    return [{ source: '/about', destination: '/#about-mindscape', permanent: true }];
  },

  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
      {
        source: '/pdf.worker.min.mjs',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/fonts/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/icon-:size.png',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
    ];
  },

  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
      },
      {
        protocol: 'https',
        hostname: 'placehold.co',
      },
      {
        protocol: 'https',
        hostname: 'picsum.photos',
      },
      {
        protocol: 'https',
        hostname: 'image.pollinations.ai',
      },
      {
        protocol: 'https',
        hostname: 'gen.pollinations.ai',
      },
      {
        protocol: 'https',
        hostname: 'grainy-gradients.vercel.app',
      },
    ],
  },

  serverExternalPackages: [
    '@opentelemetry/instrumentation',
    '@opentelemetry/sdk-node',
  ],

  turbopack: {
    resolveAlias: {
      canvas: './src/lib/empty.ts',
    },
  },

  webpack: (config) => {
    if (lowMemoryDev) config.parallelism = 1;
    config.resolve.alias.canvas = false;
    config.resolve.alias.encoding = false;
    return config;
  },
};

export default nextConfig;
