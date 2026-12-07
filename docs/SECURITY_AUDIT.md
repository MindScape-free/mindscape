# 🛡️ MindScape — Security Audit Report

This report documents the security posture of the MindScape codebase, identifies architectural vulnerabilities, reviews database policies, and outlines recommendations for hardening the production environment.

---

## 🔍 Vulnerability Register

### 1. Administrator Overrides & Client-Side UUID Exposure (Severity: 🟢 RESOLVED)
- **Status**: **✅ RESOLVED** — Client-side bundle no longer exposes admin UUIDs.
- **Verification**: `src/lib/auth-context.tsx` relies strictly on the database column `is_admin` in `users`. Server-side validation (`src/lib/supabase-server.ts` and `src/lib/require-auth.ts`) uses server-only `ADMIN_USER_IDS` (with backward-compatible fallback to `NEXT_PUBLIC_ADMIN_USER_IDS`).
- **Remediation applied**: Browser client bundle does not include admin UUIDs.

### 2. Plaintext Credentials in Workspace (Severity: 🟡 IN PROGRESS)
- **Vulnerability**: Plaintext secrets (service role keys, API keys) were historically present in `.env` inside the workspace.
- **Impact**: Developers could accidentally leak credentials if they change git settings.
- **Remediation**: Rotate all service keys. Move all parameters into a strictly ignored `.env.local` file and distribute configuration variables via a secure vault (Vercel Integration / Vault). `.env` and `.env.local` are in `.gitignore`.

### 3. Server-Side Admin Checks on API Endpoints (Severity: 🟢 RESOLVED)
- **Status**: **✅ RESOLVED** — All admin routes (`/api/admin/unified`, `/api/admin/dashboard`, `/api/admin/stats`, `/api/admin/debug`, `/api/admin/recompute-stats`) invoke `isUserAdminServer()` before serving requests.

### 4. Rate Limiting on Server Actions & AI Generation (Severity: 🟢 RESOLVED)
- **Status**: **✅ RESOLVED** — `resolveApiKey` in `src/app/actions/core-actions.ts` enforces per-user sliding window rate limiting (`ai` tier) on all authenticated server actions.
- **Impact**: Signed-in scripts and automated attacks can no longer spam server actions to exhaust provider quotas (Pollinations / OpenRouter / NVIDIA).

### 5. Credential & Assessment Cryptography (Severity: 🟢 RESOLVED)
- **Status**: **✅ RESOLVED** — `src/lib/credential-crypto.ts` (Ed25519 signing/verification) and `src/lib/assessment-crypto.ts` (HKDF + AES-256-GCM) fail closed in production (`NODE_ENV === 'production'`) if required keys/secrets (`MINDSCAPE_CREDENTIAL_PRIVATE_KEY_V1`, `MINDSCAPE_ASSESSMENT_SESSION_SECRET`) are missing.

---

## 🏗️ Architectural Controls

### Content Security Policy (CSP)
MindScape implements a strict Content Security Policy defined in `next.config.ts`.
- **Allowed Script Sources**: `'self'`, `'unsafe-inline'` (plus `'unsafe-eval'` in development only)
- **Allowed Style Sources**: `'self'`, `'unsafe-inline'`, `https://fonts.googleapis.com`
- **Allowed Font Sources**: `'self'`, `https://fonts.gstatic.com`
- **Allowed Image Sources**: `'self'`, `data:`, `blob:`, `https://placehold.co`, `https://picsum.photos`, `https://image.pollinations.ai`, `https://gen.pollinations.ai`, `https://pollinations.ai`, `https://*.pollinations.ai`, `https://*.googleusercontent.com`, `https://grainy-gradients.vercel.app`
- **Allowed Connect Sources**: `'self'`, configured Supabase HTTP/WebSocket origin (`getSupabaseCspOrigins()`), `https://gen.pollinations.ai`, `https://image.pollinations.ai`, `https://pollinations.ai`, `https://*.pollinations.ai`, `https://r.jina.ai`
- **Object / Frame Ancestors**: `object-src 'none'`, `frame-ancestors 'none'` (prevents clickjacking)
- **Form Action**: `'self'`
- **Base URI**: `'self'`

### Row Level Security (RLS)
Supabase tables enforce Row Level Security at the database level:
- **`mindmaps`**: Enforces `auth.uid() = user_id`. Users can only read, write, or delete their own maps.
- **`chat_sessions`**: Enforces `auth.uid() = user_id`.
- **`user_settings`**: Private settings are restricted to the owner's UUID.
- **`user_events`**: Admins can read; service role can insert.
- **`user_profiles`**: Admins can read; service role can upsert.
- **`platform_stats`**: Admins can read; service role can upsert.
- **`ai_calls`** & **`analytics_events`**: Service role only.
- **`user_daily_challenges`**: Users can view and insert their own.
- **`public_mindmaps`**: Read operations are allowed for anonymous users, but updates require owner session verification.

### Auth Proxy
A fully functional `src/proxy.ts` (Next.js 16 proxy, formerly `middleware.ts`) protects the application:
- **Public routes** (no auth required): `/`, `/auth/callback`, `/signup`, `/login`, `/api/stats/public`, `/api/models`, `/robots.txt`, `/sitemap.xml`
- **Protected API routes** (401 if unauthenticated): `/api/chat/*`, `/api/scrape-url`, `/api/extract`, `/api/generate-image`, `/api/generate-audio`, `/api/generate-quiz-direct`, `/api/youtube-transcript`, `/api/analytics/*`, `/api/admin/*`, `/api/admin-sync`
- **Admin page** (`/admin`): Redirects to `/login` if not authenticated
- **Auth strategy**: Cookie-based Supabase SSR session with Bearer token fallback for streaming endpoints

---

## 🔒 Action Plan & Guidelines

1. **Rotate Keys**: Rotate database service keys and Pollinations API keys periodically and keep secrets only in `.env.local` / vault (never committed).
2. **Encrypt User API Keys**: User provider keys stored in `user_settings` are stored as text; consider encryption at rest using Supabase Vault or `pgcrypto`.
3. **Input Sanitization**: Maintain the sanitization pattern in `mapToMindMapData()` which strips out arbitrary attributes to block prompt injection payload attacks.
4. **Secret Scanning**: Consider adding a pre-commit hook to detect accidental secret commits using tools like `gitleaks` or `talisman`.

---

## 🏁 Security Scoring Summary

*Scores are rough estimates based on the current codebase state, intended to highlight areas needing attention. See individual sections above for specific issues and remediations.*

| Area | Score (0-100) | Key Issues |
|---|---|---|
| **Authentication** | 90 | Supabase Auth is robust; proxy protects routes; password and OAuth options; open-redirect protected |
| **Authorization (RBAC)** | 90 | Admin check enforced on all admin API routes via `isUserAdminServer()`; admin UUIDs kept server-only |
| **Data Protection (RLS)** | 85 | Strong RLS on user data; Phase 12-19 learning and credential tables strictly guarded |
| **Input Sanitization** | 90 | `mapToMindMapData()` is exemplary — no raw spreads from AI output |
| **Secrets Management** | 80 | Fail-closed production key checks enforced; admin IDs server-only (`ADMIN_USER_IDS`) |
| **Rate Limiting** | 85 | Unified in-memory rate limiting across API routes, public verification, and authenticated AI server actions |
| **CSP & Headers** | 85 | Strict CSP; X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy configured |
