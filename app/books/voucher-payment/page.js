'use client';
import { useEffect, useRef, useState } from 'react';

export const dynamic = 'force-dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { n2, r3, money, today, canPost } from '../../../lib/acc';
import { useT } from '../../../lib/i18n';
import Shell from '../shell';

export default function VoucherPayment() {
  const { t } = useT();
  const r = useRouter();
  const searchParams = useSearchParams();
  const rp = useRouter();
  const urlType = searchParams.get('type') || 'payment';

  const [b, setB] = useState(null);
  const [vno, setVno] = useState('Auto');
  const [date, setDate] = useState(today());
  const [accountId, setAccountId] = useState('');
  const [accountName, setAccountName] = useState('');
  const [curBal, setCurBal] = useState(0);
  const [purity, setPurity] = useState('');
  const [badla, setBadla] = useState('0');
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState('');
  const [fineLabel, setFineLabel] = useState('');
  const [particular, setParticular] = useState('');
  const [details, setDetails] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [type, setType] = useState(urlType === 'receipt' ? 'receipt' : 'payment');
  const [remBal, setRemBal] = useState(0);
  const [againstVch, setAgainstVch] = useState('');
  const [vouchers, setVouchers] = useState([]);
  const refs = useRef({});

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return rp.replace('/');
      const { data: p } = await supabase.from('profiles').select('name,role,tenants(id,name,gold_trade,silver_trade)').eq('id', user.id).single();
      if (!p?.tenants) return rp.replace('/');
      const [l] = await Promise.all([
        supabase.from('ledgers').select('id,name,metal,opening,opening_type,group_id,account_groups(name)').order('name'),
      ]);
      setB({ tenant: p.tenants, ledgers: l.data || [], role: p.role || '', name: p.name || '' });

      // Load next voucher number
      try {
        const { data: vData } = await supabase
          .from('vouchers')
          .select('vno')
          .eq('tenant_id', p.tenants.id)
          .eq('vtype', type)
          .order('vno', { ascending: false })
          .limit(1);
        if (vData && vData.length > 0) {
          setVno(String((vData[0].vno || 0) + 1));
        }
      } catch {}

      const cash = l.data?.find(x => x.account_groups?.name === 'Cash-in-hand');
      if (cash) {
        setAccountId(cash.id);
        setAccountName(cash.name);
        const ob = caseBal(cash);
        setCurBal(ob);
        setRemBal(ob);
        setUnit('1');
        setPurity('');
        setBadla('0');
        setFineLabel('');
      }
    })();
  }, []);

  const caseBal = (ledger) => {
    const ob = +ledger.opening || 0;
    const sign = ledger.opening_type === 'Cr' ? -1 : 1;
    return n2(ob * sign);
  };

  const orderedAccounts = () => {
    if (!b) return [];
    const L = b.ledgers;
    const cash = L.filter(x => x.account_groups?.name === 'Cash-in-hand');
    const gold = b.tenant.gold_trade ? L.filter(x => x.metal === 'gold') : [];
    const silver = b.tenant.silver_trade ? L.filter(x => x.metal === 'silver') : [];
    const banks = L.filter(x => x.account_groups?.name === 'Bank Accounts');
    const others = L.filter(x =>
      x.account_groups?.name !== 'Cash-in-hand' &&
      x.account_groups?.name !== 'Bank Accounts' &&
      x.metal !== 'gold' && x.metal !== 'silver'
    );
    return [...cash, ...gold, ...silver, ...banks, ...others];
  };

  const isMetal = () => accountId ? (b.ledgers.find(x => x.id === accountId)?.metal === 'gold' || b.ledgers.find(x => x.id === accountId)?.metal === 'silver') : false;
  const metalType = () => accountId ? b.ledgers.find(x => x.id === accountId)?.metal : null;

  const onAccountChange = (id) => {
    const ledger = b.ledgers.find(x => x.id === id);
    if (!ledger) return;
    setAccountId(id);
    setAccountName(ledger.name);
    const ob = caseBal(ledger);
    setCurBal(ob);
    setRemBal(ob);

    if (ledger.metal === 'gold') {
      setPurity('99.5');
      setBadla('0');
      setUnit('10g');
      setFineLabel('');
    } else if (ledger.metal === 'silver') {
      setPurity('100');
      setBadla('0');
      setUnit('1kg');
      setFineLabel('');
    } else {
      setPurity('');
      setBadla('');
      setUnit('1');
      setFineLabel('');
    }
    setAmount('');
    setAgainstVch('');
    setVouchers([]);
  };

  const calculateFine = () => {
    if (!accountId) return;
    const ledger = b.ledgers.find(x => x.id === accountId);
    const amt = +amount || 0;
    const pur = +purity || 0;
    const bad = +badla || 0;
    let unitmul = 1;
    if (ledger.metal === 'gold') unitmul = 0.1;
    else if (ledger.metal === 'silver') unitmul = 0.001;

    const fine = n2(amt * pur / 100 + amt * bad * unitmul);
    setFineLabel(fine);

    const d = new Date(date).toLocaleDateString('en-GB').replace(/\//g, '-');
    if (ledger.metal === 'gold' || ledger.metal === 'silver') {
      setDetails(`Dated ${d} ${accountName} ${type === 'payment' ? 'Paid' : 'Received'} Wt ${amt} ${unit} of Purity ${pur} Fine = ${fine} ${unit}`);
    } else {
      setDetails(type === 'receipt'
        ? `Dated ${d} Received Amt ₹ ${amt}`
        : `Dated ${d} Paid Amt ₹ ${amt}`);
    }
  };

  const updateRemBal = () => {
    if (!accountId) return;
    const amt = +amount || 0;
    const fine = +fineLabel || 0;
    const isPayment = type === 'payment';
    let newRem = isPayment ? curBal + fine : curBal - fine;
    setRemBal(n2(newRem));
  };

  const onPurityChange = (e) => {
    setPurity(e.target.value);
    calculateFine();
    updateRemBal();
  };

  const onBadlaChange = (e) => {
    setBadla(e.target.value);
    calculateFine();
    updateRemBal();
  };

  const onAmountChange = (e) => {
    setAmount(e.target.value);
    calculateFine();
    updateRemBal();
  };

  const loadVouchers = async () => {
    if (!accountId) return;
    try {
      const { data } = await supabase.from('vouchers').select('vno,vdate,narration,status').eq('tenant_id', b.tenant.id).eq('vtype', type).order('vno', { ascending: false }).limit(20);
      setVouchers(data || []);
    } catch {}
  };

  const onAgainstVchChange = (e) => {
    setAgainstVch(e.target.value);
    const v = vouchers.find(x => String(x.vno) === e.target.value);
    if (v) setParticular(v.narration || '');
  };

  const save = async () => {
    if (!accountId) return setErr('Select account');
    if (!amount || +amount <= 0) return setErr('Enter amount');
    if (!canPost(b.role)) return setErr(t('onlyOwnerEdit'));

    setBusy(true);
    setErr('');
    setMsg('');

    const dr = type === 'payment' ? +amount : 0;
    const cr = type === 'payment' ? 0 : +amount;

    const metal = metalType();
    const lines = [{
      ledger_id: accountId,
      dr,
      cr,
      metal: metal || null,
      gross_wt: metal ? (+amount || 0) : null,
      purity: metal ? (+purity || 0) : null,
      fine_wt: metal ? (+fineLabel || 0) : null,
      rate: null,
    }];

    try {
      const { error } = await supabase.rpc('save_voucher', {
        p: {
          vtype: type,
          vdate: date,
          narration: particular || details || '',
          lines,
        },
      });
      if (error) throw error;
      setMsg(type.charAt(0).toUpperCase() + type.slice(1) + ' saved #' + vno);
      setAmount('');
      setPurity('');
      setBadla('');
      setUnit('');
      setFineLabel('');
      setParticular('');
      setDetails('');
      setAgainstVch('');
      const ob = caseBal(b.ledgers.find(x => x.id === accountId));
      setCurBal(ob);
      setRemBal(ob);
      await loadVouchers();
    } catch (e) {
      setErr(e.message || 'Save failed');
    } finally {
      setBusy(false);
    }
  };

  const delVoucher = async () => {
    if (!window.confirm('Delete this voucher entry?')) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/vouchers/delete', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') },
        body: JSON.stringify({ vtype: type, vno: parseInt(vno) || 0 }),
      });
      if (!res.ok) throw new Error((await res.json()).error || 'Delete failed');
      setMsg('Voucher deleted');
      setAmount('');
      setPurity('');
      setBadla('');
      setUnit('');
      setFineLabel('');
      setParticular('');
      setDetails('');
      setAgainstVch('');
      await loadVouchers();
    } catch (e) {
      setErr(e.message || 'Delete failed');
    } finally {
      setBusy(false);
    }
  };

  const printVoucher = () => {
    window.print();
  };

  const emailVoucher = () => {
    alert('Email feature requires email configuration in Settings');
  };

  const whatsappVoucher = () => {
    alert('WhatsApp feature requires WhatsApp API configuration in Settings');
  };

  const prevEntry = () => {
    alert('Previous entry navigation');
  };

  const nextEntry = () => {
    alert('Next entry navigation');
  };

  const quit = () => rp.push('/books');

  useEffect(() => {
    if (accountId) loadVouchers();
  }, [accountId, type]);

  useEffect(() => {
    const k = e => {
      if (e.key === 'Escape') { e.preventDefault(); quit(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); save(); }
      else if (e.key === 'PageUp') { e.preventDefault(); prevEntry(); }
      else if (e.key === 'PageDown') { e.preventDefault(); nextEntry(); }
      else if (e.altKey && e.key.toLowerCase() === 'd') { e.preventDefault(); delVoucher(); }
      else if (e.altKey && e.key.toLowerCase() === 'p') { e.preventDefault(); printVoucher(); }
      else if (e.altKey && e.key.toLowerCase() === 'e') { e.preventDefault(); emailVoucher(); }
      else if (e.altKey && e.key.toLowerCase() === 'w') { e.preventDefault(); whatsappVoucher(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const accList = orderedAccounts();
  const showMetalFields = isMetal();

  const typeLabel = type.charAt(0).toUpperCase() + type.slice(1);
  const typeColor = type === 'payment' ? '#16a34a' : '#2563eb';

  return (
    <Shell title={t('accountingVoucher')} company={b?.tenant?.name}>
      <div className="frame">
        <div className="ftop">
          <div className="fbar">
            <button className="burger ghost" onClick={quit}>☰</button>
            <b className="fname">Accounting Voucher Creation</b>
            <span style={{ background: typeColor, color: '#fff', padding: '2px 10px', borderRadius: 4, fontWeight: 700, marginLeft: 10 }}>{typeLabel}</span>
            <button className="ghost" onClick={quit}>Esc Back</button>
            <button className="danger" onClick={quit}>×</button>
          </div>
        </div>
        <div className="fbody">
          <main className="fmain">
            <div style={{ padding: 12, maxWidth: 1100, margin: '0 auto' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr 1fr 1fr', gap: 10, marginBottom: 10 }}>
                <div className="fr"><label>{t('voucherNo')}</label><span>:</span>
                  <input className="tf" value={vno} readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
                <div className="fr"><label>{t('account')}</label><span>:</span>
                  <select className="tf big" value={accountId} onChange={e => onAccountChange(e.target.value)} style={{ width: '100%' }} autoFocus>
                    <option value="">Select Account</option>
                    {accList.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select></div>
                <div className="fr"><label>{t('purity')}</label><span>:</span>
                  <input className="tf" value={purity} onChange={onPurityChange} style={{ width: '100%' }} disabled={!showMetalFields} /></div>
                <div className="fr"><label>Badla</label><span>:</span>
                  <input className="tf" value={badla} onChange={onBadlaChange} style={{ width: '100%' }} disabled={!showMetalFields} /></div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 10, marginBottom: 10 }}>
                <div className="fr"><label>Cur Bal</label><span>:</span>
                  <input className="tf" value={money(curBal)} readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
                <div className="fr"><label>Date</label><span>:</span>
                  <input className="tf" type="date" value={date} onChange={e => setDate(e.target.value)} style={{ width: '100%' }} /></div>
              </div>

              <div style={{ background: '#e2e8f0', padding: 6, marginBottom: 8, fontWeight: 600, border: '1px solid #cbd5e1' }}>
                {t('particulars')}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 10, marginBottom: 10 }}>
                <div className="fr"><label>Cur Bal</label><span>:</span>
                  <input className="tf" value={money(curBal)} readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
                <div className="fr"><label>mobilelbl</label><span>:</span>
                  <input className="tf" value={particular} onChange={e => setParticular(e.target.value)} style={{ width: '100%' }} /></div>
              </div>

              {againstVch && (
                <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
                  <div className="fr" style={{ flex: 1 }}><label>Against Voucher</label><span>:</span>
                    <select className="tf" value={againstVch} onChange={onAgainstVchChange} style={{ width: '100%' }}>
                      <option value="">Select Voucher</option>
                      {vouchers.map(v => <option key={v.vno} value={String(v.vno)}>Vch #{v.vno} - {v.narration || ''}</option>)}
                    </select></div>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr 1fr 1fr', gap: 10, marginBottom: 10 }}>
                <div className="fr"><label>Cur Bal</label><span>:</span>
                  <input className="tf num" value="0.0" readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
                <div className="fr"><label></label><span>:</span>
                  <input className="tf num" value="0.0" readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
                <div className="fr"><label></label><span>:</span>
                  <input className="tf num" value="0.0" readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
                <div className="fr"><label>unit</label><span>:</span>
                  <input className="tf" value={unit} readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
              </div>

              <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
                <div className="fr" style={{ flex: 1 }}><label>finelabel</label><span>:</span>
                  <input className="tf" value={fineLabel} readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
              </div>

              <div style={{ display: 'flex', gap: 10, alignItems: 'end', marginBottom: 10 }}>
                <div className="fr" style={{ flex: 1 }}><label>Amount</label><span>:</span>
                  <input className="tf big" value={amount} onChange={onAmountChange} style={{ width: '100%', fontSize: 16 }} /></div>
              </div>

              <div style={{ background: '#e2e8f0', padding: 6, marginBottom: 8, fontWeight: 600, border: '1px solid #cbd5e1' }}>
                Last Entries
              </div>
              <div style={{ height: 100, border: '1px solid #cbd5e1', background: '#fff', marginBottom: 10, overflow: 'auto' }}>
                <div style={{ padding: 8, color: '#64748b', fontSize: 13, textAlign: 'center' }}>No last entries</div>
              </div>

              <div style={{ background: '#e2e8f0', padding: 6, marginBottom: 8, fontWeight: 600, border: '1px solid #cbd5e1' }}>
                Details
              </div>
              <textarea className="tf" value={details} onChange={e => setDetails(e.target.value)} rows={3} style={{ width: '100%' }} placeholder="Enter narration/details..."></textarea>

              {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
              {msg && <div className="ok" style={{ marginTop: 8 }}>{msg}</div>}

              <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button className="gold" onClick={save} disabled={busy || !accountId || !amount}>{t('save')} (Ctrl+A)</button>
                <button className="ghost" onClick={delVoucher} disabled={busy}>Delete</button>
                <button className="ghost" onClick={printVoucher} disabled={busy}>Print</button>
                <button className="ghost" onClick={quit}>{t('quit')}</button>
              </div>

              {showMetalFields && (
                <div style={{ marginTop: 10, padding: 10, background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 4 }}>
                  <div style={{ fontSize: 13, color: '#64748b' }}>
                    Remaining Balance: <b style={{ color: remBal < 0 ? '#dc2626' : remBal > 0 ? '#16a34a' : '#64748b' }}>{money(remBal)} {unit}</b>
                  </div>
                </div>
              )}

              <div style={{ marginTop: 20, padding: 10, background: '#e2e8f0', borderTop: '1px solid #cbd5e1', display: 'flex', justifyContent: 'space-between', fontSize: 12, flexWrap: 'wrap' }}>
                <span>🗑 Alt+D : Delete</span>
                <span>🖨 Alt+P : Print</span>
                <span>📧 Alt+E : Email</span>
                <span>💬 Alt+W : WhatsApp</span>
                <span>⏮ PageUp : Prev Entry</span>
                <span>⏭ PageDown : Next Entry</span>
              </div>
            </div>
          </main>
        </div>
      </div>
    </Shell>
  );
}