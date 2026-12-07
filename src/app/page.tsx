import { Metadata } from 'next';
import Home from './HomeClient';

export const metadata: Metadata = {
  title: 'MindScape | AI Visual Learning & Mind Map Generator',
  description: 'Turn any topic, PDF, video, or website into an interactive mind map. MindScape helps you understand complex topics faster with AI.',
  keywords: ['AI Mind Map Generator', 'Knowledge Graph Generator', 'Visual Learning Tool', 'Study Tool', 'AI Learning Platform'],
  openGraph: {
    title: 'MindScape - AI Visual Learning & Mind Mapping',
    description: 'Turn any topic, PDF, video, or website into an interactive mind map.',
    images: ['/MindScape-Logo.png'],
  },
};

export default function Page() {
  return <Home />;
}
