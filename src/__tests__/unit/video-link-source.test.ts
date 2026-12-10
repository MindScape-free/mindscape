/** @jest-environment node */
import { getVideoLink, VIDEO_BOTH, VIDEO_TRANSCRIPT } from '@/lib/video-link';
import { extractPublicVideo, parseVideoSubtitles, readVideoPage } from '@/lib/video-link-source';
import { readShortVideo } from '@/lib/video-link-worker';
import { safeFetch } from '@/lib/ssrf-guard';
import { extractWebsiteContent } from '@/app/actions/website';

jest.mock('@/lib/ssrf-guard', () => ({ safeFetch: jest.fn() }));
jest.mock('@/lib/video-link-worker', () => ({ readShortVideo: jest.fn() }));

const fetchMock = jest.mocked(safeFetch);
const worker = jest.mocked(readShortVideo);
const reel = 'https://www.instagram.com/reel/Valid_123/';
const link = getVideoLink(reel)!;
const media = 'https://video.cdninstagram.com/clip.mp4';
const subtitles = 'WEBVTT\n\n00:01.000 --> 00:04.000\nSolar panels turn sunlight into electricity.';
const page = (body: string) => '<link rel="canonical" href="' + reel + '">' + body;
const response = (body: string, type: string) => new Response(body, { headers: { 'Content-Type': type } });
beforeEach(() => jest.resetAllMocks());

it('uses public subtitles before transcription without a model or API key', async () => {
  fetchMock.mockResolvedValueOnce(response(page('<video><track src="/text.vtt" kind="subtitles"></video>'), 'text/html'))
    .mockResolvedValueOnce(response(subtitles, 'text/vtt'));
  const result = await extractWebsiteContent(reel);
  expect(result.title).toContain('Transcript only');
  expect(result.textContent).toContain(VIDEO_TRANSCRIPT);
  expect(result.textContent).toContain('Solar panels');
  expect(worker).not.toHaveBeenCalled();
});

it('automatically uses audio and screen text when a real media source is published without captions', async () => {
  fetchMock.mockResolvedValueOnce(response(page('<meta property="og:video" content="' + media + '">'), 'text/html'))
    .mockResolvedValueOnce(response('media fixture', 'video/mp4'));
  worker.mockImplementationOnce(async (getMedia, needSpeech) => {
    expect(needSpeech).toBe(true);
    expect((await getMedia())?.toString()).toBe('media fixture');
    return { speech: 'Solar cells make a flow of electric current.', screen: 'Sunlight flows into the solar cells.' };
  });
  expect((await extractPublicVideo(link))?.content).toContain(VIDEO_BOTH);
  expect(fetchMock.mock.calls[1][0]).toBe(media);
  expect(fetchMock.mock.calls[1][2]).toBe(0);
});

it('does not read login boilerplate, unrelated canonical pages, or arbitrary embeds', async () => {
  fetchMock.mockResolvedValueOnce(response(page('<meta property="og:description" content="Log in to see Instagram videos">'), 'text/html'));
  expect((await extractWebsiteContent(reel)).success).toBe(false);
  const html = page('<meta property="og:video" content="https://cdninstagram.com.example.org/clip.mp4">');
  expect(readVideoPage(html, link)?.media).toBeUndefined();
  expect(readVideoPage(html.replace('Valid_123', 'Other_123'), link)).toBeNull();
});

it('labels a genuine public caption when the media is unavailable', async () => {
  fetchMock.mockResolvedValueOnce(response(page('<meta property="og:description" content="Solar panels turn sunlight into electricity.">'), 'text/html'));
  expect((await extractPublicVideo(link))?.title).toContain('Caption only');
});

it('keeps usable metadata from a public page that returns a large body', async () => {
  const body = page('<meta property="og:description" content="Solar panels turn sunlight into electricity.">') + ' '.repeat(2 * 1024 * 1024);
  fetchMock.mockResolvedValueOnce(new Response(body, { headers: { 'Content-Type': 'text/html', 'Content-Length': String(body.length) } }));
  expect((await extractPublicVideo(link))?.title).toContain('Caption only');
});

it('recognizes direct media and supported social video pages, not generic news pages', () => {
  expect(getVideoLink('https://example.org/clip.mp4?file=one+two')).toMatchObject({ kind: 'media' });
  expect(getVideoLink('https://www.tiktok.com/@example/video/123456789')).toMatchObject({ kind: 'social' });
  expect(getVideoLink('https://example.org/article')).toBeNull();
  expect(parseVideoSubtitles(subtitles + '\n\n00:05.000 --> 00:09.000\nSolar panels turn sunlight into electricity.')).toBe('Solar panels turn sunlight into electricity.');
  expect(parseVideoSubtitles('<html>Forbidden</html>')).toBe('');
});
