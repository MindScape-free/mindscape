import { Metadata } from 'next';
import { BookOpen, GraduationCap, Lightbulb, CheckCircle2, ArrowRight, Sparkles, Layout, MousePointer2, Network } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { StructuredData } from '@/components/seo/structured-data';

export const metadata: Metadata = {
  title: 'Visual Learning Tool - Master Any Subject with AI Mind Maps',
  description: 'MindScape is a visual learning tool that converts textbooks, PDFs, and lectures into clear, interactive mind maps.',
  keywords: ['visual learning tool', 'educational mind map', 'AI study assistant', 'visual knowledge base'],
};

export default function VisualLearningTool() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <StructuredData
        type="SoftwareApplication"
        data={{
          name: 'MindScape Visual Learning Tool',
          description: 'Educational platform for visual learners using AI mind maps.'
        }}
      />

      {/* Hero Section */}
      <section className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-24 sm:pt-32 pb-16 sm:pb-24 text-center overflow-hidden">
        <Badge variant="outline" className="mb-6 border-emerald-500/30 bg-emerald-500/10 text-emerald-300 py-1 px-4">
          <GraduationCap className="w-4 h-4 mr-2" aria-hidden="true" />
          Built for Visual Learners
        </Badge>

        <h1 className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight leading-[1.1] mb-6 sm:mb-8 bg-clip-text text-transparent bg-gradient-to-b from-foreground to-foreground/75">
          Learn Any Subject <br />
          <span className="text-emerald-400">Visually with AI.</span>
        </h1>

        <p className="text-muted-foreground text-base sm:text-xl max-w-3xl mx-auto leading-relaxed mb-10 sm:mb-12">
          Move beyond walls of plain text. MindScape turns textbooks, notes, and lectures into clear visual maps so you can spot connections fast.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link href="/" className="w-full sm:w-auto">
            <Button size="lg" className="w-full sm:w-auto rounded-full px-8 h-12 sm:h-14 font-bold text-base sm:text-lg gap-2">
              Try It Free
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </Button>
          </Link>
          <Link href="/use-cases/ai-mind-map-generator#map-generator-steps" className="w-full sm:w-auto">
            <Button size="lg" variant="outline" className="w-full sm:w-auto rounded-full px-8 h-12 sm:h-14 font-bold text-base sm:text-lg">
              How It Works
            </Button>
          </Link>
        </div>
      </section>

      {/* Benefits Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-24 border-t border-border">
        <div className="grid md:grid-cols-2 gap-10 sm:gap-16 items-center">
          <div>
            <h2 className="text-3xl sm:text-4xl font-black mb-6">Made for students <br />and self-learners.</h2>
            <p className="text-muted-foreground text-base sm:text-lg mb-8 leading-relaxed">
              Most study tools give you long walls of text. MindScape builds interactive diagrams automatically so key ideas stand out right away.
            </p>
            <div className="space-y-4">
              {[
                'Turn chapters and PDFs into clear topic trees',
                'Practice what you learned with AI quizzes',
                'Find weak spots and expand them with one click',
                'Export PDF study packs or share links with classmates'
              ].map((benefit, i) => (
                <div key={i} className="flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span className="text-foreground font-medium">{benefit}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="relative">
            <div className="aspect-square rounded-3xl clay-card border-border flex items-center justify-center relative overflow-hidden">
              <Layout className="w-28 h-28 text-emerald-400/20 absolute -top-6 -left-6" aria-hidden="true" />
              <MousePointer2 className="w-20 h-20 text-accent/20 absolute -bottom-6 -right-6" aria-hidden="true" />
              <BookOpen className="w-36 h-36 text-foreground/15" aria-hidden="true" />
            </div>
          </div>
        </div>
      </section>

      {/* Methods Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24 bg-white/[0.01]">
        <div className="text-center mb-12 sm:mb-16">
          <Badge variant="secondary" className="mb-4">Study Methods</Badge>
          <h2 className="text-2xl sm:text-3xl md:text-5xl font-black">Learn Smarter, Not Harder.</h2>
        </div>
        <div className="grid md:grid-cols-3 gap-6 sm:gap-8">
          <div className="clay-card p-8 sm:p-10 rounded-3xl">
            <Lightbulb className="w-10 h-10 text-amber-400 mb-6" aria-hidden="true" />
            <h3 className="text-xl font-bold mb-3">Break Ideas Down</h3>
            <p className="text-muted-foreground text-sm leading-relaxed">Split tough subjects into simple building blocks so every part makes sense.</p>
          </div>
          <div className="clay-card p-8 sm:p-10 rounded-3xl">
            <Sparkles className="w-10 h-10 text-accent mb-6" aria-hidden="true" />
            <h3 className="text-xl font-bold mb-3">Active Recall</h3>
            <p className="text-muted-foreground text-sm leading-relaxed">Turn any mind map into quick practice quizzes to check what you remember.</p>
          </div>
          <div className="clay-card p-8 sm:p-10 rounded-3xl">
            <Network className="w-10 h-10 text-emerald-400 mb-6" aria-hidden="true" />
            <h3 className="text-xl font-bold mb-3">Connect Concepts</h3>
            <p className="text-muted-foreground text-sm leading-relaxed">Build stronger memory by seeing how new topics link to what you already know.</p>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-16 sm:py-24 text-center">
        <h2 className="text-3xl sm:text-4xl md:text-5xl font-black mb-8">Ready to study visually?</h2>
        <Link href="/">
          <Button size="lg" className="rounded-full px-10 h-12 sm:h-14 font-bold text-base sm:text-lg">
            Launch MindScape
          </Button>
        </Link>
      </section>
    </div>
  );
}
