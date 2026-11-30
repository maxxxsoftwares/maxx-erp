'use client';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { useBooks, money, n2, today } from '../../../lib/acc';
import { useT } from '../../../lib/i18n';
import Shell from '../shell';

const IN = (v) => Math.round((+v || 0) * 100) / 100;

export default function BalanceSheet() {
  const { t } = useT();
  const b = useBooks();
  const [upto, setUpto] = useState('');
  const [tb, setTb] = useState([]);
  const [view, setView] = useState('main'); // 'main' | 'detail'
  const [detail, setDetail] = useState(null); // { key, label, ledgers: [{name,debit,credit,close}] }
  const [open, setOpen] = useState({}); // group id -> true (expanded)

  useEffect(() => {
    if (!b.ready) return;
    supabase
      .rpc('trial_balance', { upto: upto || null })
      .then(({ data }) => setTb(data || []));
  }, [b.ready, upto]);
  useEffect(() => {
    const pr = e => { if (e.detail.handled) return; window.print(); e.detail.handled = true; };
    const dt = e => { if (e.detail.handled) return; setView('main'); e.detail.handled = true; };
    window.addEventListener('maxx:print', pr); window.addEventListener('maxx:detail', dt);
    return () => { window.removeEventListener('maxx:print', pr); window.removeEventListener('maxx:detail', dt); };
  }, []);

  // ---- build lookups -----------------------------------------------------
  const groups = useMemo(() => (b.groups || []).map(g => ({ ...g })), [b.groups]);
  const ledgers = useMemo(() => (b.ledgers || []).map(l => ({ ...l })), [b.ledgers]);
  const byId = useMemo(() => new Map(groups.map(g => [g.id, g])), [groups]);
  const ledByGrp = useMemo(() => {
    const m = new Map();
    groups.forEach(g => m.set(g.id, []));
    ledgers.forEach(l => {
      const arr = m.get(l.group_id) || [];
      arr.push(l);
      m.set(l.group_id, arr);
    });
    return m;
  }, [groups, ledgers]);
  const childrenByParent = useMemo(() => {
    const m = new Map();
    groups.forEach(g => {
      const arr = m.get(g.parent_id || null) || [];
      arr.push(g);
      m.set(g.parent_id || null, arr);
    });
    return m;
  }, [groups]);

  const tbByLedger = useMemo(() => {
    const m = new Map();
    (tb || []).forEach(r => m.set(r.ledger_id, r));
    return m;
  }, [tb]);

  const ledNet = useMemo(() => {
    const m = new Map();
    ledgers.forEach(l => {
      const r = tbByLedger.get(l.id);
      const dr = IN(r && r.dr), cr = IN(r && r.cr);
      m.set(l.id, dr - cr);
    });
    return m;
  }, [ledgers, tbByLedger]);

  const cache = {};
  const groupNet = (gid) => {
    if (cache[gid] != null) return cache[gid];
    let sum = 0;
    (ledByGrp.get(gid) || []).forEach(l => { sum += ledNet.get(l.id) || 0; });
    (childrenByParent.get(gid) || []).forEach(c => { sum += groupNet(c.id); });
    cache[gid] = sum;
    return sum;
  };

  const topGroups = groups.filter(g => !g.parent_id);
  const liabilityGroups = topGroups.filter(g => g.nature === 'liability' || /capital/i.test(g.name));
  const assetGroups = topGroups.filter(g => g.nature === 'asset');

  const liabTotal = n2(liabilityGroups.reduce((s, g) => s + groupNet(g.id), 0));
  const assetTotal = n2(assetGroups.reduce((s, g) => s + groupNet(g.id), 0));

  // ---- detail view (subgroup -> ledgers) ---------------------------------
  const openDetail = (key, label) => {
    const g = byId.get(key);
    if (!g) return;
    const rows = [];
    const collect = (id) => {
      (ledByGrp.get(id) || []).forEach(l => {
        const r = tbByLedger.get(l.id);
        const dr = IN(r && r.dr), cr = IN(r && r.cr);
        rows.push({ name: l.name, debit: dr > 0 ? dr : 0, credit: cr > 0 ? cr : 0, close: dr - cr });
      });
      (childrenByParent.get(id) || []).forEach(c => collect(c.id));
    };
    collect(key);
    const totD = n2(rows.reduce((s, x) => s + x.debit, 0));
    const totC = n2(rows.reduce((s, x) => s + x.credit, 0));
    const totClose = n2(rows.reduce((s, x) => s + x.close, 0));
    setDetail({ key, label: g.name, ledgers: rows, totD, totC, totClose });
    setView('detail');
  };

  const toggleGroup = (gid) => {
    setOpen(prev => { const n = { ...prev }; n[gid] = !n[gid]; return n; });
  };

  const closeStr = (v) => {
    const a = Math.abs(IN(v));
    if (a < 0.005) return '';
    return a.toLocaleString('en-IN') + (v >= 0 ? ' Dr.' : ' Cr.');
  };

  const money0 = (v) => IN(v) === 0 ? '' : money(v);

  // ---- render a group row (with recursive expansion) ---------------------
  const renderGroup = (g, level) => {
    const net = groupNet(g.id);
    const isOpen = !!open[g.id];
    const kids = (childrenByParent.get(g.id) || []);
    const lds = (ledByGrp.get(g.id) || []);
    const canExpand = kids.length > 0 || lds.length > 0;
    const dr = net > 0 ? net : 0;
    const cr = net < 0 ? -net : 0;
    return (
      <>
        <tr
          key={`g-${g.id}`}
          className={isOpen ? 'active' : ''}
          onClick={canExpand ? () => toggleGroup(g.id) : undefined}
          style={{ cursor: canExpand ? 'pointer' : 'default' }}
        >
          <td className="name" style={{ paddingLeft: 10 + level * 20 }}>
            {g.name}{canExpand ? `  ${isOpen ? '▼' : '▶'}` : ''}
          </td>
          <td className="num">{money0(dr)}</td>
          <td className="num cr">{money0(cr)}</td>
        </tr>
        {isOpen && (
          <>
            {kids.map(c => (
              <tr key={`sg-${c.id}`} className="subgroup" onClick={() => openDetail(c.id, c.name)}>
                <td className="name" style={{ paddingLeft: 30 + level * 20 }}>
                  {c.name}
                </td>
                <td className="num">{money0(groupNet(c.id) > 0 ? groupNet(c.id) : 0)}</td>
                <td className="num cr">{groupNet(c.id) < 0 ? money(-groupNet(c.id)) : ''}</td>
              </tr>
            ))}
            {lds.map(l => {
              const net = ledNet.get(l.id) || 0;
              return (
                <tr key={`l-${l.id}`} className="ledger">
                  <td className="name" style={{ paddingLeft: 50 + level * 20 }}>{l.name}</td>
                  <td className="num">{net > 0 ? money(net) : ''}</td>
                  <td className="num cr">{net < 0 ? money(-net) : ''}</td>
                </tr>
              );
            })}
          </>
        )}
      </>
    );
  };

  // ---- shared page chrome ------------------------------------------------
  const asOn = upto || today();
  const dateRange = '01-04-2026 to 31-03-2027';

  const buttons = (
    <div className="bs-btnbar">
      <div className="bs-btn">Alt<span className="kbd">+F1</span> : Detailed</div>
      <div className="bs-btn">Cash <span className="kbd">(Ctrl+C)</span></div>
      <div className="bs-btn">Gold <span className="kbd">(Ctrl+G)</span></div>
      <div className="bs-btn">Silver <span className="kbd">(Ctrl+S)</span></div>
      <div className="bs-btn">Estimated <span className="kbd">(Ctrl+E)</span></div>
      <div className="bs-btn print">Ctrl<span className="kbd">+P</span> : Print BS</div>
    </div>
  );
  const ticker = (
    <div className="bs-ticker">
      <div className="bs-item">Gold 24K : <span className="bs-neg">-608.00</span> &nbsp;|&nbsp; 1,25,216 / 10 Grm.</div>
      <div className="bs-item">Silver 999 : <span className="bs-neg">-298.00</span> &nbsp;|&nbsp; 1,52,024.00 / 1 Kg.</div>
    </div>
  );

  // ================= MAIN VIEW =================
  if (view === 'main') {
    return (
      <Shell title={t('balanceSheet')} company={b.tenant?.name}>
        <div className="bs-wrap">
          <div className="bs-top">
            <span className="bs-logo">MAXX</span>
            <span className="bs-welcome">Welcome {b.tenant?.name || 'ABC in Fine Gold'}</span>
          </div>
          <div className="bs-sub">
            <span>{t('balanceSheet')} Cash</span>
            <span className="bs-date">{dateRange}</span>
          </div>
          <div className="bs-sheet">
            {/* ---------- LEFT: Liabilities ---------- */}
            <div className="bs-col bs-liab">
              <div className="bs-head">Liabilities</div>
              <div className="bs-as">As On<br />{asOn}</div>
              <div className="bs-table">
                <table className="tt">
                  <thead>
                    <tr><th style={{ width: '58%' }}>{t('nameLabel')}</th><th className="num">{t('debit')}</th><th className="num">{t('credit')}</th></tr>
                  </thead>
                  <tbody>
                    {liabilityGroups.map(g => renderGroup(g, 0))}
                  </tbody>
                </table>
              </div>
              <div className="bs-total"><span>{t('total')} :</span> <span className="num">{money(liabTotal)}</span></div>
            </div>

            {/* ---------- RIGHT: Assets ---------- */}
            <div className="bs-col bs-asset">
              <div className="bs-head">Assets</div>
              <div className="bs-as">As On<br />{asOn}</div>
              <div className="bs-table">
                <table className="tt">
                  <thead>
                    <tr><th style={{ width: '58%' }}>{t('nameLabel')}</th><th className="num">{t('debit')}</th><th className="num">{t('credit')}</th></tr>
                  </thead>
                  <tbody>
                    {assetGroups.map(g => renderGroup(g, 0))}
                  </tbody>
                </table>
              </div>
              <div className="bs-total"><span>{t('total')} :</span> <span className="num">{money(assetTotal)}</span></div>
            </div>
          </div>
          {buttons}
          {ticker}
        </div>
      </Shell>
    );
  }

  // ================= DETAIL VIEW (image 2) =================
  const d = detail;
  return (
    <Shell title={d.label} company={b.tenant?.name}>
      <div className="bs-wrap bs-detail">
        <div className="bs-back" onClick={() => setView('main')}>◀ {t('back')}</div>
        <div className="bs-top">
          <span className="bs-logo">MAXX</span>
          <span className="bs-welcome">{d.label} Sub Group Data</span>
        </div>
        <div className="bs-sub">
          <span>{d.label} Sub Group Data</span>
          <span className="bs-date">{dateRange}</span>
        </div>
        <div className="bs-detail-table">
          <table className="tt">
            <thead>
              <tr>
                <th style={{ width: '50%' }}>{t('nameLabel')}</th>
                <th className="num">{t('debit')}</th>
                <th className="num">{t('credit')}</th>
                <th className="num">Closing Bal</th>
              </tr>
            </thead>
            <tbody>
              {d.ledgers.map((x, i) => (
                <tr key={i} className={i === 0 ? 'active' : ''}>
                  <td className="name">{x.name}</td>
                  <td className="num">{money0(x.debit)}</td>
                  <td className="num cr">{money0(x.credit)}</td>
                  <td className="num">{closeStr(x.close)}</td>
                </tr>
              ))}
              <tr className="tot">
                <td>{t('total')} :</td>
                <td className="num">{money(d.totD)}</td>
                <td className="num cr">{money(d.totC)}</td>
                <td className="num">{d.totClose >= 0 ? money(d.totClose) + ' Dr.' : money(-d.totClose) + ' Cr.'}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {buttons}
        {ticker}
      </div>
    </Shell>
  );
}
