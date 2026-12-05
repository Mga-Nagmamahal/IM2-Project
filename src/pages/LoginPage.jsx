import { Link } from 'react-router-dom';
import { ROUTES } from '../constants/cmsContract';

export default function LoginPage() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 p-6 text-slate-900">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
          HOPE, Inc. CMS
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Login</h1>
        <p className="mt-2 text-sm text-slate-600">
          Authentication sign-in placeholder.
        </p>
        <div className="mt-6 text-sm">
          <Link
            to={ROUTES.REGISTER}
            className="font-medium text-slate-900 underline underline-offset-4 hover:text-slate-700"
          >
            Go to Register
          </Link>
        </div>
      </div>
    </main>
  );
}
