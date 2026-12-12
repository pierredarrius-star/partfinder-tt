import { NextRequest, NextResponse } from 'next/server';
import { searchWebInventory, liveScrapeFallback } from '@/lib/web-inventory';
import { getRequestUser } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  // Signed-in users only: the live fallback spends Firecrawl credits.
  const user = await getRequestUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  }

  const q = req.nextUrl.searchParams.get('q')?.trim();

  if (!q) {
    return NextResponse.json({ error: 'Missing query param ?q=' }, { status: 400 });
  }

  let results = await searchWebInventory(q);

  if (results.length === 0) {
    results = await liveScrapeFallback(q);
  }

  return NextResponse.json({ results });
}
