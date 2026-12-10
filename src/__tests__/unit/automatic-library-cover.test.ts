import { act, renderHook } from '@testing-library/react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { queueAutomaticLibraryCover } from '@/lib/automatic-library-cover';
import { generateStudioImage } from '@/lib/image-studio-client';
import { coverJobKey, LIBRARY_COVER_SAVED, useCoverJobs } from '@/lib/image-studio-jobs';

jest.mock('@/lib/image-studio-client', () => ({
  ...jest.requireActual('@/lib/image-studio-client'),
  generateStudioImage: jest.fn(),
}));

const generate = jest.mocked(generateStudioImage);
const imageUrl = 'data:image/png;base64,AA==';
const image = { imageUrl, model: 'clean', modelId: 'clean', provider: 'test' };
const owner = 'owner-a';
const map = 'new-map';

function dbFixture(row: {id: string} | null) {
  const query = {
    update: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
    is: jest.fn().mockReturnThis(), select: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn().mockResolvedValue({ data: row, error: null }),
  };
  const db = { from: jest.fn().mockReturnValue(query) };
  return { client: db as unknown as SupabaseClient, query, db };
}

beforeEach(() => generate.mockReset());

it('shows pending progress in Library and publishes the saved cover to its card', async () => {
  const { client, query, db } = dbFixture({ id: map });
  let complete!: () => void;
  generate.mockImplementation(() => new Promise(resolve => { complete = () => resolve(image); }));
  const listener = jest.fn();
  window.addEventListener(LIBRARY_COVER_SAVED, listener);
  const progress = renderHook(useCoverJobs);
  try {
    let result!: ReturnType<typeof queueAutomaticLibraryCover>;
    act(() => { result = queueAutomaticLibraryCover(client, owner, map, 'Figma'); });
    expect(progress.result.current.has(coverJobKey(owner, map))).toBe(true);
    await expect(queueAutomaticLibraryCover(client, owner, map, 'Figma')).resolves.toBe('skipped');
    expect(generate).toHaveBeenCalledTimes(1);
    await act(async () => { complete(); await expect(result).resolves.toBe('saved'); });
    expect(db.from).toHaveBeenCalledWith('mindmaps');
    expect(query.update).toHaveBeenCalledWith({ thumbnail_url: imageUrl });
    expect(query.eq).toHaveBeenCalledWith('user_id', owner);
    expect(query.is).toHaveBeenCalledWith('thumbnail_url', null);
    expect(listener.mock.calls[0][0].detail).toEqual({ mapId: map, ownerId: owner, imageUrl });
    expect(progress.result.current.has(coverJobKey(owner, map))).toBe(false);
  } finally {
    window.removeEventListener(LIBRARY_COVER_SAVED, listener);
  }
});

it('keeps the fallback on renderer failure and never changes a cover supplied while a job was running', async () => {
  const { client, query } = dbFixture(null);
  generate.mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce(image);
  await expect(queueAutomaticLibraryCover(client, owner, map, 'Topic')).resolves.toBe('failed');
  expect(query.update).not.toHaveBeenCalled();
  await expect(queueAutomaticLibraryCover(client, owner, map, 'Topic')).resolves.toBe('skipped');
});
