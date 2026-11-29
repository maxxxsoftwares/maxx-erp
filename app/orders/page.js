'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabase';
import { useTenant } from '../../lib/acc';
import { useT } from '../../lib/i18n';
const NEXT = { placed: 'confirmed', confirmed: 'fulfilled' };
export default function Orders() {
  const { t } = useT(); const r = useRouter(); const tn = useTenant();
  const [rows, setRows] = useState([]); const [tab, setTab] = useState('placed'); const [err, setErr] = useState('');
  const load = () => supabase.from('orders').select('id,status,note,created_at,ledger_id,ledgers(name,mobile),order_items(description,qty)').order('created_at', { ascending: false }).then(({ data, error }) => { setRows(data || []); if (error) setErr(error.message); });
  useEffect(() => { if (tn.ready) load(); }, [tn.ready]);
  const setStatus = async (id, status) => { const { error } = await supabase.from('orders').update({ status }).eq('id', id); if (error) setErr(error.message); else load(); };
  const toSales = o => r.push(`/books/voucher/sales#order=${o.id}&party=${o.ledger_id || ''}`);
  const shown = rows.filter(x => tab === 'all' || x.status === tab);
  return (<div className="wrap" style={{ maxWidth: 900 }}>
    <h1>{t('myOrders')}</h1>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
      {['placed', 'confirmed', 'fulfilled', 'cancelled', 'all'].map(k => <button key={k} className={tab === k ? 'gold' : 'ghost'} style={{ color: tab === k ? undefined : 'var(--pine)' }} onClick={() => setTab(k)}>{t('ord_' + k)}</button>)}</div>
    {err && <div className="err">{err}</div>}
    {!shown.length && <p className="muted">{t('noEntries')}</p>}
    {shown.map(o => <div className="card" key={o.id}>
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <b>{o.ledgers?.name || t('customer')}</b><span className="muted">{new Date(o.created_at).toLocaleString()}</span></div>
      <div className="muted">{o.ledgers?.mobile}</div>
      {o.order_items.map((it, i) => <div key={i}>{it.qty} × {it.description}</div>)}
      {o.note && <p className="muted">{o.note}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <span className="badge" style={{ background: '#e8eefb', color: 'var(--pine)', padding: '4px 10px' }}>{t('ord_' + o.status)}</span>
        {NEXT[o.status] && <button className="gold" onClick={() => setStatus(o.id, NEXT[o.status])}>{t('ord_' + NEXT[o.status])}</button>}
        {o.status !== 'cancelled' && o.status !== 'fulfilled' && <button className="ghost" style={{ color: 'var(--bad)' }} onClick={() => setStatus(o.id, 'cancelled')}>{t('ord_cancelled')}</button>}
        {o.status !== 'cancelled' && <button className="ghost" style={{ color: 'var(--pine)' }} onClick={() => toSales(o)}>{t('openSalesVoucher')}</button>}
      </div></div>)}
    <p className="muted" style={{ fontSize: 13 }}>{t('orderNote')}</p>
  </div>);
}
