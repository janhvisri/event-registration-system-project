export default function CheckInsChart({ data = [] }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-base font-semibold text-slate-900">
        Check-Ins (Last 14 Days)
      </h2>
      <p className="mt-2 text-sm text-slate-500">
        {data.length ? `${data.length} days loaded` : 'No check-in data yet.'}
      </p>
    </section>
  );
}
