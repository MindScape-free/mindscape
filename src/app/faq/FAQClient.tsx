import Link from 'next/link';
import { HelpCircle } from 'lucide-react';
import { FAQSection } from '@/components/faq-section';
import { GENERAL_FAQS } from '@/data/faq';

export function FAQClient() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <section className="relative max-w-4xl mx-auto px-4 sm:px-6 pt-20 sm:pt-24 pb-8 text-center overflow-hidden">
        <div className="relative z-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/15 border border-primary/30 text-accent text-xs font-bold tracking-widest uppercase mb-6 sm:mb-8">
            <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
            Help Center
          </div>
          <h1 className="text-3xl sm:text-5xl md:text-6xl font-black tracking-tight leading-[1.1] mb-5">
            Frequently Asked<br />
            <span className="text-accent">Questions</span>
          </h1>
          <p className="text-muted-foreground text-base sm:text-lg max-w-xl mx-auto leading-relaxed">
            Find answers about creating, customizing, and sharing maps in MindScape. Need more help?{' '}
            <Link href="/feedback" className="inline-block py-1 text-accent hover:underline font-medium">
              Send us feedback
            </Link>.
          </p>
        </div>
      </section>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 pb-24 space-y-4">
        <nav aria-label="FAQ categories" className="flex flex-wrap gap-2 justify-center mb-10 sm:mb-12">
          {GENERAL_FAQS.map((cat) => (
            <a
              key={cat.id}
              href={`#cat-${cat.id}`}
              className="clay-btn px-4 py-2 rounded-full text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
            >
              {cat.title}
            </a>
          ))}
        </nav>

        {GENERAL_FAQS.map((category) => (
          <div key={category.id} id={`cat-${category.id}`}>
            <FAQSection
              title={category.title}
              items={category.items}
              showSearch={false}
              className="!py-8 !pb-4"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
