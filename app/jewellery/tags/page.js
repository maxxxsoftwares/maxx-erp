'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { useTenant, money, r3 } from '../../../lib/acc';
import { useT } from '../../../lib/i18n';
import JShell from '../jshell';
export default function Tags() {
  const { t } = useT(); const r = useRouter(); const tn = useTenant();
  const [tags, setTags] = useState([]); const [q, setQ] = useState(''); const [st, setSt] = useState('in_stock'); const [mt, setMt] = useState(''); const [sel, setSel] = useState(new Set());
  const load = () => supabase.from('tags').select('*,item_categories(name)').order('created_at', { ascending: false }).limit(1000).then(({ data }) => setTags(data || []));
  useEffect(() => { if (tn.ready) load(); }, [tn.ready]);
  const shown = tags.filter(x => (!st || x.status === st) && (!mt || x.metal === mt) && (!q || (x.tag_no + (x.huid || '') + (x.description || '') + (x.item_categories?.name || '')).toLowerCase().includes(q.toLowerCase())));
  const S = useRef(); S.current = { shown, sel };
  useEffect(() => { const h = e => { const { shown, sel } = S.current; setSel(shown.every(x => sel.has(x.id)) ? new Set() : new Set(shown.map(x => x.id))); e.detail.handled = true; }; // Ctrl+Space
    window.addEventListener('maxx:selectall', h); return () => window.removeEventListener('maxx:selectall', h); }, []);
  const tog = id => { const s = new Set(sel); s.has(id) ? s.delete(id) : s.add(id); setSel(s); };
  const setStatus = async (id, status) => { await supabase.from('tags').update({ status }).eq('id', id); load(); };
  const del = async id => { if (!confirm(t('confirmDelete'))) return; await supabase.from('tags').delete().eq('id', id); load(); };
  const print = () => { sessionStorage.setItem('printTags', JSON.stringify([...sel])); r.push('/jewellery/print'); };
<<<<<<< HEAD
  const [upId, setUpId] = useState(null);
  async function uploadPhoto(id, file) {
    if (!file) return; setUpId(id);
    const { data: { session } } = await supabase.auth.getSession();
    const fd = new FormData(); fd.append('tag_id', id); fd.append('file', file);
    const res = await fetch('/api/jewellery/upload-tag-image', { method: 'POST', headers: { Authorization: 'Bearer ' + (session?.access_token || '') }, body: fd });
    setUpId(null);
    if (!res.ok) { const j = await res.json().catch(() => ({})); alert(j.error || t('error')); return; }
    load();
  }
=======
>>>>>>> 719fac1943c20a8c6af71aec8b7ab83950280bb4
  return (<JShell title={t('tags')} company={tn.tenant?.name}>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <input data-filter style={{ flex: 1, minWidth: 160 }} placeholder={t('search')} value={q} onChange={e => setQ(e.target.value)} />
      <select style={{ width: 140 }} value={st} onChange={e => setSt(e.target.value)}><option value="">{t('all')}</option>{['in_stock', 'with_karigar', 'sold'].map(s => <option key={s} value={s}>{t(s)}</option>)}</select>
      <select style={{ width: 120 }} value={mt} onChange={e => setMt(e.target.value)}><option value="">{t('all')}</option>{['gold', 'silver', 'other'].map(s => <option key={s} value={s}>{t(s)}</option>)}</select>
      <button className="gold" disabled={!sel.size} onClick={print}>{t('printSelected')} ({sel.size})</button></div>
    <table className="tt" style={{ marginTop: 10 }}><thead><tr>
      <th><input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={shown.length > 0 && shown.every(x => sel.has(x.id))} onChange={e => setSel(e.target.checked ? new Set(shown.map(x => x.id)) : new Set())} /></th>
<<<<<<< HEAD
      <th /><th>{t('tagNo')}</th><th>{t('itemDesc')}</th><th className="num">{t('grossWt')}</th><th className="num">{t('netWt')}</th><th className="num">{t('purity')}</th><th>{t('making')}</th><th>{t('status')}</th><th /></tr></thead>
      <tbody>{!shown.length && <tr><td colSpan={10} className="muted">{t('noEntries')}</td></tr>}
        {shown.map(x => <tr key={x.id}>
          <td><input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={sel.has(x.id)} onChange={() => tog(x.id)} /></td>
          <td>{x.image_url ? <img src={x.image_url} alt="" style={{ width: 36, height: 36, borderRadius: 6, objectFit: 'cover' }} /> : <div style={{ width: 36, height: 36, borderRadius: 6, background: '#dfe6f7' }} />}</td>
          <td><b>{x.tag_no}</b>{x.huid && <div className="muted">{x.huid}</div>}</td>
          <td>{x.item_categories?.name} {x.description}<div className="muted">{t(x.metal)} · {x.store}</div>
            <label className="ghost" style={{ display: 'inline-block', marginTop: 4, fontSize: 12, cursor: 'pointer' }}>{upId === x.id ? t('uploading') : t('photo')}
              <input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: 'none' }} onChange={e => uploadPhoto(x.id, e.target.files?.[0])} /></label></td>
=======
      <th>{t('tagNo')}</th><th>{t('itemDesc')}</th><th className="num">{t('grossWt')}</th><th className="num">{t('netWt')}</th><th className="num">{t('purity')}</th><th>{t('making')}</th><th>{t('status')}</th><th /></tr></thead>
      <tbody>{!shown.length && <tr><td colSpan={9} className="muted">{t('noEntries')}</td></tr>}
        {shown.map(x => <tr key={x.id}>
          <td><input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={sel.has(x.id)} onChange={() => tog(x.id)} /></td>
          <td><b>{x.tag_no}</b>{x.huid && <div className="muted">{x.huid}</div>}</td>
          <td>{x.item_categories?.name} {x.description}<div className="muted">{t(x.metal)} · {x.store}</div></td>
>>>>>>> 719fac1943c20a8c6af71aec8b7ab83950280bb4
          <td className="num">{x.gross_wt}</td><td className="num">{x.net_wt}</td><td className="num">{x.purity}</td>
          <td>{x.making_value > 0 ? `${money(x.making_value)} ${x.making_type === 'percent' ? '%' : x.making_type === 'per_gram' ? '/g' : ''}` : ''}</td>
          <td><select style={{ width: 120 }} value={x.status} onChange={e => setStatus(x.id, e.target.value)}>{['in_stock', 'with_karigar', 'sold'].map(s => <option key={s} value={s}>{t(s)}</option>)}</select></td>
          <td>{x.status === 'in_stock' && <button className="ghost" onClick={() => del(x.id)}>×</button>}</td></tr>)}
<<<<<<< HEAD
        <tr className="tot"><td colSpan={4}>{t('total')}: {shown.length}</td><td className="num">{r3(shown.reduce((s, x) => s + +x.gross_wt, 0))}</td><td className="num">{r3(shown.reduce((s, x) => s + +x.net_wt, 0))}</td><td colSpan={4} /></tr></tbody></table>
=======
        <tr className="tot"><td colSpan={3}>{t('total')}: {shown.length}</td><td className="num">{r3(shown.reduce((s, x) => s + +x.gross_wt, 0))}</td><td className="num">{r3(shown.reduce((s, x) => s + +x.net_wt, 0))}</td><td colSpan={4} /></tr></tbody></table>
>>>>>>> 719fac1943c20a8c6af71aec8b7ab83950280bb4
  </JShell>);
}
