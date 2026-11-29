'use client';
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
  </GShell>);
}
