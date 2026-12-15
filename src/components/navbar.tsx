'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { Button } from './ui/button';
import { usePathname, useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { 
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarImage, AvatarFallback } from './ui/avatar';
import { User, LogOut, Menu, MessageSquare, Monitor, Smartphone } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Skeleton } from './ui/skeleton';
import { motion } from 'framer-motion';
import { usePrefersReducedMotion } from './ui/use-reduced-motion';
import { Icons } from './icons';
import { cn } from '@/lib/utils';
import { NotificationCenter } from './notification-center';
import { useAIConfig } from '@/contexts/ai-config-context';
import { useDesktopView } from '@/hooks/use-desktop-view';

export function Navbar() {
  const { user, isUserLoading, isAdmin, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const isCanvasPage = pathname === '/canvas';
  const { config, resetConfig, pollenBalance, isBalanceLoading } = useAIConfig();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { desktopView, setDesktopView } = useDesktopView(pathname);
  const mobileMenuButton = useRef<HTMLButtonElement>(null);
  const mobileViewButton = useRef<HTMLButtonElement>(null);
  const switchingToDesktop = useRef(false);
  const shouldReduceMotion = usePrefersReducedMotion();

  const displayName = user?.displayName || 'User';

  const navItems = [
    { href: '/', label: 'Home' },
    { href: '/library', label: 'Library' },
    { href: '/agents', label: 'Agents' },
    { href: '/community', label: 'Community' },
    { href: '/faq', label: 'FAQ' },
    ...(isAdmin ? [{ href: '/admin', label: 'Admin' }] : []),
  ];

  const handleLogout = async () => {
    await signOut();
    resetConfig();
    router.push('/');
  };

  const renderUserAuth = () => {
    if (isUserLoading) {
      return <Skeleton className="h-10 w-10 rounded-full bg-secondary" />;
    }

    if (user) {
      return (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              aria-label="Account menu"
              className="relative h-10 w-10 rounded-full"
            >
              <Avatar className="h-10 w-10 border-2 border-primary/50">
                <AvatarImage
                  src={user.photoURL ?? ''}
                  alt={displayName}
                />
                <AvatarFallback className="bg-secondary">
                  <User className="h-5 w-5" />
                </AvatarFallback>
              </Avatar>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56" align="end" forceMount>
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-medium leading-none">
                  {displayName}
                </p>
                <p className="text-xs leading-none text-muted-foreground">
                  {user.email}
                </p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => router.push('/profile')}>
              <User className="mr-2 h-4 w-4" />
              <span>Profile</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => router.push('/feedback')}>
              <MessageSquare className="mr-2 h-4 w-4" />
              <span>Feedback</span>
            </DropdownMenuItem>

            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleLogout}>
              <LogOut className="mr-2 h-4 w-4" />
              <span>Log out</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }

    if (pathname === '/login') return null;
    return (
      <Button asChild className="rounded-xl clay-btn-primary px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm text-white shrink-0">
        <Link href="/login">Login</Link>
      </Button>
    );
  };

  return (
    <>
    {isCanvasPage && <div aria-hidden="true" className="h-[var(--navbar-height)]" />}
    <header className={cn("top-0 z-[100] w-full px-2 sm:px-4 py-3 pointer-events-none", isCanvasPage ? "fixed inset-x-0" : "sticky")}>
      <div
        aria-hidden="true"
        data-testid="navbar-top-scrim"
        className="pointer-events-none absolute inset-x-0 top-0 h-[76px] -z-10 bg-gradient-to-b from-[#07080e]/95 via-[#07080e]/75 to-transparent"
      />
      <div className="mx-auto max-w-7xl w-full pointer-events-auto">
        <div className="relative overflow-hidden rounded-3xl clay-navbar">
          <div className="flex h-14 items-center justify-between gap-1 sm:gap-2 px-2.5 sm:px-6">
            {/* Left Section: Logo & Brand */}
            <div className="flex min-w-0 flex-1 items-center justify-start">
              <Link href="/" className="group flex min-w-0 items-center gap-1.5 sm:gap-3 transition-opacity">
                {/* Refined Glass Icon with Soft Glow */}
                <div className="relative shrink-0">
                  {/* External Aura Glow - Softened */}
                  <div className="absolute inset-0 rounded-full bg-primary/0 blur-[20px] transition-all duration-500 group-hover:bg-primary/15" />

                  <div className="relative h-8 w-8 sm:h-10 sm:w-10 flex items-center justify-center rounded-xl sm:rounded-2xl clay-btn transition-all duration-500 group-hover:border-primary/50 overflow-hidden">
                    {/* Inner Content Tint */}
                    <div className="absolute inset-0 bg-primary/0 transition-all duration-500 group-hover:bg-primary/5" />

                    {/* Icon */}
                    <div className="relative z-10 p-1 sm:p-1.5">
                      <Icons.logo className="h-5 w-5 sm:h-6 sm:w-6 transition-all duration-500 group-hover:drop-shadow-[0_0_10px_rgba(139,92,246,0.8)]" />
                    </div>
                  </div>
                </div>

                {/* Brand Name */}
                <span className="text-base sm:text-xl font-black text-white tracking-wider sm:tracking-widest font-orbitron truncate">
                  Mind<span className="text-primary group-hover:text-accent transition-colors duration-500">Scape</span>
                </span>
              </Link>
            </div>

            {/* Center Section: Navigation */}
            <nav aria-label="Main navigation" className="hidden lg:flex shrink-0 items-center gap-1 rounded-2xl bg-white/[0.04] border border-white/[0.09] shadow-inner p-1">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={pathname === item.href ? 'page' : undefined}
                  className={cn(
                    "relative rounded-xl px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    pathname === item.href
                      ? "text-white"
                      : "text-zinc-400 hover:text-zinc-100"
                  )}
                >
                  {pathname === item.href && (
                    shouldReduceMotion ? (
                      <span className="absolute inset-0 z-0 rounded-xl bg-white/[0.11] backdrop-blur-md border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]" />
                    ) : (
                      <motion.span
                        layoutId="navbar-highlight"
                        className="absolute inset-0 z-0 rounded-xl bg-white/[0.11] backdrop-blur-md border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
                        transition={{ type: 'spring', stiffness: 350, damping: 30 }}
                      />
                    )
                  )}
                  <span className="relative z-10">{item.label}</span>
                </Link>
              ))}
            </nav>

            {/* Right Section: Auth & Profile */}
            <div className="flex shrink-0 lg:flex-1 lg:min-w-0 items-center justify-end gap-1 sm:gap-2 xl:gap-3">
              {user && config.provider === 'pollinations' && (
                <div className="hidden sm:flex items-center gap-1 p-1 rounded-2xl clay-inset">
                  <Link
                    href="/profile?tab=lab"
                    aria-label={pollenBalance !== null ? `Pollen balance: ${pollenBalance.toLocaleString()}` : 'Pollen balance'}
                    className="flex items-center gap-2 px-2.5 py-1 rounded-xl text-violet-400 hover:bg-violet-500/10 transition-all group min-w-[70px] justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span aria-hidden="true" className="text-base group-hover:scale-110 transition-transform inline-block">🍄</span>
                    {isBalanceLoading ? (
                      <div className="h-4 w-10 bg-violet-500/20 animate-pulse rounded" />
                    ) : pollenBalance !== null ? (
                      <span className="text-xs font-black tracking-wider font-orbitron">
                        {pollenBalance.toLocaleString()}
                      </span>
                    ) : (
                      <span className="text-[10px] font-black text-violet-300/70">--</span>
                    )}
                  </Link>
                </div>
              )}
              <NotificationCenter />
              {renderUserAuth()}

              {desktopView && (
                <Button
                  ref={mobileViewButton}
                  type="button"
                  variant="ghost"
                  aria-label="Switch to Mobile view"
                  className="h-10 w-10 shrink-0 gap-1.5 rounded-xl clay-btn text-xs sm:w-auto sm:px-3"
                  onClick={() => {
                    setDesktopView(false);
                    requestAnimationFrame(() => mobileMenuButton.current?.focus({ preventScroll: true }));
                  }}
                >
                  <Smartphone aria-hidden="true" className="size-4" />
                  <span className="hidden sm:inline">Mobile view</span>
                </Button>
              )}

              {/* Mobile Hamburger Menu */}
              <div className="lg:hidden">
                <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
                  <SheetTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      ref={mobileMenuButton}
                      aria-label="Open navigation menu"
                      className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl clay-btn text-white"
                    >
                      <Menu className="h-5 w-5" />
                    </Button>
                  </SheetTrigger>
                  <SheetContent
                    side="right"
                    aria-describedby={undefined}
                    className="flex w-[min(300px,85vw)] flex-col gap-0 overflow-y-auto p-0"
                    onCloseAutoFocus={(event) => {
                      if (!switchingToDesktop.current) return;
                      switchingToDesktop.current = false;
                      event.preventDefault();
                      mobileViewButton.current?.focus({ preventScroll: true });
                    }}
                  >
                    <SheetHeader className="p-6 border-b border-white/5">
                      <SheetTitle className="text-left">
                        <div className="flex items-center gap-3">
                          <div className="h-8 w-8 flex items-center justify-center rounded-xl bg-zinc-900 border border-white/10 shadow-2xl">
                            <Icons.logo className="h-5 w-5" />
                          </div>
                          <span className="text-lg font-black text-white tracking-widest font-orbitron">
                            Mind<span className="text-violet-400">Scape</span>
                          </span>
                        </div>
                      </SheetTitle>
                    </SheetHeader>
                    {!desktopView && (
                      <div className="px-4 pt-4">
                        <Button
                          type="button"
                          variant="outline"
                          aria-describedby="desktop-view-description"
                          className="h-auto min-h-11 w-full justify-start gap-2.5 rounded-xl px-3"
                          onClick={() => {
                            switchingToDesktop.current = true;
                            setIsMobileMenuOpen(false);
                            setDesktopView(true);
                          }}
                        >
                          <Monitor aria-hidden="true" className="size-4 text-violet-300" />
                          Desktop view
                        </Button>
                        <p id="desktop-view-description" className="mt-2 px-1 text-xs leading-relaxed text-zinc-400">
                          Use the wider layout. Pinch to zoom if needed.
                        </p>
                      </div>
                    )}
                      <div className="flex flex-col py-4">
                        {navItems.map((item) => (
                          <Link
                            key={item.href}
                            href={item.href}
                            aria-current={pathname === item.href ? 'page' : undefined}
                            onClick={() => setIsMobileMenuOpen(false)}
                            className={cn(
                              "flex items-center px-6 py-3.5 text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              pathname === item.href
                                ? "bg-primary/15 text-violet-300 border-r-2 border-primary"
                                : "text-zinc-400 hover:bg-white/5 hover:text-white"
                            )}
                          >
                            {item.label}
                          </Link>
                        ))}
                        

                      </div>

                    <div className="mt-auto p-6 border-t border-white/5">
                      <p className="text-[10px] font-medium text-zinc-400 uppercase tracking-[0.2em]">
                        &copy; 2026 MindScape AI
                      </p>
                    </div>
                  </SheetContent>
                </Sheet>
              </div>
            </div>
          </div>

          {/* Subtle Bottom Glow Strip */}
          <div className="absolute bottom-0 left-0 h-[1px] w-full bg-gradient-to-r from-transparent via-primary/40 to-transparent opacity-50" />
        </div>
      </div>

    </header>
    </>
  );
}
