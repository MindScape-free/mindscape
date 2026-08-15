import { Metadata } from 'next';
import { FeedbackClient } from './FeedbackClient';

export const metadata: Metadata = {
  title: 'Feedback & Community Insights - MindScape',
  description: 'Share your feature requests, bug reports, and suggestions for MindScape. Join our community in shaping the future of AI knowledge mapping.',
  keywords: ['MindScape Feedback', 'Feature Request', 'Bug Report', 'AI Mind Map Community'],
  openGraph: {
    title: 'MindScape Feedback & Community Insights',
    description: 'Help us improve MindScape by submitting feedback, requesting features, or reviewing community roadmap ideas.',
    images: ['/MindScape-Logo.png'],
  },
  alternates: {
    canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app'}/feedback`,
  },
};

export default function FeedbackPage() {
  return <FeedbackClient />;
}
