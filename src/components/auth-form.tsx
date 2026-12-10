
'use client';

import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Mail, User, Lock, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useAuth as useSupabaseAuth } from '@/lib/auth-context';
import { Icons } from '@/components/icons';
import { logAdminActivity } from '@/lib/tracker';
import signupStyles from './signup-layout.module.css';

const AUTH_ERRORS: Record<string, string> = {
  'invalid_email': 'Please enter a valid email address',
  'invalid_login': 'Invalid email or password',
  'user_already_exists': 'An account with this email already exists',
  'weak_password': 'Password should be at least 6 characters',
  'popup_closed_by_user': 'Sign-in was cancelled',
  'network_error': 'Network error. Please check your connection',
  'rate_limit': 'Too many attempts. Please try again later',
};

function getAuthErrorMessage(error: any): string {
  if (!error) return 'Something went wrong. Please try again.';
  const message = String(error.message || '').toLowerCase();
  if (message.includes('invalid login') || message.includes('invalid credentials')) return AUTH_ERRORS.invalid_login;
  if (message.includes('already been registered') || message.includes('already exists')) return AUTH_ERRORS.user_already_exists;
  if (message.includes('password')) return AUTH_ERRORS.weak_password;
  if (message.includes('rate limit') || message.includes('too many')) return AUTH_ERRORS.rate_limit;
  if (message.includes('network') || message.includes('fetch')) return AUTH_ERRORS.network_error;
  if (message.includes('email')) return AUTH_ERRORS.invalid_email;
  return 'Could not complete sign in. Please check your details and try again.';
}

function ErrorMessage({ error }: { error: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs"
    >
      <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
      <span>{error}</span>
    </motion.div>
  );
}

function SignupFieldGroup({ aligned, isSignUp, children }: { aligned: boolean; isSignUp: boolean; children: ReactNode }) {
  return aligned ? <div className={signupStyles.pageFields} data-mode={isSignUp ? 'signup' : 'signin'}>{children}</div> : <>{children}</>;
}

export function AuthForm({ onSuccess, headingAs = 'h2', saveGuestMaps = false, presentation = 'card' }: { onSuccess?: () => void; headingAs?: 'h1' | 'h2'; saveGuestMaps?: boolean; presentation?: 'card' | 'page' }) {
  const isPage = presentation === 'page';
  const HeadingTag = headingAs;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [username, setUsername] = useState('');
  const [isEmailLoading, setIsEmailLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const compactSignup = isPage && isSignUp;
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { signIn, signUp, signInWithGoogle, resetPassword, user } = useSupabaseAuth();
  const router = useRouter();
  const { toast } = useToast();
  // logAdminActivity imported directly from @/lib/tracker

  const switchMode = (toSignUp: boolean) => {
    setIsSignUp(toSignUp);
    setError(null);
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;

    if (isSignUp && password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setError(null);
    setIsEmailLoading(true);

    try {
      if (isSignUp) {
        const { error: signUpError, needsEmailConfirmation } = await signUp(email, password, username.trim() || undefined);

        if (signUpError) {
          setError(getAuthErrorMessage(signUpError));
          setIsEmailLoading(false);
          return;
        }

        if (needsEmailConfirmation) {
          toast({ title: 'Check your email', description: 'Confirm your account, then sign in in this browser to save any guest maps that are still here.' });
          switchMode(false);
          return;
        }

        await logAdminActivity({
          type: 'USER_CREATED',
          targetId: user?.id || 'unknown',
          targetType: 'user',
          performedBy: user?.id || 'unknown',
          performedByEmail: email,
          details: `New user registered: ${username.trim() || email}`
        });

        toast({ title: 'Account created successfully!' });
      } else {
        const { error: signInError } = await signIn(email, password, saveGuestMaps);

        if (signInError) {
          setError(getAuthErrorMessage(signInError));
          setIsEmailLoading(false);
          return;
        }

        await logAdminActivity({
          type: 'LOGIN',
          targetId: user?.id || 'unknown',
          targetType: 'user',
          performedBy: user?.id || 'unknown',
          performedByEmail: email,
          details: `Admin/User login: ${email}`
        });

        toast({ title: 'Welcome back!' });
      }
      onSuccess ? onSuccess() : router.back();
    } catch (err: any) {
      setError(getAuthErrorMessage(err));
    } finally {
      setIsEmailLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setIsGoogleLoading(true);
    console.log('[Google Login] Starting OAuth flow...');
    try {
      const result = await signInWithGoogle(isSignUp || saveGuestMaps);
      console.log('[Google Login] Result:', result);

      if (result.error) {
        console.error('[Google Login] Error:', result.error);
        if (!result.error.message?.includes('popup')) {
          setError(getAuthErrorMessage(result.error));
        }
      }
    } catch (err: any) {
      console.error('[Google Login] Catch error:', err);
      if (!err.message?.includes('popup')) {
        setError(getAuthErrorMessage(err));
      }
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;

    setIsEmailLoading(true);
    try {
      const { error: resetError } = await resetPassword(email);

      if (resetError) {
        toast({
          variant: 'destructive',
          title: 'Error',
          description: getAuthErrorMessage(resetError),
        });
      } else {
        toast({
          title: 'Reset email sent',
          description: 'Check your email for the password reset link.',
        });
        setIsResettingPassword(false);
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: getAuthErrorMessage(err),
      });
    } finally {
      setIsEmailLoading(false);
    }
  };

  const anyLoading = isEmailLoading || isGoogleLoading;
  const nameField = isSignUp ? (
    <div className={compactSignup ? signupStyles.field : "space-y-1"}>
      <label htmlFor="auth-name" className="text-xs font-medium text-foreground">Name</label>
      <div className="relative">
        <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          id="auth-name"
          type="text"
          autoComplete="name"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Optional"
          disabled={isEmailLoading}
          className="h-9 pl-9 text-sm"
        />
      </div>
    </div>
  ) : null;

  return (
    <div className="relative">
      <div data-page-signup={compactSignup || undefined} className={isPage ? signupStyles.scope : 'relative clay-card rounded-[2rem] p-6'}>
        <div className="relative">
          {isResettingPassword ? (
            <form onSubmit={handleResetPassword} className="space-y-6">
              <div className="mb-6">
                <HeadingTag className="text-2xl font-bold text-foreground mb-2">Reset Password</HeadingTag>
                <p className="text-sm text-muted-foreground">Enter your email to receive a reset link</p>
              </div>

              <div className="space-y-2">
                <label htmlFor="auth-reset-email" className="text-sm font-medium text-foreground">Email</label>
                <Input
                  id="auth-reset-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  disabled={isEmailLoading}
                  required
                  className="h-12"
                />
              </div>

              <Button
                type="submit"
                className="w-full h-12"
                disabled={isEmailLoading}
              >
                {isEmailLoading && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                Send Reset Link
              </Button>

              <button
                type="button"
                onClick={() => setIsResettingPassword(false)}
                className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors rounded-lg py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                disabled={isEmailLoading}
              >
                Back to Login
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className={isPage ? undefined : isSignUp ? 'space-y-3.5' : 'space-y-5'}>
              <div className={isPage ? undefined : `text-center ${isSignUp ? 'mb-1' : 'mb-6'}`}>
                <HeadingTag className={`font-bold text-foreground ${isPage ? 'mb-1.5 text-3xl tracking-tight' : isSignUp ? 'text-2xl mb-1' : 'text-3xl mb-2'}`}>
                  {isSignUp ? 'Create an account' : isPage ? 'Sign in' : 'Welcome back'}
                </HeadingTag>
                <p className={`text-muted-foreground ${isPage || isSignUp ? 'text-sm' : 'text-base'}`}>
                  {isPage
                    ? saveGuestMaps
                      ? 'Sign in or create an account to save the guest maps still in this browser.'
                      : 'Keep your mind maps in one place.'
                    : isSignUp ? 'Start your knowledge journey today' : 'Sign in to access your mind maps'}
                </p>
              </div>

              <Button
                type="button"
                variant="outline"
                className={`w-full ${isSignUp ? 'h-10 text-sm' : 'h-12'}`}
                onClick={handleGoogleLogin}
                disabled={isGoogleLoading || isEmailLoading}
              >
                {isGoogleLoading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Icons.google className="mr-2 h-4 w-4" />
                )}
                Continue with Google
              </Button>

              <AnimatePresence>
                {error && <ErrorMessage error={error} />}
              </AnimatePresence>

              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-white/5" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="px-3 text-muted-foreground bg-card rounded-full">
                    or continue with email
                  </span>
                </div>
              </div>

              <SignupFieldGroup aligned={isPage} isSignUp={isSignUp}>
                {nameField}

                <div className={isPage ? signupStyles.field : isSignUp ? 'space-y-1' : 'space-y-2'}>
                  <label htmlFor="auth-email" className={`font-medium text-foreground ${isSignUp ? 'text-xs' : 'text-sm'}`}>Email</label>
                  <div className="relative">
                    <Mail className={`absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground ${isPage || isSignUp ? 'h-4 w-4' : 'h-5 w-5'}`} />
                    <Input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      disabled={isEmailLoading}
                      required
                      className={`pl-9 ${isSignUp ? 'h-9 text-sm' : 'h-12 pl-10'}`}
                    />
                  </div>
                </div>

                <div className={isPage ? signupStyles.field : isSignUp ? 'space-y-1' : 'space-y-2'}>
                  <div className="flex justify-between items-center">
                    <label htmlFor="auth-password" className={`font-medium text-foreground ${isSignUp ? 'text-xs' : 'text-sm'}`}>Password</label>
                    {!isSignUp && (
                      <button
                        type="button"
                        onClick={() => setIsResettingPassword(true)}
                        className="inline-flex min-h-[24px] items-center px-1.5 text-xs text-purple-400 hover:text-purple-300 transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {isPage ? "Forgot password?" : "Forgot?"}
                      </button>
                    )}
                  </div>
                  <div className="relative" data-password-field>
                    <Lock className={`absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground ${isPage || isSignUp ? 'h-4 w-4' : 'h-5 w-5'}`} />
                    <Input
                      id="auth-password"
                      autoComplete={isSignUp ? "new-password" : "current-password"}
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      disabled={isEmailLoading}
                      required
                      minLength={6}
                      className={`pl-9 pr-9 ${isSignUp ? 'h-9 text-sm' : 'h-12 pl-10 pr-10'}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className={isPage || isSignUp ? 'h-4 w-4' : 'h-5 w-5'} /> : <Eye className={isPage || isSignUp ? 'h-4 w-4' : 'h-5 w-5'} />}
                    </button>
                  </div>
                </div>

                {isSignUp && (
                  <div className={compactSignup ? signupStyles.field : "space-y-1"}>
                    <label htmlFor="auth-confirm-password" className="text-xs font-medium text-foreground">Confirm Password</label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="auth-confirm-password"
                        autoComplete="new-password"
                        type={showPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        disabled={isEmailLoading}
                        required
                        minLength={6}
                        className="h-9 pl-9 text-sm"
                      />
                    </div>
                  </div>
                )}
              </SignupFieldGroup>

              <Button
                type="submit"
                className={`w-full ${isSignUp ? 'h-10' : 'h-12'}`}
                disabled={anyLoading}
              >
                {isEmailLoading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <>
                    {isSignUp ? 'Create Account' : 'Sign In'}
                    <ArrowRight className="ml-2 h-4 w-4 group-hover:translate-x-1 transition-transform" />
                  </>
                )}
              </Button>

              {isPage ? (
                <div className={signupStyles.pageSwitch}>
                  <span className="text-muted-foreground">{isSignUp ? "Already registered?" : "New to MindScape?"}</span>
                  <button type="button" onClick={() => switchMode(!isSignUp)}
                    className="rounded-md font-medium text-foreground hover:text-purple-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {isSignUp ? "Sign in" : "Sign up"}
                  </button>
                </div>
              ) : isSignUp ? (
                <div className="text-center">
                  <span className="text-xs text-muted-foreground">
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode(false)}
                      className="inline-flex min-h-[24px] items-center px-1.5 rounded text-foreground hover:text-purple-400 transition-colors font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Sign in
                    </button>
                  </span>
                </div>
              ) : (
                <div className="text-center pt-2">
                  <span className="text-sm text-muted-foreground">
                    Don&apos;t have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode(true)}
                      className="inline-flex min-h-[24px] items-center px-1.5 rounded text-foreground hover:text-purple-400 transition-colors font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Sign up
                    </button>
                  </span>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
