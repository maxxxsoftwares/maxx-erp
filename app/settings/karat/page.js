'use client';
import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { useT } from '../../../lib/i18n';

export default function KaratMaster() {
  const { t } = useT();
  const [list, setList] = useState([]);
  const [f, setF] = useState({ karat: '', purity: '', is_default: false });
  const [editing, setEditing] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  const call = async (method, body) => {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/settings/karat', {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') },
      body: body ? JSON.stringify(body) : undefined
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || t('error'));
    return j;
  };

  useEffect(() => {
    call('GET').then(j => { setList(j.karats || []); setReady(true); }).catch(e => { setErr(e.message); setReady(true); });
  }, []);

  const setVal = k => e => setF({ ...f, [k]: e.target.value === 'on' ? true : e.target.value });

  const run = async (fn) => { setBusy(true); setErr(''); setMsg(''); try { await fn(); } catch (x) { setErr(x.message); } setBusy(false); };

  const save = () => run(async () => {
    if (!f.karat.trim()) return setErr('Karat is required');
    if (editing) {
      await call('PUT', { id: editing, karat: f.karat, purity: f.purity, is_default: f.is_default });
      setMsg(t('karatUpdated'));
      setEditing(null);
    } else {
      await call('POST', { karat: f.karat, purity: f.purity, is_default: f.is_default });
      setMsg(t('karatAdded'));
    }
    setF({ karat: '', purity: '', is_default: false });
    const j = await call('GET');
    setList(j.karats || []);
  });

  const edit = (k) => { setEditing(k.id); setF({ karat: k.karat, purity: String(k.purity), is_default: k.is_default }); };
  const del = async (id) => {
    if (!window.confirm(t('confirmDeleteKarat'))) return;
    await run(async () => { await call('DELETE', null); const { data: { session } } = await supabase.auth.getSession(); const res = await fetch(`/api/settings/karat?id=${id}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + (session?.access_token || '') } }); if (!res.ok) throw new Error((await res.json()).error || t('error')); const j = await call('GET'); setList(j.karats || []); setMsg(t('karatDeleted')); });
  };

  if (!ready) return <div className="wrap"><p className="muted">{t('loading')}</p></div>;

  return (
    <div className="wrap">
      <h1>{t('karatMaster')}</h1>
      <form className="card" onSubmit={e => { e.preventDefault(); save(); }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 12, alignItems: 'end' }}>
          <div><label>{t('karat')}</label><input className="sg-in" value={f.karat} onChange={setVal('karat')} autoComplete="off" /></div>
          <div><label>{t('purity')}</label><input className="sg-in" type="number" step="0.01" value={f.purity} onChange={setVal('purity')} autoComplete="off" /></div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={f.is_default} onChange={setVal('is_default')} /> {t('isDefault')}</div>
          <button className="full gold" disabled={busy}>{editing ? t('updateUserItem') : t('addNewUser')}</button>
        </div>
        {editing && <button type="button" className="full ghost" onClick={() => { setEditing(null); setF({ karat: '', purity: '', is_default: false }); }}>{t('back')}</button>}
      </form>
      {err && <div className="err" role="alert">{err}</div>}
      {msg && <div className="ok">{msg}</div>}
      <table className="tbl" style={{ marginTop: 20 }}>
        <thead><tr><th>{t('karat')}</th><th>{t('purity')}</th><th>{t('isDefault')}</th><th>Action</th></tr></thead>
        <tbody>
          {list.map(k => (
            <tr key={k.id}>
              <td>{k.karat}</td><td>{k.purity}</td><td>{k.is_default ? t('yes') : t('no')}</td>
              <td>
                <button className="ghost" onClick={() => edit(k)}>Edit</button>{' '}
                <button className="ghost danger" onClick={() => del(k.id)}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}