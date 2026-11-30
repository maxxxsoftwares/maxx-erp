'use client';
import { useEffect, useState, useRef } from 'react';
import { supabase } from '../../../lib/supabase';
import { useT } from '../../../lib/i18n';

export default function McxWatcherSettings() {
  const { t } = useT();
  const [f, setF] = useState({
    live_feed_enabled: false,
    fetch_interval_sec: 30,
    push_interval_sec: 60,
    swing_limit: 200,
    auto_broadcast: true,
    gold_badla: 0,
    silver_badla: 0,
    old_gold_diff: 150
  });
  const [live, setLive] = useState({ gold: null, silver: null, status: 'connecting' });
  const [computed, setComputed] = useState({});
  const [broadcast, setBroadcast] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [pulseTimer, setPulseTimer] = useState(null);
  const prevLive = useRef({});

  const call = async (method, body) => {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/settings/mcx-watcher', {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') },
      body: body ? JSON.stringify(body) : undefined
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || t('error'));
    return j;
  };

  // Fetch live MCX rates (owner/manager only)
  const fetchLive = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/rates/live', { headers: { Authorization: 'Bearer ' + (session?.access_token || '') } });
      const j = await res.json();
      if (res.ok) setLive(j);
    } catch {}
  };

  // Fetch published POS rates and broadcast pulse
  const fetchPublished = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/rates/published', { headers: { Authorization: 'Bearer ' + (session?.access_token || '') } });
      const j = await res.json();
      if (res.ok) {
        setComputed(j.rates || {});
        setBroadcast(j.broadcast);
      }
    } catch {}
  };

  // Poll live rates and broadcast pulse
  useEffect(() => {
    let on = true;
    let liveTimer, publishedTimer, pulseTimerLocal;

    const pollLive = async () => {
      await fetchLive();
      if (on) liveTimer = setTimeout(pollLive, 5000);
    };

    const pollPublished = async () => {
      await fetchPublished();
      if (on) publishedTimer = setTimeout(pollPublished, 8000);
    };

    const pollPulse = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const v = broadcast?.version || 0;
        const res = await fetch(`/api/rates/broadcast-pulse?since=${v}`, { headers: { Authorization: 'Bearer ' + (session?.access_token || '') } });
        const j = await res.json();
        if (j.has_update && on) {
          await fetchPublished();
        }
      } catch {}
      if (on) pulseTimerLocal = setTimeout(pollPulse, 3000);
    };

    fetchLive();
    fetchPublished();
    liveTimer = setTimeout(pollLive, 5000);
    publishedTimer = setTimeout(pollPublished, 8000);
    pulseTimerLocal = setTimeout(pollPulse, 3000);

    return () => {
      on = false;
      clearTimeout(liveTimer);
      clearTimeout(publishedTimer);
      clearTimeout(pulseTimerLocal);
    };
  }, [broadcast?.version]);

  // Load watcher settings
  useEffect(() => {
    call('GET').then(j => {
      if (j.settings) setF(j.settings);
      setReady(true);
    }).catch(e => { setErr(e.message); setReady(true); });
  }, []);

  const setVal = k => e => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setF({ ...f, [k]: v });
  };

  const run = async (fn) => {
    setBusy(true); setErr(''); setMsg('');
    try { await fn(); } catch (x) { setErr(x.message); }
    setBusy(false);
  };

  const save = () => run(async () => {
    await call('PUT', f);
    setMsg(t('waSaved'));
  });

  const refresh = () => run(async () => {
    await fetchLive();
    setMsg('Refreshed');
  });

  const forcePush = () => run(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/rates/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session?.access_token || '') },
      body: JSON.stringify({ reason: 'manual' })
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error);
    setMsg(t('broadcastSuccess'));
    await fetchPublished();
  });

  const recompute = () => {
    const g = live.gold?.ltp || 0;
    const s = live.silver?.ltp || 0;
    if (g <= 0) return;

    const effGold10g = g + Number(f.gold_badla);
    const pureGold1g = (effGold10g / 10) / 0.995;

    const rates = {
      GOLD_SELL: {
        '24K': Math.round(pureGold1g * 100) / 100,
        '22K': Math.round(pureGold1g * 0.916 * 100) / 100,
        '20K': Math.round(pureGold1g * 0.833 * 100) / 100,
        '18K': Math.round(pureGold1g * 0.750 * 100) / 100
      },
      GOLD_BUY_OLD: {
        '24K': Math.max(0, Math.round((pureGold1g - Number(f.old_gold_diff)) * 100) / 100),
        '22K': Math.max(0, Math.round((pureGold1g * 0.916 - Number(f.old_gold_diff) * 0.916) * 100) / 100),
        '20K': Math.max(0, Math.round((pureGold1g * 0.833 - Number(f.old_gold_diff) * 0.833) * 100) / 100),
        '18K': Math.max(0, Math.round((pureGold1g * 0.750 - Number(f.old_gold_diff) * 0.750) * 100) / 100)
      },
      SILVER_SELL: {}
    };

    if (s > 0) {
      const effSilver1kg = s + Number(f.silver_badla);
      rates.SILVER_SELL['999'] = Math.round((effSilver1kg / 1000) * 100) / 100;
    }

    setComputed(rates);
  };

  useEffect(() => { recompute(); }, [live.gold?.ltp, live.silver?.ltp, f.gold_badla, f.silver_badla, f.old_gold_diff]);

  const inr = v => Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const liveStatusColor = live.status === 'live' ? '#059669' : live.status === 'stale' ? '#b45309' : live.status === 'offline' ? '#dc2626' : '#64748b';

  if (!ready) return <div className="wrap"><p className="muted">{t('loading')}</p></div>;

  return (
    <div className="wrap">
      <h1>{t('mcxWatcher')}</h1>

      {/* Live MCX Feed Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        <div className="card" style={{ borderLeft: `4px solid ${liveStatusColor}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <b>{t('mcxGold995')}</b>
            <span style={{ color: liveStatusColor, fontSize: 12, fontWeight: 600 }}>
              {live.status === 'live' ? '🟢 LIVE' : live.status === 'stale' ? '🟡 STALE' : live.status === 'offline' ? '🔴 OFFLINE' : '🔄 CONNECTING'}
            </span>
          </div>
          <div style={{ fontSize: 28, fontWeight: 700, color: '#1e293b' }}>
            ₹ {live.gold?.ltp ? inr(live.gold.ltp) : '--,--'}
          </div>
          <div className="muted" style={{ fontSize: 13 }}>
            {t('highLow')}: {live.gold?.high ? inr(live.gold.high) : '--'} / {live.gold?.low ? inr(live.gold.low) : '--'}
            {live.gold?.close && <span> | Prev: {inr(live.gold.close)}</span>}
          </div>
        </div>

        <div className="card" style={{ borderLeft: `4px solid ${liveStatusColor}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <b>{t('mcxSilver999')}</b>
            <span style={{ color: liveStatusColor, fontSize: 12, fontWeight: 600 }}>
              {live.status === 'live' ? '🟢 LIVE' : live.status === 'stale' ? '🟡 STALE' : live.status === 'offline' ? '🔴 OFFLINE' : '🔄 CONNECTING'}
            </span>
          </div>
          <div style={{ fontSize: 28, fontWeight: 700, color: '#1e293b' }}>
            ₹ {live.silver?.ltp ? inr(live.silver.ltp) : '--,--'}
          </div>
          <div className="muted" style={{ fontSize: 13 }}>
            {t('highLow')}: {live.silver?.high ? inr(live.silver.high) : '--'} / {live.silver?.low ? inr(live.silver.low) : '--'}
            {live.silver?.close && <span> | Prev: {inr(live.silver.close)}</span>}
          </div>
        </div>
      </div>

      {/* Watcher Settings */}
      <form className="card" onSubmit={e => { e.preventDefault(); save(); }}>
        <h3 style={{ marginBottom: 16 }}>{t('autoPushSettings')}</h3>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
          <label className="lg-rem">
            <input type="checkbox" checked={f.live_feed_enabled} onChange={setVal('live_feed_enabled')} disabled={busy} />
            {t('enableLiveFeed')}
          </label>
          <label className="lg-rem">
            <input type="checkbox" checked={f.auto_broadcast} onChange={setVal('auto_broadcast')} disabled={busy} />
            {t('enableAutoBroadcast')}
          </label>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
          <label>
            <span className="muted" style={{ fontSize: 12 }}>{t('fetchIntervalLabel')}</span>
            <input type="number" min="10" max="3600" value={f.fetch_interval_sec} onChange={setVal('fetch_interval_sec')} disabled={busy} className="sg-in" style={{ width: '100%', marginTop: 4 }} />
          </label>
          <label>
            <span className="muted" style={{ fontSize: 12 }}>{t('pushIntervalLabel')}</span>
            <input type="number" min="10" max="3600" value={f.push_interval_sec} onChange={setVal('push_interval_sec')} disabled={busy} className="sg-in" style={{ width: '100%', marginTop: 4 }} />
          </label>
          <label>
            <span className="muted" style={{ fontSize: 12 }}>{t('swingThresholdLabel')}</span>
            <input type="number" step="0.01" min="10" max="10000" value={f.swing_limit} onChange={setVal('swing_limit')} disabled={busy} className="sg-in" style={{ width: '100%', marginTop: 4 }} />
          </label>
        </div>

        <hr style={{ margin: '16px 0', borderColor: '#e2e8f0' }} />

        <h3 style={{ marginBottom: 16 }}>{t('badlaSettings')}</h3>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginBottom: 16 }}>
          <label>
            <span className="muted" style={{ fontSize: 12 }}>{t('goldBadlaLabel')}</span>
            <input type="number" step="0.01" min="-50000" max="50000" value={f.gold_badla} onChange={setVal('gold_badla')} disabled={busy} className="sg-in" style={{ width: '100%', marginTop: 4 }} />
          </label>
          <label>
            <span className="muted" style={{ fontSize: 12 }}>{t('silverBadlaLabel')}</span>
            <input type="number" step="0.01" min="-50000" max="50000" value={f.silver_badla} onChange={setVal('silver_badla')} disabled={busy} className="sg-in" style={{ width: '100%', marginTop: 4 }} />
          </label>
          <label>
            <span className="muted" style={{ fontSize: 12 }}>{t('oldGoldDiffLabel')}</span>
            <input type="number" step="0.01" min="0" max="2000" value={f.old_gold_diff} onChange={setVal('old_gold_diff')} disabled={busy} className="sg-in" style={{ width: '100%', marginTop: 4 }} />
          </label>
        </div>

        {err && <div className="err" role="alert" style={{ marginBottom: 12 }}>{err}</div>}
        {msg && <div className="ok" style={{ marginBottom: 12 }}>{msg}</div>}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button type="submit" className="full gold" disabled={busy} style={{ flex: 1, minWidth: 180 }}>
            {t('save')}
          </button>
          <button type="button" className="full" onClick={refresh} disabled={busy} style={{ minWidth: 150 }}>
            {t('refreshNow')}
          </button>
          <button type="button" className="full" style={{ background: '#16a34a', minWidth: 200 }} onClick={forcePush} disabled={busy || !live.gold?.ltp}>
            ⚡ {t('forcePushAllPOS')}
          </button>
        </div>
      </form>

      {/* Computed Rates Display */}
      <div className="card" style={{ marginTop: 20 }}>
        <h3 style={{ marginBottom: 16 }}>{t('computedRates')}</h3>

        {/* Selling Rates */}
        <div style={{ marginBottom: 20 }}>
          <h4 style={{ color: '#16a34a', marginBottom: 12 }}>{t('sellingRates')}</h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            {computed.GOLD_SELL && Object.entries(computed.GOLD_SELL).map(([purity, rate]) => (
              <div key={purity} className="rate-box" style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: 12 }}>
                <div className="muted" style={{ fontSize: 12, fontWeight: 600 }}>{t(`gold${purity.replace('K','k')}`) || purity}</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: '#166534' }}>₹ {inr(rate)}</div>
                <div className="muted" style={{ fontSize: 11 }}>{t('ratePerGram')}</div>
              </div>
            ))}
            {computed.SILVER_SELL && Object.entries(computed.SILVER_SELL).map(([purity, rate]) => (
              <div key={purity} className="rate-box" style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: 12 }}>
                <div className="muted" style={{ fontSize: 12, fontWeight: 600 }}>{t('silver999')}</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: '#334155' }}>₹ {inr(rate)}</div>
                <div className="muted" style={{ fontSize: 11 }}>{t('ratePerGram')}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Buying Rates */}
        <div>
          <h4 style={{ color: '#e11d48', marginBottom: 12 }}>{t('buyingRates')}</h4>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            {computed.GOLD_BUY_OLD && Object.entries(computed.GOLD_BUY_OLD).map(([purity, rate]) => (
              <div key={purity} className="rate-box" style={{ background: '#fdf2f8', border: '1px solid #fbcfe8', borderRadius: 8, padding: 12 }}>
                <div className="muted" style={{ fontSize: 12, fontWeight: 600 }}>{t(`oldGold${purity.replace('K','k')}`) || purity}</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: '#9f1239' }}>₹ {inr(rate)}</div>
                <div className="muted" style={{ fontSize: 11 }}>{t('ratePerGram')}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Published POS Rates (read-only for all roles) */}
      <div className="card" style={{ marginTop: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3>{t('posRates')}</h3>
          {broadcast && (
            <div className="muted" style={{ fontSize: 13 }}>
              {t('lastBroadcast')}: {new Date(broadcast.updated_at).toLocaleString()} · {t('source')}: {broadcast.last_reason} · v{broadcast.version}
            </div>
          )}
        </div>

        {Object.keys(computed).length === 0 ? (
          <p className="muted">{t('noRatesPublished')}</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl" style={{ minWidth: 600 }}>
              <thead>
                <tr>
                  <th>{t('metalType')}</th>
                  <th>{t('purity')}</th>
                  <th>{t('ratePerGram')}</th>
                  <th>{t('source')}</th>
                  <th>{t('publishedAt')}</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(computed).map(([metalType, purities]) =>
                  Object.entries(purities).map(([purity, rate]) => (
                    <tr key={`${metalType}-${purity}`}>
                      <td>{metalType}</td>
                      <td>{purity}</td>
                      <td>₹ {inr(rate)}</td>
                      <td><span className="badge" style={{ background: rateSourceColor(rate.source), color: '#fff' }}>{t(rateSourceKey(rate.source)) || rate.source}</span></td>
                      <td>{rate.published_at ? new Date(rate.published_at).toLocaleString() : '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function rateSourceColor(source) {
  switch (source) {
    case 'live_feed': return '#059669';
    case 'auto_interval': return '#2563eb';
    case 'auto_volatility': return '#dc2626';
    case 'manual': return '#7c3aed';
    case 'startup': return '#b45309';
    default: return '#64748b';
  }
}

function rateSourceKey(source) {
  switch (source) {
    case 'live_feed': return 'rateSourceLive';
    case 'auto_interval': return 'rateSourceAutoInterval';
    case 'auto_volatility': return 'rateSourceAutoVolatility';
    case 'manual': return 'rateSourceManual';
    case 'startup': return 'rateSourceStartup';
    default: return 'rateSource' + source;
  }
}