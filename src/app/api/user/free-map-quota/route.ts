import { NextResponse } from 'next/server';
import { verifyApiUser, getUserImageSettingsAdmin } from '@/lib/supabase-server';
import { getFreeMapQuotaForUser } from '@/server/ai/free-map-quota';

export async function GET(req: Request) {
  const auth = await verifyApiUser(req);
  if (!auth.authorized || !auth.uid) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const [quota, settings] = await Promise.all([
      getFreeMapQuotaForUser(auth.uid),
      getUserImageSettingsAdmin(auth.uid).catch(() => null),
    ]);

    const hasPersonalKey = Boolean(
      settings?.freellmapiApiKey?.trim() ||
      settings?.openrouterApiKey?.trim() ||
      settings?.nvidiaApiKey?.trim() ||
      settings?.pollinationsApiKey?.trim()
    );

    return NextResponse.json({
      ...quota,
      hasPersonalKey,
      serverKeyAvailable: Boolean(process.env.POLLINATIONS_API_KEY?.trim()),
    });
  } catch {
    return NextResponse.json({ error: 'Unable to check free map quota.' }, { status: 500 });
  }
}
