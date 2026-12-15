'use client';

import { memo, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Clock, Flame, Image as ImageIcon, Layers, Map as MapIcon, Search, Shield, Users,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';

interface DirectoryUser {
  id: string;
  displayName?: string | null;
  email?: string | null;
  photoURL?: string | null;
  createdAt?: string | null;
  lastActive?: string | null;
  isAdmin?: boolean;
  isTestAccount?: boolean;
  statistics?: {
    totalMapsCreated?: number;
    totalNodes?: number;
    totalImagesGenerated?: number;
    currentStreak?: number;
    totalStudyTimeMinutes?: number;
    lastActiveDate?: string | null;
  } | null;
}

interface UsersTabProps {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  sortBy: string;
  setSortBy: (sort: string) => void;
  filteredUsers: DirectoryUser[];
  testUsers?: DirectoryUser[];
  isLoading: boolean;
  setSelectedUser: (user: DirectoryUser) => void;
  setIsUserDetailOpen: (open: boolean) => void;
}

const PER_PAGE = 20;
const sortOptions = [
  { value: 'latest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'a-z', label: 'Name A–Z' },
];
const countFormat = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const nameOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

function dateOf(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function displayName(user: DirectoryUser) {
  return user.displayName?.trim() || user.email?.split('@')[0] || 'Unnamed user';
}

function UserCard({ user, onSelect }: { user: DirectoryUser; onSelect: () => void }) {
  const name = displayName(user);
  const admin = user.isAdmin === true;
  const stats = user.statistics;
  const activity = dateOf(stats?.lastActiveDate) ?? dateOf(user.lastActive);
  const created = dateOf(user.createdAt);
  const minutes = stats?.totalStudyTimeMinutes ?? 0;
  const metrics = [
    { Icon: MapIcon, label: 'Maps', value: countFormat.format(stats?.totalMapsCreated ?? 0) },
    { Icon: Layers, label: 'Nodes', value: countFormat.format(stats?.totalNodes ?? 0) },
    { Icon: ImageIcon, label: 'Images', value: countFormat.format(stats?.totalImagesGenerated ?? 0) },
    { Icon: Flame, label: 'Streak', value: (stats?.currentStreak ?? 0) > 0 ? `${stats?.currentStreak}d` : '0d' },
  ];

  return (
    <button
      type="button"
      aria-label={`View details for ${name}`}
      onClick={onSelect}
      className="group flex h-full w-full min-w-0 flex-col rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/45 hover:bg-secondary/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex min-w-0 items-start gap-3">
        <Avatar className="size-10 shrink-0 rounded-xl border border-border">
          <AvatarImage src={user.photoURL ?? undefined} alt="" className="object-cover" />
          <AvatarFallback className="rounded-xl bg-violet-500/15 text-sm font-semibold text-accent">
            {name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-semibold text-foreground [overflow-wrap:anywhere]" title={name}>{name}</p>
          <p className="truncate text-xs text-muted-foreground" title={user.email ?? undefined}>{user.email || 'No email on file'}</p>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-xs font-medium ${admin || user.isTestAccount ? 'border-primary/20 bg-primary/10 text-accent' : 'border-border bg-muted text-muted-foreground'}`}>
          {admin && <Shield className="size-3" aria-hidden="true" />}
          {admin ? 'Admin' : user.isTestAccount ? 'Test account' : 'Member'}
        </span>
      </div>

      <div className="mt-4 grid w-full grid-cols-2 gap-x-2 gap-y-3 rounded-xl bg-muted/55 p-3 min-[380px]:grid-cols-4" role="group" aria-label="Learning stats">
        {metrics.map(({ Icon, label, value }) => (
          <div key={label} className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Icon className="size-3.5 shrink-0 text-accent" aria-hidden="true" />{label}
            </span>
            <span className="mt-1 block text-base font-semibold leading-none tabular-nums text-foreground">{value}</span>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Clock className="size-3.5" aria-hidden="true" />
          {minutes >= 60 ? `${(minutes / 60).toFixed(1)}h studied` : `${minutes}m studied`}
        </span>
        {created && <span>Account created <time dateTime={created.toISOString()}>{dateFormat.format(created)}</time></span>}
      </div>

      <div className="mt-auto pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
          <span className="text-muted-foreground">
            {activity ? <>Recorded activity: <time dateTime={activity.toISOString()}>{dateFormat.format(activity)}</time></> : 'No recorded activity'}
          </span>
          <span className="inline-flex items-center gap-1 font-semibold text-accent group-hover:text-white">
            View details <ChevronRight className="size-4" aria-hidden="true" />
          </span>
        </div>
      </div>
    </button>
  );
}

const UsersTabInner = ({
  searchTerm, setSearchTerm, sortBy, setSortBy, filteredUsers, testUsers, isLoading,
  setSelectedUser, setIsUserDetailOpen,
}: UsersTabProps) => {
  const [page, setPage] = useState(1);
  const [directory, setDirectory] = useState<'registered' | 'tests'>('registered');
  const directoryRef = useRef<HTMLElement>(null);
  const showingTests = directory === 'tests' && !!testUsers?.length;
  const accounts = showingTests && testUsers ? testUsers : filteredUsers;
  const needle = searchTerm.trim().toLowerCase();
  const sortedUsers = useMemo(() => accounts.filter(user => !needle
    || displayName(user).toLowerCase().includes(needle)
    || user.email?.toLowerCase().includes(needle)).sort((a, b) => {
    if (sortBy === 'a-z') return nameOrder.compare(displayName(a), displayName(b));
    const aDate = dateOf(a.createdAt)?.getTime();
    const bDate = dateOf(b.createdAt)?.getTime();
    if (aDate == null) return bDate == null ? 0 : 1;
    if (bDate == null) return -1;
    return sortBy === 'oldest' ? aDate - bDate : bDate - aDate;
  }), [accounts, needle, sortBy]);
  const total = sortedUsers.length;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const currentPage = Math.min(page, pages);
  const start = (currentPage - 1) * PER_PAGE;
  const shown = sortedUsers.slice(start, start + PER_PAGE);

  function goToPage(next: number) {
    setPage(next);
    directoryRef.current?.scrollIntoView?.({ block: 'start' });
  }

  return (
    <section ref={directoryRef} aria-labelledby="admin-user-directory" className="min-w-0 scroll-mt-20 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-5 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div>
          <h2 id="admin-user-directory" className="text-xl font-semibold tracking-tight text-foreground">User directory</h2>
          <p className="mt-1 text-sm text-muted-foreground">Browse accounts and open a user to see their activity and details.</p>
        </div>
        <div className="flex w-full flex-col gap-3 min-[520px]:flex-row lg:w-auto">
          <label className="min-w-0 flex-1">
            <span className="mb-1.5 block text-xs font-medium text-zinc-300">Search users</span>
            <span className="relative block">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                value={searchTerm}
                onChange={event => { setSearchTerm(event.target.value); setPage(1); }}
                placeholder="Name or email"
                className="h-10 w-full min-w-0 rounded-lg border border-input bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:w-56"
              />
            </span>
          </label>
          <label className="shrink-0">
            <span className="mb-1.5 block text-xs font-medium text-zinc-300">Sort by</span>
            <select
              value={sortBy}
              onChange={event => { setSortBy(event.target.value); setPage(1); }}
              className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {sortOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
        </div>
      </div>

      {!!testUsers?.length && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="group" aria-label="Account directory" className="flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
            <Button type="button" variant={showingTests ? 'ghost' : 'secondary'} aria-pressed={!showingTests}
              onClick={() => { setDirectory('registered'); setPage(1); }}>
              Registered ({filteredUsers.length})
            </Button>
            <Button type="button" variant={showingTests ? 'secondary' : 'ghost'} aria-pressed={showingTests}
              onClick={() => { setDirectory('tests'); setPage(1); }}>
              Test accounts ({testUsers.length})
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Test accounts are excluded from registered totals.</p>
        </div>
      )}

      {isLoading ? (
        <div aria-busy="true" aria-label="Loading users" role="status" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="h-52 rounded-2xl border border-border bg-card motion-safe:animate-pulse" />
          ))}
        </div>
      ) : total === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-white/15 px-4 py-12 text-center">
          <Users className="size-7 text-violet-300" aria-hidden="true" />
          <p className="font-semibold text-foreground">{searchTerm.trim() ? 'No matching users' : 'No users yet'}</p>
          <p className="text-sm text-muted-foreground">{searchTerm.trim() ? 'Try another name or email address.' : 'Accounts will appear here after people sign up.'}</p>
        </div>
      ) : (
        <>
          <p role="status" className="text-sm text-muted-foreground">Showing {start + 1}–{start + shown.length} of {total} {total === 1 ? 'user' : 'users'}</p>
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {shown.map(user => (
              <li key={user.id} className="min-w-0">
                <UserCard user={user} onSelect={() => { setSelectedUser(user); setIsUserDetailOpen(true); }} />
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <nav aria-label="User directory pages" className="flex flex-wrap items-center justify-center gap-3">
              <Button type="button" variant="outline" disabled={currentPage === 1} onClick={() => goToPage(currentPage - 1)}>
                <ChevronLeft className="size-4" aria-hidden="true" /> Previous
              </Button>
              <span className="text-sm tabular-nums text-muted-foreground">Page {currentPage} of {pages}</span>
              <Button type="button" variant="outline" disabled={currentPage === pages} onClick={() => goToPage(currentPage + 1)}>
                Next <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            </nav>
          )}
        </>
      )}
    </section>
  );
};

export const UsersTab = memo(UsersTabInner);
