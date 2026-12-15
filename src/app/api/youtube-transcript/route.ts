import { NextRequest, NextResponse } from 'next/server';
import { fetchTranscript, getVideoMetadata } from '@/utils/youtube/transcript';
import { withRateLimit } from '@/lib/api-wrapper';
import { verifyApiUser } from '@/lib/supabase-server';

const YOUTUBE_VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

export const GET = withRateLimit(async (req: NextRequest) => {
  const auth = await verifyApiUser(req);
  if (!auth.authorized || !auth.uid) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const videoId = searchParams.get('videoId')?.trim();

  if (!videoId || !YOUTUBE_VIDEO_ID_REGEX.test(videoId)) {
    return NextResponse.json({ error: 'Valid YouTube video ID is required' }, { status: 400 });
  }

  const [transcript, metadata] = await Promise.all([
    fetchTranscript(videoId).catch(() => null),
    getVideoMetadata(videoId).catch(() => null)
  ]);

  if (!transcript?.trim()) {
    return NextResponse.json(
      { error: 'No usable transcript. Try pasting the transcript or a note.' },
      { status: 422 }
    );
  }

  return NextResponse.json({
    title: metadata?.title || 'YouTube Video',
    transcript: transcript
  });
}, 'youtube');
