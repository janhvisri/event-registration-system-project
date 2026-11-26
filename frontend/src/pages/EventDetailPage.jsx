import { useParams } from 'react-router-dom';

export default function EventDetailPage() {
  const { id } = useParams();

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-semibold text-slate-900">Event Details</h1>
      <p className="mt-2 text-sm text-slate-600">Event ID: {id}</p>
    </main>
  );
}
