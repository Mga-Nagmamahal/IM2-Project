import { useParams } from 'react-router-dom';

export default function CustomerDetailPage() {
  const { custno } = useParams();

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900">Customer Detail</h2>
      <p className="mt-2 text-sm text-slate-600">
        Customer Number: <span className="font-mono font-medium text-slate-900">{custno}</span>
      </p>
    </section>
  );
}
