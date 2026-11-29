'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { useBooks, useHash, capFirst } from '../../../lib/acc';
import { useT } from '../../../lib/i18n';
import JShell from '../jshell';

const blank = { name: '', alias: '', parent_id: null };
const NATURES = ['raw_material', 'finished_goods', 'consumable', 'service'];

export default function Categories() {
  const { t } = useT(); const r = useRouter(); const b = useBooks(); const h = useHash();
  const mode = ['alter', 'delete'].includes(h) ? h : 'create';
  const [cats, setCats] = useState([]); const [f, setF] = useState(blank); const [sel, setSel] = useState(null);
  const [q, setQ] = useState(''); const [idx, setIdx] = useState(0); const [open, setOpen] = useState(false);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const refs = useRef({}); const act = useRef({});

  const load = async () => {
    const { data, error } = await supabase.from('item_categories').select('*').order('name');
    if (error) setErr(error.message); setCats(data || []);
  };
  useEffect(() => { if (b.ready) load(); }, [b.ready]);
  useEffect(() => { setSel(null); setF(blank); setQ(''); setErr(''); setMsg(''); setIdx(0); setOpen(false); setTimeout(() => refs.current.name?.focus(), 50); }, [mode]);

  const byId = useMemo(() => Object.fromEntries(cats.map(c => [c.id, c])), [cats]);
  const picking = mode !== 'create' && !sel;
  const below = id => { const out = new Set([id]); let grew = true; while (grew) { grew = false; cats.forEach(c => { if (c.parent_id && out.has(c.parent_id) && !out.has(c.id)) { out.add(c.id); grew = true; } }); } return out; };
  const items = useMemo(() => {
    const ex = sel ? below(sel.id) : new Set();
    const base = picking ? cats : [{ id: '', name: t('primary') }, ...cats.filter(c => !ex.has(c.id))];
    return base.filter(c => !q || c.name.toLowerCase().includes(q.toLowerCase()));
  }, [cats, q, picking, sel]);
  useEffect(() => { document.querySelector('.li.on')?.scrollIntoView({ block: 'nearest' }); }, [idx, items, open]);

  const map = e => /foreign/.test(e.message) ? t('inUse') : e.message;
  const order = ['name', 'alias', 'under'];
  const next = k => { const n = order[order.indexOf(k) + 1]; n ? refs.current[n]?.focus() : save(); };
  const ref = k => el => { refs.current[k] = el; };
  const enter = k => e => { if (e.key === 'Enter') { e.preventDefault(); next(k); } };

  function loadForEdit(c) { setSel(c); setQ(''); setErr(''); setMsg(''); setOpen(false); setF({ name: c.name, alias: c.alias || '', parent_id: c.parent_id || '' }); setTimeout(() => refs.current.alias?.focus(), 30); }
  function chooseUnder(c) { setF({ ...f, parent_id: c.id }); setOpen(false); setQ(''); setIdx(0); setTimeout(() => refs.current[c.id === '' ? 'accept' : 'under']?.focus(), 30); }
  const nav = choose => e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { setQ(''); setIdx(0); setOpen(true); return; }
      setIdx(i => e.key === 'ArrowDown' ? Math.min(i + 1, items.length - 1) : Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && items[idx]) choose(items[idx]); else if (!picking) next('under');
    }
  };
  const pick = c => picking ? (mode === 'delete' ? doDelete(c) : loadForEdit(c)) : chooseUnder(c);

  async function save() {
    setErr(''); setMsg(''); if (picking) return;
    if (!f.name.trim()) return setErr(t('nameRequired'));
    if (f.parent_id === null) return setErr(t('underRequired'));
    const row = { name: f.name.trim(), alias: f.alias.trim() || null, parent_id: f.parent_id || null };
    const { error } = sel ? await supabase.from('item_categories').update(row).eq('id', sel.id) : await supabase.from('item_categories').insert(row);
    if (error) return setErr(map(error));
    setMsg(`${t('groupSaved')}: ${row.name || sel.name}`); setSel(null); setF(blank); setQ(''); await load(); setTimeout(() => refs.current.name?.focus(), 30);
  }
  async function doDelete(c) { c = c || sel; if (!c) return; setErr(''); setMsg('');
    if (!confirm(`${t('confirmDeleteItem')} "${c.name}"?`)) return;
    const { error } = await supabase.from('item_categories').delete().eq('id', c.id);
    if (error) return setErr(map(error));
    setMsg(`${t('groupDeleted')}: ${c.name}`); setSel(null); setF(blank); setQ(''); load();
  }
  const quit = () => r.push('/jewellery');
  act.current = { save, doDelete, quit, open, closeList: () => setOpen(false) };
  useEffect(() => {
    const k = e => {
      if (e.key === 'Escape') { e.preventDefault(); act.current.open ? act.current.closeList() : act.current.quit(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); act.current.save(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); act.current.doDelete(); }
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);

  const parent = f.parent_id ? byId[f.parent_id] : null;
  const upar = parent ? (parent.parent_id ? byId[parent.parent_id]?.name : t('primary')) : '';
  const title = mode === 'alter' ? t('groupAlteration') : mode === 'delete' ? t('groupDeletion') : t('groupCreation');
  return (<JShell title={title} company={b.tenant?.name}>
    <div className="tg">
      <div className="tgt"><span>{title}</span><b>{b.tenant?.name}</b><span>Ctrl + M</span></div>
      <div className="tgb">
        <div className="tgl">
          <div className="fr"><label>{t('nameLabel')}</label><span>:</span>
            <input className="tf big" ref={ref('name')} autoComplete="off" value={picking ? q : f.name}
              onChange={e => picking ? (setQ(e.target.value), setIdx(0), setOpen(true)) : setF({ ...f, name: capFirst(e.target.value) })}
              onBlur={() => picking && setOpen(false)} onKeyDown={picking ? nav(pick) : enter('name')} /></div>
          {picking && <div className="hint">{mode === 'delete' ? t('selectDelete') : t('selectAlter')}</div>}
          <div className="fr"><label><i>{t('aliasLabel')}</i></label><span>:</span>
            <input className="tf" ref={ref('alias')} autoComplete="off" disabled={picking} value={f.alias} onChange={e => setF({ ...f, alias: e.target.value })} onKeyDown={enter('alias')} /></div>
          <div className="fr" style={{ marginTop: 34 }}><label>{t('under')}</label><span>:</span>
            <input className="tf big" ref={ref('under')} autoComplete="off" disabled={picking}
              value={open ? q : parent ? parent.name : f.parent_id === '' ? t('primary') : ''}
              onFocus={e => e.target.select()} onBlur={() => setOpen(false)}
              onChange={e => { setQ(e.target.value); setIdx(0); setOpen(true); }} onKeyDown={nav(chooseUnder)} /></div>
          <div className="sub">{upar && `(${upar})`}</div>
          {err && <div className="err">{err}</div>}{msg && <div className="ok">{msg}</div>}
        </div>
        {open && <div className="tgr"><div className="lh">{t('listOfGroups')}</div>
          <div className="ll">{items.map((c, i) => <div key={c.id || 'primary'} className={'li' + (i === idx ? ' on' : '')} onMouseDown={e => e.preventDefault()} onClick={() => pick(c)}>{c.name}</div>)}
            {!items.length && <div className="li muted">{t('noEntries')}</div>}</div></div>}
      </div>
      <div className="tgk">
        <button className="tk" title="Esc" onClick={quit}><u>Q</u>: {t('quitKey')}</button>
        <button className="tk" ref={ref('accept')} title="Ctrl + A" disabled={picking} onClick={save}><u>A</u>: {t('accept')}</button>
        <button className="tk" title="Ctrl + D" disabled={!sel} onClick={() => doDelete()}><u>D</u>: {t('delete')}</button>
      </div>
    </div>
  </JShell>);
}