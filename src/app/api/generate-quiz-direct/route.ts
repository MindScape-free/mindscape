import { withLegacyQuota, estimateLegacyTokens, LegacyQuotaError } from '@/lib/legacy-agent-quota';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { shuffleQuiz } from '@/lib/quiz-shuffler';
import { jsonSafe } from '@/lib/api-wrapper';
import { verifyApiUser } from '@/lib/supabase-server';
import { rateLimit, createRateLimitResponse } from '@/lib/rate-limit';

const QuizDirectInputSchema = z.object({
  topic: z.string().trim().min(1, 'Topic is required').max(500, 'Topic is too long'),
  difficulty: z.string().trim().min(1).max(32).optional().default('medium'),
  apiKey: z.string().trim().min(1).max(512).optional(),
});

export const POST = jsonSafe(async (request: NextRequest) => {
        const auth = await verifyApiUser(request);
        if (!auth.authorized || !auth.uid) {
            return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
        }

        const rateLimitResult = await rateLimit(auth.uid, 'ai');
        const rateLimitResponse = createRateLimitResponse(rateLimitResult);
        if (rateLimitResponse) return rateLimitResponse;

        let rawBody: unknown;
        try {
            rawBody = await request.json();
        } catch {
            return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
        }

        const parsed = QuizDirectInputSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: parsed.error.issues[0]?.message || 'Invalid input' },
                { status: 400 }
            );
        }

        const { topic, difficulty, apiKey } = parsed.data;

        if (!apiKey) {
            return NextResponse.json({ success: false, error: 'API key is required for quiz generation.' }, { status: 401 });
        }

        const safeTopic = topic.replace(/[\r\n\x00-\x1F"]/g, ' ').trim();
        const safeDifficulty = difficulty.replace(/[^a-zA-Z0-9_-]/g, '');

        const systemPrompt = `SYSTEM GUARANTEES:
- Output MUST be valid JSON (no markdown, no extra text)
- If invalid → internally self-correct before final output
- Do NOT explain, only generate

You are an educational quiz generator.

QUALITY RULES:
- No duplicate questions.
- Wrong options must be plausible (not obviously incorrect).
- RANDOMIZE the position of the correct answer across options A, B, C, D evenly. Do NOT put option A as the correct answer by default.
- Ensure even coverage across different aspects of the topic.
- Each question tests a distinct concept.

Generate a quiz with this EXACT JSON structure:
{
  "topic": "${safeTopic}",
  "difficulty": "${safeDifficulty}",
  "questions": [
    {
      "id": "q1",
      "question": "Question text",
      "options": [
        {"id": "A", "text": "Plausible option"},
        {"id": "B", "text": "Plausible option"},
        {"id": "C", "text": "Plausible option"},
        {"id": "D", "text": "Plausible option"}
      ],
      "correctOptionId": "B",
      "conceptTag": "specific-concept",
      "explanation": "Why this answer is correct."
    }
  ]
}

Generate 5–10 questions. Return ONLY valid JSON.`;

        // Each provider call (including repair) reserves from the same monthly quota.
        const quotaFetch = async (url:string, init:RequestInit) => withLegacyQuota(auth.uid,'quiz-direct',estimateLegacyTokens(String(init.body||''),16384),()=>fetch(url,init));
        try {
        const response = await quotaFetch('https://gen.pollinations.ai/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
                model: 'mistral',
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: `Generate a ${safeDifficulty} quiz about: ${safeTopic}` },
                ],
                response_format: { type: 'json_object' },
                max_tokens: 16384,
            }),
            signal: AbortSignal.timeout(45000),
        });

        if (!response.ok) {
            const errorText = await response.text();
            console.error('Pollinations error:', errorText);
            return NextResponse.json(
                { success: false, error: 'Quiz generation service returned an error. Please try again.' },
                { status: response.status >= 400 && response.status < 500 ? response.status : 502 }
            );
        }

        const data = await response.json();
        const content = data.choices?.[0]?.message?.content;
        if (!content) throw new Error('No content in response');

        // Runtime JSON validation with self-correction retry
        let quiz: any;
        try {
            quiz = JSON.parse(content);
        } catch {
            console.warn('⚠️ Quiz JSON parse failed, attempting self-correction...');
            const fixResponse = await quotaFetch('https://gen.pollinations.ai/v1/chat/completions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
                body: JSON.stringify({
                    model: 'mistral',
                    messages: [
                        { role: 'system', content: 'Fix JSON formatting only. Do not change content. Return ONLY valid JSON.' },
                        { role: 'user', content: content },
                    ],
                    response_format: { type: 'json_object' },
                    max_tokens: 16384,
                }),
                signal: AbortSignal.timeout(30000),
            });
            if (fixResponse.ok) {
                const fixData = await fixResponse.json();
                quiz = JSON.parse(fixData.choices?.[0]?.message?.content || '{}');
            } else {
                throw new Error('JSON self-correction failed');
            }
        }

        return NextResponse.json({ success: true, data: shuffleQuiz(quiz) });
        }catch(error){
          if(error instanceof LegacyQuotaError)return NextResponse.json({success:false,error:error.message},{status:error.status});
          throw error;
        }
});
