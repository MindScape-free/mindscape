import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ChangelogReturnLink } from '@/components/changelog-return-link';
import './globals.css';

export const runtime = 'nodejs';
import { Toaster } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { Navbar } from '@/components/navbar';
import { GuestMapImportNotice } from '@/components/guest-map-import-notice';
import localFont from 'next/font/local';
import { AIConfigProvider } from '@/contexts/ai-config-context';
import { NotificationProvider } from '@/contexts/notification-context';
import { ActivityProvider } from '@/contexts/activity-context';
import { XPProvider } from '@/contexts/xp-context';
import { TooltipProvider } from '@/components/ui/tooltip';
import { PollinationsAuthHandler } from '@/components/pollinations-auth-handler';
import { AuthProvider } from '@/lib/auth-context';
import { OnboardingWizard } from '@/components/onboarding-wizard';
import { ChangelogDialog } from '@/components/changelog-dialog';
import { StructuredData } from '@/components/seo/structured-data';

const spaceGrotesk = localFont({
  src: [
    {
      path: '../../public/fonts/space-grotesk-v22-latin-regular.woff2',
      weight: '400',
      style: 'normal',
    },
    {
      path: '../../public/fonts/space-grotesk-v22-latin-500.woff2',
      weight: '500',
      style: 'normal',
    },
    {
      path: '../../public/fonts/space-grotesk-v22-latin-700.woff2',
      weight: '700',
      style: 'normal',
    },
  ],
  variable: '--font-space-grotesk',
  display: 'swap',
});

const orbitron = localFont({
  src: [
    {
      path: '../../public/fonts/orbitron-v35-latin-700.woff2',
      weight: '700',
      style: 'normal',
    },
    {
      path: '../../public/fonts/orbitron-v35-latin-900.woff2',
      weight: '900',
      style: 'normal',
    },
  ],
  variable: '--font-orbitron',
  display: 'swap',
});

const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app';

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  title: {
    default: 'MindScape - AI Visual Learning & Mind Mapping',
    template: '%s | MindScape'
  },
  description: 'Turn any topic, PDF, video, or website into an interactive mind map. MindScape helps students and learners understand complex ideas faster with AI.',
  keywords: ['AI Mind Map', 'Mind Mapping', 'Visual Learning', 'Knowledge Graph', 'Study Tool', 'Brainstorming AI', 'MindScape'],
  authors: [{ name: 'MindScape Team' }],
  creator: 'MindScape',
  publisher: 'MindScape',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: baseUrl,
    siteName: 'MindScape',
    title: 'MindScape - AI Visual Learning & Mind Mapping',
    description: 'Turn any topic, PDF, video, or website into an interactive mind map for faster visual learning.',
    images: [
      {
        url: '/MindScape-Logo.png',
        width: 1200,
        height: 630,
        alt: 'MindScape - AI Visual Learning & Mind Mapping',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'MindScape - AI Visual Learning & Mind Mapping',
    description: 'Turn any topic, PDF, video, or website into an interactive mind map for faster visual learning.',
    images: ['/MindScape-Logo.png'],
    creator: '@mindscape',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  alternates: {
    canonical: baseUrl,
  },
  verification: {
    google: '9496b274cc4aa95e',
  },
};

function BackgroundGlow() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-20 bg-[radial-gradient(ellipse_80%_45%_at_50%_-10%,hsl(var(--primary)/0.12),transparent_65%)]"
    />
  );
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={cn('dark', spaceGrotesk.variable, orbitron.variable)} suppressHydrationWarning data-scroll-behavior="smooth">
      <head>
        <link rel="icon" href="/MindScape-Logo.png" sizes="any" />
        <StructuredData type="Organization" data={{}} />
        <StructuredData type="WebSite" data={{}} />
      </head>
      <body className={cn('min-h-screen w-full overflow-x-hidden', 'bg-background text-foreground')} suppressHydrationWarning>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[200] focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-primary focus:text-primary-foreground focus:font-semibold focus:shadow-lg"
        >
          Skip to main content
        </a>
        <AuthProvider>
          <AIConfigProvider>
            <PollinationsAuthHandler />
            <OnboardingWizard />
            <NotificationProvider>
              <ActivityProvider>
                <XPProvider>
                  <TooltipProvider delayDuration={400}>
                    <BackgroundGlow />
                    <Navbar />
                    <main id="main-content" tabIndex={-1} className="h-full focus:outline-none">
                      <Suspense fallback={null}><ChangelogReturnLink /></Suspense>
                      <GuestMapImportNotice />
                      {children}
                    </main>
                    <Toaster />
                    <ChangelogDialog />
                  </TooltipProvider>
                </XPProvider>
              </ActivityProvider>
            </NotificationProvider>
          </AIConfigProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
