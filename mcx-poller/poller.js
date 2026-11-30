import { createClient } from '@supabase/supabase-js';
import * as signalR from '@microsoft/signalr';

/* =========================
   MCX Poller — OCI VM only
   Connects to MCX SignalR hub and upserts latest rates to Supabase every 30s
   ========================= */

const HUB = process.env.MCX_HUB_URL || 'http://129.225.86.148/mcxHub';
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const UPDATE_INTERVAL_MS = Number(process.env.UPDATE_INTERVAL_MS) || 30000; // 30 seconds

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  console.error('[FATAL] Missing Supabase env vars. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

// In-memory cache of the latest tick per symbol
const latest = {
  GOLD: null,
  SILVER: null,
};

const pick = (r, k) => r[k] ?? r[k[0].toUpperCase() + k.slice(1)];

const norm = (r) => {
  if (!r) return null;
  const symbol = String(pick(r, 'symbol') || '').toUpperCase();
  if (!symbol) return null;
  return {
    symbol,
    ltp: Number(pick(r, 'ltp') || 0),
    high: Number(pick(r, 'high') || 0),
    low: Number(pick(r, 'low') || 0),
    close: Number(pick(r, 'close') || 0),
    updated_at: pick(r, 'updatedAt') || new Date().toISOString(),
  };
};

/**
 * Upsert whatever latest rates we have into Supabase mcx_rates table.
 */
async function upsertLatest() {
  const now = new Date().toISOString();
  const rows = [];

  for (const [symbol, data] of Object.entries(latest)) {
    if (data) {
      rows.push({ ...data, symbol, fetched_at: now });
    }
  }

  if (rows.length === 0) {
    console.log('[%s] No MCX rates cached yet — skipping upsert', now);
    return;
  }

  try {
    const { error } = await db.from('mcx_rates').upsert(rows, { onConflict: 'symbol' });
    if (error) throw error;
    const summary = rows.map((r) => `${r.symbol}=${r.ltp}`).join(', ');
    console.log('[%s] Upserted %d rate(s) to Supabase: %s', now, rows.length, summary);
  } catch (err) {
    console.error('[%s] Supabase upsert error: %s', now, err.message);
  }
}

async function main() {
  const connection = new signalR.HubConnectionBuilder()
    .withUrl(HUB)
    .withAutomaticReconnect([0, 2000, 5000, 10000])
    .build();

  // Cache every live tick that arrives
  connection.on('ReceiveRateUpdate', (raw) => {
    const row = norm(raw);
    if (!row) return;
    latest[row.symbol] = row;
    console.log('[%s] Tick %s → ltp=%s', new Date().toISOString(), row.symbol, row.ltp);
  });

  connection.onclose(() => console.log('[%s] SignalR connection closed', new Date().toISOString()));
  connection.onreconnecting(() => console.log('[%s] SignalR reconnecting...', new Date().toISOString()));

  await connection.start();
  console.log('[%s] Connected to MCX hub at %s', new Date().toISOString(), HUB);

  // Do an initial upsert after a few seconds so the first page load has data
  setTimeout(upsertLatest, 5000);

  // Poll / push to Supabase every 30 seconds
  setInterval(upsertLatest, UPDATE_INTERVAL_MS);
}

main().catch((err) => {
  console.error('[FATAL] %s', err.message);
  process.exit(1);
});
