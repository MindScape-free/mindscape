import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'How MindScape handles Google sign-in data, learning materials, saved maps, and account information.',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPolicyPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 pb-20 pt-28 text-foreground sm:pt-32">
      <Link href="/" className="text-sm text-muted-foreground underline underline-offset-4">MindScape home</Link>
      <h1 className="mb-2 mt-6 text-4xl font-bold tracking-tight">MindScape Privacy Policy</h1>
      <p className="mb-4 text-xs font-medium uppercase tracking-wider text-muted-foreground/80">Last updated: December 27, 2026</p>
      <p className="text-muted-foreground">This policy explains what MindScape collects and how it uses that information to create, save, and share learning maps.</p>

      <div className="mt-9 space-y-8 text-sm leading-relaxed text-muted-foreground sm:text-base">
        <section aria-labelledby="google-data">
          <h2 id="google-data" className="mb-2 text-xl font-semibold text-foreground">Signing in with Google</h2>
          <p>When you choose Continue with Google, MindScape uses Supabase Auth to receive basic profile information from Google: your account identifier, email address, and, when available, your name and profile picture. We use this information to sign you in, recognize your account when you return, display your profile, and associate saved maps and settings with your account.</p>
          <p className="mt-3">MindScape does not request access to your Gmail, Drive, contacts, or calendar. We do not sell Google sign-in data, use it to target ads, or send it to AI providers to generate content. Supabase handles authentication and stores account information so you can sign in and use your saved workspace. You can revoke MindScape’s access from your <a className="underline underline-offset-4" href="https://myaccount.google.com/connections">Google Account connections</a>. Revoking access does not by itself delete your MindScape account or saved content.</p>
        </section>

        <section aria-labelledby="content">
          <h2 id="content" className="mb-2 text-xl font-semibold text-foreground">Maps, chats, and sources</h2>
          <p>We process the topics, notes, links, files, images, and chat messages you submit to provide the feature you request. To generate or explain a map, relevant text, images, prompts, or extracted source material may be sent to the AI provider selected for that request. A file may be processed in your browser, on our servers, or by a provider, depending on the feature. Avoid submitting confidential material or other people’s personal information without permission.</p>
          <p className="mt-3">Supabase stores saved maps, account preferences, and saved chat or source information associated with your workspace. Temporary drafts can also be stored in your browser. Maps you choose to publish to the Community, or share through a public link, can be seen by others. Cloud infrastructure providers help us host and run the application.</p>
        </section>

        <section aria-labelledby="operations">
          <h2 id="operations" className="mb-2 text-xl font-semibold text-foreground">Usage and security</h2>
          <p>We process technical information such as IP addresses, request timestamps, feature usage, and errors to keep the app working, investigate failures, and prevent abuse. Cookies and browser storage support sign-in, preferences, and drafts.</p>
        </section>

        <section aria-labelledby="retention">
          <h2 id="retention" className="mb-2 text-xl font-semibold text-foreground">Retention and your choices</h2>
          <p>Account information and saved workspace content are kept to make them available when you return. You can remove individual maps from your Library and unpublish Community maps, or permanently delete your account from <Link href="/profile?tab=security" className="underline underline-offset-4">Profile → Security</Link>. Limited operational or security records may remain after content is removed. For questions about accessing or correcting your information, contact MindScape through <Link href="/feedback" className="underline underline-offset-4">Feedback</Link>. Use the form without including passwords, API keys, or sensitive documents.</p>
        </section>

        <section aria-labelledby="safe-use">
          <h2 id="safe-use" className="mb-2 text-xl font-semibold text-foreground">Safe use</h2>
          <p>MindScape is a visual learning tool. Creating or sharing non-consensual intimate imagery, including AI-generated imagery, is prohibited. Google Sign-In is used for authentication, not to generate images.</p>
        </section>

        <section aria-labelledby="changes">
          <h2 id="changes" className="mb-2 text-xl font-semibold text-foreground">Changes to this policy</h2>
          <p>We update this page when our handling of personal information changes. We will provide notice before making a material change in how we use Google sign-in data.</p>
        </section>
      </div>
    </main>
  );
}
