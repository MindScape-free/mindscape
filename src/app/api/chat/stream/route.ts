import { encodeChatStreamEvent } from '@/lib/stream-parser';
import { NextRequest, NextResponse } from 'next/server';
import { executeGoogleSearch } from '@/ai/search/google-search';
import { normalizeSearchResults, filterAuthoritativeSources } from '@/ai/search/search-normalizer';
import { SearchRequestSchema } from '@/ai/search/search-schema';
import { z } from 'zod';
import { orchestrateStream } from '@/ai/providers/orchestrator';
import { streamVercelAgent } from '@/ai/vercel-agent';
import { isVercelAiSdkEnabled, resolveVercelProviderTarget } from '@/ai/vercel-agent-config';
import { createMindMapReadTools } from '@/ai/tools/mind-map-read-tools';
import { createMindMapProposalTools } from '@/ai/tools/mind-map-write-tools';
import { createStudyCoachTools } from '@/ai/tools/study-coach-tools';
import { discoverFreePollinationsModel } from '@/ai/providers/pollinations-free-catalog';
import { LegacyQuotaError } from '@/lib/legacy-agent-quota';
import { rateLimit, createRateLimitResponse } from '@/lib/rate-limit';
import { getEnv } from '@/lib/env';
import { jsonSafe } from '@/lib/api-wrapper';
import { CHAT_ANSWER_LENGTHS, chatAnswerLengthInstruction } from '@/lib/chat-answer-length';
import { assertSafeFreeLlmBaseUrl } from '@/lib/ssrf-guard';
import { resolveActiveAgent } from '@/server/agents/resolve-agent';
import { withAgentExecution } from '@/server/agents/agent-execution';
import { readAgentPersonalConnection } from '@/server/agents/agent-personal-connection';
import { AgentRoutingError } from '@/server/agents/model-catalog';

const MAX_BODY_BYTES = 12 * 1024 * 1024; // 12 MB cap

const ChatAttachmentSchema = z.object({
  type: z.string().max(50),
  name: z.string().max(255).optional(),
  content: z.string().max(5_000_000),
});

const ChatStreamInputSchema = z.object({
  question: z.string().trim().min(1, 'Question is required').max(10_000, 'Question is too long'),
  answerLength: z.enum(CHAT_ANSWER_LENGTHS).optional(),
  regenerate: z.boolean().optional(),
  topic: z.string().max(300).optional().default('General Conversation'),
  history: z.array(z.object({ 
    role: z.enum(['user', 'assistant', 'ai', 'system']), 
    content: z.string().max(15_000) 
  })).max(50).optional(),
  attachments: z.array(ChatAttachmentSchema).max(10).optional(),
  pdfContext: z.object({ 
    summary: z.string().max(20_000), 
    concepts: z.array(z.object({ title: z.string().max(300), description: z.string().max(2000) })).max(100) 
  }).optional(),
  usePdfContext: z.boolean().optional(),
  sessionId: z.string().max(200).optional(),
  agentId: z.string().uuid().optional(),
  apiKey: z.string().max(512).optional(),
  baseUrl: z.string().max(2048).optional(),
  model: z.string().max(200).optional(),
  provider: z.string().max(64).optional(),
  mindMapData: z.any().optional(),
});

export const POST = jsonSafe(async (req: NextRequest) => {
  console.log('🚀 [ChatStream] POST request received');
  const startTime = Date.now();
    const contentLength = Number(req.headers.get('content-length') || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Request payload too large' }, { status: 413 });
    }

    let body: unknown;
    try {
      const rawText = await req.text();
      if (Buffer.byteLength(rawText, 'utf8') > MAX_BODY_BYTES) {
        return NextResponse.json({ error: 'Request payload too large' }, { status: 413 });
      }
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
    }
    console.log('📦 [ChatStream] Request body parsed');
    const parsedInput = ChatStreamInputSchema.safeParse(body);
    if (!parsedInput.success) {
      return NextResponse.json(
        { error: parsedInput.error.issues[0]?.message || 'Invalid chat request' },
        { status: 400 }
      );
    }
    const input = parsedInput.data;
    console.log('✅ [ChatStream] Input validated');
    const { topic, history, question, attachments, pdfContext, mindMapData } = input;
    const { apiKey: effectiveApiKey, baseUrl: requestedBaseUrl, provider, model: requestedModel } = input.agentId ? {} : input;

    // Authenticate user
    let currentUserId: string | undefined;
    const authHeader = req.headers.get('Authorization');
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      try {
        const { getSupabaseAdmin } = await import('@/lib/supabase-server');
        const supabase = getSupabaseAdmin();
        const { data: { user }, error: authError } = await supabase.auth.getUser(token);
        if (authError || !user) {
          return NextResponse.json({ error: 'Invalid or expired authentication token.' }, { status: 401 });
        }
        currentUserId = user.id;

        // Rate limit by authenticated user ID (after auth to prevent token consumption by unauthenticated requests)
        const rateLimitResult = await rateLimit(currentUserId, 'chat');
        const rateLimitResponse = createRateLimitResponse(rateLimitResult);
        if (rateLimitResponse) {
          return rateLimitResponse;
        }
        const { trackChat } = await import('@/lib/tracker');
        await trackChat(supabase, user.id).catch(() => {});
      } catch (err) {
        console.warn('[ChatStream] Auth verification error:', err);
        return NextResponse.json({ error: 'Authentication failed.' }, { status: 401 });
      }
    } else {
      return NextResponse.json({ error: 'Authorization header required.' }, { status: 401 });
    }

    const agent = input.agentId ? await resolveActiveAgent('chat', input.agentId) : null;
    if (input.agentId && !agent) {
      return NextResponse.json({ error: 'The selected Chat Agent is unavailable. Choose another Agent or Standard.' }, { status: 409 });
    }

    const personalConnection = agent && currentUserId ? await readAgentPersonalConnection(currentUserId) : null;

    // Keep existing provider settings handling for explicit Standard Chat.
    let apiKeys: Record<string, string> = {
      freellmapi: '',
      pollinations: '',
      openrouter: '',
      nvidia: '',
    };
    let freellmapiBaseUrl = requestedBaseUrl || '';
    
    if (currentUserId && !agent) {
      try {
        const { getUserImageSettingsAdmin } = await import('@/lib/supabase-server');
        const userSettings = await getUserImageSettingsAdmin(currentUserId);
        if (userSettings) {
          apiKeys.freellmapi = userSettings.freellmapiApiKey || '';
          apiKeys.pollinations = userSettings.pollinationsApiKey || '';
          apiKeys.openrouter = userSettings.openrouterApiKey || '';
          apiKeys.nvidia = userSettings.nvidiaApiKey || '';
          if (!freellmapiBaseUrl && userSettings.freellmapiBaseUrl) {
            freellmapiBaseUrl = userSettings.freellmapiBaseUrl;
          }
        }
      } catch (err) {
        console.warn('[ChatStream] Failed to fetch user API settings:', err);
      }
    }

    if (freellmapiBaseUrl) {
      try {
        freellmapiBaseUrl = await assertSafeFreeLlmBaseUrl(freellmapiBaseUrl);
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Invalid or restricted FreeLLMAPI base URL.';
        if (!agent && provider === 'freellmapi') {
          return NextResponse.json(
            { error: `${reason} Use a public HTTPS URL in Profile → AI Lab or switch providers.` },
            { status: 400 }
          );
        }
        console.warn('[ChatStream] Ignoring invalid or restricted FreeLLMAPI base URL for non-FreeLLMAPI request:', reason);
        freellmapiBaseUrl = '';
      }
    }

    // Parse effectiveApiKey correctly based on prefix or explicit provider
    const isOpenRouterKey = effectiveApiKey?.startsWith('sk-or-');
    const isNvidiaKey = effectiveApiKey?.startsWith('nvapi-');
    const isFreeLlmApiKey = effectiveApiKey?.startsWith('freellmapi-');
    if (effectiveApiKey) {
      if (isFreeLlmApiKey || provider === 'freellmapi') {
        if (!apiKeys.freellmapi) apiKeys.freellmapi = effectiveApiKey;
      } else if (isOpenRouterKey || provider === 'openrouter') {
        if (!apiKeys.openrouter) apiKeys.openrouter = effectiveApiKey;
      } else if (isNvidiaKey || provider === 'nvidia') {
        if (!apiKeys.nvidia) apiKeys.nvidia = effectiveApiKey;
      } else {
        if (!apiKeys.pollinations) apiKeys.pollinations = effectiveApiKey;
      }
    }

    // P0 SECURITY: Never send the server's FREELLMAPI_API_KEY to a client-controlled or user-stored baseUrl.
    const hasUserFreeLlmKey = Boolean(apiKeys.freellmapi);
    if (!hasUserFreeLlmKey) {
      freellmapiBaseUrl = '';
    }

    // Standard Chat keeps its existing server defaults. Agent fallback is owned by withAgentExecution.
    if (!agent) {
      if (!apiKeys.freellmapi) apiKeys.freellmapi = process.env.FREELLMAPI_API_KEY || '';
      if (!apiKeys.pollinations) apiKeys.pollinations = process.env.POLLINATIONS_API_KEY || '';
      if (!apiKeys.openrouter) apiKeys.openrouter = process.env.OPENROUTER_API_KEY || '';
      if (!apiKeys.nvidia) apiKeys.nvidia = process.env.NVIDIA_API_KEY || '';
    }

    const searchApiKey = agent ? '' : apiKeys.pollinations || process.env.POLLINATIONS_API_KEY || '';

    if (!agent && !searchApiKey && !apiKeys.openrouter && !apiKeys.freellmapi && !apiKeys.nvidia) {
      return NextResponse.json({ error: 'API key required' }, { status: 401 });
    }

    const currentDate = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    let searchBlock = `📅 Current Date: ${currentDate}`;

    if (searchApiKey) {
      try {
        console.log('🔍 [ChatStream] Executing search context...');
        const validatedSearchParams = SearchRequestSchema.parse({
          query: question,
          depth: 'basic',
          maxResults: 5,
        });

        const rawResults = await executeGoogleSearch({
          ...validatedSearchParams,
          apiKey: searchApiKey as string,
        });

        const searchContext = normalizeSearchResults(rawResults, validatedSearchParams.query);
        if (searchContext.sources.length > 0) {
          const filteredSources = filterAuthoritativeSources(searchContext.sources);
          searchBlock += `\n\n🌐 Real-Time Web Info:\n${searchContext.summary}\nUse this to ground your response. Prefer search facts over training data.`;
          console.log(`✅ [ChatStream] Search context found: ${filteredSources.length} sources`);
        }
      } catch (err) {
        console.warn('[ChatStream] Search context failed (skipping):', err);
      }
    } else {
      console.log('🔍 [ChatStream] Skipping search context (no Pollinations search key available)');
    }

    const historyText = history?.map(h => `${h.role}: ${h.content}`).join('\n') || '';
    const isUserGuideMode = topic.toLowerCase() === 'mindscape';

    let basePrompt = '';
    let parsedMindMapData: unknown = null;

    if (isUserGuideMode) {
      basePrompt = `You are **MindMap AI** 🧠, the official interactive User Guide for MindScape.

## Core Features
- Canvas: Interactive mind map visualization with accordion and radial views
- Toolbar: Practice (Quiz), Summary, Data View, Nested Maps, Image Gallery, Share, Save, Publish
- Navbar: Home, About, Library, Community, Feedback
- AI Chat: Contextual assistant with optional Agents
- File Support: PDF, images, text files, YouTube videos, websites
- Export: PDF export, image generation, public sharing

## Navigation
- Toolbar: floating bar at top (Practice, Challenge, Summary, etc.)
- Navbar: top bar (Home, Library, Community)
- Home Page: landing page for generating maps
- Deep Dive: network icon or node menu action

## Rules
1. Be specific: "Click the Practice button in the Toolbar" not "use practice mode".
2. Reference the Core Features above when answering.
3. Tone: expert, helpful, concise.`;
    } else {
      // Build a compact structural overview of the mind map canvas
      let mindMapBlock = '';
      if (mindMapData) {
        try {
          const mm = typeof mindMapData === 'string' ? JSON.parse(mindMapData) : mindMapData;
          parsedMindMapData = mm;
          const mapParts: string[] = [`📋 CANVAS MIND MAP STRUCTURE: "${mm.topic || topic}"`];

          if (mm.mode === 'compare' && mm.compareData) {
            const cd = mm.compareData;
            mapParts.push(`Mode: Comparison (${cd.root?.title || 'A vs B'})`);
            if (cd.dimensions?.length) {
              mapParts.push('Dimensions:');
              cd.dimensions.forEach((d: any) => mapParts.push(`  - ${d.name}`));
            }
            if (cd.unityNexus?.length) {
              mapParts.push('Shared Core:');
              cd.unityNexus.forEach((n: any) => mapParts.push(`  - ${n.title}: ${n.description || ''}`));
            }
            if (cd.synthesisHorizon) {
              mapParts.push(`Synthesis: ${cd.synthesisHorizon.expertVerdict}`);
            }
          } else if (mm.subTopics?.length) {
            const subTopicList = mm.subTopics.slice(0, 15).map((st: any) => {
              const catNames = (st.categories || []).slice(0, 8).map((c: any) => c.name).join(', ');
              const leafCount = (st.categories || []).reduce((sum: number, c: any) => sum + (c.subCategories?.length || 0), 0);
              return `  - ${st.name} (${st.categories?.length || 0} categories, ${leafCount} items)${catNames ? ': ' + catNames : ''}`;
            });
            mapParts.push(`Sub-Topics (${mm.subTopics.length} total):`);
            mapParts.push(...subTopicList);
          }

          if (mm.explanations && Object.keys(mm.explanations).length > 0) {
            mapParts.push(`Explanations available for: ${Object.keys(mm.explanations).slice(0, 10).join(', ')}`);
          }
          if (mm.nestedExpansions?.length) {
            mapParts.push(`Nested Sub-Maps: ${mm.nestedExpansions.map((e: any) => e.topic).join(', ')}`);
          }
          if (mm.sourceType) {
            mapParts.push(`Source: ${mm.sourceType}`);
          }

          mindMapBlock = `\n\n${mapParts.join('\n')}\n\n**CONTEXT RULE**: When answering, anchor your response within this mind map structure. Mention specific nodes, categories, or relationships from the map that are relevant to the user's question. If the user asks about a specific node, explain how it connects to other parts of the map.`;
        } catch (e) {
          console.warn('[ChatStream] Failed to parse mindMapData:', e);
        }
      }

      basePrompt = `You are **MindSpark** ✨, an AI assistant in the MindScape mind mapping app.

🚀 LIVE ACCESS: You have real-time search results and current date. Never claim you cannot access current events.

🧠 Topic: ${topic}
${searchBlock}
${mindMapBlock}

${pdfContext ? `📄 DOCUMENT-AWARE MODE:
- PRIORITY: Use document context to answer questions about the topic.
- If question is covered in the PDF → base answer on it.
- Mention "According to the document..." when relevant.

Document Summary: ${pdfContext.summary}

Key Concepts:
${pdfContext.concepts.map(c => `- **${c.title}**: ${c.description}`).join('\n')}` : ''}

${attachments && attachments.length > 0 ? `📎 Attached Files:
${attachments.filter(a => a.type !== 'image').map(a => `--- ${a.name} (${a.type}) ---\n${a.content}\n---`).join('\n\n')}
Reference attached file content in your response.` : ''}`;
    }

    const systemPrompt = `${basePrompt}

${historyText ? `## CONVERSATION HISTORY (Read carefully for context)
${historyText}
---` : ''}

## RESPONSE REQUIREMENTS
- Use Markdown formatting (bullets, bold, tables for comparisons).
- Use standard LaTeX for mathematical formulas (wrap in $...$ for inline or $$...$$ for display).
- **Use [[Topic Name]] syntax for key entities, concepts, or terms that the user might want to explore further in a mind map.**
- If the requested answer length allows it, end with one or two plain Markdown links under Further reading when useful. Use a relevant YouTube watch link only if it is provided by the user or present in retrieved sources. Otherwise, link to a YouTube search for the specific topic or to a reputable public learning page, such as a university, museum, public agency, or Wikimedia Commons source page. Do not invent video IDs, source URLs, or license claims. Do not output embedded players, Markdown images, HTML media, or direct image file URLs.
- Maintain conversation continuity - refer to previous exchanges when relevant.
- NO HALLUCINATION: If unsure → say "Not in current context" rather than guessing.
- Answer directly without asking clarifying questions unless absolutely necessary.

Provide your response as plain text (no JSON wrapper). Stream the response word by word.

${input.answerLength ? chatAnswerLengthInstruction(input.answerLength) : ''}
${input.regenerate ? 'This is a retry of the current question. Write a fresh answer from the supplied context, without changing supported facts, language, or answer-length requirements just to make it different.' : ''}`;

    const userPrompt = question;

    // Extract image attachments for the orchestrator
    const images = attachments?.filter(a => a.type === 'image').map(a => {
      const base64Data = a.content.split(',')[1] || a.content;
      const mimeMatch = a.content.match(/data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+).*,.*/);
      return { inlineData: { mimeType: mimeMatch ? mimeMatch[1] : 'image/jpeg', data: base64Data } };
    });

    // Create streaming response via orchestrator
    const encoder = new TextEncoder();
    let canceled = false;

    const stream = new ReadableStream({
      async start(controller) {
        const safeEnqueue = (payload: Uint8Array) => {
          if (canceled) return;
          try {
            controller.enqueue(payload);
          } catch {
            canceled = true;
          }
        };
        const safeClose = () => {
          if (canceled) return;
          try {
            controller.close();
          } catch {
            // Stream already closed by consumer.
          } finally {
            canceled = true;
          }
        };
        try {
          const { aiProviderTimeout } = getEnv();
          const hasImages = Boolean(images && images.length > 0);
          let streamedWithSdk = false;

          if (!agent && !hasImages && isVercelAiSdkEnabled()) {
            const safeBaseUrls = freellmapiBaseUrl ? { freellmapi: freellmapiBaseUrl } : undefined;
            const target = resolveVercelProviderTarget({
              providerOverride: provider || undefined,
              apiKeys,
              baseUrls: safeBaseUrls,
              requestedModel,
            });
            if (target) {
              let emittedAnyText = false;
              let emittedAnyProposal = false;
              const sdkAbort = new AbortController();
              const onReqAbort = () => sdkAbort.abort();
              req.signal.addEventListener('abort', onReqAbort, { once: true });
              const timeoutId = setTimeout(() => sdkAbort.abort(), aiProviderTimeout);
              try {
                if (target.providerName === 'freellmapi') {
                  target.baseURL = await assertSafeFreeLlmBaseUrl(target.baseURL);
                } else if (
                  target.providerName === 'pollinations' &&
                  (!requestedModel || requestedModel === 'openai' || requestedModel === 'auto')
                ) {
                  try {
                    target.model = await discoverFreePollinationsModel(
                      { systemPrompt, userPrompt, capability: 'creative', timeout: 5000 },
                      true,
                      { requireTools: Boolean(parsedMindMapData) },
                    );
                  } catch (catalogErr) {
                    console.warn('[ChatStream] Could not discover free Pollinations model for SDK:', catalogErr);
                  }
                }
                const mapTools = parsedMindMapData
                  ? {
                      ...createMindMapReadTools(parsedMindMapData),
                      ...createMindMapProposalTools(parsedMindMapData, (proposal) => {
                        emittedAnyProposal = true;
                        safeEnqueue(encodeChatStreamEvent(encoder, { type: 'proposal', proposal }));
                      }),
                      ...createStudyCoachTools(parsedMindMapData),
                    }
                  : undefined;
                const sdkSystemPrompt = mapTools
                  ? `${systemPrompt}\n\n## MAP TOOLS (IMPORTANT)\nYou have live tools connected to this mind map:\n- Read-only: \`list_map_overview\`, \`search_map_nodes\`, \`get_branch_details\`.\n- Edit proposals (require user confirmation, never applied automatically): \`propose_add_branch\`, \`propose_rename_node\`, \`propose_expand_node\`.\n- Study coach: \`find_weak_or_thin_branches\`, \`suggest_study_plan\`.\n\nWhenever the user asks to add, create, insert, rename, expand, or update sub-topics, categories, nodes, or branches on this map, you MUST call \`propose_add_branch\`, \`propose_rename_node\`, or \`propose_expand_node\` instead of only listing suggestions in text.\n- When calling \`propose_add_branch\` with \`parentPath: "root"\`, ALWAYS include 2-4 populated \`categories\`, each with 2-4 \`subCategories\` containing both \`name\` and a concise \`description\` so the new sub-topic is never empty.\n- When calling \`propose_add_branch\` under an existing sub-topic (adding a category), include 2-4 populated \`subCategories\` with \`name\` and \`description\`.\nAfter a tool returns pending_confirmation, briefly summarize that proposal and tell the user to click **Apply** or **Dismiss**. If it returns invalid, correct the input and try again, or explain why no edit was proposed. Never tell the user to apply a proposal that was not created.`
                  : systemPrompt;
                console.log(`🌊 [ChatStream] Starting Vercel AI SDK (${target.providerName}/${target.model}${mapTools ? ' + map tools' : ''})...`);
                const sdkResult = streamVercelAgent({
                  systemPrompt: sdkSystemPrompt,
                  userPrompt,
                  providerName: target.providerName,
                  baseURL: target.baseURL,
                  apiKey: target.apiKey,
                  model: target.model,
                  abortSignal: sdkAbort.signal,
                  tools: mapTools,
                  maxSteps: 5,
                  onFinish: (usage) => {
                    console.log(
                      `📊 [ChatStream][VercelAI] ${target.providerName}/${target.model} usage: in=${usage.inputTokens ?? '?'} out=${usage.outputTokens ?? '?'} total=${usage.totalTokens ?? '?'} proposals=${emittedAnyProposal}`
                    );
                  },
                });
                for await (const delta of sdkResult.textStream) {
                  if (canceled) break;
                  if (delta) {
                    emittedAnyText = true;
                    safeEnqueue(encodeChatStreamEvent(encoder, { type: 'text', delta }));
                  }
                }
                if (!canceled && emittedAnyProposal && !emittedAnyText) {
                  emittedAnyText = true;
                  safeEnqueue(encodeChatStreamEvent(encoder, {
                    type: 'text',
                    delta: 'I proposed a mind map edit below. Review it and click Apply or Dismiss.',
                  }));
                }
                if (canceled || emittedAnyText || emittedAnyProposal) {
                  streamedWithSdk = true;
                } else {
                  console.warn('[ChatStream] Vercel AI SDK returned an empty stream; falling back to orchestrator.');
                }
              } catch (sdkError) {
                if (canceled || req.signal.aborted) throw sdkError;
                if (emittedAnyText || emittedAnyProposal) throw sdkError;
                console.warn('[ChatStream] Vercel AI SDK failed before first token; falling back to orchestrator:', sdkError);
              } finally {
                clearTimeout(timeoutId);
                req.signal.removeEventListener('abort', onReqAbort);
              }
            }
          }

          if (!streamedWithSdk) {
            console.log('🌊 [ChatStream] Starting Orchestrator mode...');
            const runChat = () => orchestrateStream(
              {
                systemPrompt,
                userPrompt,
                images: hasImages ? images : undefined,
                capability: 'creative',
                model: requestedModel,
                apiKey: effectiveApiKey,
                baseUrl: freellmapiBaseUrl || undefined,
                signal: req.signal,
                stream: true,
                timeout: aiProviderTimeout,
                userId: currentUserId,
              },
              (chunk) => {
                if (canceled) return;
                if (chunk.reasoning) {
                  safeEnqueue(encodeChatStreamEvent(encoder, { type: 'reasoning', delta: chunk.reasoning }));
                }
                if (chunk.text) {
                  safeEnqueue(encodeChatStreamEvent(encoder, { type: 'text', delta: chunk.text }));
                }
              },
              {
                verifiedUserId: currentUserId,
                taskType: 'chat-stream',
                apiKeys,
                baseUrls: freellmapiBaseUrl ? { freellmapi: freellmapiBaseUrl } : undefined,
                providerOverride: provider || undefined,
              }
            );
            if (agent) await withAgentExecution(agent.provider, 'chat', agent.systemPrompt, runChat, personalConnection, agent.temperature);
            else await runChat();
          }

          safeEnqueue(encodeChatStreamEvent(encoder, { type: 'done' }));
        } catch (error) {
          if (canceled) return;
          console.error('Stream error:', error);
          const rawMessage = error instanceof Error ? error.message : '';
          const message = error instanceof LegacyQuotaError || error instanceof AgentRoutingError
            ? error.message
            : /no compatible ai provider|no api key/i.test(rawMessage)
              ? 'No working AI provider key is configured for Standard Chat. Add one in Profile → AI Lab or pick a persona agent.'
              : /rejected your api key|401|403/i.test(rawMessage)
                ? 'The AI provider rejected your API key (401/403). Check or replace it in Profile → AI Lab.'
                : /no connected ai provider completed/i.test(rawMessage)
                  ? 'Standard Chat could not get a response from your configured provider. Check Profile → AI Lab, switch providers, or pick a persona agent.'
                : /insufficientbalance|out of pollen|402|payment required/i.test(rawMessage)
                  ? 'Your selected provider account is out of credits/pollen. Switch providers or pick a free persona agent.'
                  : /429|rate.limit|quota/i.test(rawMessage)
                    ? 'The AI provider is temporarily rate-limited. Wait a moment or switch providers.'
                    : /timed? ?out|timeout/i.test(rawMessage)
                      ? 'The AI provider timed out. Please try again.'
                      : /empty response/i.test(rawMessage)
                        ? 'The AI provider returned an empty response. Please try again.'
                        : /model catalog|no verified zero.cost model/i.test(rawMessage)
                          ? 'No free model is available right now. Switch providers or pick a persona agent.'
                          : /unreadable response|non.json/i.test(rawMessage)
                            ? 'The AI provider returned an unreadable response. Check Profile → AI Lab.'
                            : process.env.NODE_ENV === 'development' && rawMessage
                              ? rawMessage
                              : `Unable to complete response. Please try again.${error instanceof Error && error.name && error.name !== 'Error' ? ` (${error.name})` : ''}`;
          safeEnqueue(encodeChatStreamEvent(encoder, { type: 'error', message }));
        } finally {
          safeClose();
        }
      },
      cancel() {
        canceled = true;
      },
    });

    console.log(`✨ [ChatStream] Stream response ready (init took ${Date.now() - startTime}ms)`);
    return new NextResponse(stream, {
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
      },
    });

});
