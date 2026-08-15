import { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'MindScape - AI Knowledge Graph & Mind Map Generator',
    short_name: 'MindScape',
    description: 'Transform unstructured thoughts, PDFs, and videos into clear, explorable knowledge with AI-powered mind maps.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0D0D0D',
    theme_color: '#7C3AED',
    icons: [
      {
        src: '/MindScape-Logo.png',
        sizes: '512x512',
        type: 'image/png',
      },
    ],
  };
}
