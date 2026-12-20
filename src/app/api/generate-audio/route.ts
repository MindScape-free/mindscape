import { withLegacyQuota, estimateLegacyTokens, LegacyQuotaError } from '@/lib/legacy-agent-quota';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonSafe } from '@/lib/api-wrapper';
import { verifyApiUser } from '@/lib/supabase-server';
import { rateLimit, createRateLimitResponse } from '@/lib/rate-limit';

const GenerateAudioInputSchema = z.object({
    text: z.string().trim().min(1, 'Text is required').max(5000, 'Text exceeds maximum length of 5000 characters'),
    voice: z.string().trim().min(1).max(32).regex(/^[a-z0-9_-]+$/i, 'Invalid voice identifier').optional().default('alloy'),
    apiKey: z.string().max(512).optional(),
});

// Only label a provider payload as MP3 when it contains a Layer III frame.
function hasMp3Frame(audio: ArrayBuffer): boolean {
    const bytes = new Uint8Array(audio);
    let offset = 0;
    if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
        const size = bytes.subarray(6, 10);
        if (size.length !== 4 || size.some((byte) => byte >= 128)) return false;
        offset = 10 + size.reduce((total, byte) => total * 128 + byte, 0);
        if (bytes[3] === 4 && (bytes[5] & 0x10)) offset += 10; // optional ID3v2.4 footer
    }
    if (bytes.length <= offset + 4) return false;
    const b1 = bytes[offset + 1];
    const b2 = bytes[offset + 2];
    return bytes[offset] === 0xff && (b1 & 0xe6) === 0xe2
        && (b1 & 0x18) !== 0x08 && (b2 & 0xf0) !== 0 && (b2 & 0xf0) !== 0xf0 && (b2 & 0x0c) !== 0x0c;
}

export const POST = jsonSafe(async (req: NextRequest) => {
    const auth = await verifyApiUser(req);
    if (!auth.authorized || !auth.uid) {
        return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const rateLimitResult = await rateLimit(auth.uid, 'ai');
    const rateLimitResponse = createRateLimitResponse(rateLimitResult);
    if (rateLimitResponse) return rateLimitResponse;

    let rawBody: unknown;
    try {
        rawBody = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const parsed = GenerateAudioInputSchema.safeParse(rawBody);
    if (!parsed.success) {
        return NextResponse.json(
            { error: parsed.error.issues[0]?.message || 'Invalid input' },
            { status: 400 }
        );
    }

    const { text, voice, apiKey } = parsed.data;

    if (!apiKey) {
        return NextResponse.json({ error: 'API key is required for audio generation.' }, { status: 401 });
    }

    console.log(`🔊 Generating TTS: Voice=${voice}, Auth=${!!apiKey}`);

    // Correct OpenAI-Compatible TTS Endpoint
    let response: Response;
    try {
      response = await withLegacyQuota(auth.uid,'audio',estimateLegacyTokens(text),async()=>{
        const result=await fetch('https://gen.pollinations.ai/v1/audio/speech', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
            model: 'openai/tts-1',
            response_format: 'mp3',
            input: text,
            voice: voice,
        }),
        signal: AbortSignal.timeout(30000),
        });
        return result;
      });
    }catch(error){
      if(error instanceof LegacyQuotaError)return NextResponse.json({error:error.message},{status:error.status});
      throw error;
    }

    if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ Pollinations TTS Failed:', response.status, errorText);

        if (response.status === 402) {
            return NextResponse.json({ 
                error: 'AI Voice quota limit reached (402).' 
            }, { status: 402 });
        }

        if (response.status === 401) {
            return NextResponse.json({ 
                error: 'Invalid or missing API key for AI Voice (401).' 
            }, { status: 401 });
        }

        if (response.status === 429) {
            return NextResponse.json({ 
                error: 'TTS rate limit exceeded. Please wait a moment.' 
            }, { status: 429 });
        }

        return NextResponse.json({ 
            error: `External TTS service error (${response.status})` 
        }, { status: response.status });
    }

    const audioBuffer = await response.arrayBuffer();
    if (!hasMp3Frame(audioBuffer)) {
        return NextResponse.json({ error: 'The voice provider did not return a playable MP3.' }, { status: 502 });
    }

    return new NextResponse(audioBuffer, {
        headers: {
            'Content-Type': 'audio/mpeg',
            'Cache-Control': 'no-cache',
        },
    });
});
