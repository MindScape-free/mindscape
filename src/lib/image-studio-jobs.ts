'use client';

import { useSyncExternalStore } from 'react';
import type { GeneratedImage } from '@/types/mind-map';

const emptyImages: readonly GeneratedImage[] = [];
const emptyCovers: ReadonlySet<string> = new Set();
let coverJobs = emptyCovers;
export const LIBRARY_COVER_SAVED = 'mindscape:library-cover-saved';
const galleryJobs = new Map<string, readonly GeneratedImage[]>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notify() {
  listeners.forEach(listener => listener());
}

export function coverJobKey(userId: string, mapId: string) {
  return JSON.stringify([userId, mapId]);
}

export function startCoverJob(key: string) {
  if (coverJobs.has(key)) return false;
  coverJobs = new Set(coverJobs).add(key);
  notify();
  return true;
}

export function finishCoverJob(key: string) {
  const next = new Set(coverJobs);
  next.delete(key);
  coverJobs = next;
  notify();
}

export function useCoverJobs() {
  return useSyncExternalStore(subscribe, () => coverJobs, () => emptyCovers);
}

export function setGalleryJob(scope: string, image: GeneratedImage) {
  const current = galleryJobs.get(scope) || emptyImages;
  galleryJobs.set(scope, current.some(item => item.id === image.id)
    ? current.map(item => item.id === image.id ? image : item)
    : [...current, image]);
  notify();
}

export function deleteGalleryJob(scope: string, id: string) {
  const current = galleryJobs.get(scope);
  if (!current) return;
  const next = current.filter(item => item.id !== id);
  if (next.length) galleryJobs.set(scope, next);
  else galleryJobs.delete(scope);
  notify();
}

export function useGalleryJobs(scope: string) {
  return useSyncExternalStore(subscribe, () => galleryJobs.get(scope) || emptyImages, () => emptyImages);
}
