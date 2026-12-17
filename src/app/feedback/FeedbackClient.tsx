'use client';

import { useState, useEffect, useCallback } from 'react';
import { FeedbackForm } from '@/components/feedback/FeedbackForm';
import { FeedbackCards } from '@/components/feedback/FeedbackCards';
import { useAuth } from '@/lib/auth-context';
import { MessageSquare } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Feedback } from '@/types/feedback';
import { FAQSection } from '@/components/faq-section';
import { FEEDBACK_FAQS } from '@/data/faq';

export function FeedbackClient() {
  const { user, supabase } = useAuth();
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadUnavailable, setLoadUnavailable] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const loadFeedback = useCallback(async () => {
    if (!supabase) throw new Error('Feedback connection unavailable');
    const { data, error } = await supabase.rpc('get_public_feedback', { p_limit: 50 });

    if (error) throw error;

    return ((data as any[]) || []).map((f) => ({
      ...f,
      adminActivityLogs: [],
      adminNotes: '',
    })) as Feedback[];
  }, [supabase]);

  const refreshFeedback = useCallback(() => {
    setIsLoading(true);
    setLoadFailed(false);
    setLoadUnavailable(false);
    setLoadAttempt((attempt) => attempt + 1);
  }, []);

  useEffect(() => {
    let active = true;
    loadFeedback()
      .then((mapped) => {
        if (active) setFeedbacks(mapped);
      })
      .catch((err: any) => {
        if (!active) return;
        const code = err?.code || '';
        const msg = String(err?.message || '');
        if (code === 'PGRST202' || code === '42883' || msg.includes('Could not find the function') || msg.includes('404')) {
          setLoadUnavailable(true);
        } else {
          setLoadFailed(true);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadFeedback, loadAttempt]);

  return (
    <div className="min-h-screen bg-background text-foreground font-sans selection:bg-primary/30 overflow-x-hidden">
      <div className="relative z-10 pt-20 sm:pt-24 pb-24">
        <div className="container mx-auto px-4 sm:px-8">
          <div className="flex flex-col items-center mb-14 sm:mb-20 text-center">
            <Badge variant="outline" className="mb-4 border-primary/30 bg-primary/10 text-accent gap-1.5 py-1 px-3">
              <MessageSquare className="h-3 w-3" aria-hidden="true" />
              Feedback Center
            </Badge>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground mb-3">
              Help Us Improve
            </h1>
            <p className="text-base sm:text-lg text-muted-foreground max-w-2xl mx-auto leading-relaxed">
              Share your ideas, suggest new features, or report a bug. Your feedback helps make MindScape better for everyone.
            </p>
          </div>

          <div className="max-w-6xl mx-auto space-y-20 sm:space-y-28">
            <section id="feedback-form" aria-label="Submit feedback" className="relative">
              <FeedbackForm
                userId={user?.id}
                userName={user?.displayName || undefined}
                userEmail={user?.email || undefined}
              />
            </section>

            <section className="relative pt-14 sm:pt-16 border-t border-border">
              <div className="mb-8 sm:mb-10">
                <h2 className="text-2xl font-bold text-foreground mb-2">Community Insights</h2>
                <p className="text-muted-foreground text-sm">
                  See what other learners are suggesting and follow our progress.
                </p>
              </div>
              {loadUnavailable ? (
                <div className="rounded-lg border border-border p-4">
                  <p role="status" className="text-sm text-muted-foreground">
                    Community feedback is temporarily unavailable while updates are rolled out.
                  </p>
                </div>
              ) : loadFailed ? (
                <div className="rounded-lg border border-border p-4">
                  <p role="alert" className="mb-3 text-sm text-muted-foreground">
                    Could not load community feedback. Please try again.
                  </p>
                  <Button type="button" variant="outline" onClick={refreshFeedback}>
                    Retry
                  </Button>
                </div>
              ) : (
                <FeedbackCards
                  data={feedbacks}
                  onRefresh={refreshFeedback}
                  adminUserId={user?.id || ''}
                  isLoading={isLoading}
                />
              )}
            </section>
          </div>
        </div>

        <FAQSection
          title="Feedback FAQ"
          subtitle="How to submit feedback, report bugs, and suggest features."
          items={FEEDBACK_FAQS}
          showSearch={false}
        />
      </div>
    </div>
  );
}
