'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { n2, r3, money, today, canPost } from '../../../lib/acc';
import { useT } from '../../../lib/i18n';
import Shell from '../shell';

export default function VoucherContra() {
  const { t } = useT();
  const r = useRouter();
  const rp = useRouter();
  const urlParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');

  const [b, setB] = useState(null);
  const [vno, setVno] = useState('Auto');
  const [date, setDate] = useState(today());
  const [fromAccountId, setFromAccountId] = useState('');
  const [fromAccountName, setFromAccountName] = useState('');
  const [fromCurBal, setFromCurBal] = useState(0);
  const [toAccountId, setToAccountId] = useState('');
  const [toAccountName, setToAccountName] = useState('');
  const [toCurBal, setToCurBal] = useState(0);
  const [amount, setAmount] = useState('');
  const [particular, setParticular] = useState('');
  const [details, setDetails] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [remBal, setRemBal] = useState(0);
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

      try {
        const { data: vData } = await supabase
          .from('vouchers')
          .select('vno')
          .eq('tenant_id', p.tenants.id)
          .eq('vtype', 'contra')
          .order('vno', { ascending: false })
          .limit(1);
        if (vData && vData.length > 0) {
          setVno(String((vData[0].vno || 0) + 1));
        }
      } catch {}

      const cash = l.data?.find(x => x.account_groups?.name === 'Cash-in-hand');
      if (cash) {
        setFromAccountId(cash.id);
        setFromAccountName(cash.name);
        const ob = caseBal(cash);
        setFromCurBal(ob);
        setRemBal(ob);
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

  const onFromAccountChange = (id) => {
    const ledger = b.ledgers.find(x => x.id === id);
    if (!ledger) return;
    setFromAccountId(id);
    setFromAccountName(ledger.name);
    const ob = caseBal(ledger);
    setFromCurBal(ob);
    setRemBal(ob);
    setAmount('');
  };

  const onToAccountChange = (id) => {
    const ledger = b.ledgers.find(x => x.id === id);
    if (!ledger) return;
    setToAccountId(id);
    setToAccountName(ledger.name);
    const ob = caseBal(ledger);
    setToCurBal(ob);
  };

  const updateRemBal = () => {
    if (!fromAccountId) return;
    const amt = +amount || 0;
    let newRem = fromCurBal - amt;
    setRemBal(n2(newRem));
  };

  const onAmountChange = (e) => {
    setAmount(e.target.value);
    updateRemBal();
  };

  const save = async () => {
    if (!fromAccountId) return setErr('Select From Account');
    if (!toAccountId) return setErr('Select To Account');
    if (fromAccountId === toAccountId) return setErr('From and To accounts must be different');
    if (!amount || +amount <= 0) return setErr('Enter amount');
    if (!canPost(b.role)) return setErr(t('onlyOwnerEdit'));

    setBusy(true);
    setErr('');
    setMsg('');

    const dr = +amount;
    const cr = +amount;

    const lines = [
      {
        ledger_id: fromAccountId,
        dr,
        cr: 0,
        metal: null,
        gross_wt: null,
        purity: null,
        fine_wt: null,
        rate: null,
      },
      {
        ledger_id: toAccountId,
        dr: 0,
        cr,
        metal: null,
        gross_wt: null,
        purity: null,
        fine_wt: null,
        rate: null,
      },
    ];

    try {
      const { error } = await supabase.rpc('save_voucher', {
        p: {
          vtype: 'contra',
          vdate: date,
          narration: particular || details || '',
          lines,
        },
      });
      if (error) throw error;
      setMsg('Contra saved #' + vno);
      setAmount('');
      setParticular('');
      setDetails('');
      const ob = caseBal(b.ledgers.find(x => x.id === fromAccountId));
      setFromCurBal(ob);
      setRemBal(ob);
    } catch (e) {
      setErr(e.message || 'Save failed');
    } finally {
      setBusy(false);
    }
  };

  const quit = () => rp.push('/books');

  useEffect(() => {
    const k = e => {
      if (e.key === 'Escape') { e.preventDefault(); quit(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); save(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const accList = orderedAccounts();

  return (
    <Shell title={t('accountingVoucher')} company={b?.tenant?.name}>
      <div className="frame">
        <div className="ftop">
          <div className="fbar">
            <button className="burger ghost" onClick={quit}>☰</button>
            <b className="fname">Accounting Voucher Creation</b>
            <span style={{ background: '#dc2626', color: '#fff', padding: '2px 10px', borderRadius: 4, fontWeight: 700, marginLeft: 10 }}>Contra</span>
            <button className="ghost" onClick={quit}>Esc Back</button>
            <button className="danger" onClick={quit}>×</button>
          </div>
        </div>
        <div className="fbody">
          <main className="fmain">
            <div style={{ padding: 12, maxWidth: 1100, margin: '0 auto' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr 120px 1fr', gap: 10, marginBottom: 10 }}>
                <div className="fr"><label>{t('voucherNo')}</label><span>:</span>
                  <input className="tf" value={vno} readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
                <div className="fr"><label>From Account</label><span>:</span>
                  <select className="tf big" value={fromAccountId} onChange={e => onFromAccountChange(e.target.value)} style={{ width: '100%' }} autoFocus>
                    <option value="">Select From Account</option>
                    {accList.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select></div>
                <div className="fr"><label>Date</label><span>:</span>
                  <input className="tf" type="date" value={date} onChange={e => setDate(e.target.value)} style={{ width: '100%' }} /></div>
                <div className="fr"><label>Cur Bal</label><span>:</span>
                  <input className="tf" value={money(fromCurBal)} readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '180px 1fr 120px 1fr', gap: 10, marginBottom: 10 }}>
                <div className="fr"><label>To Account</label><span>:</span>
                  <select className="tf big" value={toAccountId} onChange={e => onToAccountChange(e.target.value)} style={{ width: '100%' }}>
                    <option value="">Select To Account</option>
                    {accList.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select></div>
                <div className="fr"><label>Cur Bal</label><span>:</span>
                  <input className="tf" value={money(toCurBal)} readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
              </div>

              <div style={{ background: '#e2e8f0', padding: 6, marginBottom: 8, fontWeight: 600, border: '1px solid #cbd5e1' }}>
                {t('particulars')}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 10, marginBottom: 10 }}>
                <div className="fr"><label>Particular</label><span>:</span>
                  <input className="tf" value={particular} onChange={e => setParticular(e.target.value)} style={{ width: '100%' }} /></div>
              </div>

              <div style={{ display: 'flex', gap: 10, alignItems: 'end', marginBottom: 10 }}>
                <div className="fr" style={{ flex: 1 }}><label>Amount</label><span>:</span>
                  <input className="tf big" value={amount} onChange={onAmountChange} style={{ width: '100%', fontSize: 16 }} /></div>
              </div>

              <div style={{ background: '#e2e8f0', padding: 6, marginBottom: 8, fontWeight: 600, border: '1px solid #cbd5e1' }}>
                Details
              </div>
              <textarea className="tf" value={details} onChange={e => setDetails(e.target.value)} rows={3} style={{ width: '100%' }} placeholder="Enter narration/details..."></textarea>

              {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
              {msg && <div className="ok" style={{ marginTop: 8 }}>{msg}</div>}

              <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button className="gold" onClick={save} disabled={busy || !fromAccountId || !toAccountId || !amount}>{t('save')} (Ctrl+A)</button>
                <button className="ghost" onClick={quit}>{t('quit')}</button>
              </div>

              <div style={{ marginTop: 10, padding: 10, background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 4 }}>
                <div style={{ fontSize: 13, color: '#64748b' }}>
                  Remaining Balance: <b style={{ color: remBal < 0 ? '#dc2626' : remBal > 0 ? '#16a34a' : '#64748b' }}>{money(remBal)}</b>
                </div>
              </div>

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