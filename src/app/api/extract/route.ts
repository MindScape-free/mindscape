import { NextResponse, type NextRequest } from "next/server";
import { jsonSafe } from "@/lib/api-wrapper";

export const runtime = "nodejs";

export const POST = jsonSafe(async (req: NextRequest) => {
  const { html, url } = await req.json();

  if (!html) {
    return NextResponse.json({ error: "Missing HTML content" }, { status: 400 });
  }

  // Dynamic imports to avoid ESM/Next.js runtime issues in Server Components
  const { JSDOM } = await import("jsdom");
  const { Readability } = await import("@mozilla/readability");

  const dom = new JSDOM(html, { url });
  const reader = new Readability(dom.window.document);
  const article = reader.parse();

  return NextResponse.json({ article });
});
