import { Metadata } from 'next';
import Link from 'next/link';
import { Brain, Zap, Target, Layers, ArrowRight, Sparkles, Network, GitBranch, ShieldCheck, Compass, Users, CheckCircle2, FileText, Video, HelpCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { StructuredData } from '@/components/seo/structured-data';

export const metadata: Metadata = {
  title: 'About MindScape & AI Mind Map Generator | Visual Knowledge Engine',
  description: 'Discover MindScape: The world\'s most advanced AI Mind Map Generator & Knowledge Mapping Platform. Learn how we transform unstructured thoughts, research papers, PDFs, and YouTube videos into explorable visual knowledge.',
  keywords: [
    'About MindScape',
    'AI mind map generator',
    'automatic mind mapping',
    'AI brainstorming',
    'visual knowledge graph',
    'knowledge visualization',
    'PDF to mind map',
    'video to mind map',
    'visual learning tool'
  ],
  openGraph: {
    title: 'About MindScape - The World\'s Most Advanced AI Mind Map Generator',
    description: 'Transforming chaotic information, PDFs, and videos into structured, explorable knowledge graphs with AI.',
    images: ['/MindScape-Logo.png'],
  },
  alternates: {
    canonical: `${process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app'}/about`,
  },
};

export default function AboutPage() {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://mindscape-free.vercel.app';

  // Structured Data entities for Google Search
  const softwareData = {
    name: 'MindScape AI Mind Map Generator',
    description: 'AI-powered tool to transform text, PDFs, and YouTube videos into interactive knowledge graphs and mind maps.',
    applicationCategory: 'EducationalApplication',
    operatingSystem: 'Any',
  };

  const howToData = {
    name: 'How to use MindScape AI Mind Map Generator',
    description: 'A 4-step guide to generating, exploring, and exporting visual mind maps from any source.',
    step: [
      {
        '@type': 'HowToStep',
        name: 'Input your source',
        text: 'Paste a topic, upload a PDF/doc file, or drop a YouTube link for instant AI analysis.',
      },
      {
        '@type': 'HowToStep',
        name: 'Configure depth & persona',
        text: 'Choose between Quick, Balanced, or Detailed depth, and select your preferred AI persona.',
      },
      {
        '@type': 'HowToStep',
        name: 'Explore & Refine',
        text: 'Interact with your mind map, ask follow-up questions in the AI chat, take quizzes, or fuse concepts with Knowledge Alchemy.',
      },
      {
        '@type': 'HowToStep',
        name: 'Export & Share',
        text: 'Download detailed Knowledge Pack PDFs, generate shareable links, or publish to the Community Dashboard.',
      },
    ],
  };

  return (
    <div className="min-h-screen bg-[#0D0D0D] text-white">
      {/* Schema.org Structured Data */}
      <StructuredData type="AboutPage" data={{ name: 'About MindScape', url: `${baseUrl}/about` }} />
      <StructuredData type="Organization" />
      <StructuredData type="SoftwareApplication" data={softwareData} />
      <StructuredData type="HowTo" data={howToData} />

      {/* Hero Section */}
      <section className="relative max-w-7xl mx-auto px-6 pt-32 pb-20 text-center overflow-hidden">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[550px] bg-primary/10 blur-[130px] rounded-full pointer-events-none" />
        
        <div className="flex flex-wrap items-center justify-center gap-2 mb-6">
          <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary py-1 px-4">
            <Sparkles className="w-4 h-4 mr-2 text-primary animate-pulse" />
            The Future of Brainstorming & Learning
          </Badge>
          <Badge variant="outline" className="border-white/10 bg-white/5 text-zinc-400 py-1 px-4">
            <Brain className="w-4 h-4 mr-2 text-purple-400" />
            AI Knowledge Engine
          </Badge>
        </div>
        
        <h1 className="text-5xl md:text-7xl font-black tracking-tight leading-[1.1] mb-8 bg-clip-text text-transparent bg-gradient-to-b from-white via-white/90 to-white/60">
          The World's Most Advanced <br />
          <span className="text-primary">AI Mind Map Generator.</span>
        </h1>
        
        <p className="text-zinc-400 text-xl max-w-3xl mx-auto leading-relaxed mb-12">
          MindScape transforms unstructured thoughts, research papers, 50-page PDFs, and YouTube videos into interactive, explorable visual knowledge maps powered by state-of-the-art AI.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link href="/">
            <Button size="lg" className="rounded-full px-8 h-14 bg-primary hover:bg-primary/90 text-white font-bold text-lg gap-2 shadow-lg shadow-primary/25 hover:scale-105 transition-all">
              Start Generating Free
              <ArrowRight className="w-5 h-5" />
            </Button>
          </Link>
          <Link href="/community">
            <Button size="lg" variant="outline" className="rounded-full px-8 h-14 border-white/10 bg-white/5 hover:bg-white/10 font-bold text-lg">
              Explore Community Maps
            </Button>
          </Link>
        </div>
      </section>

      {/* Merged Capabilities & Feature Grid */}
      <section className="max-w-6xl mx-auto px-6 py-24 border-t border-white/5">
        <div className="text-center mb-16">
          <h2 className="text-3xl md:text-5xl font-extrabold mb-4">Why MindScape AI?</h2>
          <p className="text-zinc-400 max-w-2xl mx-auto text-base">
            Traditional mind mapping is manual and slow. MindScape is instantaneous, intelligent, and multi-dimensional.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-8">
          {[
            {
              icon: Target,
              title: 'Contextual Accuracy',
              desc: 'Our AI deeply understands the nuances of your topic, generating logical hierarchies and clear relationships that make sense.',
            },
            {
              icon: Layers,
              title: 'Multi-Source Synthesis',
              desc: 'Combine PDFs, text files, YouTube video transcripts, and web links into a single, unified knowledge map.',
            },
            {
              icon: Network,
              title: 'Infinite Expansion',
              desc: 'Drill down into any node to create nested sub-maps. There is no boundary to the depth of your discovery.',
            },
            {
              icon: Brain,
              title: 'Semantic AI Chat',
              desc: 'Ask follow-up questions directly on your mind map. Get instant explanations tailored to Beginner, Intermediate, or Expert levels.',
            },
            {
              icon: Zap,
              title: 'Real-Time Generation',
              desc: 'Map generation happens in seconds. Brainstorm, refine, and iterate at the speed of thought.',
            },
            {
              icon: GitBranch,
              title: 'Structured Flow',
              desc: 'Deterministic structural engine organizes complex thoughts into clean, beautiful diagrams automatically.',
            },
            {
              icon: ShieldCheck,
              title: 'Privacy & Security',
              desc: 'Your documents and mind maps are private by default and protected with enterprise-grade access controls.',
            },
            {
              icon: Users,
              title: 'Community & Collaboration',
              desc: 'Publish public maps to the Community Dashboard, share unlisted links, and explore thousands of user-created knowledge trees.',
            },
            {
              icon: Compass,
              title: 'Knowledge Alchemy & Quizzes',
              desc: 'Fuse two distinct concepts together to synthesize new insights, or test your comprehension with adaptive AI quizzes.',
            },
          ].map((item, i) => (
            <div key={i} className="p-8 rounded-3xl border border-white/5 bg-white/[0.02] hover:bg-white/[0.04] hover:border-primary/30 transition-all group">
              <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                <item.icon className="w-6 h-6 text-primary" />
              </div>
              <h3 className="text-xl font-bold mb-3">{item.title}</h3>
              <p className="text-zinc-400 leading-relaxed text-sm">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How To Use / Process Section */}
      <section className="max-w-5xl mx-auto px-6 py-24 border-t border-white/5">
        <div className="text-center mb-16">
          <Badge variant="outline" className="mb-3 border-purple-500/30 bg-purple-500/10 text-purple-400 py-1 px-4">
            Simple & Powerful
          </Badge>
          <h2 className="text-3xl md:text-5xl font-extrabold mb-4">How to Use MindScape</h2>
          <p className="text-zinc-400 max-w-xl mx-auto">
            Whether you are a student summarizing a paper or a team lead planning architecture, getting started takes seconds.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-8">
          {[
            {
              step: '1',
              icon: FileText,
              title: 'Input Your Source',
              desc: 'Enter any topic, upload a PDF/doc file, paste a website URL, or drop a YouTube link. Our AI analyzes the content instantly.',
            },
            {
              step: '2',
              icon: Brain,
              title: 'Configure Depth & Persona',
              desc: 'Choose between Quick, Balanced, or Detailed depth modes, and select a persona (Teacher, Concise, Creative, Cognitive Sage).',
            },
            {
              step: '3',
              icon: Network,
              title: 'Explore & Refine',
              desc: 'Navigate your map in Explore or Canvas view. Deepen concept nodes, take adaptive quizzes, or ask AI follow-up questions.',
            },
            {
              step: '4',
              icon: CheckCircle2,
              title: 'Export & Share',
              desc: 'Export your mind map as a detailed Knowledge Pack PDF, generate unlisted share links, or publish to the Community Dashboard.',
            },
          ].map((s, idx) => (
            <div key={idx} className="p-8 rounded-3xl border border-white/5 bg-zinc-900/40 flex items-start gap-5">
              <div className="w-10 h-10 rounded-2xl bg-primary/20 text-primary font-black flex items-center justify-center text-lg shrink-0">
                {s.step}
              </div>
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <s.icon className="w-4 h-4 text-purple-400" />
                  <h3 className="text-xl font-bold text-white">{s.title}</h3>
                </div>
                <p className="text-zinc-400 text-sm leading-relaxed">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Story & Mission Section */}
      <section className="max-w-4xl mx-auto px-6 py-20 border-t border-white/5">
        <h2 className="text-3xl font-bold text-white mb-6">Our Mission & Journey</h2>
        <div className="space-y-6 text-zinc-300 text-lg leading-relaxed">
          <p>
            In an era of information overload, professionals, researchers, and students spend countless hours sifting through dense papers, long documentation, and video lectures. Traditional note-taking is linear, fragmenting context and making memory retention difficult.
          </p>
          <p>
            MindScape bridges the gap between raw data and cognitive clarity. By leveraging advanced generative AI models, MindScape automatically organizes unstructured thoughts and multi-source documents into logical, interactive visual knowledge graphs—helping people learn 5x faster and retain deeper insights.
          </p>
        </div>
      </section>

      {/* CTA Section */}
      <section className="max-w-5xl mx-auto px-6 py-20 mb-20">
        <div className="rounded-[2.5rem] bg-gradient-to-br from-primary/25 via-purple-600/15 to-transparent border border-white/10 p-12 text-center relative overflow-hidden">
          <div className="absolute inset-0 bg-[url('/grid.svg')] opacity-10" />
          <h2 className="text-4xl font-extrabold mb-4 relative z-10">Ready to Visualize Your Ideas?</h2>
          <p className="text-zinc-400 mb-8 max-w-lg mx-auto relative z-10">Join thousands of learners, researchers, and creators building knowledge maps with MindScape.</p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 relative z-10">
            <Link href="/">
              <Button size="lg" className="rounded-full px-10 h-14 bg-white text-black hover:bg-zinc-200 font-black text-lg">
                Create Your First Mind Map Free
              </Button>
            </Link>
            <Link href="/faq">
              <Button size="lg" variant="outline" className="rounded-full px-8 h-14 border-white/10 bg-white/5 hover:bg-white/10 font-bold text-lg">
                Read FAQ
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
