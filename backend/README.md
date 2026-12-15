# MindScape agent service (draft)
Independent FastAPI + Google ADK service. Registry and ADK sessions use two SQLite databases on a persistent local volume; deploy exactly one worker/replica. Existing Supabase Auth validates each bearer token and the existing users.is_admin or server ADMIN_USER_IDS controls administrative access. No credentials are sent to the UI; runtime model aliases and read-only MCP allowlists are deployment settings.

## Run
From backend: create a Python 3.12 venv, pip install -r requirements.txt, copy .env.example to .env, export its variables (or use uvicorn --env-file .env with python-dotenv installed), then uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --workers 1. Alternatively build Dockerfile and mount a writable persistent volume at /app/data. Run pytest -q from backend. /docs documents REST contracts. Use HTTPS in deployed environments. No migrations to live Supabase are needed.

## APIs
All /v1 endpoints require Authorization: Bearer SUPABASE_ACCESS_TOKEN.
Admin: GET/POST /v1/admin/agents; PUT/DELETE /v1/admin/agents/{id}; POST /v1/admin/agents/{id}/test; GET /v1/admin/catalog; GET/POST /v1/admin/mappings; DELETE /v1/admin/mappings/{id}; GET /v1/admin/logs.
Create disabled agent using examples/agent.json, test, then PUT the full configuration with enabled=true. Map it using POST /v1/admin/mappings with {"agent_id":"UUID","target_type":"chat","target_id":"main-chat","priority":100,"enabled":true}. Highest priority accessible mapping is the default; explicit agent selection must still match an accessible mapping.
Discover via GET /v1/agents/resolve?target_type=chat&target_id=main-chat.
POST /v1/executions with {"target_type":"chat","target_id":"main-chat","session_id":"chat-123","input":"Explain photosynthesis"} (optional agent_id/context). Consume response incrementally as text/event-stream; execution id in status event and response header. POST /v1/executions/{id}/cancel; GET /v1/sessions; DELETE /v1/sessions/{agent_id}/{session_id}.
SSE events: status, message(delta), tool_start(name), tool_result(name), agent_handoff, complete, error; heartbeat comments. Tool arguments, results, instructions, thoughts and credentials are not returned.

## Boundaries
This is an unverified first implementation. Only deploy after CI, live provider, database durability and disconnect tests. SQLite requires one persistent worker; horizontal scaling needs shared storage and distributed concurrency controls. No arbitrary Python, remote URLs or provider secrets in admin configs. Operator-approved MCP tools must be read-only and egress-controlled. Model/provider aliases use server credentials; no existing per-user BYOK/failover parity yet. Output format is stored but structured output schema enforcement is not implemented. Audit metadata excludes prompts. Session history is scoped by authenticated user and agent; configure retention/account deletion before production. Existing guest, attachments, maps, quiz and non-agent chat paths remain legacy. 

## Frontend pilot
Set NEXT_PUBLIC_AGENT_BACKEND_URL to the HTTPS deployment URL in the Next.js environment; add the exact frontend origin to AGENT_ALLOWED_ORIGINS. Open /admin/agents for management (backend independently enforces admin privileges). Set NEXT_PUBLIC_AGENT_CHAT_ENABLED=true only after configuring and testing a chat mapping for home-chat, canvas-chat or main-chat. The existing streaming hook discovers the default mapped agent and converts SSE to its NDJSON contract. Unsupported attachment/map/BYOK requests use the legacy path. Existing conversation history is not imported into ADK; use a new session when enabling the pilot. Keep the feature flag off until frontend and provider tests pass.

Chat pilot now passes a compact map outline and at most eight recent transcript entries (only used on new ADK sessions). The selected agent mapping takes precedence over the browser's selected provider; no personal API key is forwarded. Attachment and custom endpoint requests remain legacy.
