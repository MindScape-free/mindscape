'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Mail, User, Lock, ArrowRight, Eye, EyeOff, Check } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { Icons } from '@/components/icons';
import { logAdminActivity } from '@/lib/tracker';
import signupStyles from '@/components/signup-layout.module.css';

function SignupForm() {
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get('email') || '';
  const emailPreFilled = Boolean(initialEmail);

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [username, setUsername] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const { signUp, signInWithGoogle } = useAuth();
  const router = useRouter();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password || !username.trim()) return;
    if (password !== confirmPassword) {
      toast({ variant: 'destructive', title: 'Passwords do not match', description: 'Please make sure both passwords are the same.' });
      return;
    }
    if (password.length < 6) {
      toast({ variant: 'destructive', title: 'Password too short', description: 'Use at least 6 characters.' });
      return;
    }
    setIsLoading(true);
    try {
      const { error, needsEmailConfirmation } = await signUp(email, password, username.trim());
      if (error) {
        toast({ variant: 'destructive', title: 'Could not create account', description: 'Please check your email and password and try again.' });
        return;
      }
      if (needsEmailConfirmation) {
        toast({ title: 'Check your email', description: 'Confirm your account, then sign in to start creating your first 5 free mind maps — no API key required.' });
        router.push('/login');
        return;
      }
      await logAdminActivity({
        type: 'USER_CREATED',
        targetType: 'user',
        performedByEmail: email,
        details: `New user registered: ${username.trim()} (${email})`,
      });
      toast({ title: 'Account created!' });
      router.push('/');
    } catch {
      toast({ variant: 'destructive', title: 'Could not create account', description: 'Please try again in a moment.' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setIsLoading(true);
    try {
      const { error } = await signInWithGoogle();
      if (error) {
        toast({ variant: 'destructive', title: 'Google sign-in failed', description: 'Please try again.' });
        return;
      }
      toast({ title: 'Welcome to MindScape!' });
      router.push('/');
    } catch {
      toast({ variant: 'destructive', title: 'Google sign-in failed', description: 'Please try again.' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={signupStyles.card}>
      <div className={signupStyles.scope}>
        <form onSubmit={handleSubmit} className={signupStyles.form}>
          <div>
            <h1 className="text-2xl font-bold text-foreground mb-1">Create an account</h1>
            <p className="text-sm text-muted-foreground">Start building and saving your mind maps</p>
          </div>

          <Button
            type="button"
            variant="outline"
            className="w-full h-11 text-foreground"
            onClick={handleGoogleLogin}
            disabled={isLoading}
          >
            {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Icons.google className="mr-2 h-4 w-4" />}
            Continue with Google
          </Button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div>
            <div className="relative flex justify-center text-xs"><span className="bg-card px-3 text-muted-foreground">or continue with email</span></div>
          </div>

          <div className={signupStyles.fields}>
            <div className={signupStyles.field}>
              <label htmlFor="signup-name" className="text-xs font-medium text-foreground">Name</label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <Input
                  id="signup-name"
                  autoComplete="name"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Your name"
                  disabled={isLoading}
                  required
                  minLength={2}
                  maxLength={50}
                  className="h-10 pl-9 bg-background/60 border-border text-foreground placeholder:text-muted-foreground text-sm"
                />
              </div>
            </div>

            <div className={signupStyles.field}>
              <label htmlFor="signup-email" className="text-xs font-medium text-foreground flex items-center gap-2">
                Email
                {emailPreFilled && (
                  <span className="inline-flex items-center text-[10px] text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded-full">
                    <Check className="h-2.5 w-2.5 mr-0.5" aria-hidden="true" />From sign in
                  </span>
                )}
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <Input
                  id="signup-email"
                  autoComplete="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  disabled={isLoading || emailPreFilled}
                  required
                  className="h-10 pl-9 bg-background/60 border-border text-foreground placeholder:text-muted-foreground text-sm"
                />
              </div>
            </div>

            <div className={signupStyles.field}>
              <label htmlFor="signup-password" className="text-xs font-medium text-foreground">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <Input
                  id="signup-password"
                  autoComplete="new-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  disabled={isLoading}
                  required
                  minLength={6}
                  className="h-10 pl-9 pr-10 bg-background/60 border-border text-foreground placeholder:text-muted-foreground text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded-md"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className={signupStyles.field}>
              <label htmlFor="signup-confirm-password" className="text-xs font-medium text-foreground">Confirm Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <Input
                  id="signup-confirm-password"
                  autoComplete="new-password"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat password"
                  disabled={isLoading}
                  required
                  minLength={6}
                  className="h-10 pl-9 bg-background/60 border-border text-foreground placeholder:text-muted-foreground text-sm"
                />
              </div>
            </div>
          </div>

          <Button
            type="submit"
            className="w-full h-11 font-semibold group"
            disabled={isLoading || !username.trim() || !email || !password || !confirmPassword}
          >
            {isLoading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <>
                Create Account
                <ArrowRight className="ml-2 h-4 w-4 group-hover:translate-x-1 transition-transform" aria-hidden="true" />
              </>
            )}
          </Button>

          <div className="text-center">
            <span className="text-xs text-muted-foreground">
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => router.push('/login')}
                className="inline-flex items-center min-h-[28px] px-1.5 text-accent hover:underline font-medium"
                disabled={isLoading}
              >
                Sign in
              </button>
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <div className={signupStyles.page}>
      <Suspense
        fallback={
          <div className="flex items-center justify-center h-48 bg-card rounded-2xl border border-border p-5">
            <Loader2 className="h-6 w-6 animate-spin text-accent" aria-hidden="true" />
          </div>
        }
      >
        <SignupForm />
      </Suspense>
    </div>
  );
}
