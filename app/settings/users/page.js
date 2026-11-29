'use client';
import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { useHash, capFirst } from '../../../lib/acc';
import { useT } from '../../../lib/i18n';
const ROLES = ['manager', 'salesman', 'accountant', 'karigar', 'operator'];
const blank = { name: '', mobile: '', role: 'salesman', password: '' };

export default function Users() {
  const { t } = useT(); const hash = useHash();
  const [me, setMe] = useState(null); const [list, setList] = useState([]); const [f, setF] = useState(blank); const [edit, setEdit] = useState(null);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false); const [showForm, setShowForm] = useState(false);

  const load = async () => {
    const { data: { user } } = await supabase.auth.getUser(); setMe(user?.id || null);
    const { data } = await supabase.from('profiles').select('id,name,mobile,role').order('role').order('name');
    setList(data || []);
  };
  useEffect(() => { load(); }, []);
  useEffect(() => { if (hash === 'create') setShowForm(true); }, [hash]);

  const call = async (method, body) => {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/settings/users', { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') }, body: body ? JSON.stringify(body) : undefined });
    const j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j.error || t('error')); return j;
  };
  const run = async fn => { setBusy(true); setErr(''); setMsg(''); try { await fn(); } catch (x) { setErr(x.message); } setBusy(false); };

  const save = e => { e.preventDefault(); run(async () => {
    if (edit) { await call('PUT', { id: edit, ...f }); setMsg(t('userUpdated')); }
    else { await call('POST', f); setMsg(t('userAdded')); }
    setF(blank); setEdit(null); setShowForm(false); load();
  }); };
  const startEdit = u => { setEdit(u.id); setF({ name: u.name, mobile: u.mobile || '', role: u.role, password: '' }); setShowForm(true); setErr(''); setMsg(''); window.scrollTo(0, 0); };
  const cancelEdit = () => { setEdit(null); setF(blank); setShowForm(false); };
  const del = u => run(async () => { if (!confirm(`${t('confirmDeleteUser')} ${u.name}?`)) return; await call('DELETE', { id: u.id }); setMsg(t('userDeleted')); load(); });

  return (<div className="wrap">
    <h1>{t('manageUsers')}</h1>
    <p className="muted" style={{ fontSize: 13, marginTop: -8 }}>{t('usersHint')}</p>

    {!showForm && <button className="gold" onClick={() => setShowForm(true)}>+ {t('addNewUser')}</button>}
    {showForm && <form className="card" onSubmit={save} style={{ maxWidth: 440, marginTop: 12 }}>
      <b>{edit ? t('updateUserItem') : t('addNewUser')}</b>
      <label>{t('ledgerName')}</label><input required value={f.name} onChange={e => setF({ ...f, name: capFirst(e.target.value) })} />
      <label>{t('mobile')}</label><input required inputMode="numeric" maxLength={10} value={f.mobile} onChange={e => setF({ ...f, mobile: e.target.value })} />
      <label>{t('role')}</label><select value={f.role} onChange={e => setF({ ...f, role: e.target.value })}>{ROLES.map(r => <option key={r} value={r}>{t('role_' + r)}</option>)}</select>
      <label>{edit ? t('resetPasswordOpt') : t('password')}</label><input type="password" minLength={6} required={!edit} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} autoComplete="new-password" />
      {err && <div className="err">{err}</div>}{msg && <div className="ok">{msg}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button className="gold" disabled={busy}>{busy ? t('loading') : t('save')}</button>
        <button type="button" className="ghost" style={{ color: 'var(--pine)' }} onClick={cancelEdit}>{t('quit')}</button>
      </div>
    </form>}
    {!showForm && (err || msg) && <>{err && <div className="err">{err}</div>}{msg && <div className="ok">{msg}</div>}</>}

    <table className="tt" style={{ marginTop: 20 }}><thead><tr><th>{t('ledgerName')}</th><th>{t('mobile')}</th><th>{t('role')}</th><th /></tr></thead>
      <tbody>{list.map(u => <tr key={u.id}>
        <td>{u.name}{u.id === me && <span className="muted"> ({t('youLabel')})</span>}</td><td>{u.mobile}</td><td>{t('role_' + u.role)}</td>
        <td style={{ whiteSpace: 'nowrap' }}>{u.role === 'owner' ? <span className="muted">{t('locked')}</span> : <>
          <button className="ghost" onClick={() => startEdit(u)}>{t('alter')}</button>{' '}
          {u.id !== me && <button className="ghost" style={{ color: 'var(--bad)' }} onClick={() => del(u)}>{t('delete')}</button>}</>}</td></tr>)}</tbody></table>
  </div>);
}
