import { useEffect, useState } from 'react';
import { AuditLogEntry } from '../types';
import { AuthCredential, apiRequest } from '../lib/api';

interface AuditLogViewProps {
  authCred: AuthCredential;
}

export function AuditLogView({ authCred }: AuditLogViewProps) {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await apiRequest<{ logs: AuditLogEntry[] }>(
          authCred,
          '/api/audit-logs'
        );
        setLogs(data.logs);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Erreur chargement.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [authCred]);

  if (loading) {
    return (
      <div className="bg-white rounded-2xl shadow-elevated-table border border-slate-200/70 p-8 text-center text-sm text-slate-500">
        Chargement du journal...
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl sm:rounded-3xl shadow-elevated-table border border-slate-200/70 overflow-hidden">
      <div className="bg-gradient-to-r from-[#0F2942] via-[#133554] to-[#1A4369] px-6 py-4 text-white">
        <h2 className="text-base sm:text-lg font-bold">
          Historique des actions
        </h2>
        <p className="text-xs text-sky-200/90 mt-0.5">
          Trace chronologique des saisies, validations, contestations et
          changements de droits.
        </p>
      </div>

      {error && (
        <div className="m-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm">
          {error}
        </div>
      )}

      {logs.length === 0 ? (
        <div className="p-6 text-sm text-slate-500">
          Aucune opération enregistrée pour le moment.
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {logs.map((entry) => (
            <div
              key={entry.id}
              className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-sm hover:bg-slate-50/70 transition-colors"
            >
              <div>
                <p className="font-medium text-slate-900">{entry.details}</p>
                <p className="text-xs text-slate-500">
                  {entry.actorEmail} · {entry.action}
                </p>
              </div>
              <time className="text-xs font-mono-tabular text-slate-500 shrink-0">
                {new Date(entry.createdAt).toLocaleString('fr-FR')}
              </time>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
