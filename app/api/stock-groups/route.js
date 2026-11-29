import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

async function checkOwnerManager(db, userId) {
  const { data: profile } = await db.from('profiles').select('role, tenant_id').eq('id', userId).single();
  if (!profile || !['owner', 'manager'].includes(profile.role)) {
    return { error: 'Only owner or manager can manage stock groups', status: 403 };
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
    .from('stock_groups')
    .select('*')
    .eq('tenant_id', check.profile.tenant_id)
    .order('group_name');

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ stockGroups: data || [] });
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
    const { metal, group_name, round_off, unit, unit_multiple, karat, purity, tag_type, hsn, gstin, product } = body;

    if (!group_name) return NextResponse.json({ error: 'Group name is required' }, { status: 400 });
    if (!metal) return NextResponse.json({ error: 'Metal is required' }, { status: 400 });
    if (!unit) return NextResponse.json({ error: 'Unit is required' }, { status: 400 });

    // Check if group name already exists
    const { data: existing } = await db
      .from('stock_groups')
      .select('id')
      .eq('tenant_id', check.profile.tenant_id)
      .eq('group_name', group_name.trim());

    if (existing && existing.length > 0) {
      return NextResponse.json({ error: 'Group already exists' }, { status: 400 });
    }

    const { data, error } = await db
      .from('stock_groups')
      .insert({
        tenant_id: check.profile.tenant_id,
        metal: metal.trim(),
        group_name: group_name.trim(),
        round_off: round_off ? round_off.trim() : null,
        unit: unit.trim(),
        unit_multiple: unit_multiple !== undefined ? Number(unit_multiple) : 1,
        karat: karat ? karat.trim() : null,
        purity: purity ? purity.trim() : null,
        tag_type: tag_type ? tag_type.trim() : null,
        hsn: hsn ? hsn.trim() : null,
        gstin: gstin ? gstin.trim() : null,
        product: product ? product.trim() : null,
      })
      .select();

    if (error) throw error;

    return NextResponse.json({ success: true, stockGroup: data[0] });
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
    const { id, metal, group_name, round_off, unit, unit_multiple, karat, purity, tag_type, hsn, gstin, product } = body;

    if (!id) return NextResponse.json({ error: 'Stock group ID is required' }, { status: 400 });

    const { error } = await db
      .from('stock_groups')
      .update({
        metal: metal ? metal.trim() : undefined,
        group_name: group_name ? group_name.trim() : undefined,
        round_off: round_off !== undefined ? round_off.trim() : undefined,
        unit: unit ? unit.trim() : undefined,
        unit_multiple: unit_multiple !== undefined ? Number(unit_multiple) : undefined,
        karat: karat !== undefined ? karat.trim() : undefined,
        purity: purity !== undefined ? purity.trim() : undefined,
        tag_type: tag_type !== undefined ? tag_type.trim() : undefined,
        hsn: hsn !== undefined ? hsn.trim() : undefined,
        gstin: gstin !== undefined ? gstin.trim() : undefined,
        product: product !== undefined ? product.trim() : undefined,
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

    if (!id) return NextResponse.json({ error: 'Stock group ID is required' }, { status: 400 });

    const { error } = await db
      .from('stock_groups')
      .delete()
      .eq('id', id)
      .eq('tenant_id', check.profile.tenant_id);

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (e) {
    return NextResponse.json({ error: String(e.message || e) }, { status: 500 });
  }
}