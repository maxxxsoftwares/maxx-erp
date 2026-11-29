'use client';
<<<<<<< HEAD
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabase';
import { useTenant, money, r3, today, useHash } from '../../lib/acc';
import { calc } from '../../lib/girvi';
import { useT } from '../../lib/i18n';
import GShell from './gshell';

const fyStart = () => { const d = new Date(); return (d.getMonth() + 1 >= 4 ? d.getFullYear() : d.getFullYear() - 1) + '-04-01'; };
const fyEnd = () => { const d = new Date(); const y = d.getMonth() + 1 >= 4 ? d.getFullYear() + 1 : d.getFullYear(); return y + '-03-31'; };

export default function Girvi() {
  const { t } = useT(); const r = useRouter(); const tn = useTenant(); const hash = useHash();
  const [loans, setLoans] = useState([]); const [tab, setTab] = useState('active'); const [sel, setSel] = useState(null);
  const [from, setFrom] = useState('2010-04-01'); const [to, setTo] = useState(fyEnd());
  const load = () => supabase.from('loans').select('*,loan_items(gross_wt,net_wt,metal,description,qty,valuation,est_value),loan_payments(pay_date,kind,amount)')
    .order('loan_date').then(({ data }) => setLoans(data || []));
  useEffect(() => { if (tn.ready) load(); }, [tn.ready]);
  useEffect(() => { if (['active', 'pending', 'marginNeg', 'margin5', 'margin10', 'unsecured', 'closed', 'all'].includes(hash)) setTab(hash); }, [hash]);

  const rows = useMemo(() => loans.map(l => {
    const asOn = l.status === 'active' ? today() : (l.released_on || today());
    const c = calc(l, l.loan_payments, asOn);
    const items = l.loan_items || [];
    const gwt = r3(items.reduce((s, it) => s + (+it.gross_wt || 0), 0));
    const valuation = items.reduce((s, it) => s + (+it.valuation || +it.est_value || 0), 0);
    const margin = Math.round(valuation - c.total);
    const marginPct = l.principal > 0 ? (margin / l.principal) * 100 : 0;
    return { ...l, c, gwt, valuation, margin, marginPct, particular: items[0]?.description || '' };
  }), [loans]);

  const inRange = x => x.loan_date >= from && x.loan_date <= to;
  const FILTER = {
    active: x => x.status === 'active', pending: x => x.status === 'pending',
    marginNeg: x => x.status === 'active' && x.marginPct < 0, margin5: x => x.status === 'active' && x.marginPct < 5, margin10: x => x.status === 'active' && x.marginPct < 10,
    unsecured: x => x.status === 'active' && x.gwt === 0, closed: x => x.status === 'released' || x.status === 'auctioned', all: () => true,
  };
  const shown = rows.filter(FILTER[tab] || FILTER.active).filter(inRange);
  const packets = shown.reduce((s, x) => s + (x.loan_items || []).reduce((a, it) => a + (+it.qty || 1), 0), 0);
  const tot = k => shown.reduce((s, x) => s + x[k], 0);

  const TAB = (k, label) => <button key={k} className={tab === k ? 'gold' : 'ghost'} style={{ color: tab === k ? undefined : 'var(--pine)' }} onClick={() => setTab(k)}>{label}</button>;
  return (<GShell title={t('allLoanListTitle')} company={tn.tenant?.name}>
    <div className="noprint" style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
      <input type="date" value={from} onChange={e => setFrom(e.target.value)} style={{ width: 150 }} />
      <span className="muted">{t('to')}</span><input type="date" value={to} onChange={e => setTo(e.target.value)} style={{ width: 150 }} />
    </div>
    <div style={{ overflowX: 'auto' }}>
    <table className="tt"><thead><tr>
      <th>{t('date')}</th><th>{t('particulars')}</th><th>{t('voucherType')}</th><th>{t('account')}</th><th>{t('vchNo')}</th>
      <th className="num">{t('gWt')}</th><th className="num">{t('margin')}</th><th className="num">{t('amt')}</th><th className="num">{t('intCol')}</th><th className="num">{t('balance')}</th></tr></thead>
      <tbody>{!shown.length && <tr><td colSpan={10} className="muted">{t('noEntries')}</td></tr>}
        {shown.map(x => <tr key={x.id} onClick={() => setSel(x.id)} onDoubleClick={() => r.push('/girvi/' + x.id)} style={{ cursor: 'pointer' }}
          className={sel === x.id ? 'rowsel' : x.marginPct < 0 ? 'rowwarn' : ''}>
          <td>{x.loan_date}</td><td>{x.particular}</td><td>{t('loanGiven')}</td><td>{x.customer_name}</td><td>{x.vch_no || 'LG' + x.loan_no}</td>
          <td className="num">{x.gwt || 0}</td><td className="num">{money(x.margin)}</td><td className="num">{money(x.principal)}</td>
          <td className="num">{money(x.c.interest)}</td><td className="num">{money(x.c.total)}</td></tr>)}
      </tbody>
      <tfoot><tr className="tot"><td colSpan={2}>{t('totalPackets').replace('{n}', shown.length).replace('{p}', packets)}</td><td /><td /><td />
        <td className="num">{r3(tot('gwt'))}</td><td className="num">{money(tot('margin'))}</td><td className="num">{money(tot('principal'))}</td>
        <td className="num">{money(tot('c').interest || shown.reduce((s, x) => s + x.c.interest, 0))}</td>
        <td className="num">{money(shown.reduce((s, x) => s + x.c.total, 0))} Cr.</td></tr></tfoot>
    </table></div>
    <div className="noprint" style={{ display: 'flex', flexWrap: 'wrap', gap: 2, marginTop: 10 }}>
      {TAB('active', t('allActiveLoans'))}{TAB('pending', t('pendingLoansBtn'))}{TAB('marginNeg', t('lessThan0'))}{TAB('margin5', t('lessThan5'))}
      {TAB('margin10', t('lessThan10'))}{TAB('unsecured', t('unsecureLoans'))}{TAB('closed', t('closedLoanBtn'))}
      <button className="ghost" style={{ color: 'var(--pine)' }} onClick={() => window.print()}>{t('print')}</button>
    </div>
=======
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabase';
import { useTenant, money, today, useHash } from '../../lib/acc';
import { calc } from '../../lib/girvi';
import { useT } from '../../lib/i18n';
import GShell from './gshell';
export default function Girvi() {
  const { t } = useT(); const r = useRouter(); const tn = useTenant();
  const [loans, setLoans] = useState([]); const [tab, setTab] = useState('active'); const [q, setQ] = useState('');
  useEffect(() => { if (tn.ready) supabase.from('loans').select('*,loan_payments(pay_date,kind,amount)').order('loan_no', { ascending: false }).then(({ data }) => setLoans(data || [])); }, [tn.ready]);
  const hash = useHash();
  useEffect(() => { if (['active', 'overdue', 'released', 'auctioned', 'all'].includes(hash)) setTab(hash); }, [hash]);
  const rows = loans.map(l => { const a = l.status === 'active'; const c = calc(l, l.loan_payments, a ? today() : (l.released_on || today())); return { ...l, c, overdue: a && today() > c.dueDate }; });
  const act = rows.filter(x => x.status === 'active');
  const shown = rows.filter(x => tab === 'all' || (tab === 'overdue' ? x.overdue : x.status === tab))
    .filter(x => !q || (x.customer_name + x.mobile + x.loan_no).toLowerCase().includes(q.toLowerCase()));
  const sum = k => act.reduce((s, x) => s + x.c[k], 0);
  const badge = x => <span style={{ padding: '2px 8px', fontSize: 13, background: x.overdue ? '#f3c9c4' : x.status === 'active' ? '#d7ead9' : '#e4e0d0' }}>{x.overdue ? t('overdue') : t(x.status)}</span>;
  return (<GShell title={t('girvi')} company={tn.tenant?.name}>
    <div className="grid" style={{ marginBottom: 12 }}>
      <div className="tile">{t('openLoans')}<br />{act.length}</div>
      <div className="tile">{t('outstanding')}<br />{money(sum('principal'))}</div>
      <div className="tile">{t('interestDue')}<br />{money(sum('interest'))}</div></div>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
      {['active', 'overdue', 'released', 'auctioned', 'all'].map(k => <button key={k} className={tab === k ? 'gold' : 'ghost'} style={{ color: tab === k ? undefined : 'var(--pine)' }} onClick={() => setTab(k)}>{t(k)}</button>)}</div>
    <input data-filter placeholder={t('search')} value={q} onChange={e => setQ(e.target.value)} />
    <table className="tt" style={{ marginTop: 10 }}><thead><tr><th>#</th><th>{t('customer')}</th><th>{t('loanDate')}</th><th className="num">{t('outstanding')}</th><th className="num">{t('interestDue')}</th><th className="num">{t('totalDue')}</th><th>{t('status')}</th></tr></thead>
      <tbody>{!shown.length && <tr><td colSpan={7} className="muted">{t('noEntries')}</td></tr>}
        {shown.map(x => <tr key={x.id} style={{ cursor: 'pointer' }} onClick={() => r.push('/girvi/' + x.id)}>
          <td>{x.loan_no}</td><td>{x.customer_name}<div className="muted">{x.mobile}</div></td><td>{x.loan_date}</td>
          <td className="num">{money(x.c.principal)}</td><td className="num">{money(x.c.interest)}</td><td className="num">{money(x.c.total)}</td><td>{badge(x)}</td></tr>)}</tbody></table>
>>>>>>> 719fac1943c20a8c6af71aec8b7ab83950280bb4
  </GShell>);
}
