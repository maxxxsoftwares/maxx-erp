'use client';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useT } from '../../lib/i18n';

export default function Support() {
  const { t } = useT();
  const [list, setList] = useState([]);
  const [sel, setSel] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [body, setBody] = useState('');
  const [typing, setTyping] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newLedgers, setNewLedgers] = useState([]);
  const [newLoading, setNewLoading] = useState(false);
  const [unread, setUnread] = useState({});
  const [names, setNames] = useState({});
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const bottom = useRef();
  const scrollRef = useRef(null);

  const myAv = 'Y';
  const loadList = () => {
    supabase.from('messages').select('customer_id, body, created_at, sender_role, file_url, file_type, file_name').order('created_at', { ascending: false }).then(({ data }) => {
      const seen = new Set(), out = [];
      (data || []).forEach(m => { if (!seen.has(m.customer_id)) { seen.add(m.customer_id); out.push(m); } });
      setList(out);
    });
    supabase.rpc('unread_counts_staff').then(({ data }) => setUnread(Object.fromEntries((data || []).map(x => [x.customer_id, x.unread]))));
  };
  useEffect(() => { loadList(); const i = setInterval(loadList, 5000); return () => clearInterval(i); }, []);
  useEffect(() => { if (!sel) return; supabase.rpc('mark_thread_read_by_staff', { cust: sel }).then(loadList); let on = true;
    const load = () => supabase.from('messages').select('*').eq('customer_id', sel).order('created_at').then(({ data }) => { if (on) setMsgs(data || []); });
    load(); const i = setInterval(load, 4000); return () => { on = false; clearInterval(i); };
  }, [sel]);
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [msgs, sel]);
  useEffect(() => { const ids = [...new Set(list.map(x => x.customer_id))].filter(id => !names[id]); if (!ids.length) return;
    supabase.from('profiles').select('id,name').in('id', ids).then(({ data }) => setNames(n => ({ ...n, ...Object.fromEntries((data || []).map(x => [x.id, x.name])) }))); }, [list]);
  const time = (ts) => { if (!ts) return ''; const d = new Date(ts); return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
  const dateSep = (ts) => { if (!ts) return ''; const d = new Date(ts); const today = new Date(); if (d.toDateString() === today.toDateString()) return 'Today'; const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1); if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'; return d.toLocaleDateString(); };

  const send = async e => {
    e.preventDefault();
    if (!sel) return;
    if (!body.trim() && files.length === 0) return;
    setUploading(true);
    try {
      // Upload any attached files first
      let fileUrl = null, fileType = null, fileName = null;
      if (files.length > 0) {
        const form = new FormData();
        form.append('file', files[0]);
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch('/api/chat/upload', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + (session?.access_token || '') },
          body: form,
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || !j.ok) throw new Error(j.error || 'File upload failed');
        fileUrl = j.url; fileType = j.type; fileName = j.name;
      }

      const { error } = await supabase.rpc('send_staff_message', {
        to_customer: sel,
        body: body.trim(),
        file_url: fileUrl,
        file_type: fileType,
        file_name: fileName,
      });
      if (error) throw error;
      setBody(''); setFiles([]); setTyping(false); setUploading(false);
    } catch (err) {
      setUploading(false);
      alert(err.message || 'Send failed');
    }
  };

  const addFile = e => {
    const f = e.target.files?.[0];
    if (!f) return;
    const ok = ['image/png','image/jpeg','image/webp','image/gif','application/pdf'].includes(f.type);
    if (!ok) return alert('Use PNG, JPEG, WEBP, GIF images or PDF files');
    if (f.size > 10 * 1024 * 1024) return alert('File must be under 10 MB');
    setFiles([...files, f]);
    e.target.value = '';
  };
  const removeFile = i => setFiles(files.filter((_, x) => x !== i));

  const clearChat = async () => {
    if (!sel) return;
    if (!window.confirm('Clear this chat? This cannot be undone.')) return;
    const { error } = await supabase.from('messages').delete().eq('customer_id', sel);
    if (!error) { setMsgs([]); setList(list.map(x => x.customer_id === sel ? { ...x, body: '' } : x)); }
  };
  const loadNewLedgers = async () => {
    setNewLoading(true);
    try {
      const { data, error } = await supabase.from('ledgers').select('id, name, mobile, gstin').not('mobile', 'is', null).neq('mobile', '').order('name');
      if (!error) setNewLedgers(data || []);
    } catch {}
    setNewLoading(false);
  };
  const pickNew = (l) => { setSel(l.id); setShowNew(false); };
  const active = list.find(x => x.customer_id === sel);
  return (
    <div className="wrap" style={{ maxWidth: '100%', height: '100vh', display: 'flex', flexDirection: 'column', background: '#efece4', fontFamily: '-apple-system, system-ui, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' }}>
      <header style={{ background: '#075e54', color: '#fff', padding: '6px 12px', display: 'flex', alignItems: 'center', gap: 8, position: 'relative', zIndex: 10 }}>
        <button className="ghost" style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: 26, lineHeight: 1, padding: 0, marginRight: 6 }}>☰</button>
        <div style={{ width: 44, height: 44, borderRadius: 22, background: '#0b5e54', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: '#fff', flexShrink: 0 }}>M</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          {sel ? (
            <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div style={{ fontWeight: 600, fontSize: 17, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{names[sel] || 'Customer'}</div>
              <div style={{ fontSize: 13, opacity: 0.85, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Online · App notification</div>
            </div>
          ) : (
            <div style={{ fontWeight: 600, fontSize: 17 }}>Customer Chat</div>
          )}
        </div>
        <div style={{ display: 'flex', gap: 6, fontSize: 20, opacity: 0.9, position: 'relative' }}>
          <span title="Search" style={{ cursor: 'pointer' }}>🔍</span>
          <div style={{ position: 'relative', display: 'inline-block' }}>
            <button onClick={() => setMenuOpen(!menuOpen)} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', padding: 4, borderRadius: 6 }}>⋮</button>
            {menuOpen && (
              <div className="menu-wrap" style={{ position: 'absolute', right: 0, top: 34, background: '#fff', color: '#111', border: '1px solid #ddd', borderRadius: 8, minWidth: '170px', boxShadow: '0 4px 12px rgba(0,0,0,0.15)', zIndex: 25 }} onClick={e => e.stopPropagation()}>
                <button onClick={() => { clearChat(); setMenuOpen(false); }} style={{ width: '100%', textAlign: 'left', padding: '10px 14px', border: 'none', background: 'transparent', fontSize: 14, color: '#dc2626', cursor: 'pointer' }}>Clear chat</button>
                <button onClick={() => setMenuOpen(false)} style={{ width: '100%', textAlign: 'left', padding: '10px 14px', border: 'none', background: '#f0f0f0', fontSize: 14, color: '#111', cursor: 'pointer' }}>Cancel</button>
              </div>
            )}
          </div>
          <button onClick={() => { setShowNew(true); loadNewLedgers(); }} style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', padding: 4, borderRadius: 6 }}>+</button>
        </div>
      </header>

      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        {/* Sidebar */}
        <aside style={{ width: '340px', borderRight: '1px solid #dcdcdc', background: '#f0f0f0', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '8px 12px', borderBottom: '1px solid #dcdcdc' }}>
            <div style={{ position: 'relative' }}>
              <input type="text" placeholder="Search" style={{ width: '100%', padding: '8px 12px 8px 36px', borderRadius: 10, border: '1px solid #bbb', fontSize: 14, background: '#fff' }} />
              <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#666' }}>🔍</span>
            </div>
          </div>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {!list.length ? (
              <div style={{ padding: 24, color: '#666', fontSize: 14, textAlign: 'center' }}>{t('noCustomers')}</div>
            ) : (
              <div>
                {list.map(x => (
                  <div key={x.customer_id} onClick={() => setSel(x.customer_id)} style={{
                    display: 'flex', padding: '10px 12px', cursor: 'pointer', borderBottom: '1px solid #ececec',
                    background: sel === x.customer_id ? '#e7ffea' : 'transparent', position: 'relative',
                  }}>
                    <div style={{ width: 48, height: 48, borderRadius: 24, background: '#ccc', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: '#666', flexShrink: 0, marginRight: 10 }}>
                      {(names[x.customer_id] || 'C').charAt(0).toUpperCase()}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                        <div style={{ fontWeight: sel === x.customer_id ? 700 : 500, fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{names[x.customer_id] || 'Customer'}</div>
                        <div style={{ fontSize: 12, color: sel === x.customer_id ? '#075e54' : '#757575', marginLeft: 6, whiteSpace: 'nowrap' }}>{unread[x.customer_id] > 0 && <span style={{ background: '#075e54', color: '#fff', borderRadius: 10, padding: '1px 7px', fontSize: 11, fontWeight: 700 }}>{unread[x.customer_id]}</span>}</div>
                      </div>
                      <div style={{ fontSize: 13, color: sel === x.customer_id ? '#111' : '#666', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 4 }}>{x.body ? x.body.slice(0, 55) : ''}</div>
                    </div>
                    <div style={{ fontSize: 11.5, color: sel === x.customer_id ? '#075e54' : '#999', whiteSpace: 'nowrap', marginLeft: 8 }}>{time(x.created_at)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Chat area */}
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column', background: sel ? '#efece4' : 'transparent', position: 'relative' }}>
          {!sel ? (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#666' }}>
              <div style={{ fontSize: 64, opacity: 0.25, marginBottom: 14 }}>💬</div>
              <div style={{ fontSize: 18, fontWeight: 600 }}>{t('selectCustomer')}</div>
              <div style={{ fontSize: 13, color: '#888', marginTop: 6 }}>Select a customer to start chatting</div>
            </div>
          ) : (
            <>
              <div style={{ flex: 1, overflowY: 'auto', padding: '16px 10px', display: 'flex', flexDirection: 'column', gap: 6, ref: scrollRef }}>
                {msgs.length === 0 && (
                  <div style={{ alignSelf: 'center', padding: '12px 16px', fontSize: 13, color: '#666', background: '#fff', borderRadius: 20, border: '1px dashed #ddd' }}>Start conversation</div>
                )}
                {msgs.map(m => {
                  const me = m.sender_role === 'staff';
                  const isFile = m.file_url && m.file_type;
                  const isImage = isFile && m.file_type.startsWith('image/');
                  return (
                    <div key={m.id} style={{ display: 'flex', flexDirection: me ? 'row-reverse' : 'row', alignItems: 'flex-end', marginBottom: 4 }}>
                      {!me && <div style={{ width: 32, height: 32, borderRadius: 16, background: '#ccc', flexShrink: 0, marginRight: 8, marginTop: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: '#666', fontSize: 13 }}>{(names[sel] || 'C').charAt(0).toUpperCase()}</div>}
                      <div style={{ maxWidth: '68%', position: 'relative', display: 'flex', flexDirection: 'column' }}>
                        {isFile && (
                          <div style={{ marginBottom: 6 }}>
                            {isImage ? (
                              <img src={m.file_url} alt={m.file_name} style={{ maxWidth: '100%', maxHeight: 200, borderRadius: 10, display: 'block' }} />
                            ) : (
                              <div style={{ background: '#f0f0f0', borderRadius: 10, padding: '10px 14px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: '#075e54', border: '1px dashed #075e54' }}>
                                <span style={{ fontSize: 20 }}>📄</span>
                                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.file_name || 'Document'}</span>
                                <span style={{ marginLeft: 'auto', fontSize: 11, opacity: 0.6 }}>Tap to open</span>
                              </div>
                            )}
                          </div>
                        )}
                        <div style={{ padding: '9px 14px', borderRadius: me ? '16px 16px 2px 16px' : '16px 16px 16px 2px', background: me ? '#dcf8c6' : '#fff', color: '#000', boxShadow: me ? '0 1px 2px rgba(0,0,0,0.1)' : '0 1px 2px rgba(0,0,0,0.06)', position: 'relative' }}>
                          {m.body && <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 15, lineHeight: 1.45 }}>{m.body}</div>}
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, marginTop: 5 }}>
                            <span style={{ fontSize: 10.5, color: '#757575' }}>{time(m.created_at)}</span>
                            {me && (
                              <>
                                <span style={{ fontSize: 11.5, color: m.sender_role === 'staff' ? '#4caf50' : '#999', fontWeight: 700 }}>✔✔</span>
                                <span style={{ fontSize: 10, color: '#757575', marginLeft: 4 }}>App notification</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      {me && <div style={{ width: 32, height: 32, borderRadius: 16, background: '#ccc', flexShrink: 0, marginLeft: 8, marginTop: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: '#666', fontSize: 13 }}>Y</div>}
                    </div>
                  );
                })}
                {typing && <div style={{ alignSelf: 'flex-start', padding: '8px 12px', fontSize: 13, color: '#666' }}>typing...</div>}
                <div ref={bottom} /></div>
              <div style={{ padding: '10px 10px', borderTop: '1px solid #dcdcdc', background: sel ? '#efece4' : 'transparent' }}>
                <form onSubmit={send} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span style={{ fontSize: 18, opacity: 0.55, cursor: 'pointer' }}>{'😊'}</span>
                  <label style={{ fontSize: 18, opacity: 0.55, cursor: 'pointer' }}>{'📎'}
                    <input type="file" accept="image/*,.pdf" onChange={addFile} style={{ display: 'none' }} />
                  </label>
                  {files.length > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 8px', background: '#eef7ff', borderRadius: 20, fontSize: 12 }}>
                      <span style={{ fontSize: 14 }}>{files[0].type.startsWith('image/') ? '🖼️' : '📄'}</span>
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 140 }}>{files[0].name}</span>
                      <button type="button" onClick={() => removeFile(0)} style={{ background: 'transparent', border: 'none', color: '#dc2626', cursor: 'pointer', fontSize: 14, padding: 0 }}>✕</button>
                    </div>
                  )}
                  <input style={{ flex: 1, padding: '11px 16px', borderRadius: 26, border: '1px solid #ddd', fontSize: 14, outline: 'none', background: '#fff' }} placeholder={t('typeMessage')} value={body} onChange={e => { setBody(e.target.value); setTyping(!!e.target.value.trim()); }} onBlur={() => setTyping(false)} />
                  <button type="submit" style={{ background: '#075e54', border: 'none', color: '#fff', borderRadius: '50%', width: 46, height: 46, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: ((!body.trim() && files.length === 0) || !sel || uploading) ? 'not-allowed' : 'pointer', opacity: ((!body.trim() && files.length === 0) || !sel || uploading) ? 0.45 : 1 }} disabled={!sel || uploading}>{'✉️'}</button>
                </form>
                {uploading && <div style={{ marginTop: 6, fontSize: 12, color: '#075e54' }}>Uploading file…</div>}
              </div>
            </>
          )}
        </main>
      </div>

      {showNew && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000 }} onClick={() => setShowNew(false)}>
          <div style={{ background: '#fff', borderRadius: 12, width: 'min(560px, 92vw)', maxHeight: '85vh', display: 'flex', flexDirection: 'column', boxShadow: '0 10px 40px rgba(0,0,0,0.25)' }} onClick={e => e.stopPropagation()}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #eee', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontWeight: 700, fontSize: 17 }}>New Message</div>
              <button onClick={() => setShowNew(false)} style={{ background: 'none', border: 'none', fontSize: 24, color: '#666', cursor: 'pointer', lineHeight: 1 }}>✕</button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: 12 }}>
              {newLoading ? (
                <div style={{ padding: 24, color: '#666', textAlign: 'center' }}>Loading customers…</div>
              ) : newLedgers.length === 0 ? (
                <div style={{ padding: 24, color: '#666', textAlign: 'center' }}>No customers with mobile numbers found.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {newLedgers.map(l => (
                    <button key={l.id} onClick={() => pickNew(l)} style={{
                      display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', border: 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer', borderRadius: 8,
                      '&:hover': { background: '#f5f5f5' },
                    }}>
                      <div style={{ width: 40, height: 40, borderRadius: 20, background: '#075e54', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, flexShrink: 0 }}>{(l.name || 'C').charAt(0).toUpperCase()}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.name}</div>
                        <div style={{ fontSize: 12.5, color: '#666', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.mobile}</div>
                        {l.gstin && <div style={{ fontSize: 11.5, color: '#075e54', marginTop: 2 }}>{l.gstin}</div>}
                      </div>
                      <span style={{ fontSize: 14, color: '#075e54' }}>▸</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div style={{ padding: 12, borderTop: '1px solid #eee', textAlign: 'center' }}>
              <button onClick={() => setShowNew(false)} style={{ background: '#075e54', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 20px', fontSize: 14, cursor: 'pointer' }}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
