'use client';
import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { useT } from '../../../lib/i18n';

const GENERAL_TOGGLES = [
  'showBalOnPrint', 'driveBackup', 'autoPdf', 'autoEmail',
  'autoSendWhatsapp', 'whatsappService', 'autoSendPendingDue', 'pdfProtection',
  'autoSalaryCalc', 'showChartDesktop', 'catalog'
];
const JEWELLERY_TOGGLES = ['estimate', 'goldTrade', 'silverTrade'];

const blank = {};
GENERAL_TOGGLES.forEach(k => { blank[k] = false; });
JEWELLERY_TOGGLES.forEach(k => { blank[k] = false; });
blank.estimate = false;
blank.goldTrade = true;
blank.silverTrade = true;
blank.goldRoundOff = '3';
blank.silverRoundOff = '0';
blank.goldRoundUnit = 'gram';
blank.silverRoundUnit = 'gram';
blank.billFormat = 'type1';

const TOGGLE_LABELS = {
  estimate: 'Estimate', goldTrade: 'Gold Trade', silverTrade: 'Silver Trade',
  liveMcxData: 'Live Mcx Data', showBalOnPrint: 'Show Bal On Print', driveBackup: 'Drive Backup',
  autoPdf: 'Auto Pdf', autoEmail: 'Auto Email', autoSendWhatsapp: 'Auto Send Whatsapp To Client',
  whatsappService: 'Whatsapp Service', autoSendPendingDue: 'Auto Send Pending Due Notification',
  pdfProtection: 'PDF Protection', autoSalaryCalc: 'Auto Salary Calculation',
  showChartDesktop: 'Show Chart On Desktop', catalog: 'Catalog', showDashboard: 'Show Dashboard'
};

export default function Configuration() {
  const { t } = useT();
  const [f, setF] = useState({ ...blank });
  const [setup, setSetup] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  const isJewellery = setup === 'jewellery';

  useEffect(() => {
    let on = true;
    const load = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const { data } = await supabase.from('profiles').select('tenants(name, setup_type)').eq('id', user.id).single();
        if (on && data?.tenants) setSetup(data.tenants.setup_type || '');
      } catch {}
      try {
        const { data, error } = await supabase.from('tenant_settings').select('*').maybeSingle();
        if (!error && data) {
          const nf = { ...blank };
          Object.keys(nf).forEach(k => {
            if (data[k] !== undefined) nf[k] = data[k];
          });
          setF(nf);
        }
      } catch {}
      setReady(true);
      on = false;
    };
    load();
    return () => { };
  }, []);

  const setVal = k => e => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setF({ ...f, [k]: v });
  };

  const save = async () => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return setErr('Not authenticated');
      const { data } = await supabase.from('profiles').select('tenants(tenant_id)').eq('id', user.id).single();
      const tenantId = data?.tenants?.tenant_id;
      if (!tenantId) return setErr('No tenant found');

      const payload = { ...f, tenant_id: tenantId, updated_at: new Date().toISOString() };
      const { error } = await supabase.from('tenant_settings').upsert(payload);
      if (error) throw error;
      setMsg('Settings updated');
    } catch (e) { setErr(e.message || 'Save failed'); }
    setBusy(false);
  };

  if (!ready) return <div className="wrap"><p className="muted">{t('loading')}</p></div>;

  const toggleRow = (k) => {
    if (JEWELLERY_TOGGLES.includes(k) && !isJewellery) return null;
    const disabled = k === 'autoSalaryCalc';
    return (
      <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: disabled ? 'not-allowed' : 'pointer', padding: '6px 0', fontSize: 14, opacity: disabled ? 0.5 : 1 }}>
        <input type="checkbox" checked={!!f[k]} onChange={setVal(k)} disabled={disabled} style={{ width: 16, height: 16 }} />
        {TOGGLE_LABELS[k]}
      </label>
    );
  };

  const roundRow = (label, valKey, unitKey) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 0' }}>
      <span style={{ minWidth: 140, fontWeight: 600 }}>{label}</span>
      <input type="number" value={f[valKey]} onChange={setVal(valKey)} style={{ width: 70 }} />
      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginRight: 14 }}>
        <input type="radio" name={unitKey} checked={f[unitKey] === 'kg'} onChange={() => setF({ ...f, [unitKey]: 'kg' })} /> In Kg.
      </label>
      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
        <input type="radio" name={unitKey} checked={f[unitKey] === 'gram'} onChange={() => setF({ ...f, [unitKey]: 'gram' })} /> In Grm.
      </label>
    </div>
  );

  const billRadio = (key, label) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginRight: 20, cursor: 'pointer' }}>
      <input type="radio" name="billFormat" checked={f.billFormat === key} onChange={() => setF({ ...f, billFormat: key })} style={{ width: 16, height: 16 }} />
      {label}
    </label>
  );

  return (
    <div className="wrap" style={{ padding: 20, maxWidth: 900, margin: '0 auto' }}>
      <h1 style={{ marginTop: 0, marginBottom: 24 }}>Configuration</h1>

      <div style={{ marginBottom: 24 }}>
        <h2 style={{ margin: '0 0 12 0', fontSize: 16 }}>Settings</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
          {[...JEWELLERY_TOGGLES, ...GENERAL_TOGGLES].map(toggleRow)}
        </div>
      </div>

      <div style={{ marginBottom: 24 }}>
        <h2 style={{ margin: '0 0 12 0', fontSize: 16 }}>Round Off</h2>
        {roundRow('Gold Round Off', 'goldRoundOff', 'goldRoundUnit')}
        {roundRow('Silver Round Off', 'silverRoundOff', 'silverRoundUnit')}
      </div>

      <div style={{ marginBottom: 24 }}>
        <h2 style={{ margin: '0 0 12 0', fontSize: 16 }}>Bill Format</h2>
        <div style={{ display: 'flex', gap: 24 }}>
          {billRadio('type1', 'Type 1')}
          {billRadio('type2', 'Type 2')}
          {billRadio('standard', 'Standard Bill')}
        </div>
      </div>

      {err && <div className="err" style={{ marginBottom: 12 }}>{err}</div>}
      {msg && <div className="ok" style={{ marginBottom: 16 }}>{msg}</div>}

      <button className="full gold" onClick={save} disabled={busy}>Update Settings</button>
    </div>
  );
}
