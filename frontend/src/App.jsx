import { CalendarCheck } from 'lucide-react';

export default function App() {
  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-8 max-w-md w-full text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
          <CalendarCheck className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-semibold text-slate-900">
          Event Registration
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Frontend setup is ready. Start building in{' '}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
            src/App.jsx
          </code>
          .
        </p>
      </div>
    </main>
  );
}
