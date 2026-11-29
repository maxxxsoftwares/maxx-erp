'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { n2, r3, money, today, canPost } from '../../../lib/acc';
import { useT } from '../../../lib/i18n';
import Shell from '../shell';

export default function VoucherSales() {
  const { t } = useT();
  const r = useRouter();
  const rp = useRouter();
  const urlParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const urlType = urlParams.get('type') || 'payment';

  const [b, setB] = useState(null);
  const [vno, setVno] = useState('Auto');
  const [date, setDate] = useState(today());
  const [partyId, setPartyId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyMobile, setPartyMobile] = useState('');
  const [curBal, setCurBal] = useState(0);
  const [metal, setMetal] = useState('gold');
  const [grossWt, setGrossWt] = useState('');
  const [purity, setPurity] = useState('');
  const [rate, setRate] = useState('');
  const [amount, setAmount] = useState('');
  const [gstRate, setGstRate] = useState('3');
  const [gstAmount, setGstAmount] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [particular, setParticular] = useState('');
  const [details, setDetails] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [vouchers, setVouchers] = useState([]);
  const refs = useRef({});

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return rp.replace('/');
      const { data: p } = await supabase.from('profiles').select('name,role,tenants(id,name,gold_trade,silver_trade)').eq('id', user.id).single();
      if (!p?.tenants) return rp.replace('/');
      const [l] = await Promise.all([
        supabase.from('ledgers').select('id,name,metal,opening,opening_type,group_id,account_groups(name),mobile').order('name'),
      ]);
      setB({ tenant: p.tenants, ledgers: l.data || [], role: p.role || '', name: p.name || '' });

      try {
        const { data: vData } = await supabase
          .from('vouchers')
          .select('vno')
          .eq('tenant_id', p.tenants.id)
          .eq('vtype', 'sales')
          .order('vno', { ascending: false })
          .limit(1);
        if (vData && vData.length > 0) {
          setVno(String((vData[0].vno || 0) + 1));
        }
      } catch {}

      const cash = l.data?.find(x => x.account_groups?.name === 'Cash-in-hand');
      if (cash) {
        setPartyId(cash.id);
        setPartyName(cash.name);
        setPartyMobile(cash.mobile || '');
        const ob = caseBal(cash);
        setCurBal(ob);
      }
    })();
  }, []);

  const caseBal = (ledger) => {
    const ob = +ledger.opening || 0;
    const sign = ledger.opening_type === 'Cr' ? -1 : 1;
    return n2(ob * sign);
  };

  const parties = () => {
    if (!b) return [];
    return b.ledgers.filter(x => x.account_groups?.name === 'Sundry Debtors' || x.account_groups?.name === 'Cash-in-hand');
  };

  const calculateAmounts = () => {
    const wt = +grossWt || 0;
    const pur = +purity || 0;
    const rat = +rate || 0;
    const gst = +gstRate || 0;

    // fine weight = wt * purity / 100
    const fineWt = n2(wt * pur / 100);
    // amount for gold: fine_wt * rate / 10 (rate per 10g), for silver: fine_wt * rate / 1000 (rate per kg)
    const metalAmount = metal === 'gold' ? n2(fineWt * rat / 10) : n2(fineWt * rat / 1000);
    const gstAmt = n2(metalAmount * gst / 100);
    const total = n2(metalAmount + gstAmt);

    setAmount(metalAmount);
    setGstAmount(gstAmt);
    setTotalAmount(total);
  };

  const onPartyChange = (id) => {
    const ledger = b.ledgers.find(x => x.id === id);
    if (!ledger) return;
    setPartyId(id);
    setPartyName(ledger.name);
    setPartyMobile(ledger.mobile || '');
    const ob = caseBal(ledger);
    setCurBal(ob);
  };

  const onMetalChange = (e) => {
    setMetal(e.target.value);
    calculateAmounts();
  };

  const onGrossWtChange = (e) => {
    setGrossWt(e.target.value);
    calculateAmounts();
  };

  const onPurityChange = (e) => {
    setPurity(e.target.value);
    calculateAmounts();
  };

  const onRateChange = (e) => {
    setRate(e.target.value);
    calculateAmounts();
  };

  const onGstRateChange = (e) => {
    setGstRate(e.target.value);
    calculateAmounts();
  };

  const save = async () => {
    if (!partyId) return setErr('Select Customer');
    if (!grossWt || +grossWt <= 0) return setErr('Enter Gross Weight');
    if (!purity || +purity <= 0) return setErr('Enter Purity');
    if (!rate || +rate <= 0) return setErr('Enter Rate');
    if (!canPost(b.role)) return setErr(t('onlyOwnerEdit'));

    setBusy(true);
    setErr('');
    setMsg('');

    const metalType = metal;
    const fineWt = n2((+grossWt) * (+purity) / 100);
    const amt = metalType === 'gold' ? n2(fineWt * (+rate) / 10) : n2(fineWt * (+rate) / 1000);
    const gstAmt = n2(amt * (+gstRate) / 100);
    const total = n2(amt + gstAmt);

    const lines = [
      {
        ledger_id: partyId,
        dr: total,
        cr: 0,
        metal: null,
        gross_wt: null,
        purity: null,
        fine_wt: null,
        rate: null,
      },
      {
        ledger_id: b.ledgers.find(x => x.account_groups?.name === 'Sales Accounts')?.id || '',
        dr: 0,
        cr: amt,
        metal: null,
        gross_wt: null,
        purity: null,
        fine_wt: null,
        rate: null,
      },
      {
        ledger_id: b.ledgers.find(x => x.name === 'Output CGST')?.id || '',
        dr: 0,
        cr: n2(gstAmt / 2),
        metal: null,
        gross_wt: null,
        purity: null,
        fine_wt: null,
        rate: null,
      },
      {
        ledger_id: b.ledgers.find(x => x.name === 'Output SGST')?.id || '',
        dr: 0,
        cr: n2(gstAmt / 2),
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
          vtype: 'sales',
          vdate: date,
          narration: particular || details || '',
          lines,
        },
      });
      if (error) throw error;
      setMsg('Sales saved #' + vno);
      setGrossWt('');
      setPurity('');
      setRate('');
      setAmount('');
      setGstAmount('');
      setTotalAmount('');
      setParticular('');
      setDetails('');
      const ob = caseBal(b.ledgers.find(x => x.id === partyId));
      setCurBal(ob);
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

  const accList = parties();

  return (
    <Shell title={t('accountingVoucher')} company={b?.tenant?.name}>
      <div className="frame">
        <div className="ftop">
          <div className="fbar">
            <button className="burger ghost" onClick={quit}>☰</button>
            <b className="fname">Accounting Voucher Creation</b>
            <span style={{ background: '#2563eb', color: '#fff', padding: '2px 10px', borderRadius: 4, fontWeight: 700, marginLeft: 10 }}>Sales</span>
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
                <div className="fr"><label>Customer</label><span>:</span>
                  <select className="tf big" value={partyId} onChange={e => onPartyChange(e.target.value)} style={{ width: '100%' }} autoFocus>
                    <option value="">Select Customer</option>
                    {accList.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select></div>
                <div className="fr"><label>Date</label><span>:</span>
                  <input className="tf" type="date" value={date} onChange={e => setDate(e.target.value)} style={{ width: '100%' }} /></div>
                <div className="fr"><label>Cur Bal</label><span>:</span>
                  <input className="tf" value={money(curBal)} readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 10, marginBottom: 10 }}>
                <div className="fr"><label>Metal</label><span>:</span>
                  <select className="tf" value={metal} onChange={onMetalChange} style={{ width: '100%' }}>
                    <option value="gold">Gold</option>
                    <option value="silver">Silver</option>
                  </select></div>
                <div className="fr"><label>Gross Wt (g)</label><span>:</span>
                  <input className="tf" type="number" step="0.001" value={grossWt} onChange={onGrossWtChange} style={{ width: '100%' }} /></div>
                <div className="fr"><label>Purity %</label><span>:</span>
                  <input className="tf" type="number" step="0.01" value={purity} onChange={onPurityChange} style={{ width: '100%' }} /></div>
                <div className="fr"><label>Rate</label><span>:</span>
                  <input className="tf" type="number" step="0.01" value={rate} onChange={onRateChange} style={{ width: '100%' }} /></div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 10, marginBottom: 10 }}>
                <div className="fr"><label>Amount</label><span>:</span>
                  <input className="tf" value={money(amount)} readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
                <div className="fr"><label>GST %</label><span>:</span>
                  <select className="tf" value={gstRate} onChange={onGstRateChange} style={{ width: '100%' }}>
                    <option value="0">0</option>
                    <option value="3">3</option>
                    <option value="5">5</option>
                    <option value="12">12</option>
                    <option value="18">18</option>
                    <option value="28">28</option>
                  </select></div>
                <div className="fr"><label>GST Amount</label><span>:</span>
                  <input className="tf" value={money(gstAmount)} readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
                <div className="fr"><label>Total</label><span>:</span>
                  <input className="tf" value={money(totalAmount)} readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
              </div>

              <div style={{ background: '#e2e8f0', padding: 6, marginBottom: 8, fontWeight: 600, border: '1px solid #cbd5e1' }}>
                {t('particulars')}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 10, marginBottom: 10 }}>
                <div className="fr"><label>Mobile</label><span>:</span>
                  <input className="tf" value={partyMobile} readOnly style={{ width: '100%', background: '#f1f5f9' }} /></div>
                <div className="fr"><label>Particular</label><span>:</span>
                  <input className="tf" value={particular} onChange={e => setParticular(e.target.value)} style={{ width: '100%' }} /></div>
              </div>

              <div style={{ background: '#e2e8f0', padding: 6, marginBottom: 8, fontWeight: 600, border: '1px solid #cbd5e1' }}>
                Details
              </div>
              <textarea className="tf" value={details} onChange={e => setDetails(e.target.value)} rows={3} style={{ width: '100%' }} placeholder="Enter narration/details..."></textarea>

              {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
              {msg && <div className="ok" style={{ marginTop: 8 }}>{msg}</div>}

              <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button className="gold" onClick={save} disabled={busy || !partyId || !grossWt || !purity || !rate}>{t('save')} (Ctrl+A)</button>
                <button className="ghost" onClick={quit}>{t('quit')}</button>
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