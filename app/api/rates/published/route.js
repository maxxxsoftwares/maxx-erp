import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const token = (req.headers.get('authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Get tenant_id from profile
  const { data: profile } = await db.from('profiles').select('tenant_id, role').eq('id', user.id).single();
  if (!profile?.tenant_id) return NextResponse.json({ error: 'No tenant' }, { status: 400 });

  // Fetch published POS rates
  const { data: rates, error } = await db
    .from('pos_rates')
    .select('metal_type, purity, rate_per_gram, source, published_at, mcx_gold_995_ltp, mcx_silver_ltp')
    .eq('tenant_id', profile.tenant_id)
    .order('metal_type', { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Also fetch broadcast flag version for real-time updates
  const { data: flag } = await db
    .from('pos_rate_broadcast_flags')
    .select('version, last_reason, updated_at')
    .eq('tenant_id', profile.tenant_id)
    .single();

  // Group by metal_type for easier frontend consumption
  const grouped = (rates || []).reduce((acc, r) => {
    if (!acc[r.metal_type]) acc[r.metal_type] = {};
    acc[r.metal_type][r.purity] = {
      rate: +r.rate_per_gram,
      source: r.source,
      published_at: r.published_at,
      mcx_gold_995_ltp: r.mcx_gold_995_ltp ? +r.mcx_gold_995_ltp : null,
      mcx_silver_ltp: r.mcx_silver_ltp ? +r.mcx_silver_ltp : null
    };
    return acc;
  }, {});

  return NextResponse.json({
    rates: grouped,
    broadcast: flag ? { version: flag.version, last_reason: flag.last_reason, updated_at: flag.updated_at } : null,
    user_role: profile.role
  });
}