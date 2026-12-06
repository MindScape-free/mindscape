'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Sparkles, LogIn, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRouter } from 'next/navigation';
import { useUser } from '@/lib/auth-context';
import { analytics } from '@/lib/tracker';
import { ghostGetMapCount } from '@/lib/ghost-storage';

interface GhostSignupBannerProps {
  /** What triggered the banner — affects messaging */
  trigger?: 'save' | 'expand' | 'quiz' | 'share' | 'limit' | 'auto';
  /** Whether to show immediately or after a delay */
  delay?: number;
}

export function GhostSignupBanner({ trigger = 'auto', delay = 0 }: GhostSignupBannerProps) {
  const { user } = useUser();
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // Don't show for authenticated users
    if (user) return;
    // Don't show if dismissed this session
    if (dismissed) return;

    const timer = setTimeout(() => {
      setVisible(true);
      analytics.trackSignupPromptShown(trigger);
    }, delay);

    return () => clearTimeout(timer);
  }, [user, dismissed, trigger, delay]);

  if (!visible || user) return null;

  const ghostCount = ghostGetMapCount();

  const getMessage = () => {
    switch (trigger) {
      case 'save':
        return 'Sign up to save this mind map to your library';
      case 'expand':
        return 'Create a free account to expand nodes and go deeper';
      case 'quiz':
        return 'Sign up to unlock adaptive quizzes and test your knowledge';
      case 'share':
        return 'Create an account to share your mind maps with others';
      case 'limit':
        return 'You\'ve used your free maps for today. Sign up for unlimited access!';
      default:
        return ghostCount > 0
          ? `You've created ${ghostCount} map${ghostCount > 1 ? 's' : ''}. Sign up to save them permanently!`
          : 'Sign up to save your maps, take quizzes, and unlock unlimited access';
    }
  };

  const handleSignup = () => {
    analytics.trackSignupPromptClicked(trigger);
    // Store current URL so we can redirect back after auth
    if (typeof window !== 'undefined') {
      localStorage.setItem('ms_ghost_return_url', window.location.href);
    }
    router.push('/signup');
  };

  const handleLogin = () => {
    analytics.trackSignupPromptClicked(trigger);
    if (typeof window !== 'undefined') {
      localStorage.setItem('ms_ghost_return_url', window.location.href);
    }
    router.push('/login');
  };

  const handleDismiss = () => {
    setDismissed(true);
    setVisible(false);
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ y: 100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 100, opacity: 0 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="fixed bottom-0 left-0 right-0 z-[100] px-4 pb-4 pointer-events-none"
        >
          <div className="max-w-2xl mx-auto pointer-events-auto">
            <div className="relative flex items-center gap-4 px-6 py-4 rounded-2xl bg-zinc-900/95 border border-primary/20 backdrop-blur-xl shadow-2xl shadow-primary/5">
              {/* Dismiss button */}
              <button
                onClick={handleDismiss}
                className="absolute top-2 right-2 p-1 text-zinc-500 hover:text-zinc-300 transition-colors"
                aria-label="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>

              {/* Icon */}
              <div className="shrink-0 w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-primary" />
              </div>

              {/* Message */}
              <p className="flex-1 text-sm text-zinc-300 pr-8">
                {getMessage()}
              </p>

              {/* Actions */}
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleLogin}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  <LogIn className="w-3.5 h-3.5 mr-1.5" />
                  Log in
                </Button>
                <Button
                  size="sm"
                  onClick={handleSignup}
                  className="bg-primary hover:bg-primary/90 text-white text-xs font-bold px-4"
                >
                  <Zap className="w-3.5 h-3.5 mr-1.5" />
                  Sign up free
                </Button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
