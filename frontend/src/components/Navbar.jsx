import { Link } from 'react-router-dom';

export default function Navbar() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link to="/" className="text-lg font-semibold text-slate-900">
          Event Registration
        </Link>
        <div className="flex items-center gap-4 text-sm text-slate-600">
          <Link to="/" className="hover:text-slate-900">Dashboard</Link>
          <Link to="/events" className="hover:text-slate-900">Events</Link>
          <Link to="/my-sessions" className="hover:text-slate-900">My Sessions</Link>
          <Link to="/registrations" className="hover:text-slate-900">Registrations</Link>
          <Link to="/alerts" className="hover:text-slate-900">Alerts</Link>
        </div>
      </nav>
    </header>
  );
}
