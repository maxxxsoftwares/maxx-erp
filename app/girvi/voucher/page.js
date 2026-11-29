'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { useTenant, useHash, money, r3, n2, today } from '../../../lib/acc';
import { calc } from '../../../lib/girvi';
import { useT } from '../../../lib/i18n';
import GShell from '../gshell';

const liveRate = m => { try { const j = JSON.parse(localStorage.getItem('liveRates') || '{}'); return j[m] ? String(Math.round(j[m])) : ''; } catch { return ''; } };
const item = m => ({ metal: m, description: '', qty: '1', gross_wt: '', less_wt: '0', purity: m === 'gold' ? '91.6' : '92.5', rate: liveRate(m) });
const fineOf = x => r3(((+x.gross_wt || 0) - (+x.less_wt || 0)) * (+x.purity || 0) / 100 * (+x.qty || 1));
const valOf = x => n2(fineOf(x) * (+x.rate || 0) / (x.metal === 'gold' ? 10 : 1000));

export default function LoanVoucher() {
  const { t } = useT(); const r = useRouter(); const tn = useTenant(); const hash = useHash();
  const kind = hash === 'received' ? 'received' : 'given';
  const [tab, setTab] = useState('voucher');                       // voucher | details
  const [loanId, setLoanId] = useState(null); const [loan, setLoan] = useState(null); const [pays, setPays] = useState([]);
  const [names, setNames] = useState([]);                          // existing customer names, for the Account search
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);

  const [f, setF] = useState({ customer_name: '', mobile: '', address: '', city: '', loan_date: today(), isd_date: today(), notify_date: '',
    rate_pct: '2', interest_type: 'compound', tenure_months: '12', loan_amount: '', pay_kind: 'interest', pay_amount: '' });
  const [items, setItems] = useState([item('gold')]);
  const [stats, setStats] = useState({ bal: 0, due: 0, val: 0, gfine: 0, sfine: 0, remaining: 0 });

  useEffect(() => { if (tn.ready) supabase.from('loans').select('customer_name').then(({ data }) => setNames([...new Set((data || []).map(x => x.customer_name))])); }, [tn.ready]);

  // Account lookup: aggregate an existing customer's open loans (Cur Bal / Int Due / Entry Remaining), or an existing single loan when in "received" mode
  async function lookup(name) {
    if (!name.trim()) return setStats({ bal: 0, due: 0, val: 0, gfine: 0, sfine: 0, remaining: 0 });
    const { data } = await supabase.from('loans').select('*,loan_items(valuation,metal,net_wt,purity),loan_payments(*)').eq('customer_name', name).order('loan_no', { ascending: false });
    const open = (data || []).filter(x => x.status === 'active');
    const bal = open.reduce((s, l) => s + calc(l, l.loan_payments, today()).principal, 0);
    const due = open.reduce((s, l) => s + calc(l, l.loan_payments, today()).interest, 0);
    const val = open.reduce((s, l) => s + (l.loan_items || []).reduce((a, it) => a + (+it.valuation || +it.est_value || 0), 0), 0);
    const gfine = open.reduce((s, l) => s + (l.loan_items || []).filter(it => it.metal === 'gold').reduce((a, it) => a + (+it.net_wt || 0) * (+it.purity || 0) / 100, 0), 0);
    const sfine = open.reduce((s, l) => s + (l.loan_items || []).filter(it => it.metal === 'silver').reduce((a, it) => a + (+it.net_wt || 0) * (+it.purity || 0) / 100, 0), 0);
    setStats({ bal: n2(bal), due: n2(due), val: n2(val), gfine: r3(gfine), sfine: r3(sfine), remaining: open.length });
    if (kind === 'received' && open.length) { setLoanId(open[0].id); setLoan(open[0]); setPays(open[0].loan_payments || []); setF(x => ({ ...x, mobile: open[0].mobile || '' })); }
  }

  const upd = (i, k, v) => setItems(items.map((x, j) => j === i ? { ...x, [k]: v } : x));
  const gross = r3(items.reduce((s, x) => s + (+x.gross_wt || 0), 0)), less = r3(items.reduce((s, x) => s + (+x.less_wt || 0), 0));
  const net = r3(gross - less), valuation = n2(items.reduce((s, x) => s + valOf(x), 0));
  const margin = n2(valuation - (+f.loan_amount || 0));
  const c = loan ? calc(loan, pays, today()) : null;

  async function saveGiven(e) {
    e.preventDefault(); setErr(''); setBusy(true);
    const { data, error } = await supabase.rpc('create_loan', { p: { ...f, kind: 'given', principal: +f.loan_amount || 0, rate_pct: +f.rate_pct, tenure_months: +f.tenure_months,
      items: items.filter(x => +x.gross_wt > 0).map(x => ({ ...x, net_wt: r3((+x.gross_wt || 0) - (+x.less_wt || 0)), est_value: valOf(x), valuation: valOf(x) })) } });
    setBusy(false); if (error) return setErr(error.message);
    setLoanId(data); r.push('/girvi/' + data);
  }
  async function savePayment(e) {
    e.preventDefault(); setErr('');
    if (!loanId) return setErr(t('noLedgerFound'));
    if (!(+f.pay_amount > 0)) return;
    setBusy(true);
    const { error } = await supabase.from('loan_payments').insert({ loan_id: loanId, pay_date: today(), kind: f.pay_kind, amount: +f.pay_amount });
    setBusy(false); if (error) return setErr(error.message);
    const { data } = await supabase.from('loans').select('*,loan_payments(*)').eq('id', loanId).single();
    setLoan(data); setPays(data.loan_payments || []); setF(x => ({ ...x, pay_amount: '' })); setTab('details');
  }

  const col = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: '0 14px' };
  const ReadCard = (label, val, bg) => <div style={{ background: bg || '#dfe3fa', padding: '6px 10px', borderRadius: 4 }}><div style={{ fontSize: 11, opacity: .75 }}>{label}</div><b>{val}</b></div>;

  return (<GShell title={t('voucherEntry') + ': ' + (kind === 'received' ? t('loanReceived') : t('loanGiven'))} company={tn.tenant?.name}>
    <div style={{ display: 'flex', gap: 2, marginBottom: 10 }}>
      <button className={tab === 'voucher' ? 'gold' : 'ghost'} onClick={() => setTab('voucher')}>{t('loanGivenReceived')}</button>
      <button className={tab === 'details' ? 'gold' : 'ghost'} onClick={() => setTab('details')} disabled={!loan}>{t('loanDetails')}</button>
    </div>

    {tab === 'voucher' && <>
      <div style={{ background: kind === 'received' ? '#f3c9c4' : '#b9ecc4', textAlign: 'center', fontWeight: 700, padding: 8, borderRadius: 4, marginBottom: 10 }}>
        {kind === 'received' ? t('loanReceived') : t('loanGiven')}</div>
      <form onSubmit={kind === 'received' ? savePayment : saveGiven}>
        <div style={{ ...col, alignItems: 'end' }}>
          <div><label>{t('account')}</label><input list="custnames" value={f.customer_name} onChange={e => { setF({ ...f, customer_name: e.target.value }); lookup(e.target.value); }} /><datalist id="custnames">{names.map(n => <option key={n} value={n} />)}</datalist></div>
          <div><label>{t('mobile')}</label><input inputMode="numeric" maxLength={10} value={f.mobile} onChange={e => setF({ ...f, mobile: e.target.value })} disabled={kind === 'received'} /></div>
          <div><label>{t('city')}</label><input value={f.city} onChange={e => setF({ ...f, city: e.target.value })} disabled={kind === 'received'} /></div>
          <div><label>{t('date')}</label><input type="date" value={f.loan_date} onChange={e => setF({ ...f, loan_date: e.target.value })} disabled={kind === 'received'} /></div>
          {kind === 'given' && <><div><label>{t('isdDate')}</label><input type="date" value={f.isd_date} onChange={e => setF({ ...f, isd_date: e.target.value })} /></div>
          <div><label>{t('notifyDate')}</label><input type="date" value={f.notify_date} onChange={e => setF({ ...f, notify_date: e.target.value })} /></div></>}
        </div>
        <div style={{ ...col, marginTop: 10 }}>
          {ReadCard(t('curBal'), money(stats.bal), stats.bal > 0 ? '#f7c9c4' : '#dfe3fa')}
          {ReadCard(t('entryRemaining'), stats.remaining + ' ' + t('entries'))}
          {ReadCard(t('interestDue'), money(stats.due))}
          {ReadCard(t('valuation2'), money(stats.val))}
          {ReadCard(t('goldFineWt'), stats.gfine.toFixed(3) + ' g')}
        </div>

        {kind === 'given' && <>
          <h3 style={{ marginBottom: 4 }}>{t('pledged')}</h3>
          <div style={{ overflowX: 'auto' }}><table className="tt"><thead><tr><th>{t('metalType')}</th><th>{t('itemDesc')}</th><th>{t('qty')}</th><th>{t('grossWt')}</th><th>{t('lessWt')}</th><th>{t('itemWt')}</th><th>{t('purity')}</th><th>{t('metalRate')}</th><th className="num">{t('valuation2')}</th><th /></tr></thead>
            <tbody>{items.map((x, i) => { const iw = r3((+x.gross_wt || 0) - (+x.less_wt || 0)); return (<tr key={i}>
              <td><select value={x.metal} onChange={e => upd(i, 'metal', e.target.value)}><option value="gold">{t('gold')}</option><option value="silver">{t('silver')}</option></select></td>
              <td><input style={{ minWidth: 110 }} value={x.description} onChange={e => upd(i, 'description', e.target.value)} /></td>
              <td><input style={{ width: 55 }} inputMode="numeric" value={x.qty} onChange={e => upd(i, 'qty', e.target.value)} /></td>
              <td><input style={{ width: 75 }} inputMode="decimal" value={x.gross_wt} onChange={e => upd(i, 'gross_wt', e.target.value)} /></td>
              <td><input style={{ width: 65 }} inputMode="decimal" value={x.less_wt} onChange={e => upd(i, 'less_wt', e.target.value)} /></td>
              <td className="num">{iw}</td>
              <td><input style={{ width: 65 }} inputMode="decimal" value={x.purity} onChange={e => upd(i, 'purity', e.target.value)} /></td>
              <td><input style={{ width: 85 }} inputMode="decimal" value={x.rate} onChange={e => upd(i, 'rate', e.target.value)} /></td>
              <td className="num">{money(valOf(x))}</td>
              <td>{items.length > 1 && <button type="button" className="ghost" onClick={() => setItems(items.filter((_, j) => j !== i))}>×</button>}</td></tr>); })}</tbody></table></div>
          <button type="button" className="ghost" style={{ marginTop: 8, color: 'var(--pine)' }} onClick={() => setItems([...items, item('gold')])}>+ {t('addRow')}</button>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12, marginTop: 16 }}>
            <div className="card" style={{ padding: 10 }}><b>{t('girviValuation')}</b>
              <p className="muted" style={{ margin: '4px 0' }}>{t('grossWt')}: {gross} g · {t('lessWt')}: {less} g · {t('netWt')}: {net} g</p>
              <b style={{ fontSize: 20 }}>{money(valuation)}</b></div>
            <div><label>{t('interestType')}</label><select value={f.interest_type} onChange={e => setF({ ...f, interest_type: e.target.value })}><option value="compound">{t('compound')}</option><option value="simple">{t('simple')}</option></select></div>
            <div><label>{t('rateMonth')}</label><input inputMode="decimal" value={f.rate_pct} onChange={e => setF({ ...f, rate_pct: e.target.value })} /></div>
            <div><label>{t('tenure')}</label><input inputMode="numeric" value={f.tenure_months} onChange={e => setF({ ...f, tenure_months: e.target.value })} /></div>
            <div><label>{t('principal')}</label><input required inputMode="decimal" value={f.loan_amount} onChange={e => setF({ ...f, loan_amount: e.target.value })} placeholder={String(valuation)} /></div>
          </div>
          <p className="muted" style={{ marginTop: 8 }}>{t('margin')}: <b style={{ color: margin >= 0 ? '#1a7a3d' : '#b3392f' }}>{money(Math.abs(margin))} {margin >= 0 ? t('excess') : t('shortfall')}</b></p>
        </>}

        {kind === 'received' && <div className="card" style={{ maxWidth: 420 }}>
          <label>{t('kind')}</label><select value={f.pay_kind} onChange={e => setF({ ...f, pay_kind: e.target.value })}><option value="interest">{t('payInterest')}</option><option value="principal">{t('payPrincipal')}</option></select>
          <label>{t('amount')}</label><input required inputMode="decimal" value={f.pay_amount} onChange={e => setF({ ...f, pay_amount: e.target.value })} />
        </div>}
        {err && <div className="err">{err}</div>}
        <button className="full gold" style={{ marginTop: 14 }} disabled={busy}>{t('save')} (Ctrl+A)</button>
      </form>
    </>}

    {tab === 'details' && loan && c && <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 10 }}>
        {ReadCard(t('origPrincipal'), money(loan.principal), '#2b3a6a')}
        {ReadCard(t('interestTerms'), `${loan.rate_pct}% (${t(loan.interest_type)})`, '#2b3a6a')}
        {ReadCard(t('totalAccruedInt'), money(c.interest + c.paidI), '#2b3a6a')}
        {ReadCard(t('totalRepaid'), money(c.paidI + c.paidP), '#2b3a6a')}
        {ReadCard(t('currentOutstanding'), money(c.total), '#1f5fa8')}
      </div>
      <table className="tt" style={{ marginTop: 14 }}><thead><tr><th>{t('date')}</th><th>{t('particulars')}</th><th className="num">{t('debit')}</th><th className="num">{t('credit')}</th><th className="num">{t('balance')}</th></tr></thead>
        <tbody>
          <tr><td>{loan.loan_date}</td><td>{t('loanIssuedOf')}</td><td className="num">{money(loan.principal)}</td><td className="num" /><td className="num">{money(loan.principal)} Dr.</td></tr>
          {[...pays].sort((a, b) => a.pay_date.localeCompare(b.pay_date)).map((p, i) => <tr key={i}><td>{p.pay_date}</td><td>{p.kind === 'interest' ? t('payInterest') : t('payPrincipal')}</td><td className="num" /><td className="num">{money(p.amount)}</td><td /></tr>)}
        </tbody></table>
      <div className="loanbar">
        <button onClick={() => setTab('voucher')}>Ctrl+C : {t('closeLoanBtn')}</button>
        <button onClick={() => r.push('/girvi/' + loan.id + '/receipt')}>Alt+P : {t('print')}</button>
        {loan.mobile && <a href={`https://wa.me/91${loan.mobile}?text=${encodeURIComponent(t('reminderMsg').replace('{no}', loan.loan_no).replace('{amt}', money(c.total)))}`} target="_blank" rel="noreferrer"><button>Alt+W : {t('whatsapp')}</button></a>}
      </div>
    </>}
  </GShell>);
}
