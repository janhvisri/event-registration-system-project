export default function TimelineDrawer({ isOpen, onClose }) {
  if (!isOpen) return null;

  return (
    <aside className="fixed inset-y-0 right-0 z-50 w-full max-w-md border-l border-slate-200 bg-white p-6 shadow-xl">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">Registration Timeline</h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-1 text-sm text-slate-500 hover:bg-slate-100"
        >
          Close
        </button>
      </div>
      <p className="mt-4 text-sm text-slate-600">
        Append-only audit history and staff notes will appear here.
      </p>
    </aside>
  );
}
