'use client';

import { ChevronDown, HelpCircle, Search } from 'lucide-react';
import { useId, useState, useMemo } from 'react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import type { FAQItem, FAQCategory } from '@/data/faq';

function FAQQuestions({ items, group }: { items: FAQItem[]; group: string }) {
  return (
    <div className="space-y-3">
      {items.map(({ question, answer }) => (
        <details key={question} name={group} className="group/question rounded-xl border border-border bg-background open:border-accent/35">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-foreground hover:bg-secondary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:text-base [&::-webkit-details-marker]:hidden">
            <span>{question}</span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-open/question:rotate-180" aria-hidden="true" />
          </summary>
          <p className="border-t border-border px-4 py-3 text-sm leading-relaxed text-muted-foreground">{answer}</p>
        </details>
      ))}
    </div>
  );
}

interface FAQSectionProps {
  title?: string;
  subtitle?: string;
  items?: FAQItem[];
  categories?: FAQCategory[];
  showSearch?: boolean;
  className?: string;
  id?: string;
  defaultOpen?: boolean;
}

export function FAQSection({
  title = 'Frequently Asked Questions',
  subtitle,
  items,
  categories,
  showSearch = true,
  className,
  id,
  defaultOpen = false,
}: FAQSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const questionGroup = useId();

  const allItems = useMemo(() => {
    if (items) return items;
    if (categories) return categories.flatMap((c) => c.items);
    return [];
  }, [items, categories]);

  const filteredCategories = useMemo(() => {
    if (!searchQuery.trim()) return categories;
    const q = searchQuery.toLowerCase();
    return categories
      ?.map((cat) => ({
        ...cat,
        items: cat.items.filter(
          (item) =>
            item.question.toLowerCase().includes(q) ||
            item.answer.toLowerCase().includes(q)
        ),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [categories, searchQuery]);

  const filteredItems = useMemo(() => {
    if (!searchQuery.trim()) return items;
    const q = searchQuery.toLowerCase();
    return items?.filter(
      (item) =>
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  if (!allItems.length) return null;

  return (
    <section className={cn('py-8 md:py-12', className)}>
      <details id={id} open={defaultOpen} className="group/faq mx-auto w-[calc(100%-2rem)] max-w-3xl scroll-mt-28 rounded-2xl border border-border bg-card">
        <summary className="block cursor-pointer list-none rounded-2xl px-4 py-4 hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5 [&::-webkit-details-marker]:hidden">
          <h2 className="flex items-center gap-3 text-base font-semibold text-card-foreground sm:text-lg">
            <HelpCircle className="size-5 shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0 flex-1">{title}</span>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-open/faq:rotate-180" aria-hidden="true" />
          </h2>
        </summary>
        <div className="border-t border-border p-4 sm:p-5">
          {subtitle && <p className="mb-4 text-sm text-muted-foreground">{subtitle}</p>}

          {showSearch && allItems.length > 6 && (
            <div className="relative mb-8">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
              <Input
                aria-label="Search FAQs"
                placeholder="Search FAQs..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 h-12 bg-zinc-900/50 border-white/10 text-white placeholder:text-zinc-400 rounded-xl"
              />
            </div>
          )}

          {categories && filteredCategories ? (
            <div className="space-y-12">
              {filteredCategories.map((category) => (
                <div key={category.id}>
                  <div className="flex items-center gap-3 mb-5">
                    {category.icon && <span className="text-xl">{category.icon}</span>}
                    <div>
                      <h3 className="text-lg font-bold text-white font-orbitron tracking-wider">
                        {category.title}
                      </h3>
                      {category.description && (
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {category.description}
                        </p>
                      )}
                    </div>
                  </div>
                  <FAQQuestions items={category.items} group={questionGroup + category.id} />
                </div>
              ))}
            </div>
          ) : (
            <FAQQuestions items={filteredItems || items || []} group={questionGroup} />
          )}

          {searchQuery && (
            <div className="text-center mt-8">
              {(categories ? filteredCategories?.every((c) => c.items.length === 0) : filteredItems?.length === 0) && (
                <p className="text-sm text-zinc-400">
                  No FAQs match your search. Try different keywords.
                </p>
              )}
            </div>
          )}
        </div>
      </details>
    </section>
  );
}
