/**
 * Catch-all API route handler.
 *
 * Catches any /api/* request that doesn't match an existing route file and
 * returns a JSON 404 instead of Next.js's default HTML error page.
 *
 * This prevents the "Unexpected token '<'" client-side crash when a fetch()
 * call hits a non-existent API endpoint.
 *
 * More specific route files (e.g. /api/generate-image/route.ts) take
 * precedence over this catch-all in Next.js's file-based routing.
 */

import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json(
    { error: 'Not Found', message: 'This API endpoint does not exist.' },
    { status: 404 }
  );
}

export async function POST() {
  return NextResponse.json(
    { error: 'Not Found', message: 'This API endpoint does not exist.' },
    { status: 404 }
  );
}

export async function PUT() {
  return NextResponse.json(
    { error: 'Not Found', message: 'This API endpoint does not exist.' },
    { status: 404 }
  );
}

export async function DELETE() {
  return NextResponse.json(
    { error: 'Not Found', message: 'This API endpoint does not exist.' },
    { status: 404 }
  );
}

export async function PATCH() {
  return NextResponse.json(
    { error: 'Not Found', message: 'This API endpoint does not exist.' },
    { status: 404 }
  );
}
