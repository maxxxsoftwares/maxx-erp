'use client';
// Blank desktop with Add to Home Screen prompt (mobile browsers only).
import InstallPrompt from '../../components/InstallPrompt';
export default function Dashboard() {
  return (<div className="desk">
    <InstallPrompt />
  </div>);
}
