'use client';
import { useEffect, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { useT } from '../../../lib/i18n';
import * as XLSX from 'xlsx';

export default function HsnMaster() {
  const { t } = useT();
  const [list, setList] = useState([]);
  const [f, setF] = useState({ hsn_code: '', product: '', chapter: '', heading: '', subheading: '', gst_rate: '18' });
  const [editing, setEditing] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importResult, setImportResult] = useState(null);

  const call = async (method, body) => {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/settings/hsn', {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') },
      body: body ? JSON.stringify(body) : undefined
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || t('error'));
    return j;
  };

  useEffect(() => {
    call('GET').then(j => { setList(j.hsnList || []); setReady(true); }).catch(e => { setErr(e.message); setReady(true); });
  }, []);

  const setVal = k => e => setF({ ...f, [k]: e.target.value });

  const run = async (fn) => { setBusy(true); setErr(''); setMsg(''); try { await fn(); } catch (x) { setErr(x.message); } setBusy(false); };

  const save = () => run(async () => {
    if (!f.hsn_code.trim()) return setErr('HSN code is required');
    if (editing) {
      await call('PUT', { id: editing, hsn_code: f.hsn_code, product: f.product, chapter: f.chapter, heading: f.heading, subheading: f.subheading, gst_rate: f.gst_rate });
      setMsg(t('hsnUpdated'));
      setEditing(null);
    } else {
      await call('POST', { hsn_code: f.hsn_code, product: f.product, chapter: f.chapter, heading: f.heading, subheading: f.subheading, gst_rate: f.gst_rate });
      setMsg(t('hsnAdded'));
    }
    setF({ hsn_code: '', product: '', chapter: '', heading: '', subheading: '', gst_rate: '18' });
    const j = await call('GET');
    setList(j.hsnList || []);
  });

  const edit = (k) => { setEditing(k.id); setF({ hsn_code: k.hsn_code, product: k.product || '', chapter: k.chapter || '', heading: k.heading || '', subheading: k.subheading || '', gst_rate: String(k.gst_rate || 18) }); };
  const del = async (id) => {
    if (!window.confirm(t('confirmDeleteHSN'))) return;
    await run(async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/settings/hsn?id=${id}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + (session?.access_token || '') } });
      if (!res.ok) throw new Error((await res.json()).error || t('error'));
      const j = await call('GET');
      setList(j.hsnList || []);
      setMsg(t('hsnDeleted'));
    });
  };

  const importExcel = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setImporting(true);
    setImportProgress(0);
    setErr(''); setMsg(''); setImportResult(null);
    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data, { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet);

      if (!rows.length) {
        setErr('No data found in Excel file');
        setImporting(false);
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      let imported = 0;
      let failed = 0;
      const errors = [];
      const total = rows.length;

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        try {
          const hsnCode = String(row['HSN_CODE'] || row['hsn_code'] || row['code'] || '').trim();
          if (!hsnCode) { failed++; errors.push(`Row ${i + 2}: Missing HSN code`); continue; }

          await call('POST', {
            hsn_code: hsnCode,
            product: row['Product'] || row['product'] || row['Description'] || '',
            chapter: row['Chapter'] || row['chapter'] || '',
            heading: row['Heading'] || row['heading'] || '',
            subheading: row['SubHeading'] || row['subheading'] || '',
            gst_rate: row['GST'] || row['gst_rate'] || row['rate'] || 18,
          });
          imported++;
        } catch (ex) {
          failed++;
          errors.push(`Row ${i + 2}: ${ex.message || 'Unknown error'}`);
        }
        setImportProgress(Math.round(((i + 1) / total) * 100));
      }

      const j = await call('GET');
      setList(j.hsnList || []);
      setImportResult({ imported, failed, errors });
      setMsg(`${t('hsnImported')} — ${imported} imported, ${failed} failed`);
      setImporting(false);
      setImportProgress(0);
      e.target.value = '';
    } catch (x) { setErr(x.message); setImporting(false); setImportProgress(0); }
  };

  if (!ready) return <div className="wrap"><p className="muted">{t('loading')}</p></div>;

  return (
    <div className="wrap">
      <h1>{t('hsnMaster')}</h1>

      {/* Import Section */}
      <div className="card" style={{ marginBottom: 20 }}>
        <h2 style={{ marginTop: 0, marginBottom: 12 }}>{t('importHsns')}</h2>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '10px 16px', background: '#16a34a', color: '#fff', borderRadius: 6, fontWeight: 600, marginBottom: 12 }}>
          📁 Choose Excel File
          <input type="file" accept=".xlsx,.xls,.csv" onChange={importExcel} style={{ display: 'none' }} />
        </label>
        {importing && (
          <div style={{ marginBottom: 12 }}>
            <div style={{ width: '100%', height: 8, background: '#e2e8f0', borderRadius: 4, overflow: 'hidden' }}>
              <div style={{ width: `${importProgress}%`, height: '100%', background: '#16a34a', borderRadius: 4 }}></div>
            </div>
            <span style={{ fontSize: 13, marginLeft: 8 }}>{importProgress}%</span>
          </div>
        )}
        {importResult && (
          <div style={{ padding: 12, background: importResult.failed > 0 ? '#fef2f2' : '#f0fdf4', border: `1px solid ${importResult.failed > 0 ? '#fecaca' : '#bbf7d0'}`, borderRadius: 6, fontSize: 13, marginTop: 8 }}>
            {importResult.imported} imported{importResult.failed > 0 ? `, ${importResult.failed} failed` : ''}
            {importResult.errors.length > 0 && (
              <div style={{ marginTop: 6, fontSize: 11, color: '#dc2626', maxHeight: 150, overflowY: 'auto' }}>
                {importResult.errors.slice(0, 10).map((e, i) => <div key={i}>{e}</div>)}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add/Edit Form */}
      <form className="card" onSubmit={e => { e.preventDefault(); save(); }} style={{ marginBottom: 20 }}>
        <h2 style={{ marginTop: 0, marginBottom: 12 }}>{editing ? t('update') : t('addNewUser')}</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, alignItems: 'end' }}>
          <div><label>{t('hsnCode')}</label><input className="sg-in" value={f.hsn_code} onChange={e => setVal('hsn_code')(e)} autoComplete="off" /></div>
          <div><label>Product</label><input className="sg-in" value={f.product} onChange={setVal('product')} autoComplete="off" /></div>
          <div><label>Chapter</label><input className="sg-in" value={f.chapter} onChange={setVal('chapter')} autoComplete="off" /></div>
          <div><label>Heading</label><input className="sg-in" value={f.heading} onChange={setVal('heading')} autoComplete="off" /></div>
          <div><label>Sub Heading</label><input className="sg-in" value={f.subheading} onChange={setVal('subheading')} autoComplete="off" /></div>
          <div><label>{t('hsnRate')}</label><input className="sg-in" type="number" step="0.01" value={f.gst_rate} onChange={setVal('gst_rate')} autoComplete="off" /></div>
          <button className="full gold" disabled={busy}>{editing ? t('updateUserItem') : t('addNewUser')}</button>
        </div>
        {editing && <button type="button" className="full ghost" style={{ marginTop: 8 }} onClick={() => { setEditing(null); setF({ hsn_code: '', product: '', chapter: '', heading: '', subheading: '', gst_rate: '18' }); }}>{t('back')}</button>}
      </form>

      {err && <div className="err" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
      {msg && <div className="ok" style={{ marginBottom: 12 }}>{msg}</div>}

      {/* List Table */}
      <div className="card">
        <h2 style={{ marginTop: 0, marginBottom: 12 }}>HSN List ({list.length})</h2>
        <div style={{ overflowX: 'auto' }}>
          <table className="tbl" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>{t('hsnCode')}</th><th>Product</th><th>Chapter</th><th>Heading</th><th>Sub Heading</th><th>{t('hsnRate')}</th><th>Action</th>
              </tr>
            </thead>
            <tbody>
              {list.length === 0 && (
                <tr><td colSpan={7} style={{ textAlign: 'center', color: '#64748b', padding: 20 }}>No HSN codes found. Import from Excel or add manually.</td></tr>
              )}
              {list.map(h => (
                <tr key={h.id}>
                  <td>{h.hsn_code}</td><td>{h.product || ''}</td><td>{h.chapter || ''}</td><td>{h.heading || ''}</td><td>{h.subheading || ''}</td><td>{h.gst_rate}</td>
                  <td style={{ display: 'flex', gap: 6 }}>
                    <button className="ghost" onClick={() => edit(h)} style={{ padding: '4px 8px' }}>{t('updateUserItem')}</button>{' '}
                    <button className="ghost danger" onClick={() => del(h.id)} style={{ padding: '4px 8px' }}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}