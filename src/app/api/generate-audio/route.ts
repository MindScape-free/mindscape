import { NextRequest, NextResponse } from 'next/server';
import { jsonSafe } from '@/lib/api-wrapper';

export const POST = jsonSafe(async (req: NextRequest) => {
    const { text, voice = 'alloy', apiKey } = await req.json();

    if (!text) {
        return NextResponse.json({ error: 'Text is required' }, { status: 400 });
    }

    if (!apiKey) {
        return NextResponse.json({ error: 'API key is required for audio generation.' }, { status: 401 });
    }

    console.log(`🔊 Generating TTS: Voice=${voice}, Auth=${!!apiKey}`);

    // Correct OpenAI-Compatible TTS Endpoint
    const response = await fetch('https://gen.pollinations.ai/v1/audio/speech', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...(apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({
            model: 'tts-1',
            input: text,
            voice: voice,
        }),
    });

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

    return new NextResponse(audioBuffer, {
        headers: {
            'Content-Type': 'audio/mpeg',
            'Cache-Control': 'no-cache',
        },
    });
});
