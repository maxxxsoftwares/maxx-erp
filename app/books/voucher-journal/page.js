'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { n2, r3, money, today, canPost } from '../../../lib/acc';
import { useT } from '../../../lib/i18n';
import Shell from '../shell';

export default function VoucherJournal() {
  const { t } = useT();
  const r = useRouter();
  const rp = useRouter();
  const urlParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const urlType = urlParams.get('type') || 'payment';

  const [b, setB] = useState(null);
  const [vno, setVno] = useState('Auto');
  const [date, setDate] = useState(today());
  const [rows, setRows] = useState([
    { drLedger: '', crLedger: '', amount: '', particular: '' },
    { drLedger: '', crLedger: '', amount: '', particular: '' },
  ]);
  const [particular, setParticular] = useState('');
  const [details, setDetails] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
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
          .eq('vtype', 'journal')
          .order('vno', { ascending: false })
          .limit(1);
        if (vData && vData.length > 0) {
          setVno(String((vData[0].vno || 0) + 1));
        }
      } catch {}
    })();
  }, []);

  const caseBal = (ledger) => {
    const ob = +ledger.opening || 0;
    const sign = ledger.opening_type === 'Cr' ? -1 : 1;
    return n2(ob * sign);
  };

  const allLedgers = () => {
    if (!b) return [];
    return b.ledgers;
  };

  const onDrLedgerChange = (i, id) => {
    setRows(rows.map((row, idx) => idx === i ? { ...row, drLedger: id } : row));
  };

  const onCrLedgerChange = (i, id) => {
    setRows(rows.map((row, idx) => idx === i ? { ...row, crLedger: id } : row));
  };

  const onAmountChange = (i, e) => {
    setRows(rows.map((row, idx) => idx === i ? { ...row, amount: e.target.value } : row));
  };

  const onParticularChange = (i, e) => {
    setRows(rows.map((row, idx) => idx === i ? { ...row, particular: e.target.value } : row));
  };

  const addRow = () => {
    setRows([...rows, { drLedger: '', crLedger: '', amount: '', particular: '' }]);
  };

  const removeRow = (i) => {
    if (rows.length <= 2) return;
    setRows(rows.filter((_, idx) => idx !== i));
  };

  const save = async () => {
    if (!canPost(b.role)) return setErr(t('onlyOwnerEdit'));

    const lines = [];
    let totalDr = 0;
    let totalCr = 0;

    for (const row of rows) {
      if (!row.drLedger || !row.crLedger || !row.amount || +row.amount <= 0) continue;
      totalDr += +row.amount;
      totalCr += +row.amount;
      lines.push({
        ledger_id: row.drLedger,
        dr: +row.amount,
        cr: 0,
        metal: null,
        gross_wt: null,
        purity: null,
        fine_wt: null,
        rate: null,
      });
      lines.push({
        ledger_id: row.crLedger,
        dr: 0,
        cr: +row.amount,
        metal: null,
        gross_wt: null,
        purity: null,
        fine_wt: null,
        rate: null,
      });
    }

    if (lines.length === 0) return setErr('Add at least one entry');
    if (totalDr !== totalCr) return setErr('Debit and Credit must be equal');

    setBusy(true);
    setErr('');
    setMsg('');

    try {
      const { error } = await supabase.rpc('save_voucher', {
        p: {
          vtype: 'journal',
          vdate: date,
          narration: particular || details || '',
          lines,
        },
      });
      if (error) throw error;
      setMsg('Journal saved #' + vno);
      setRows([
        { drLedger: '', crLedger: '', amount: '', particular: '' },
        { drLedger: '', crLedger: '', amount: '', particular: '' },
      ]);
      setParticular('');
      setDetails('');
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

  const accList = allLedgers();

  const totalDr = rows.reduce((s, row) => s + (+row.amount || 0), 0);
  const totalCr = rows.reduce((s, row) => s + (+row.amount || 0), 0);
  const balanced = totalDr === totalCr && totalDr > 0;

  return (
    <Shell title={t('accountingVoucher')} company={b?.tenant?.name}>
      <div className="frame">
        <div className="ftop">
          <div className="fbar">
            <button className="burger ghost" onClick={quit}>☰</button>
            <b className="fname">Accounting Voucher Creation</b>
            <span style={{ background: '#dc2626', color: '#fff', padding: '2px 10px', borderRadius: 4, fontWeight: 700, marginLeft: 10 }}>Journal</span>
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
                <div className="fr"><label>Dr Account</label><span>:</span>
                  <select className="tf big" value={rows[0]?.drLedger || ''} onChange={e => onDrLedgerChange(0, e.target.value)} style={{ width: '100%' }} autoFocus>
                    <option value="">Select Dr Account</option>
                    {accList.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select></div>
                <div className="fr"><label>Cr Account</label><span>:</span>
                  <select className="tf big" value={rows[0]?.crLedger || ''} onChange={e => onCrLedgerChange(0, e.target.value)} style={{ width: '100%' }}>
                    <option value="">Select Cr Account</option>
                    {accList.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select></div>
                <div className="fr"><label>Date</label><span>:</span>
                  <input className="tf" type="date" value={date} onChange={e => setDate(e.target.value)} style={{ width: '100%' }} /></div>
              </div>

              <div style={{ background: '#e2e8f0', padding: 6, marginBottom: 8, fontWeight: 600, border: '1px solid #cbd5e1' }}>
                Voucher Entries
              </div>
              <div style={{ marginBottom: 10 }}>
                {rows.map((row, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 120px 1fr auto', gap: 10, marginBottom: 6, alignItems: 'end' }}>
                    <div className="fr"><label>Dr</label><span>:</span>
                      <select className="tf" value={row.drLedger} onChange={e => onDrLedgerChange(i, e.target.value)} style={{ width: '100%' }}>
                        <option value="">Dr Account</option>
                        {accList.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                      </select></div>
                    <div className="fr"><label>Cr</label><span>:</span>
                      <select className="tf" value={row.crLedger} onChange={e => onCrLedgerChange(i, e.target.value)} style={{ width: '100%' }}>
                        <option value="">Cr Account</option>
                        {accList.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                      </select></div>
                    <div className="fr"><label>Amount</label><span>:</span>
                      <input className="tf" type="number" step="0.01" value={row.amount} onChange={e => onAmountChange(i, e.target.value)} style={{ width: '100%' }} /></div>
                    <div className="fr"><label>Particular</label><span>:</span>
                      <input className="tf" value={row.particular} onChange={e => onParticularChange(i, e.target.value)} style={{ width: '100%' }} /></div>
                    <button className="ghost" onClick={() => removeRow(i)}>×</button>
                  </div>
                ))}
                <button className="ghost" onClick={addRow} style={{ marginTop: 4 }}>+ Add Row</button>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10, fontWeight: 600 }}>
                Total Dr: {money(totalDr)} &nbsp;&nbsp;|&nbsp;&nbsp; Total Cr: {money(totalCr)}
              </div>

              <div style={{ background: '#e2e8f0', padding: 6, marginBottom: 8, fontWeight: 600, border: '1px solid #cbd5e1' }}>
                Particular
              </div>
              <input className="tf" value={particular} onChange={e => setParticular(e.target.value)} style={{ width: '100%' }} placeholder="Enter particulars..." />

              <div style={{ background: '#e2e8f0', padding: 6, marginBottom: 8, fontWeight: 600, border: '1px solid #cbd5e1' }}>
                Details
              </div>
              <textarea className="tf" value={details} onChange={e => setDetails(e.target.value)} rows={3} style={{ width: '100%' }} placeholder="Enter narration/details..."></textarea>

              {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
              {msg && <div className="ok" style={{ marginTop: 8 }}>{msg}</div>}

              <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button className="gold" onClick={save} disabled={busy || !balanced}>{t('save')} (Ctrl+A)</button>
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