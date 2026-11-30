'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { useT } from '../../../lib/i18n';

const METALS = ['Gold', 'Silver', 'Platinum', 'Others'];
const UNITS = ['Gram', 'Kg'];

const blank = {
  metal: '', groupName: '', roundOff: '', unit: '', unitMultiple: '1',
  karat: '', purity: '', tagType: '', hsn: '', gst: '', product: ''
};

export default function StockGroup() {
  const { t } = useT(); const r = useRouter();
  const [f, setF] = useState(blank); const [err, setErr] = useState('');
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState('');
  const [searchList, setSearchList] = useState([]);
  const [searchVisible, setSearchVisible] = useState(false);
  const [lastPos, setLastPos] = useState('');
  const refs = useRef({});

  const [metals, setMetals] = useState(METALS);
  const [units, setUnits] = useState(UNITS);
  const [karats, setKarats] = useState([]);
  const [hsnList, setHsnList] = useState([]);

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
      const [kRes, hRes] = await Promise.all([
        fetch('/api/settings/karat'),
        fetch('/api/settings/hsn'),
      ]);
      if (kRes.ok) { const k = await kRes.json(); if (on) setKarats(k.karats || []); }
      if (hRes.ok) { const h = await hRes.json(); if (on) setHsnList(h.hsnList || []); }
      on = false;
    };
    load();
    return () => { };
  }, []);

  const loadHsn = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/settings/hsn', {
        headers: { Authorization: 'Bearer ' + (session?.access_token || '') }
      });
      if (res.ok) {
        const j = await res.json();
        setHsnList(j.hsnList || []);
      } else {
        console.log('HSN load failed:', res.status);
      }
    } catch (e) { console.log('HSN load error:', e.message); }
  };

  const setVal = k => e => {
    const v = e.target.value;
    if (k === 'metal') {
      let mult = '1', unit = f.unit;
      if (v === 'Gold') { mult = '0.1'; unit = 'Gram'; }
      else if (v === 'Silver') { mult = '0.001'; unit = 'Gram'; }
      setF({ ...f, metal: v, unitMultiple: mult, unit });
    } else if (k === 'hsn') {
      const h = hsnList.find(x => x.hsn_code === v);
      setF({ ...f, hsn: v, gst: h ? String(h.gst_rate) : f.gst, product: h ? (h.product || '') : f.product });
    } else {
      setF({ ...f, [k]: v });
    }
    if (lastPos === k) filterSearchList(v);
  };
  const ref = k => el => { refs.current[k] = el; };
  const enter = k => e => { if (e.key === 'Enter') { e.preventDefault(); handleEnter(k); } };

  function handleEnter(k) {
    setLastPos(k);
    if (searchVisible && searchList.length > 0) {
      selectSearchItem(searchList[0]);
    } else if (f[k] && f[k].trim()) {
      selectSearchItem(f[k]);
    } else {
      populateSearchBox(getListForField(k));
      if (f[k].length > 0) refs.current.searchList?.focus();
    }
  }

  function getListForField(k) {
    if (k === 'metal') return metals;
    if (k === 'unit') return units;
    if (k === 'karat') return karats.map(x => x.karat);
    if (k === 'hsn') return hsnList.map(x => x.hsn_code);
    return [];
  }

  function populateSearchBox(items) {
    setSearchList(items.filter(x => x));
    setSearchVisible(items.length > 0);
  }

  function filterSearchList(text) {
    const list = getListForField(lastPos);
    const filtered = list.filter(x => x && x.toString().toLowerCase().includes(text.toLowerCase()));
    setSearchList(filtered);
    setSearchVisible(filtered.length > 0);
    if (filtered.length === 0 && text) {
      setF({ ...f, [lastPos]: text.slice(0, -1) });
    }
  }

  function selectSearchItem(value) {
    if (!value) return;
    if (lastPos === 'metal') {
      let mult = '1', unit = f.unit;
      if (value === 'Gold') { mult = '0.1'; unit = 'Gram'; }
      else if (value === 'Silver') { mult = '0.001'; unit = 'Gram'; }
      setF({ ...f, metal: value, unitMultiple: mult, unit, groupName: '' });
      refs.current.groupName?.focus();
    } else if (lastPos === 'unit') {
      setF({ ...f, unit: value });
      refs.current.unitMultiple?.focus();
    } else if (lastPos === 'karat') {
      const k = karats.find(x => x.karat === value);
      setF({ ...f, karat: value, purity: k ? String(k.purity) : f.purity });
      refs.current.tagType?.focus();
    } else if (lastPos === 'hsn') {
      const h = hsnList.find(x => x.hsn_code === value);
      setF({ ...f, hsn: value, gst: h ? String(h.gst_rate) : f.gst, product: h ? (h.product || '') : f.product });
      refs.current.product?.focus();
    }
    setSearchVisible(false);
  }

  async function save() {
    setErr(''); setMsg(''); setBusy(true);
    try {
      if (!f.groupName.trim()) return setErr('Group name is required');
      if (isJewellery && !f.metal) return setErr('Metal is required');
      if (!f.unit) return setErr('Unit is required');

      const { data: existing } = await supabase.from('stock_groups').select('id').eq('group_name', f.groupName.trim());
      if (existing && existing.length > 0) {
        setErr('Group already exists'); setBusy(false); return;
      }

      const { error } = await supabase.from('stock_groups').insert({
        metal: f.metal, group_name: f.groupName.trim(), round_off: f.roundOff.trim(),
        unit: f.unit, unit_multiple: Number(f.unitMultiple || 1),
        karat: f.karat.trim(), purity: f.purity.trim(), tag_type: f.tagType.trim(),
        hsn: f.hsn.trim(), gstin: f.gst.trim(), product: f.product.trim()
      });
      if (error) throw error;
      setMsg('Stock group saved');
      setF(blank);
      setTimeout(() => refs.current[isJewellery ? 'metal' : 'groupName']?.focus(), 100);
    } catch (e) { setErr(e.message || 'Save failed'); }
    setBusy(false);
  }

  async function doDelete() {
    setErr(''); setMsg('');
    if (!f.groupName.trim()) return setErr('Enter a group name to delete');
    if (!confirm(`Delete stock group "${f.groupName.trim()}"?`)) return;
    const { error } = await supabase.from('stock_groups').delete().eq('group_name', f.groupName.trim());
    if (error) return setErr(error.message);
    setMsg('Stock group deleted'); setF(blank);
    setTimeout(() => refs.current[isJewellery ? 'metal' : 'groupName']?.focus(), 100);
  }

  const quit = () => r.back();

  useEffect(() => {
    const k = e => { if (e.key === 'Escape') { e.preventDefault(); quit(); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);

  const field = (label, input) => (<div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
    <label style={{ display: 'inline-block', minWidth: 130, fontSize: 13 }}>{label}</label><span style={{ color: '#666' }}>:</span>
    {input}
  </div>);

  const firstFocus = isJewellery ? 'metal' : 'groupName';
  return (
    <div className="frame">
      <div className="ftop">
        <div className="fbar">
          <button className="burger ghost" onClick={quit}>☰</button>
          <b className="fname">Stock Group Creation</b>
        </div>
      </div>
      <div className="fbody">
        <main className="fmain">
          <div style={{ padding: 20, maxWidth: 700, margin: '0 auto' }}>
            <form onSubmit={e => e.preventDefault()}>
              {isJewellery && field(t('metal'), (
                <select className="tf big" ref={ref('metal')} value={f.metal} onChange={setVal('metal')} onKeyDown={enter('metal')} autoFocus style={{ flex: 1, minWidth: 0 }}>
                  <option value="">Select Metal</option>
                  {metals.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              ))}

              {field(t('groupName'), (
                <input className="tf big" ref={ref('groupName')} autoComplete="off" value={f.groupName}
                  onChange={e => setF({ ...f, groupName: e.target.value.charAt(0).toUpperCase() + e.target.value.slice(1) })}
                  onKeyDown={enter('groupName')} style={{ flex: 1, minWidth: 0 }} autoFocus={!isJewellery} />
              ))}

              {field(t('unit'), (
                <select className="tf" ref={ref('unit')} value={f.unit} onChange={setVal('unit')} onKeyDown={enter('unit')} style={{ flex: 1, minWidth: 0 }}>
                  <option value="">Select Unit</option>
                  {units.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              ))}

              {field(t('roundOff'), (
                <input className="tf" ref={ref('roundOff')} autoComplete="off" value={f.roundOff} onChange={setVal('roundOff')} onKeyDown={enter('roundOff')} style={{ flex: 1, minWidth: 0 }} />
              ))}

              {field(t('hsn'), (
                <select className="tf" ref={ref('hsn')} value={f.hsn} onChange={setVal('hsn')} onKeyDown={enter('hsn')} onFocus={loadHsn} style={{ flex: 1, minWidth: 0 }}>
                  <option value="">HSN</option>
                  {hsnList.map(h => <option key={h.hsn_code} value={h.hsn_code}>{h.hsn_code}</option>)}
                </select>
              ))}

              {field(`${t('gst')} %`, (
                <input className="tf" ref={ref('gst')} autoComplete="off" value={f.gst} onChange={setVal('gst')} onKeyDown={enter('gst')} style={{ flex: 1, minWidth: 0 }} />
              ))}

              {err && <div className="err" style={{ marginBottom: 10 }}>{err}</div>}
              {msg && <div className="ok" style={{ marginBottom: 20 }}>{msg}</div>}

              <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
                <button className="tk" title="Esc" onClick={quit}><u>Q</u>: {t('quitKey')}</button>
                <button className="tk" ref={ref('accept')} title="Ctrl + A" disabled={busy} onClick={save}><u>A</u>: {t('accept')}</button>
                <button className="tk" title="Ctrl + D" onClick={doDelete}><u>D</u>: {t('delete')}</button>
              </div>
            </form>
          </div>
        </main>
      </div>
    </div>
  );
}
