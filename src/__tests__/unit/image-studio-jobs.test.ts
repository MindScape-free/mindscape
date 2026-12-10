import { act, renderHook } from '@testing-library/react';
import { coverJobKey, deleteGalleryJob, finishCoverJob, setGalleryJob, startCoverJob, useCoverJobs, useGalleryJobs } from '@/lib/image-studio-jobs';
import type { GeneratedImage } from '@/types/mind-map';

it('keeps cover progress on its own map and prevents duplicate jobs even after Library remounts', () => {
  const ownerCover = coverJobKey('owner-a', 'sample-map');
  const otherCover = coverJobKey('owner-b', 'sample-map');
  const first = renderHook(useCoverJobs);
  act(() => { expect(startCoverJob(ownerCover)).toBe(true); });
  expect(first.result.current.has(ownerCover)).toBe(true);
  expect(first.result.current.has(otherCover)).toBe(false);
  first.unmount();

  const second = renderHook(useCoverJobs);
  expect(second.result.current.has(ownerCover)).toBe(true);
  expect(startCoverJob(ownerCover)).toBe(false);
  act(() => finishCoverJob(ownerCover));
  expect(second.result.current.has(ownerCover)).toBe(false);
});

it('replaces a gallery placeholder in the originating map without exposing it in another map', () => {
  const image: GeneratedImage = { id: 'image', url: '', name: 'Concept', description: '', status: 'generating' };
  const origin = renderHook(() => useGalleryJobs('map-a'));
  const other = renderHook(() => useGalleryJobs('map-b'));
  act(() => setGalleryJob('map-a', image));
  expect(origin.result.current).toEqual([image]);
  expect(other.result.current).toEqual([]);
  origin.unmount();

  const completed: GeneratedImage = { ...image, url: 'data:image/png;base64,AAAA', status: 'completed' };
  act(() => setGalleryJob('map-a', completed));
  const reopened = renderHook(() => useGalleryJobs('map-a'));
  expect(reopened.result.current).toEqual([completed]);
  expect(other.result.current).toEqual([]);
  act(() => deleteGalleryJob('map-a', completed.id));
  expect(reopened.result.current).toEqual([]);
});
