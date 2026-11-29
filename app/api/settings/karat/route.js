import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

async function checkOwnerManager(db, userId) {
  const { data: profile } = await db.from('profiles').select('role, tenant_id').eq('id', userId).single();
  if (!profile || !['owner', 'manager'].includes(profile.role)) {
    return { error: 'Only owner or manager can manage karat settings', status: 403 };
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
    .from('karat_master')
    .select('*')
    .eq('tenant_id', check.profile.tenant_id)
    .order('karat');

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ karats: data || [] });
}

export async function POST(req) {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const token = (req.headers.get('authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const check = await checkOwnerManager(db, user.id);
  if (check.error) return NextResponse.json({ error: check.error }, { status: check.status });

  try {
    const body = await req.json();
    const { karat, purity, is_default } = body;

    if (!karat || purity === undefined) {
      return NextResponse.json({ error: 'Karat and purity are required' }, { status: 400 });
    }

    const { data, error } = await db
      .from('karat_master')
      .insert({
        tenant_id: check.profile.tenant_id,
        karat: karat.trim(),
        purity: Number(purity),
        is_default: is_default || false,
      })
      .select();

    if (error) throw error;

    return NextResponse.json({ success: true, karat: data[0] });
  } catch (e) {
    return NextResponse.json({ error: String(e.message || e) }, { status: 500 });
  }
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
    const { id, karat, purity, is_default } = body;

    if (!id) return NextResponse.json({ error: 'Karat ID is required' }, { status: 400 });

    const { error } = await db
      .from('karat_master')
      .update({
        karat: karat ? karat.trim() : undefined,
        purity: purity !== undefined ? Number(purity) : undefined,
        is_default: is_default !== undefined ? is_default : undefined,
      })
      .eq('id', id)
      .eq('tenant_id', check.profile.tenant_id);

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (e) {
    return NextResponse.json({ error: String(e.message || e) }, { status: 500 });
  }
}

export async function DELETE(req) {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const token = (req.headers.get('authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const check = await checkOwnerManager(db, user.id);
  if (check.error) return NextResponse.json({ error: check.error }, { status: check.status });

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) return NextResponse.json({ error: 'Karat ID is required' }, { status: 400 });

    const { error } = await db
      .from('karat_master')
      .delete()
      .eq('id', id)
      .eq('tenant_id', check.profile.tenant_id);

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (e) {
    return NextResponse.json({ error: String(e.message || e) }, { status: 500 });
  }
}