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
  const [searchList, setSearchList] = useState([]);
  const [searchVisible, setSearchVisible] = useState(false);
  const [lastPos, setLastPos] = useState('');
  const refs = useRef({});

  const [metals, setMetals] = useState(METALS);
  const [units, setUnits] = useState(UNITS);
  const [karats, setKarats] = useState([]);
  const [hsnList, setHsnList] = useState([]);

  useEffect(() => {
    let on = true;
    const loadMasters = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const [kRes, hRes] = await Promise.all([
          fetch('/api/settings/karat', { headers: { Authorization: 'Bearer ' + (session?.access_token || '') } }),
          fetch('/api/settings/hsn', { headers: { Authorization: 'Bearer ' + (session?.access_token || '') } }),
        ]);
        if (kRes.ok) { const k = await kRes.json(); if (on) setKarats(k.karats || []); }
        if (hRes.ok) { const h = await hRes.json(); if (on) setHsnList(h.hsnList || []); }
      } catch {}
    };
    loadMasters();
    return () => { on = false; };
  }, []);

  const setVal = k => e => {
    const v = e.target.value;
    setF({ ...f, [k]: v });
    if (k === 'metal') {
      let mult = '1';
      if (v === 'Gold') mult = '0.1';
      else if (v === 'Silver') mult = '0.001';
      setF({ ...f, unitMultiple: mult });
      if (v === 'Gold' || v === 'Silver') setF({ ...f, unit: 'Gram' });
    }
    if (k === 'hsn') {
      const h = hsnList.find(x => x.hsn_code === v);
      if (h) setF({ ...f, gst: String(h.gst_rate), product: h.product || '' });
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
      setF({ ...f, metal: value });
      let mult = '1';
      if (value === 'Gold') mult = '0.1';
      else if (value === 'Silver') mult = '0.001';
      setF({ ...f, unitMultiple: mult, unit: 'Gram' });
      setF({ ...f, groupName: '' });
      refs.current.groupName?.focus();
    } else if (lastPos === 'unit') {
      setF({ ...f, unit: value });
      refs.current.unitMultiple?.focus();
    } else if (lastPos === 'karat') {
      setF({ ...f, karat: value });
      const k = karats.find(x => x.karat === value);
      if (k) setF({ ...f, purity: String(k.purity) });
      refs.current.tagType?.focus();
    } else if (lastPos === 'hsn') {
      setF({ ...f, hsn: value });
      const h = hsnList.find(x => x.hsn_code === value);
      if (h) setF({ ...f, gst: String(h.gst_rate), product: h.product || '' });
      refs.current.product?.focus();
    }
    setSearchVisible(false);
  }

  async function save() {
    setErr(''); setMsg(''); setBusy(true);
    try {
      if (!f.groupName.trim()) return setErr('Group name is required');
      if (!f.metal) return setErr('Metal is required');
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
      setTimeout(() => refs.current.metal?.focus(), 100);
    } catch (e) { setErr(e.message || 'Save failed'); }
    setBusy(false);
  }

  const quit = () => r.back();

  useEffect(() => {
    const k = e => { if (e.key === 'Escape') { e.preventDefault(); quit(); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);

  return (
    <div className="frame">
      <div className="ftop">
        <div className="fbar">
          <button className="burger ghost" onClick={quit}>☰</button>
          <b className="fname">Stock Group Creation</b>
          <button className="ghost" onClick={quit}>Esc Back</button>
          <button className="danger" onClick={quit}>×</button>
        </div>
      </div>
      <div className="fbody">
        <main className="fmain">
          <div style={{ padding: 20, maxWidth: 700, margin: '0 auto' }}>
            <form onSubmit={e => e.preventDefault()}>
              {/* Metal */}
              <div className="fr" style={{ marginBottom: 14 }}>
                <label style={{ display: 'inline-block', minWidth: 130 }}>{t('metal')}</label><span>:</span>
                <select className="tf big" ref={ref('metal')} value={f.metal} onChange={setVal('metal')} onKeyDown={enter('metal')} autoFocus style={{ flex: 1, minWidth: 0 }}>
                  <option value="">Select Metal</option>
                  {metals.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
                {searchVisible && lastPos === 'metal' && (
                  <div className="search-list" style={{ marginTop: '2px', background: '#fff', border: '1px solid #ccc', maxHeight: '180px', overflow: 'auto', width: '100%', zIndex: 50 }}>
                    {searchList.map((item, i) => (
                      <div key={i} onClick={() => selectSearchItem(item)} style={{ padding: '6px 10px', cursor: 'pointer', background: i === 0 ? '#e2e8f0' : 'transparent' }}>{item}</div>
                    ))}
                  </div>
                )}
              </div>

              {/* Group Name */}
              <div className="fr" style={{ marginBottom: 14 }}>
                <label style={{ display: 'inline-block', minWidth: 130 }}>{t('groupName')}</label><span>:</span>
                <input className="tf big" ref={ref('groupName')} autoComplete="off" value={f.groupName}
                  onChange={e => setF({ ...f, groupName: e.target.value.charAt(0).toUpperCase() + e.target.value.slice(1) })}
                  onKeyDown={enter('groupName')} style={{ flex: 1, minWidth: 0 }} /></div>

              {/* Round Off */}
              <div className="fr" style={{ marginBottom: 14 }}>
                <label style={{ display: 'inline-block', minWidth: 130 }}>{t('roundOff')}</label><span>:</span>
                <input className="tf" ref={ref('roundOff')} autoComplete="off" value={f.roundOff} onChange={setVal('roundOff')} onKeyDown={enter('roundOff')} style={{ flex: 1, minWidth: 0 }} /></div>

              {/* Unit */}
              <div className="fr" style={{ marginBottom: 14 }}>
                <label style={{ display: 'inline-block', minWidth: 130 }}>{t('unit')}</label><span>:</span>
                <select className="tf" ref={ref('unit')} value={f.unit} onChange={setVal('unit')} onKeyDown={enter('unit')} style={{ flex: 1, minWidth: 0 }}>
                  <option value="">Select Unit</option>
                  {units.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
                {searchVisible && lastPos === 'unit' && (
                  <div className="search-list" style={{ marginTop: '2px', background: '#fff', border: '1px solid #ccc', maxHeight: '180px', overflow: 'auto', width: '100%', zIndex: 50 }}>
                    {searchList.map((item, i) => (
                      <div key={i} onClick={() => selectSearchItem(item)} style={{ padding: '6px 10px', cursor: 'pointer', background: i === 0 ? '#e2e8f0' : 'transparent' }}>{item}</div>
                    ))}
                  </div>
                )}
              </div>

              {/* Unit Multiple */}
              <div className="fr" style={{ marginBottom: 14 }}>
                <label style={{ display: 'inline-block', minWidth: 130 }}>{t('unitMultiple')}</label><span>:</span>
                <input className="tf" type="number" step="0.001" ref={ref('unitMultiple')} autoComplete="off" value={f.unitMultiple} onChange={setVal('unitMultiple')} onKeyDown={enter('unitMultiple')} style={{ flex: 1, minWidth: 0 }} /></div>

              {/* Karat / Purity */}
              <div className="fr" style={{ marginBottom: 14, display: 'flex', gap: 10 }}>
                <label style={{ display: 'inline-block', minWidth: 130 }}>{t('karatPurity')}</label><span>:</span>
                <select className="tf" ref={ref('karat')} value={f.karat} onChange={setVal('karat')} onKeyDown={enter('karat')} style={{ flex: 1, minWidth: 0 }}>
                  <option value="">Karat</option>
                  {karats.map(k => <option key={k.karat} value={k.karat}>{k.karat}</option>)}
                </select>
                <input className="tf" ref={ref('purity')} autoComplete="off" value={f.purity} onChange={setVal('purity')} onKeyDown={enter('purity')} style={{ flex: 1, minWidth: 0 }} placeholder="Purity" />
                {searchVisible && lastPos === 'karat' && (
                  <div className="search-list" style={{ marginTop: '2px', background: '#fff', border: '1px solid #ccc', maxHeight: '180px', overflow: 'auto', width: '100%', zIndex: 50 }}>
                    {searchList.map((item, i) => (
                      <div key={i} onClick={() => selectSearchItem(item)} style={{ padding: '6px 10px', cursor: 'pointer', background: i === 0 ? '#e2e8f0' : 'transparent' }}>{item}</div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tag Type */}
              <div className="fr" style={{ marginBottom: 14 }}>
                <label style={{ display: 'inline-block', minWidth: 130 }}>{t('tagType')}</label><span>:</span>
                <input className="tf" ref={ref('tagType')} autoComplete="off" value={f.tagType} onChange={setVal('tagType')} onKeyDown={enter('tagType')} style={{ flex: 1, minWidth: 0 }} /></div>

              {/* HSN */}
              <div className="fr" style={{ marginBottom: 14 }}>
                <label style={{ display: 'inline-block', minWidth: 130 }}>{t('hsn')}</label><span>:</span>
                <select className="tf" ref={ref('hsn')} value={f.hsn} onChange={setVal('hsn')} onKeyDown={enter('hsn')} style={{ flex: 1, minWidth: 0 }}>
                  <option value="">HSN</option>
                  {hsnList.map(h => <option key={h.hsn_code} value={h.hsn_code}>{h.hsn_code}</option>)}
                </select>
                {searchVisible && lastPos === 'hsn' && (
                  <div className="search-list" style={{ marginTop: '2px', background: '#fff', border: '1px solid #ccc', maxHeight: '180px', overflow: 'auto', width: '100%', zIndex: 50 }}>
                    {searchList.map((item, i) => (
                      <div key={i} onClick={() => selectSearchItem(item)} style={{ padding: '6px 10px', cursor: 'pointer', background: i === 0 ? '#e2e8f0' : 'transparent' }}>{item}</div>
                    ))}
                  </div>
                )}
              </div>

              {/* GST */}
              <div className="fr" style={{ marginBottom: 14 }}>
                <label style={{ display: 'inline-block', minWidth: 130 }}>{t('gst')}</label><span>:</span>
                <input className="tf" ref={ref('gst')} autoComplete="off" value={f.gst} onChange={setVal('gst')} onKeyDown={enter('gst')} style={{ flex: 1, minWidth: 0 }} /></div>

              {/* Product */}
              <div className="fr" style={{ marginBottom: 20 }}>
                <label style={{ display: 'inline-block', minWidth: 130 }}>{t('product')}</label><span>:</span>
                <input className="tf big" ref={ref('product')} autoComplete="off" value={f.product} onChange={setVal('product')} onKeyDown={enter('product')} style={{ flex: 1, minWidth: 0 }} /></div>

              {err && <div className="err" style={{ marginBottom: 10 }}>{err}</div>}
              {msg && <div className="ok" style={{ marginBottom: 20 }}>{msg}</div>}

              <div style={{ display: 'flex', gap: 10 }}>
                <button className="gold" onClick={save} disabled={busy}>{t('save')}</button>
                <button className="ghost" onClick={quit}>{t('quit')}</button>
              </div>
            </form>
          </div>
        </main>
      </div>
    </div>
  );
}