import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import * as XLSX from 'xlsx';

export const dynamic = 'force-dynamic';

async function checkOwnerManager(db, userId) {
  const { data: profile } = await db.from('profiles').select('role, tenant_id').eq('id', userId).single();
  if (!profile || !['owner', 'manager'].includes(profile.role)) {
    return { error: 'Only owner or manager can manage HSN settings', status: 403 };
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
    .from('hsn_master')
    .select('*')
    .eq('tenant_id', check.profile.tenant_id)
    .order('hsn_code');

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ hsnList: data || [] });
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
    const { hsn_code, product, chapter, heading, subheading, gst_rate } = body;

    if (!hsn_code) {
      return NextResponse.json({ error: 'HSN code is required' }, { status: 400 });
    }

    const { data, error } = await db
      .from('hsn_master')
      .insert({
        tenant_id: check.profile.tenant_id,
        hsn_code: hsn_code.trim(),
        product: product ? product.trim() : null,
        chapter: chapter ? chapter.trim() : null,
        heading: heading ? heading.trim() : null,
        subheading: subheading ? subheading.trim() : null,
        gst_rate: gst_rate !== undefined ? Number(gst_rate) : 18,
      })
      .select();

    if (error) throw error;

    return NextResponse.json({ success: true, hsn: data[0] });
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
    const { id, hsn_code, product, chapter, heading, subheading, gst_rate } = body;

    if (!id) return NextResponse.json({ error: 'HSN ID is required' }, { status: 400 });

    const { error } = await db
      .from('hsn_master')
      .update({
        hsn_code: hsn_code ? hsn_code.trim() : undefined,
        product: product !== undefined ? product.trim() : undefined,
        chapter: chapter !== undefined ? chapter.trim() : undefined,
        heading: heading !== undefined ? heading.trim() : undefined,
        subheading: subheading !== undefined ? subheading.trim() : undefined,
        gst_rate: gst_rate !== undefined ? Number(gst_rate) : undefined,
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

    if (!id) return NextResponse.json({ error: 'HSN ID is required' }, { status: 400 });

    const { error } = await db
      .from('hsn_master')
      .delete()
      .eq('id', id)
      .eq('tenant_id', check.profile.tenant_id);

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (e) {
    return NextResponse.json({ error: String(e.message || e) }, { status: 500 });
  }
}