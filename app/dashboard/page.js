'use client';
// Blank desktop with Add to Home Screen prompt (mobile browsers only).
import { useRouter } from 'next/navigation';
import InstallPrompt from '../../components/InstallPrompt';

export default function Dashboard() {
  const r = useRouter();
  return (
    <div className="desk" style={{ position: 'relative', minHeight: '100vh' }}>
      <InstallPrompt />
      <button
        onClick={() => r.push('/support')}
        style={{
          position: 'fixed', bottom: 24, right: 24, width: 56, height: 56,
          borderRadius: 28, background: '#075e54', color: '#fff', border: 'none',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 26, cursor: 'pointer', boxShadow: '0 2px 10px rgba(0,0,0,0.2)',
          zIndex: 1000,
        }}
        title="Customer Chat"
      >
        💬
      </button>
    </div>
  );
}
