import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

// Your C# MCX REST API endpoint (same one the desktop client uses)
const MCX_API = 'http://129.225.86.148/api/rates';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const norm = (r) => {
  if (!r) return null;
  const symbol = String(r.Symbol || r.symbol || '').toUpperCase();
  if (!symbol) return null;
  return {
    symbol,
    ltp: Number(r.Ltp || r.ltp || 0),
    high: Number(r.High || r.high || 0),
    low: Number(r.Low || r.low || 0),
    close: Number(r.Close || r.close || 0),
    updated_at: new Date().toISOString(),
  };
};

export async function GET(req) {
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );

  const token = (req.headers.get('authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    // Call your C# REST API directly
    const res = await fetch(MCX_API, {
      headers: { Accept: 'application/json' },
      // Vercel serverless timeout guard
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      throw new Error(`MCX API returned ${res.status}`);
    }

    const rates = await res.json(); // List<McxRate> from your C# controller
    const rows = (rates || []).map(norm).filter(Boolean);

    // Cache latest rates in Supabase so the UI has a fallback if the API is slow
    if (rows.length) {
      await db.from('mcx_rates').upsert(
        rows.map((r) => ({ ...r, fetched_at: new Date().toISOString() })),
        { onConflict: 'symbol' }
      );
    }

    const by = Object.fromEntries(
      rows.map((x) => [
        x.symbol,
        { ltp: x.ltp, high: x.high, low: x.low, close: x.close, updatedAt: x.updated_at },
      ])
    );

    return NextResponse.json({
      gold: by.GOLD || null,
      silver: by.SILVER || null,
      status: rows.length ? 'live' : 'offline',
      source: 'mrx-rest-api',
    });
  } catch (err) {
    console.error('MCX REST fetch error:', err.message);

    // Fallback: return last cached data from Supabase
    let rows = [];
    try {
      const { data } = await db.from('mcx_rates').select('*');
      rows = data || [];
    } catch {}

    const by = Object.fromEntries(
      rows.map((x) => [
        x.symbol,
        { ltp: +x.ltp, high: +x.high, low: +x.low, close: +x.close, updatedAt: x.fetched_at },
      ])
    );

    return NextResponse.json({
      gold: by.GOLD || null,
      silver: by.SILVER || null,
      status: rows.length ? 'stale' : 'offline',
      error: err.message,
      source: 'supabase-cache',
    });
  }
}
