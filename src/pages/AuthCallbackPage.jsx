export default function AuthCallbackPage() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 p-6 text-slate-900">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm text-center">
        <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
          HOPE, Inc. CMS
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          Auth Callback
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Completing authentication...
        </p>
      </div>
    </main>
  );
}
