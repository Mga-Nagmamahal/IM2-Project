import AuditLogViewer from '../components/AuditLogViewer';

/**
 * Standalone Audit Log page (accessible to ADMIN / SUPERADMIN / ADM_USER)
 * rendering the centralized append-only HopeDB audit trail.
 */
export default function AuditLogPage() {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900">
          Audit Log
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Centralized append-only audit trail across all HopeDB tables.
        </p>
      </div>

      <AuditLogViewer />
    </section>
  );
}
