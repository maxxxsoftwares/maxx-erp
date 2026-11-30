'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { supabase } from '../lib/supabase';
import { useT } from '../lib/i18n';
const inr = v => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 0 });

function Cell({ title, r, dir }) {
  const diff = r && r.close > 0 ? r.ltp - r.close : 0, pct = r && r.close > 0 ? diff / r.close * 100 : 0, sg = diff > 0 ? '+' : '';
  const col = diff > 0 ? '#059669' : diff < 0 ? '#dc2626' : '#64748b', tick = dir > 0 ? '#059669' : dir < 0 ? '#dc2626' : '#b45309';
  return (<div className="rcell"><div className="rt">{title}</div>
    <div className="rv" style={{ color: tick }}>{r ? '₹ ' + inr(r.ltp) : '₹ --,--'} <small>{dir > 0 ? '▲' : dir < 0 ? '▼' : ''}</small></div>
    {r && <><div className="rc" style={{ color: col }}>{sg}₹{inr(diff)} ({sg}{pct.toFixed(2)}%)</div>
      <div className="rs">H: {inr(r.high)} | L: {inr(r.low)} | Prev: {inr(r.close)}</div></>}</div>);
}

function RateCell({ label, rate, color = '#1e293b' }) {
  return (
    <div className="rcell rate-cell" style={{ flex: '0 0 auto', minWidth: 90, borderLeft: '1px solid #e2e8f0', padding: '0 8px' }}>
      <div className="rt" style={{ fontSize: 10, color: '#64748b', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{label}</div>
      <div className="rv" style={{ fontSize: 13, fontWeight: 700, color, whiteSpace: 'nowrap' }}>{rate ? '₹ ' + inr(rate) : '₹ --'}</div>
    </div>
  );
}

// Big dashboard card matching the mobile MCX price layout
function McxCard({ title, r, accent, changeColor }) {
  const { t } = useT();
  const diff = r && r.close > 0 ? r.ltp - r.close : 0, pct = r && r.close > 0 ? diff / r.close * 100 : 0, sg = diff > 0 ? '+' : '';
  const col = changeColor || (diff > 0 ? '#059669' : diff < 0 ? '#dc2626' : '#64748b');
  const today = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return (
    <div style={{
      background: '#0f172a', borderRadius: 10, padding: 14, color: '#fff',
      borderLeft: `4px solid ${accent}`, minHeight: 210, display: 'flex', flexDirection: 'column', justifyContent: 'space-between'
    }}>
      <div>
        <div style={{ fontSize: 17, fontWeight: 700 }}>{title} {today}</div>
        <div style={{ fontSize: 30, fontWeight: 800, marginTop: 8 }}>{r ? '₹ ' + inr(r.ltp) : '₹ --,--'}</div>
        {r && <div style={{ fontSize: 14, marginTop: 8, color: col }}>{sg + diff.toFixed(1) + ' (' + sg + pct.toFixed(2) + '%)'}</div>}
      </div>
      {r && <div style={{ display: 'flex', gap: 24, fontSize: 12.5, color: '#94a3b8', marginTop: 10 }}>
        <div><span style={{ color: '#e2e8f0' }}>O:</span> {inr(r.open)}</div>
        <div><span style={{ color: '#e2e8f0' }}>H:</span> {inr(r.high)}</div>
        <div><span style={{ color: '#e2e8f0' }}>L:</span> {inr(r.low)}</div>
      </div>}
    </div>
  );
}

// Push button card of the same size, placed alongside Silver
function PushButtonCard({ onPush, pushing }) {
  const { t } = useT();
  return (
    <div style={{
      background: '#0f172a', borderRadius: 10, padding: 14, minHeight: 210,
      display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', color: '#fff',
      borderLeft: '4px solid #16a34a'
    }}>
      <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 10 }}>Push to All</div>
      <button onClick={onPush} disabled={pushing} style={{
        padding: '10px 22px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: 6, fontSize: 14, fontWeight: 600, cursor: pushing ? 'not-allowed' : 'pointer', opacity: pushing ? 0.7 : 1, whiteSpace: 'nowrap'
      }}>
        {pushing ? t('pushing') : t('pushToAllPOS')}
      </button>
    </div>
  );
}

export default function RateStrip() {
  const { t } = useT(); const path = usePathname(); const [d, setD] = useState(null); const prev = useRef({}), dir = useRef({});
  const [role, setRole] = useState('');
  const [pushing, setPushing] = useState(false);
  const [settings, setSettings] = useState({ gold_badla: 0, silver_badla: 0, fetch_interval_sec: 30 });
  const [fetchIntervalMs, setFetchIntervalMs] = useState(30000);
  const [computedRates, setComputedRates] = useState({});
  const [mob, setMob] = useState(typeof window !== 'undefined' && window.innerWidth < 900);

  useEffect(() => {
    const onResize = () => setMob(window.innerWidth < 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        supabase.from('profiles').select('role').eq('id', user.id).single()
          .then(({ data }) => data?.role && setRole(data.role));
      }
    });
  }, []);

  useEffect(() => {
    let on = true;
    const fetchSettings = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch('/api/settings/mcx-watcher', { headers: { Authorization: 'Bearer ' + (session?.access_token || '') } });
        if (res.ok) {
          const j = await res.json();
          if (j.settings && on) {
            setSettings({ gold_badla: j.settings.gold_badla || 0, silver_badla: j.settings.silver_badla || 0 });
            setFetchIntervalMs((j.settings.fetch_interval_sec || 30) * 1000);
          }
        }
      } catch {}
    };
    fetchSettings();
    const timer = setInterval(fetchSettings, 30000);
    return () => { on = false; clearInterval(timer); };
  }, []);

  useEffect(() => {
    let on = true, timer;
    const tick = async () => {
      let out = { status: 'offline' };
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch('/api/rates', { headers: { Authorization: 'Bearer ' + (session?.access_token || '') } });
        if (res.ok) out = await res.json();
      } catch {}
      ['gold', 'silver'].forEach(k => { const r = out[k]; if (!r) return; const p = prev.current[k]; if (p !== undefined && r.ltp !== p) dir.current[k] = r.ltp > p ? 1 : -1; prev.current[k] = r.ltp; });
      if (out.gold || out.silver) { try { localStorage.setItem('liveRates', JSON.stringify({ gold: out.gold?.ltp, silver: out.silver?.ltp })); } catch {} }
      if (on) { setD({ ...out, dir: { ...dir.current } }); timer = setTimeout(tick, fetchIntervalMs); }
    };
    tick(); return () => { on = false; clearTimeout(timer); };
  }, [fetchIntervalMs]);

  useEffect(() => {
    if (!d?.gold?.ltp) { setComputedRates({}); return; }
    const g = d.gold.ltp;
    const s = d.silver?.ltp || 0;
    const goldBadla = settings.gold_badla || 0;
    const silverBadla = settings.silver_badla || 0;

    const effGold10g = g + goldBadla;
    const pureGold1g = (effGold10g / 10) / 0.995;

    const rates = {
      '24K': Math.ceil(pureGold1g / 100) * 100,
      '22K': Math.ceil(pureGold1g * 0.916 / 100) * 100,
      '20K': Math.ceil(pureGold1g * 0.833 / 100) * 100,
      '18K': Math.ceil(pureGold1g * 0.750 / 100) * 100,
    };
    if (s > 0) {
      const effSilver1kg = s + silverBadla;
      rates['Silver 999'] = Math.ceil(effSilver1kg / 1000);
    }
    setComputedRates(rates);
  }, [d?.gold?.ltp, d?.silver?.ltp, settings]);

  const live = d?.status === 'live';

  const pushToAll = async () => {
    if (pushing || !d?.gold?.ltp) return;
    setPushing(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/rates/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') },
        body: JSON.stringify({ reason: 'manual', gold_mcx_995: d.gold.ltp, silver_mcx: d.silver?.ltp })
      });
      if (!res.ok) throw new Error((await res.json()).error || 'Push failed');
      alert(t('broadcastSuccess'));
    } catch (e) {
      alert(e.message);
    } finally {
      setPushing(false);
    }
  };

  // Mobile dashboard view: big Gold card, big Silver card, same-size push button beside Silver
  if (mob) {
    const live = d?.status === 'live';
    const statusCol = live ? '#059669' : d?.status === 'stale' ? '#b45309' : '#dc2626';
    const g = d?.gold; const s = d?.silver;
    const gDiff = g ? g.ltp - (g.close || g.ltp) : 0;
    const sDiff = s ? s.ltp - (s.close || s.ltp) : 0;
    const gPct = g && g.close ? (gDiff / g.close * 100) : 0;
    const sPct = s && s.close ? (sDiff / s.close * 100) : 0;
    const gCol = gDiff >= 0 ? '#059669' : '#dc2626';
    const sCol = sDiff >= 0 ? '#059669' : '#dc2626';
    const inr0 = v => Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
    return (
      <div className="rbar" style={{ display: 'flex', flexDirection: 'column', gap: 6, background: '#f8fafc', borderRadius: 8, padding: '8px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: statusCol, fontWeight: 700, fontSize: 13 }}>
          <span style={{ fontSize: 16 }}>⚡</span>
          <span>{live ? t('mcxLive') : (d?.status === 'stale' ? t('mcxStale') : t('offline'))}</span>
          {d?.error && !live && <small style={{ color: '#64748b', fontWeight: 400, fontSize: 11, maxWidth: 180, whiteSpace: 'normal', marginLeft: 6 }}>{String(d.error).slice(0, 80)}</small>}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <div style={{ flex: 1, fontWeight: 600 }}>{t('gold').toUpperCase()} (10g) 995</div>
          <div style={{ textAlign: 'right', fontWeight: 700 }}>₹ {inr0(g?.ltp)}</div>
          <div style={{ textAlign: 'right', color: gCol, fontWeight: 600, minWidth: 72, fontSize: 12 }}>
            {gDiff >= 0 ? '+' : ''}{gDiff.toFixed(2)} ({gDiff >= 0 ? '+' : ''}{gPct.toFixed(2)}%)
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 13, borderTop: '1px solid #e2e8f0', paddingTop: 6 }}>
          <div style={{ flex: 1, fontWeight: 600 }}>{t('silver').toUpperCase()} (1kg)</div>
          <div style={{ textAlign: 'right', fontWeight: 700 }}>₹ {inr0(s?.ltp)}</div>
          <div style={{ textAlign: 'right', color: sCol, fontWeight: 600, minWidth: 72, fontSize: 12 }}>
            {sDiff >= 0 ? '+' : ''}{sDiff.toFixed(2)} ({sDiff >= 0 ? '+' : ''}{sPct.toFixed(2)}%)
          </div>
        </div>
        <button onClick={pushToAll} disabled={pushing || !g?.ltp} style={{
          width: '100%', padding: '10px 14px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: 6, fontSize: 14, fontWeight: 600, cursor: pushing ? 'not-allowed' : 'pointer', opacity: pushing ? 0.8 : 1
        }}>
          {pushing ? t('pushing') : t('pushToAllPOS')}
        </button>
        {computedRates['24K'] && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, marginTop: 6 }}>
            <RateCell label={t('gold24k')} rate={computedRates['24K']} color="#166534" />
            <RateCell label={t('gold22k')} rate={computedRates['22K']} color="#166534" />
            <RateCell label={t('gold20k')} rate={computedRates['20K']} color="#166534" />
            <RateCell label={t('gold18k')} rate={computedRates['18K']} color="#166534" />
            {computedRates['Silver 999'] && <RateCell label={t('silver999')} rate={computedRates['Silver 999']} color="#334155" />}
            <div style={{ gridColumn: 'span 2' }} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rbar" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {/* Row 1: Live MCX Prices */}
      <div className="rbar rates-row-1" style={{ flexWrap: 'wrap', gap: 8, background: '#f8fafc', borderRadius: 8, padding: '8px 12px' }}>
        <div className="rcell" style={{ flex: '0 0 auto' }} title={d?.error || ''}>
          <b style={{ color: d ? (live ? '#059669' : d.status === 'stale' ? '#b45309' : '#dc2626') : '#64748b', fontSize: 13 }}>
            ⚡ {!d ? t('connecting') : live ? t('mcxLive') : d.status === 'stale' ? t('mcxStale') : t('offline')}
          </b>
          {d?.error && !live && <small style={{ color: '#64748b', maxWidth: 220, whiteSpace: 'normal', display: 'block', marginTop: 2 }}>{String(d.error).slice(0, 90)}</small>}
        </div>
        <Cell title={`${t('gold').toUpperCase()} (10g) 995`} r={d?.gold} dir={d?.dir?.gold} />
        <Cell title={`${t('silver').toUpperCase()} (1kg)`} r={d?.silver} dir={d?.dir?.silver} />
        {['owner', 'manager'].includes(role) && d?.gold?.ltp && (
          <button className="rbtn" onClick={pushToAll} disabled={pushing} style={{
            marginLeft: 8, padding: '4px 10px', background: '#16a34a', color: '#fff',
            border: 'none', borderRadius: 4, fontSize: 12, fontWeight: 600, cursor: pushing ? 'not-allowed' : 'pointer',
            opacity: pushing ? 0.7 : 1, whiteSpace: 'nowrap'
          }}>
            {pushing ? t('pushing') : t('pushToAllPOS')}
          </button>
        )}
      </div>

      {/* Row 2: Computed Selling Rates */}
      {computedRates['24K'] && (
        <div className="rbar rates-row-2" style={{ flexWrap: 'wrap', gap: 4, background: '#f0fdf4', borderRadius: 8, padding: '6px 8px', border: '1px solid #bbf7d0' }}>
          <RateCell label={t('gold24k')} rate={computedRates['24K']} color="#166534" />
          <RateCell label={t('gold22k')} rate={computedRates['22K']} color="#166534" />
          <RateCell label={t('gold20k')} rate={computedRates['20K']} color="#166534" />
          <RateCell label={t('gold18k')} rate={computedRates['18K']} color="#166534" />
          {computedRates['Silver 999'] && <RateCell label={t('silver999')} rate={computedRates['Silver 999']} color="#334155" />}
        </div>
      )}
    </div>
  );
}
