import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
export const runtime = 'nodejs';
const admin = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

export async function GET(req) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const env = { urlPresent: !!url, urlHost: url.replace(/^https?:\/\//, '').split('.')[0] || null, keyPresent: !!key, keyLength: key.length, keyLooksLikeSecret: key.startsWith('sb_secret_') || key.startsWith('eyJ') };

  const db = admin();
  const token = (req.headers.get('authorization') || '').replace('Bearer ', '');
  if (!token) return NextResponse.json({ isAdmin: false, reason: 'no-token', env });
  const { data: { user }, error: uErr } = await db.auth.getUser(token);
  if (uErr || !user) return NextResponse.json({ isAdmin: false, reason: 'bad-token', detail: uErr?.message, env });

  // Decisive check: only a real service-role key can list users. If this fails, the key in
  // .env.local is not actually the service/secret key (or the server never picked it up).
  const { error: adminErr } = await db.auth.admin.listUsers({ perPage: 1, page: 1 });
  if (adminErr) return NextResponse.json({ isAdmin: false, reason: 'key-not-privileged', detail: adminErr.message, env });

  const { data, error } = await db.from('profiles').select('is_super_admin').eq('id', user.id).maybeSingle();
  if (error) return NextResponse.json({ isAdmin: false, reason: 'db-error', detail: error.message, env });
  if (!data) return NextResponse.json({ isAdmin: false, reason: 'no-profile-row', env });
  return NextResponse.json({ isAdmin: !!data.is_super_admin, env });
}
