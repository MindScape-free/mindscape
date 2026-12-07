import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { jsonSafe } from "@/lib/api-wrapper";
import { verifyApiUser } from "@/lib/supabase-server";
import { rateLimit, createRateLimitResponse, getClientIdentifier } from "@/lib/rate-limit";

const MAX_HTML_BYTES = 5 * 1024 * 1024; // 5 MB cap

const ExtractInputSchema = z.object({
  html: z.string().min(1, "Missing HTML content").max(MAX_HTML_BYTES, "HTML content too large"),
  url: z.string().url().max(2048).refine(
    (val) => val.startsWith("http://") || val.startsWith("https://"),
    "Only HTTP/HTTPS URLs are allowed"
  ).optional(),
});

export const POST = jsonSafe(async (req: NextRequest) => {
  const auth = await verifyApiUser(req);
  if (!auth.authorized || !auth.uid) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const rateLimitResult = await rateLimit(auth.uid || getClientIdentifier(req), "scrape");
  const rateLimitResponse = createRateLimitResponse(rateLimitResult);
  if (rateLimitResponse) return rateLimitResponse;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = ExtractInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  const { html, url } = parsed.data;

  // Dynamic imports to avoid ESM/Next.js runtime issues in Server Components
  const { JSDOM } = await import("jsdom");
  const { Readability } = await import("@mozilla/readability");

  const dom = new JSDOM(html, url ? { url } : undefined);
  const reader = new Readability(dom.window.document);
  const article = reader.parse();

  return NextResponse.json({ article });
});
