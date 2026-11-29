import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  const token = (req.headers.get('authorization') || '').replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Service role client for admin checks
  const adminDb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const { data: { user } } = await adminDb.auth.getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Check role
  const { data: profile } = await adminDb.from('profiles').select('role, tenant_id').eq('id', user.id).single();
  if (!profile || !['owner', 'manager'].includes(profile.role)) {
    return NextResponse.json({ error: 'Only owner or manager can publish rates' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const { reason = 'manual', gold_mcx_995, silver_mcx } = body;

    // Use user's JWT for RPC so auth.uid() works in my_tenant()
    const userDb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } }
    });

    // Call the database function to publish rates
    const { error } = await userDb.rpc('publish_pos_rates', {
      p_reason: reason,
      p_gold_mcx_995: gold_mcx_995 ?? null,
      p_silver_mcx: silver_mcx ?? null
    });

    if (error) throw error;

    // Fetch updated rates to return
    const { data: rates } = await adminDb
      .from('pos_rates')
      .select('metal_type, purity, rate_per_gram, source, published_at, mcx_gold_995_ltp, mcx_silver_ltp')
      .eq('tenant_id', profile.tenant_id);

    const { data: flag } = await adminDb
      .from('pos_rate_broadcast_flags')
      .select('version, last_reason, updated_at')
      .eq('tenant_id', profile.tenant_id)
      .single();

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
      success: true,
      rates: grouped,
      broadcast: flag ? { version: flag.version, last_reason: flag.last_reason, updated_at: flag.updated_at } : null
    });
  } catch (e) {
    return NextResponse.json({ error: String(e.message || e) }, { status: 500 });
  }
}