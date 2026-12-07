import { Metadata } from 'next';
import Link from 'next/link';
import { Brain, Zap, Target, Layers, ArrowRight, Sparkles, Network, GitBranch, ShieldCheck, Compass, Users, CheckCircle2, FileText } from 'lucide-react';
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
    <div className="min-h-screen bg-background text-foreground">
      {/* Schema.org Structured Data */}
      <StructuredData type="AboutPage" data={{ name: 'About MindScape', url: `${baseUrl}/about` }} />
      <StructuredData type="Organization" />
      <StructuredData type="SoftwareApplication" data={softwareData} />
      <StructuredData type="HowTo" data={howToData} />

      {/* Hero Section */}
      <section className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-24 sm:pt-32 pb-16 sm:pb-20 text-center overflow-hidden">
        <div className="flex flex-wrap items-center justify-center gap-2 mb-6">
          <Badge variant="outline" className="border-primary/30 bg-primary/10 text-violet-200 py-1 px-4">
            <Sparkles className="w-4 h-4 mr-2 text-accent" aria-hidden="true" />
            Visual Learning &amp; Brainstorming
          </Badge>
          <Badge variant="outline" className="text-muted-foreground py-1 px-4">
            <Brain className="w-4 h-4 mr-2 text-accent" aria-hidden="true" />
            AI Mind Map Platform
          </Badge>
        </div>
        
        <h1 className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight leading-[1.1] mb-6 sm:mb-8 bg-clip-text text-transparent bg-gradient-to-b from-foreground to-foreground/75">
          Turn Any Topic Into a <br />
          <span className="text-accent">Clear AI Mind Map.</span>
        </h1>
        
        <p className="text-muted-foreground text-base sm:text-xl max-w-3xl mx-auto leading-relaxed mb-10 sm:mb-12">
          MindScape turns notes, long PDFs, and YouTube videos into clear, clickable mind maps so you can learn faster and see how ideas connect.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link href="/" className="w-full sm:w-auto">
            <Button size="lg" className="w-full sm:w-auto rounded-full px-8 h-12 sm:h-14 font-bold text-base sm:text-lg gap-2">
              Start Generating Free
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </Button>
          </Link>
          <Link href="/community" className="w-full sm:w-auto">
            <Button size="lg" variant="outline" className="w-full sm:w-auto rounded-full px-8 h-12 sm:h-14 font-bold text-base sm:text-lg">
              Explore Community Maps
            </Button>
          </Link>
        </div>
      </section>

      {/* Merged Capabilities & Feature Grid */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-24 border-t border-border">
        <div className="text-center mb-12 sm:mb-16">
          <h2 className="text-2xl sm:text-3xl md:text-5xl font-extrabold mb-4">Why MindScape?</h2>
          <p className="text-muted-foreground max-w-2xl mx-auto text-base">
            Building mind maps by hand takes hours. MindScape builds them in seconds so you can focus on learning.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-6 sm:gap-8">
          {[
            {
              icon: Target,
              title: 'Clear Structure',
              desc: 'AI organizes your topic into clean branches and subtopics that are easy to follow.',
            },
            {
              icon: Layers,
              title: 'Multi-Source Synthesis',
              desc: 'Combine PDFs, text files, YouTube video transcripts, and web links into one unified map.',
            },
            {
              icon: Network,
              title: 'Nested Sub-Maps',
              desc: 'Click any branch to open a deeper sub-map whenever you want to explore a topic further.',
            },
            {
              icon: Brain,
              title: 'Helpful AI Chat',
              desc: 'Ask follow-up questions right inside your map and choose Beginner, Intermediate, or Expert explanations.',
            },
            {
              icon: Zap,
              title: 'Fast Generation',
              desc: 'Create a complete visual study guide in seconds instead of spending hours outlining.',
            },
            {
              icon: GitBranch,
              title: 'Reliable Layouts',
              desc: 'Our engine arranges complex ideas into neat, readable maps every time.',
            },
            {
              icon: ShieldCheck,
              title: 'Private by Default',
              desc: 'Your files and mind maps stay private to your account unless you choose to share or publish them.',
            },
            {
              icon: Users,
              title: 'Community & Sharing',
              desc: 'Publish maps to the Community Hub, share private links, and browse maps made by other learners.',
            },
            {
              icon: Compass,
              title: 'Knowledge Alchemy & Quizzes',
              desc: 'Combine two concepts to discover new connections, or test yourself with custom practice quizzes.',
            },
          ].map((item, i) => (
            <div key={i} className="clay-card p-6 sm:p-8 rounded-3xl group">
              <div className="w-12 h-12 rounded-2xl bg-primary/15 border border-primary/25 flex items-center justify-center mb-5">
                <item.icon className="w-6 h-6 text-accent" aria-hidden="true" />
              </div>
              <h3 className="text-xl font-bold mb-2 text-foreground">{item.title}</h3>
              <p className="text-muted-foreground leading-relaxed text-sm">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How To Use / Process Section */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-16 sm:py-24 border-t border-border">
        <div className="text-center mb-12 sm:mb-16">
          <Badge variant="outline" className="mb-3 border-primary/30 bg-primary/10 text-violet-200 py-1 px-4">
            Simple &amp; Fast
          </Badge>
          <h2 className="text-2xl sm:text-3xl md:text-5xl font-extrabold mb-4">How to Use MindScape</h2>
          <p className="text-muted-foreground max-w-xl mx-auto">
            Whether you are studying for an exam or planning a project, getting started takes seconds.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6 sm:gap-8">
          {[
            {
              step: '1',
              icon: FileText,
              title: 'Add Your Source',
              desc: 'Type a topic, upload a PDF or document, paste a website link, or drop a YouTube link.',
            },
            {
              step: '2',
              icon: Brain,
              title: 'Pick Depth & Style',
              desc: 'Choose Quick, Balanced, or Detailed depth, and pick an AI helper style like Teacher or Concise.',
            },
            {
              step: '3',
              icon: Network,
              title: 'Explore & Practice',
              desc: 'Browse Explore View or Map View, read node explanations, take quizzes, or ask AI questions.',
            },
            {
              step: '4',
              icon: CheckCircle2,
              title: 'Save, Export & Share',
              desc: 'Save maps to your Library, export PDF study packs, share links, or publish to the Community.',
            },
          ].map((s, idx) => (
            <div key={idx} className="clay-card p-6 sm:p-8 rounded-3xl flex items-start gap-4 sm:gap-5">
              <div className="w-10 h-10 rounded-2xl bg-primary/20 text-accent font-black flex items-center justify-center text-lg shrink-0">
                {s.step}
              </div>
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <s.icon className="w-4 h-4 text-accent" aria-hidden="true" />
                  <h3 className="text-lg sm:text-xl font-bold text-foreground">{s.title}</h3>
                </div>
                <p className="text-muted-foreground text-sm leading-relaxed">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Story & Mission Section */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 py-16 sm:py-20 border-t border-border">
        <h2 className="text-2xl sm:text-3xl font-bold text-foreground mb-6">Our Mission</h2>
        <div className="space-y-5 text-muted-foreground text-base sm:text-lg leading-relaxed">
          <p>
            Students, researchers, and everyday learners spend hours reading dense papers, long guides, and video lectures. Plain linear notes make it hard to see how ideas fit together.
          </p>
          <p>
            MindScape makes complex topics visual. By turning your sources into interactive mind maps, quizzes, and guided explanations, MindScape helps you understand faster and remember more.
          </p>
        </div>
      </section>

      {/* CTA Section */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-20 mb-12">
        <div className="clay-card rounded-3xl p-8 sm:p-12 text-center relative overflow-hidden">
          <h2 className="text-2xl sm:text-4xl font-extrabold mb-4">Ready to Map Your Ideas?</h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">Join learners and creators building visual study maps with MindScape.</p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link href="/" className="w-full sm:w-auto">
              <Button size="lg" className="w-full sm:w-auto rounded-full px-8 sm:px-10 h-12 sm:h-14 font-bold text-base sm:text-lg">
                Create Your First Mind Map Free
              </Button>
            </Link>
            <Link href="/faq" className="w-full sm:w-auto">
              <Button size="lg" variant="outline" className="w-full sm:w-auto rounded-full px-8 h-12 sm:h-14 font-bold text-base sm:text-lg">
                Read FAQ
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
