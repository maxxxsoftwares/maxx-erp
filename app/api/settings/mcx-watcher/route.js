import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

async function checkOwnerManager(db, userId) {
  const { data: profile } = await db.from('profiles').select('role, tenant_id').eq('id', userId).single();
  if (!profile || !['owner', 'manager'].includes(profile.role)) {
    return { error: 'Only owner or manager can manage MCX watcher settings', status: 403 };
  }
  return { profile };
}

export async function GET(req) {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const token = (req.headers.get('authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const check = await checkOwnerManager(db, user.id);
  if (check.error) return NextResponse.json({ error: check.error }, { status: check.status });

  const { data, error } = await db
    .from('mcx_watcher_settings')
    .select('*')
    .eq('tenant_id', check.profile.tenant_id)
    .single();

  if (error && error.code !== 'PGRST116') return NextResponse.json({ error: error.message }, { status: 500 });

  // Return defaults if not found
  const settings = data || {
    tenant_id: check.profile.tenant_id,
    live_feed_enabled: false,
    fetch_interval_sec: 30,
    push_interval_sec: 60,
    swing_limit: 200,
    auto_broadcast: true,
    gold_badla: 0,
    silver_badla: 0,
    old_gold_diff: 150
  };

  return NextResponse.json({ settings });
}

export async function PUT(req) {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const token = (req.headers.get('authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const check = await checkOwnerManager(db, user.id);
  if (check.error) return NextResponse.json({ error: check.error }, { status: check.status });

  try {
    const body = await req.json();
    const {
      live_feed_enabled,
      fetch_interval_sec,
      push_interval_sec,
      swing_limit,
      auto_broadcast,
      gold_badla,
      silver_badla,
      old_gold_diff
    } = body;

    const { error } = await db
      .from('mcx_watcher_settings')
      .upsert({
        tenant_id: check.profile.tenant_id,
        live_feed_enabled: live_feed_enabled ?? false,
        fetch_interval_sec: fetch_interval_sec ?? 30,
        push_interval_sec: push_interval_sec ?? 60,
        swing_limit: swing_limit ?? 200,
        auto_broadcast: auto_broadcast ?? true,
        gold_badla: gold_badla ?? 0,
        silver_badla: silver_badla ?? 0,
        old_gold_diff: old_gold_diff ?? 150,
        updated_at: new Date().toISOString()
      }, { onConflict: 'tenant_id' });

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (e) {
    return NextResponse.json({ error: String(e.message || e) }, { status: 500 });
  }
}