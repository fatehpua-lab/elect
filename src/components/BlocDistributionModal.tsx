import { useEffect, useMemo, useState } from 'react';
import { Building2, X } from 'lucide-react';
import { AuthCredential, apiRequest } from '../lib/api';
import { BlocCode, BlocRange } from '../lib/residence';

interface BlocDistributionModalProps {
  isOpen: boolean;
  blocRanges: BlocRange[];
  totalLots: number;
  authCred: AuthCredential;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

interface BlocRowState {
  bloc: BlocCode;
  countStr: string;
  startStr: string;
  endStr: string;
}

function parseNonNegInt(raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  return Number(raw.trim());
}

export function BlocDistributionModal({
  isOpen,
  blocRanges,
  totalLots,
  authCred,
  onClose,
  onSuccess,
}: BlocDistributionModalProps) {
  const [rows, setRows] = useState<BlocRowState[]>([
    { bloc: 'A', countStr: '11', startStr: '29', endStr: '39' },
    { bloc: 'B', countStr: '12', startStr: '40', endStr: '51' },
    { bloc: 'C', countStr: '12', startStr: '52', endStr: '63' },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let fallbackStart = 29;
    const nextRows: BlocRowState[] = (['A', 'B', 'C'] as const).map((b) => {
      const found = blocRanges.find((r) => r.bloc === b);
      const count = found ? found.count : 0;
      const start =
        found && found.count > 0 && found.start > 0 ? found.start : fallbackStart;
      const end = count > 0 ? start + count - 1 : 0;
      fallbackStart = (end > 0 ? end : start) + 1;
      return {
        bloc: b,
        countStr: String(count),
        startStr: count > 0 ? String(start) : String(start),
        endStr: count > 0 ? String(end) : '',
      };
    });
    setRows(nextRows);
    setError(null);
  }, [blocRanges, isOpen]);

  const parsedData = useMemo(() => {
    let total = 0;
    const seen = new Set<number>();
    const configs: Array<{ bloc: BlocCode; count: number; startNumero: number }> = [];

    for (const r of rows) {
      const count = parseNonNegInt(r.countStr);
      if (count === null || count < 0 || count > 200) {
        return {
          total,
          valid: false,
          message: `Bloc ${r.bloc} : indiquez un nombre d’appartements valide (0 à 200).`,
          configs,
        };
      }

      total += count;

      if (count === 0) {
        configs.push({ bloc: r.bloc, count: 0, startNumero: 1 });
        continue;
      }

      const start = parseNonNegInt(r.startStr);
      const end = parseNonNegInt(r.endStr);

      if (start === null || start < 1) {
        return {
          total,
          valid: false,
          message: `Bloc ${r.bloc} : indiquez le numéro de départ (« Commence »).`,
          configs,
        };
      }
      if (end === null || end < start) {
        return {
          total,
          valid: false,
          message: `Bloc ${r.bloc} : le numéro de fin (« Finit ») doit être supérieur ou égal à ${start}.`,
          configs,
        };
      }

      for (let i = 0; i < count; i++) {
        const n = start + i;
        if (seen.has(n)) {
          return {
            total,
            valid: false,
            message: `Chevauchement : l’appartement N° ${n} apparaît dans plusieurs blocs.`,
            configs,
          };
        }
        seen.add(n);
      }

      configs.push({ bloc: r.bloc, count, startNumero: start });
    }

    if (total < 1) {
      return {
        total,
        valid: false,
        message: 'La résidence doit contenir au moins 1 appartement.',
        configs,
      };
    }

    return { total, valid: true, message: null, configs };
  }, [rows]);

  if (!isOpen) return null;

  const handleCountChange = (bloc: BlocCode, raw: string) => {
    const clean = raw.replace(/[^\d]/g, '');
    setRows((prev) =>
      prev.map((r) => {
        if (r.bloc !== bloc) return r;
        const count = parseNonNegInt(clean);
        const start = parseNonNegInt(r.startStr);
        let nextEnd = r.endStr;
        if (count === 0) {
          nextEnd = '';
        } else if (count !== null && start !== null && start >= 1) {
          nextEnd = String(start + count - 1);
        }
        return { ...r, countStr: clean, endStr: nextEnd };
      })
    );
  };

  const handleStartChange = (bloc: BlocCode, raw: string) => {
    const clean = raw.replace(/[^\d]/g, '');
    setRows((prev) =>
      prev.map((r) => {
        if (r.bloc !== bloc) return r;
        const count = parseNonNegInt(r.countStr);
        const start = parseNonNegInt(clean);
        let nextEnd = r.endStr;
        if (count !== null && count > 0 && start !== null && start >= 1) {
          nextEnd = String(start + count - 1);
        }
        return { ...r, startStr: clean, endStr: nextEnd };
      })
    );
  };

  const handleEndChange = (bloc: BlocCode, raw: string) => {
    const clean = raw.replace(/[^\d]/g, '');
    setRows((prev) =>
      prev.map((r) => {
        if (r.bloc !== bloc) return r;
        const start = parseNonNegInt(r.startStr);
        const end = parseNonNegInt(clean);
        let nextCount = r.countStr;
        if (clean === '') {
          nextCount = '0';
        } else if (start !== null && start >= 1 && end !== null && end >= start) {
          nextCount = String(end - start + 1);
        }
        return { ...r, endStr: clean, countStr: nextCount };
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsedData.valid) {
      setError(parsedData.message);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiRequest(authCred, '/api/apartments/reconfigure-blocs', {
        method: 'POST',
        body: JSON.stringify({ blocs: parsedData.configs }),
      });
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0F2942]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Répartition des appartements par bloc"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl max-h-[90vh] bg-white rounded-2xl sm:rounded-3xl shadow-elevated-modal flex flex-col overflow-hidden animate-panel-enter"
      >
        {/* En-tête fixe */}
        <div className="shrink-0 bg-gradient-to-br from-[#0F2942] via-[#133554] to-[#1A4369] px-5 py-3.5 text-white flex items-center justify-between gap-4 shadow-sm">
          <div className="min-w-0">
            <p className="text-xs text-sky-200/90 font-medium">
              6 étages par bloc · Actuellement {totalLots} lots
            </p>
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-sky-300 shrink-0" />
              <span>Répartition par bloc</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-sky-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corps défilant */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5 bg-white">
          <p className="text-xs text-slate-600 leading-relaxed">
            Chaque bloc compte <strong>6 étages</strong> (1 à 6). Indiquez le{' '}
            <strong>nombre d’appartements</strong> (ex. en cas de lots jumelés),
            le numéro où ça <strong>commence</strong> et celui où ça{' '}
            <strong>finit</strong>.
          </p>

          {(error || parsedData.message) && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm"
            >
              {error || parsedData.message}
            </div>
          )}

          {/* En-tête de colonnes sur desktop */}
          <div className="hidden sm:grid sm:grid-cols-12 gap-2.5 px-3 text-xs font-semibold text-slate-500">
            <div className="col-span-3">Bloc</div>
            <div className="col-span-3">Nbr appts</div>
            <div className="col-span-3">Commence au N°</div>
            <div className="col-span-3">Finit au N°</div>
          </div>

          <div className="space-y-2.5">
            {rows.map((r) => {
              const countNum = parseNonNegInt(r.countStr) ?? 0;
              return (
                <div
                  key={r.bloc}
                  className="p-3 rounded-2xl bg-slate-50/90 grid grid-cols-12 gap-2.5 items-center"
                >
                  <div className="col-span-12 sm:col-span-3 flex sm:flex-col items-baseline sm:items-start justify-between">
                    <span className="text-sm font-bold text-[#0F2942]">
                      Bloc {r.bloc}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      6 étages (1–6)
                    </span>
                  </div>

                  <div className="col-span-4 sm:col-span-3">
                    <label className="sm:hidden block text-[11px] font-semibold text-slate-600 mb-1">
                      Nbr appts
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={r.countStr}
                      onChange={(e) => handleCountChange(r.bloc, e.target.value)}
                      placeholder="10"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-900 font-mono-tabular shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15"
                    />
                  </div>

                  <div className="col-span-4 sm:col-span-3">
                    <label className="sm:hidden block text-[11px] font-semibold text-slate-600 mb-1">
                      Commence
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      disabled={countNum === 0}
                      value={r.startStr}
                      onChange={(e) => handleStartChange(r.bloc, e.target.value)}
                      placeholder="29"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-900 font-mono-tabular shadow-control disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15"
                    />
                  </div>

                  <div className="col-span-4 sm:col-span-3">
                    <label className="sm:hidden block text-[11px] font-semibold text-slate-600 mb-1">
                      Finit
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      disabled={countNum === 0}
                      value={r.endStr}
                      onChange={(e) => handleEndChange(r.bloc, e.target.value)}
                      placeholder="38"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-900 font-mono-tabular shadow-control disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-xs sm:text-sm px-3.5 py-2.5 rounded-xl bg-slate-50">
            <span className="text-slate-600 font-medium">
              Total de la résidence :
            </span>
            <span className="font-mono-tabular font-bold text-[#0F2942]">
              {parsedData.total} appartements
            </span>
          </div>
        </div>

        {/* Pied de page fixe : boutons toujours accessibles */}
        <div className="shrink-0 px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 sm:flex-none min-h-[44px] px-5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-medium shadow-control hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={saving || !parsedData.valid}
            className="flex-1 sm:flex-none min-h-[44px] px-6 rounded-xl bg-[#0F2942] text-white text-sm font-semibold shadow-md shadow-[#0F2942]/20 hover:bg-[#15385A] disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
          >
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </div>
  );
}
