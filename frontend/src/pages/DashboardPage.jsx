import CheckInsChart from '../components/CheckInsChart';

export default function DashboardPage() {
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <h1 className="text-2xl font-semibold text-slate-900">Dashboard</h1>
      <CheckInsChart />
    </main>
  );
}
