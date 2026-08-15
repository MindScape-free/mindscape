import { Metadata } from 'next';
import { StructuredData } from '@/components/seo/structured-data';
import { GENERAL_FAQS } from '@/data/faq';
import { FAQClient } from './FAQClient';

export const metadata: Metadata = {
  title: 'Frequently Asked Questions (FAQ) - MindScape',
  description: 'Find answers to common questions about MindScape AI mind map generation, PDF/video synthesis, quiz system, export features, and account settings.',
  keywords: ['MindScape FAQ', 'AI mind map help', 'how to use MindScape', 'knowledge graph questions'],
  openGraph: {
    title: 'MindScape FAQ & Help Center',
    description: 'Everything you need to know about generating, customizing, and sharing AI mind maps with MindScape.',
    images: ['/MindScape-Logo.png'],
  },
  alternates: {
    canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app'}/faq`,
  },
};

export default function FAQPage() {
  // Construct Schema.org FAQPage structured data entity
  const faqSchemaData = {
    mainEntity: GENERAL_FAQS.flatMap((category) =>
      category.items.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      }))
    ),
  };

  return (
    <>
      <StructuredData type="FAQPage" data={faqSchemaData} />
      <FAQClient />
    </>
  );
}
