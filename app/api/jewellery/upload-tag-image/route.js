import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
const admin = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const OK_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export async function POST(req) {
  const db = admin();
  const token = (req.headers.get('authorization') || '').replace('Bearer ', '');
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data: p } = await db.from('profiles').select('tenant_id, role').eq('id', user.id).maybeSingle();
  if (!p?.tenant_id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (p.role === 'customer') return NextResponse.json({ error: 'Only staff can change a stock photo' }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const file = form?.get('file'), tagId = form?.get('tag_id');
  if (!file || typeof file === 'string' || !tagId) return NextResponse.json({ error: 'A photo and tag are required' }, { status: 400 });
  if (!OK_TYPES.includes(file.type)) return NextResponse.json({ error: 'Use a PNG, JPEG or WEBP image' }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: 'The image must be under 5 MB' }, { status: 400 });

  const { data: tag } = await db.from('tags').select('id').eq('id', tagId).eq('tenant_id', p.tenant_id).maybeSingle();
  if (!tag) return NextResponse.json({ error: 'Tag not found' }, { status: 404 });

  const ext = (file.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
  const path = `tags/${p.tenant_id}-${tagId}-${Date.now()}.${ext}`;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { error: upErr } = await db.storage.from('public-assets').upload(path, bytes, { contentType: file.type, upsert: true });
  if (upErr) return NextResponse.json({ error: `Could not upload: ${upErr.message}. Run supabase/company_welcome.sql first (it creates the storage bucket).` }, { status: 400 });
  const { data: pub } = db.storage.from('public-assets').getPublicUrl(path);
  const { error } = await db.from('tags').update({ image_url: pub.publicUrl }).eq('id', tagId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, url: pub.publicUrl });
}
