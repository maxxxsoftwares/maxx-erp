'use client';
import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { useBooks } from '../../../lib/acc';
import { useT } from '../../../lib/i18n';
import Shell from '../shell';

const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];
const COUNTRIES = ['India'];
const GST_API_KEY = '1bb41d7644msh0135e45b7cf7767p110666jsnec28bf64a1d7';
const GST_API_HOST = 'gst-verification-api-get-profile-returns-data.p.rapidapi.com';

export default function Company() {
  const { t } = useT(); const b = useBooks();
  const [f, setF] = useState({
    firmName: '', gstin: '', pan: '', address: '', street: '', city: '', pinCode: '',
    state: 'Uttar Pradesh', country: 'India', mobile: '', email: '', ownerMobile: '',
    ownerEmail: '', currencySymbol: 'Rs', decimalSymbol: 'P', currencyRoundOff: '0',
    upiName: '', upi: ''
  });
  const [msg, setMsg] = useState('');
  const [gstLoading, setGstLoading] = useState('');
  const [signature, setSignature] = useState('');
  const [sigErr, setSigErr] = useState('');
  const [sigUploading, setSigUploading] = useState(false);

  useEffect(() => {
    if (b.ready) supabase.from('company_profile').select('*').maybeSingle().then(({ data }) => {
      if (data) setF({
        firmName: data.firm_name || '', gstin: data.gstin || '', pan: data.pan || '',
        address: data.address || '', street: data.street || '', city: data.city || '',
        pinCode: data.pin_code || '', state: data.state || 'Uttar Pradesh',
        country: data.country || 'India', mobile: data.mobile || '', email: data.email || '',
        ownerMobile: data.owner_mobile || '', ownerEmail: data.owner_email || '',
        currencySymbol: data.currency_symbol || 'Rs', decimalSymbol: data.decimal_symbol || 'P',
        currencyRoundOff: data.currency_round_off !== undefined ? String(data.currency_round_off) : '0',
        upiName: data.upi_name || '', upi: data.upi || ''
      });
      if (data?.signature_image_url) setSignature(data.signature_image_url);
    });
  }, [b.ready]);

  const set = k => e => setF({ ...f, [k]: e.target.value });
  async function save(e) {
    e.preventDefault();
    const row = {
      firm_name: f.firmName.trim(), gstin: f.gstin.trim(), pan: f.pan.trim(),
      address: f.address.trim(), street: f.street.trim(), city: f.city.trim(),
      pin_code: f.pinCode.trim(), state: f.state, country: f.country,
      mobile: f.mobile.trim(), email: f.email.trim(),
      owner_mobile: f.ownerMobile.trim(), owner_email: f.ownerEmail.trim(),
      currency_symbol: f.currencySymbol, decimal_symbol: f.decimalSymbol,
      currency_round_off: Number(f.currencyRoundOff || 0),
      upi_name: f.upiName.trim(), upi: f.upi.trim()
    };
    const { error } = await supabase.from('company_profile').upsert(row);
    setMsg(error ? error.message : t('saved'));
  }

  async function uploadSignature(e) {
    const file = e.target.files?.[0]; if (!file) return; setSigUploading(true); setSigErr('');
    const { data: { session } } = await supabase.auth.getSession();
    const fd = new FormData(); fd.append('file', file);
    const res = await fetch('/api/company/upload-welcome', { method: 'POST', headers: { Authorization: 'Bearer ' + (session?.access_token || '') }, body: fd });
    const j = await res.json().catch(() => ({})); setSigUploading(false);
    if (!res.ok) return setSigErr(j.error || 'Upload failed');
    setSignature(j.url);
    const { data: { user } } = await supabase.auth.getUser();
    const { data } = await supabase.from('profiles').select('tenants(tenant_id)').eq('id', user.id).single();
    const tenantId = data?.tenants?.tenant_id;
    if (tenantId) {
      await supabase.from('company_profile').upsert({ ...rowForSig(), tenant_id: tenantId, signature_image_url: j.url });
    }
  }

  function rowForSig() {
    return {
      firm_name: f.firmName.trim(), gstin: f.gstin.trim(), pan: f.pan.trim(),
      address: f.address.trim(), street: f.street.trim(), city: f.city.trim(),
      pin_code: f.pinCode.trim(), state: f.state, country: f.country,
      mobile: f.mobile.trim(), email: f.email.trim(),
      owner_mobile: f.ownerMobile.trim(), owner_email: f.ownerEmail.trim(),
      currency_symbol: f.currencySymbol, decimal_symbol: f.decimalSymbol,
      currency_round_off: Number(f.currencyRoundOff || 0),
      upi_name: f.upiName.trim(), upi: f.upi.trim()
    };
  }

  async function fetchGst() {
    const gstno = (f.gstin || '').trim();
    if (!gstno) return setMsg('Enter GSTIN');
    if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(gstno)) return setMsg('Invalid GSTIN');
    setGstLoading(gstno);
    try {
      const res = await fetch(`https://${GST_API_HOST}/v1/gstin/${gstno}/details`, {
        method: 'GET',
        headers: {
          'x-rapidapi-key': GST_API_KEY,
          'x-rapidapi-host': GST_API_HOST,
        },
      });
      if (!res.ok) {
        if (res.status === 404) return setMsg('GSTIN not found');
        return setMsg(`API error ${res.status}`);
      }
      const data = await res.json();
      const payload = data?.data ?? data?.gstin_details ?? data ?? {};
      if (!payload || Object.keys(payload).length === 0) return setMsg('No GST data');

      const principal = payload.place_of_business_principal ?? payload.principal_place_of_business ?? {};
      const addr = principal.address ?? {};

      setF({
        ...f,
        firmName: payload.legal_name || payload.trade_name || f.firmName,
        pan: payload.pan || f.pan,
        address: addr.building_name || addr.street || f.address,
        street: addr.street || f.street,
        city: addr.city || addr.locality || f.city,
        pinCode: addr.pincode || addr.pin_code || f.pinCode,
        state: addr.state || f.state,
        country: addr.country || 'India',
      });
      setMsg('GST details fetched');
    } catch (e) {
      setMsg(e.message || 'GST fetch failed');
    } finally {
      setGstLoading('');
    }
  }

  return (<Shell title={t('company')} company={b.tenant?.name}><form onSubmit={save} style={{ maxWidth: 900, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
    <div style={{ gridColumn: 'span 2' }}><label>Firm Name :</label><input value={f.firmName} onChange={set('firmName')} style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}><label style={{ minWidth: 110 }}>GSTIN :</label><input value={f.gstin} onChange={e => setF({ ...f, gstin: e.target.value.toUpperCase() })} maxLength={15} style={{ flex: 1, padding: 6, marginTop: 4 }} /><button disabled={gstLoading === f.gstin || !f.gstin} onClick={fetchGst} style={{ padding: '6px 12px', fontSize: 13 }}>{gstLoading === f.gstin ? 'Fetching…' : 'Fetch GST'}</button></div>
    <div><label>PAN :</label><input value={f.pan} onChange={e => setF({ ...f, pan: e.target.value.toUpperCase() })} maxLength={10} style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div><label>Address :</label><input value={f.address} onChange={set('address')} style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div><label>Street :</label><input value={f.street} onChange={set('street')} style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div><label>City :</label><input value={f.city} onChange={set('city')} style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div><label>Pin Code :</label><input value={f.pinCode} onChange={set('pinCode')} style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div><label>State :</label><select value={f.state} onChange={set('state')} style={{ width: '100%', padding: 6, marginTop: 4 }}>{STATES.map(s => <option key={s} value={s}>{s}</option>)}</select></div>
    <div><label>Country :</label><select value={f.country} onChange={set('country')} style={{ width: '100%', padding: 6, marginTop: 4 }}>{COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}</select></div>
    <div><label>Mobile No :</label><input value={f.mobile} onChange={set('mobile')} style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div><label>Email :</label><input value={f.email} onChange={set('email')} type="email" style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div style={{ gridColumn: 'span 2' }}><label>Owner Mobile :</label><input value={f.ownerMobile} onChange={set('ownerMobile')} style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div style={{ gridColumn: 'span 2' }}><label>Owner Email :</label><input value={f.ownerEmail} onChange={set('ownerEmail')} type="email" style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div><label>Currency Symbol :</label><input value={f.currencySymbol} onChange={set('currencySymbol')} style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div><label>Decimal Symbol :</label><input value={f.decimalSymbol} onChange={set('decimalSymbol')} style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div><label>Currency Round Off :</label><input type="number" value={f.currencyRoundOff} onChange={set('currencyRoundOff')} style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div><label>UPI Name</label><input value={f.upiName} onChange={set('upiName')} style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div><label>UPI</label><input value={f.upi} onChange={set('upi')} style={{ width: '100%', padding: 6, marginTop: 4 }} /></div>
    <div style={{ gridColumn: 'span 2', marginTop: 16 }}>
      <label style={{ marginTop: 0, fontSize: 13 }}>{t('signature') || 'Owner Signature'}</label>
      {signature && <div style={{ marginTop: 6, marginBottom: 8 }}><img src={signature} alt="signature" style={{ maxHeight: 60, border: '1px solid #ddd', borderRadius: 4 }} /></div>}
      <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={uploadSignature} disabled={sigUploading} />
      {sigUploading && <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>{t('uploading') || 'Uploading…'}</p>}
      {sigErr && <div className="err" style={{ fontSize: 12, marginTop: 4 }}>{sigErr}</div>}
    </div>
    <div style={{ gridColumn: 'span 2', marginTop: 12 }}>{msg && <div className="ok">{msg}</div>}<button className="full gold" onClick={save}>Update</button></div>
  </form></Shell>);
}
