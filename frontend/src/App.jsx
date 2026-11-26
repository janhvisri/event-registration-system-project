import { Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import EventsPage from './pages/EventsPage';
import EventDetailPage from './pages/EventDetailPage';
import MySessionsPage from './pages/MySessionsPage';
import RegistrationsPage from './pages/RegistrationsPage';
import AlertsPage from './pages/AlertsPage';

export default function App() {
  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<DashboardPage />} />
        <Route path="/events" element={<EventsPage />} />
        <Route path="/events/:id" element={<EventDetailPage />} />
        <Route path="/my-sessions" element={<MySessionsPage />} />
        <Route path="/registrations" element={<RegistrationsPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
      </Routes>
    </div>
  );
}
