import { generateMetadata } from '@/app/canvas/page';
import { getSupabaseClient } from '@/lib/supabase-db';
import type { ResolvingMetadata } from 'next';

jest.mock('@/app/canvas/CanvasClient', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/home/mindscape-canvas-tour', () => ({ MindScapeCanvasTour: () => null }));
jest.mock('@/lib/supabase-db', () => ({ getSupabaseClient: jest.fn() }));

const id = '72b4d6e5-a1b2-4a16-a19a-41cd485dbd8f';
const metadata = (params: Record<string, string | string[] | undefined>) =>
  generateMetadata({ searchParams: Promise.resolve(params) }, Promise.resolve({}) as ResolvingMetadata);
const query = {
  from: jest.fn().mockReturnThis(), select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(),
  abortSignal: jest.fn().mockReturnThis(), maybeSingle: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getSupabaseClient).mockReturnValue(query as unknown as ReturnType<typeof getSupabaseClient>);
});

test.each([{ mapId: id }, { sharedMapId: 'share_' + id }, { publicMapId: [id, id] }, { tour: 'mindscape' }])
('does not query Supabase during metadata generation for %o', async params => {
  expect((await metadata(params)).title).toBeTruthy();
  expect(getSupabaseClient).not.toHaveBeenCalled();
});

test.each([{ publicMapId: id }, { mapId: 'public_' + id }])('keeps preview metadata for public links: %o', async params => {
  query.maybeSingle.mockResolvedValue({ data: { topic: 'Stars', summary: 'How stars form.' } });
  const result = await metadata(params);
  expect(query.eq).toHaveBeenCalledWith('id', id);
  expect(query.abortSignal).toHaveBeenCalledTimes(1);
  expect(result.openGraph?.title).toMatch(/Stars/);
  expect(result.alternates?.canonical).toContain('publicMapId=' + id);
});

test('falls back to generic metadata when a public lookup fails', async () => {
  query.maybeSingle.mockRejectedValue(new Error('network unavailable'));
  expect((await metadata({ publicMapId: id })).title).toMatch(/Mind Map Canvas/);
});

test.each([
  [{ topic: 'The water cycle' }, 'The water cycle - Mind Map'],
  [{}, 'Mind Map Canvas'],
] as const)('lets the root layout add the brand exactly once: %o', async (params, title) => {
  expect((await metadata(params)).title).toBe(title);
});
