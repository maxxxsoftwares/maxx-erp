import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const token = (req.headers.get('authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile } = await db.from('profiles').select('tenant_id').eq('id', user.id).single();
  if (!profile?.tenant_id) return NextResponse.json({ error: 'No tenant' }, { status: 400 });

  const { searchParams } = new URL(req.url);
  const sinceVersion = parseInt(searchParams.get('since') || '0', 10);

  const { data: flag, error } = await db
    .from('pos_rate_broadcast_flags')
    .select('version, last_reason, updated_at')
    .eq('tenant_id', profile.tenant_id)
    .single();

  if (error && error.code !== 'PGRST116') return NextResponse.json({ error: error.message }, { status: 500 });

  const hasUpdate = flag && flag.version > sinceVersion;

  return NextResponse.json({
    version: flag?.version || 0,
    last_reason: flag?.last_reason || null,
    updated_at: flag?.updated_at || null,
    has_update: hasUpdate
  });
}