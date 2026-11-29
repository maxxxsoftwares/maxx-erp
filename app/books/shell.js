'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '../../lib/i18n';
export default function Shell({ title, company = '', children }) {
  const r = useRouter(); const { t, toggle } = useT();
  useEffect(() => {
    const go = { F4: 'contra', F5: 'payment', F6: 'receipt', F7: 'journal', F8: 'sales', F9: 'purchase' };
    const h = e => {
      if (e.key === 'Escape') r.back();
      if (go[e.key]) { e.preventDefault(); r.push('/books/voucher/' + go[e.key]); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, []);
  return (<div className="tbg">
    <div className="ttop"><b>{t('app')}</b><span>{company}</span><button className="ghost" onClick={toggle}>{t('lang')}</button></div>
    <div className="tl">
      <div className="twin"><div className="thead">{title}</div><div className="tbody">{children}</div></div>
    </div></div>);
}
