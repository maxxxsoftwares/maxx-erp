import { NextResponse } from 'next/server';
import { who, deny } from '../../../../lib/settingsAuth';
export const runtime = 'nodejs';
const ASSIGNABLE_ROLES = ['manager', 'salesman', 'accountant', 'karigar', 'operator'];
const bad = (m, s = 400) => NextResponse.json({ error: m }, { status: s });
const ownerOnly = w => w.role !== 'owner' ? bad('Only the business owner can manage staff logins', 403) : null;
const emailFor = async (db, tenant, mobile) => {
  const { data: t } = await db.from('tenants').select('code').eq('id', tenant).maybeSingle();
  return `${t.code.toLowerCase()}.${mobile}@maxxerp.app`;
};

// Create a new staff login
export async function POST(req) {
  const w = await who(req); if (!w.db) return deny(w);
  const gate = ownerOnly(w); if (gate) return gate;
  const b = await req.json().catch(() => ({}));
  const name = String(b.name || '').trim(), mobile = String(b.mobile || '').trim(), role = b.role, password = String(b.password || '');
  if (!name) return bad('Enter a name');
  if (!/^\d{10}$/.test(mobile)) return bad('Enter a 10-digit mobile number');
  if (!ASSIGNABLE_ROLES.includes(role)) return bad('Choose a valid role');
  if (password.length < 6) return bad('Password must be at least 6 characters');

  const { data: clash } = await w.db.from('profiles').select('id').eq('tenant_id', w.tenant).eq('mobile', mobile).maybeSingle();
  if (clash) return bad('This mobile number is already used by another login in this business');

  const email = await emailFor(w.db, w.tenant, mobile);
  const { data: u, error: e1 } = await w.db.auth.admin.createUser({ email, password, email_confirm: true });
  if (e1) return bad(e1.message);
  const { error: e2 } = await w.db.from('profiles').insert({ id: u.user.id, tenant_id: w.tenant, name, mobile, role });
  if (e2) { await w.db.auth.admin.deleteUser(u.user.id); return bad(e2.message); }
  await w.db.from('user_tenants').insert({ user_id: u.user.id, tenant_id: w.tenant });
  return NextResponse.json({ ok: true });
}

// Update a staff member's name / role / mobile, and optionally reset their password
export async function PUT(req) {
  const w = await who(req); if (!w.db) return deny(w);
  const gate = ownerOnly(w); if (gate) return gate;
  const b = await req.json().catch(() => ({}));
  const id = b.id, name = String(b.name || '').trim(), mobile = String(b.mobile || '').trim(), role = b.role, password = String(b.password || '');
  if (!id) return bad('Missing user');
  const { data: target } = await w.db.from('profiles').select('*').eq('id', id).eq('tenant_id', w.tenant).maybeSingle();
  if (!target) return bad('User not found', 404);
  if (target.role === 'owner') return bad('The owner login cannot be changed here');
  if (!name) return bad('Enter a name');
  if (!/^\d{10}$/.test(mobile)) return bad('Enter a 10-digit mobile number');
  if (!ASSIGNABLE_ROLES.includes(role)) return bad('Choose a valid role');
  if (password && password.length < 6) return bad('Password must be at least 6 characters');

  if (mobile !== target.mobile) {
    const { data: clash } = await w.db.from('profiles').select('id').eq('tenant_id', w.tenant).eq('mobile', mobile).neq('id', id).maybeSingle();
    if (clash) return bad('This mobile number is already used by another login in this business');
    const newEmail = await emailFor(w.db, w.tenant, mobile);
    const { error: eMail } = await w.db.auth.admin.updateUserById(id, { email: newEmail });
    if (eMail) return bad(eMail.message);
  }
  if (password) { const { error: ePw } = await w.db.auth.admin.updateUserById(id, { password }); if (ePw) return bad(ePw.message); }
  const { error } = await w.db.from('profiles').update({ name, mobile, role }).eq('id', id);
  return error ? bad(error.message) : NextResponse.json({ ok: true });
}

// Remove a staff login entirely
export async function DELETE(req) {
  const w = await who(req); if (!w.db) return deny(w);
  const gate = ownerOnly(w); if (gate) return gate;
  const { id } = await req.json().catch(() => ({}));
  if (!id) return bad('Missing user');
  if (id === w.uid) return bad('You cannot delete your own login while signed in as it');
  const { data: target } = await w.db.from('profiles').select('role').eq('id', id).eq('tenant_id', w.tenant).maybeSingle();
  if (!target) return bad('User not found', 404);
  if (target.role === 'owner') return bad('The owner login cannot be deleted');
  const { error } = await w.db.auth.admin.deleteUser(id);
  return error ? bad(error.message) : NextResponse.json({ ok: true });
}
