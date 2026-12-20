'use client';

import { Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, ChevronDown, Cloud, CloudRain, Compass, Droplets, GitBranch, Loader2, Orbit, Sparkles, Sprout, Sun } from 'lucide-react';
import { AuthForm } from '@/components/auth-form';
import { useAuth } from '@/lib/auth-context';
import { MINDSCAPE_TOUR_URL } from '@/lib/mindscape-tour';
import styles from './login.module.css';

const starBranches = [
  { title: 'Gas and dust', icon: Cloud, color: 'violet', detail: 'Cold gas and dust collapse into a dense knot under their own gravity.' },
  { title: 'Protostar', icon: Orbit, color: 'mint', detail: 'As the cloud collapses, its growing center heats up.' },
  { title: 'Nuclear fusion', icon: Sparkles, color: 'amber', detail: 'When its core gets hot and dense enough, hydrogen starts fusing into helium.' },
] as const;

const topics = {
  stars: { title: 'How stars form', branches: starBranches },
  water: {
    title: 'The water cycle',
    branches: [
      { title: 'Evaporation', icon: Sun, color: 'violet', detail: 'Sunlight warms surface water, and some of it becomes water vapor.' },
      { title: 'Condensation', icon: Cloud, color: 'mint', detail: 'As moist air cools, water vapor condenses into tiny droplets that form clouds.' },
      { title: 'Precipitation', icon: CloudRain, color: 'amber', detail: 'Droplets or ice crystals grow and fall back to Earth as rain or snow.' },
    ],
  },
  seed: {
    title: 'Seed growth',
    branches: [
      { title: 'Soak', icon: Droplets, color: 'violet', detail: 'The seed absorbs water and swells.' },
      { title: 'Root', icon: GitBranch, color: 'mint', detail: 'A root grows down to take up water.' },
      { title: 'Shoot', icon: Sprout, color: 'amber', detail: 'A shoot grows up toward the light.' },
    ],
  },
} as const;

type TopicId = keyof typeof topics;
const topicOptions = Object.entries(topics) as [TopicId, (typeof topics)[TopicId]][];

const STAGE_DELAY_MS = 5000;
const AUTOPLAY_QUERY = '(min-width: 860px) and (prefers-reduced-motion: no-preference)';

function canAutoplayPreview() {
  return window.matchMedia?.(AUTOPLAY_QUERY).matches ?? false;
}

function subscribeToPreviewMotion(onChange: () => void) {
  const query = window.matchMedia?.(AUTOPLAY_QUERY);
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
}

const noServerAutoplay = () => false;

function CanvasPreview() {
  const [topicId, setTopicId] = useState<TopicId>("stars");
  const [stages, setStages] = useState<Partial<Record<TopicId, number>>>({});
  const [manualTopics, setManualTopics] = useState<Partial<Record<TopicId, boolean>>>({});
  const branches = topics[topicId].branches;
  const active = stages[topicId] ?? 0;
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const prefersAutoplay = useSyncExternalStore(subscribeToPreviewMotion, canAutoplayPreview, noServerAutoplay);
  const lastStage = branches.length - 1;
  const playing = prefersAutoplay && !hovered && !focused && !manualTopics[topicId] && active < lastStage;

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        setStages(current => ({ ...current, [topicId]: Math.min((current[topicId] ?? 0) + 1, lastStage) }));
      }
    }, STAGE_DELAY_MS);
    return () => window.clearInterval(timer);
  }, [active, lastStage, playing, topicId]);

  return (
    <div className={styles.preview}
      onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
      <div className={styles.graph} data-topic={topicId} data-color={branches[active].color}>
        <div className={styles.rootNode}>
          <span className={styles.star} aria-hidden="true">
            {branches.map(({ color, icon: StageIcon }, index) => (
              <span key={color} className={styles.starLayer} data-art={color} data-active={active === index}>
                {topicId !== "stars" ? (
                  <StageIcon className={styles.stageArt + " " + styles.otherTopicArt} strokeWidth={1.4} />
                ) : (
                  <svg className={styles.stageArt} viewBox="0 0 64 64">
                  {index === 0 ? (
                <g fill="currentColor">
                  <circle cx="12" cy="37" r="2.1" /><circle cx="17" cy="25" r="1.2" />
                  <circle cx="23" cy="43" r="1.7" /><circle cx="25" cy="19" r="2.2" />
                  <circle cx="31" cy="29" r="1.6" /><circle cx="38" cy="46" r="1.1" />
                  <circle cx="50" cy="22" r="1.4" /><circle cx="48" cy="35" r="2.3" />
                  <circle cx="55" cy="31" r="1.2" />
                </g>
              ) : index === 1 ? (
                <g fill="none" stroke="currentColor" strokeLinecap="round" transform="rotate(-23 32 32)">
                  <ellipse cx="32" cy="32" rx="28" ry="9" opacity=".45" />
                  <ellipse cx="32" cy="32" rx="24" ry="6.5" opacity=".8" />
                  <path d="M12 27c8-5 30-5 40 0M12 37c8 5 30 5 40 0" opacity=".6" />
                </g>
              ) : (
                <g fill="none" stroke="currentColor" strokeLinecap="round">
                  <path d="M32 4v10m0 36v10M4 32h10m36 0h10M12 12l8 8m24 24 8 8M52 12l-8 8M20 44l-8 8" opacity=".75" />
                  <circle cx="32" cy="32" r="26" opacity=".22" strokeDasharray="2 5" />
                </g>
              )}
                  </svg>
                )}
              </span>
            ))}
          </span>
          <label className={styles.topicChooser}>
            <span className="sr-only">Preview topic</span>
            <select value={topicId} onChange={event => setTopicId(event.currentTarget.value as TopicId)}>
              {topicOptions.map(([id, topic]) => <option key={id} value={id}>{topic.title}</option>)}
            </select>
            <ChevronDown size={13} aria-hidden="true" />
          </label>
        </div>
        <svg viewBox="0 0 100 142" preserveAspectRatio="none" className={styles.wires} aria-hidden="true">
          <path data-active={active === 0} d="M0 71 C58 71 42 20 100 20" />
          <path data-active={active === 1} d="M0 71 H100" />
          <path data-active={active === 2} d="M0 71 C58 71 42 122 100 122" />
        </svg>
        <div className={styles.branches} role="group" aria-label="Canvas preview branches">
          {branches.map(({ title, icon: Icon, color }, index) => (
            <button type="button" key={title} data-color={color} aria-pressed={active === index}
              aria-controls="login-preview-detail" onClick={() => {
                setManualTopics(current => ({ ...current, [topicId]: true }));
                setStages(current => ({ ...current, [topicId]: index }));
              }}>
              <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
              <Icon size={16} aria-hidden="true" />{title}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.detail}>
        <p id="login-preview-detail" aria-live={playing ? "off" : "polite"}><strong>{branches[active].title}.</strong> {branches[active].detail}</p>
      </div>
    </div>
  );
}

function getSafeRedirect(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || /[\x00-\x1F\x7F]/.test(value)) {
    return '/';
  }
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://mindscape.local';
    const resolved = new URL(value, base);
    if (resolved.origin !== base) return '/';
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return '/';
  }
}

function SessionStatus({ children }: { children: string }) {
  return (
    <div role="status" className={styles.status}>
      <Loader2 className="size-5 motion-safe:animate-spin text-primary" aria-hidden="true" />
      {children}
    </div>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isUserLoading } = useAuth();
  const redirect = getSafeRedirect(searchParams.get('redirect'));

  useEffect(() => {
    if (!isUserLoading && user) {
      window.location.replace(redirect);
    }
  }, [user, isUserLoading, redirect]);

  if (isUserLoading || user) {
    return <SessionStatus>{user ? 'Opening MindScape…' : 'Checking your session…'}</SessionStatus>;
  }

  return (
    <AuthForm onSuccess={() => router.push(redirect)} headingAs="h1" presentation="page"
      saveGuestMaps={searchParams.get('saveGuestMaps') === '1'} />
  );
}

export default function LoginPage() {
  return (
    <div className={styles.page}>
      <div className={styles.shell}>
        <section className={styles.account} aria-label="MindScape account">
          <div className={styles.accountInner}>
            <div className={styles.formSlot}>
              <Suspense fallback={<SessionStatus>Loading sign-in…</SessionStatus>}>
                <LoginForm />
              </Suspense>
            </div>
            <div className={styles.tour}>
              <Compass size={20} aria-hidden="true" />
              <div>
                <Link href={MINDSCAPE_TOUR_URL} prefetch={false}>
                  Try the Canvas tour <ArrowRight size={15} aria-hidden="true" />
                </Link>
                <p>No sign-in needed for the tour.</p>
              </div>
            </div>
          </div>
        </section>
        <aside className={styles.showcase} aria-label="A look inside MindScape">
          <div className={styles.intro}>
            <div className={styles.brand}><span>A look inside MindScape</span></div>
            <p className={styles.headline}>Turn ideas into <em>interactive mind maps.</em></p>
            <p className={styles.lead}>Start with one question. Follow the branches to see how the answer fits together.</p>
          </div>
          <CanvasPreview />
        </aside>
      </div>
    </div>
  );
}
