import { useMemo, useState } from 'react';
import { Building2, Check, X } from 'lucide-react';
import { AuthCredential, apiRequest } from '../lib/api';
import {
  BlocRange,
  detectBlocFromNumero,
  suggestFloorFromNumero,
} from '../lib/residence';

interface AddApartmentModalProps {
  isOpen: boolean;
  blocRanges: BlocRange[];
  authCred: AuthCredential;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

export function AddApartmentModal({
  isOpen,
  blocRanges,
  authCred,
  onClose,
  onSuccess,
}: AddApartmentModalProps) {
  const [numero, setNumero] = useState('');
  const [bloc, setBloc] = useState<'A' | 'B' | 'C'>('A');
  const [blocAuto, setBlocAuto] = useState(false);
  const [etage, setEtage] = useState('1');
  const [occupantNom, setOccupantNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [sousCompteurSerie, setSousCompteurSerie] = useState('');
  const [statutOccupation, setStatutOccupation] = useState<'occupe' | 'non_occupe'>('occupe');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedRange = useMemo(
    () => blocRanges.find((r) => r.bloc === bloc) ?? null,
    [blocRanges, bloc]
  );

  const rangeHint = useMemo(() => {
    const trimmed = numero.trim();
    const num = /^\d+$/.test(trimmed) ? Number(trimmed) : null;
    const detected = trimmed ? detectBlocFromNumero(trimmed, blocRanges) : null;

    if (blocAuto && selectedRange && selectedRange.count > 0) {
      return {
        tone: 'ok' as const,
        text: `Bloc ${bloc} détecté automatiquement (plage ${selectedRange.start} à ${selectedRange.end})`,
      };
    }

    if (num !== null && detected && detected !== bloc) {
      const other = blocRanges.find((r) => r.bloc === detected);
      return {
        tone: 'warn' as const,
        text: other
          ? `Le N° ${num} correspond à la plage du Bloc ${detected} (${other.start} à ${other.end}).`
          : `Le N° ${num} correspond au Bloc ${detected}.`,
      };
    }

    if (
      num !== null &&
      selectedRange &&
      selectedRange.count > 0 &&
      (num < selectedRange.start || num > selectedRange.end)
    ) {
      return {
        tone: 'warn' as const,
        text: `Hors plage actuelle du Bloc ${bloc} (${selectedRange.start} à ${selectedRange.end}).`,
      };
    }

    if (selectedRange && selectedRange.count > 0) {
      return {
        tone: 'neutral' as const,
        text: `Plage Bloc ${bloc} : du N° ${selectedRange.start} au N° ${selectedRange.end}`,
      };
    }

    return {
      tone: 'neutral' as const,
      text: `Aucun lot configuré dans le Bloc ${bloc}`,
    };
  }, [numero, bloc, blocAuto, blocRanges, selectedRange]);

  if (!isOpen) return null;

  const numeroPlaceholder =
    selectedRange && selectedRange.count > 0
      ? `Ex: ${selectedRange.start}`
      : 'N° du lot';

  const handleNumeroChange = (val: string) => {
    setNumero(val);
    const detected = detectBlocFromNumero(val, blocRanges);
    if (detected) {
      setBloc(detected);
      setBlocAuto(true);
      const suggestedFloor = suggestFloorFromNumero(val, blocRanges);
      if (suggestedFloor) setEtage(suggestedFloor);
    } else {
      setBlocAuto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiRequest(authCred, '/api/apartments', {
        method: 'POST',
        body: JSON.stringify({
          numero,
          bloc,
          etage,
          occupantNom,
          telephone,
          sousCompteurSerie,
          statutOccupation,
        }),
      });
      setNumero('');
      setOccupantNom('');
      setTelephone('');
      setSousCompteurSerie('');
      setBlocAuto(false);
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0F2942]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Saisir ou mettre à jour un appartement"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg max-h-[90vh] bg-white rounded-2xl sm:rounded-3xl shadow-elevated-modal flex flex-col overflow-hidden animate-panel-enter"
      >
        {/* En-tête fixe */}
        <div className="shrink-0 bg-gradient-to-br from-[#0F2942] via-[#133554] to-[#1A4369] px-5 py-3 text-white flex items-center justify-between gap-4 shadow-sm">
          <div className="min-w-0">
            <p className="text-xs text-sky-200/90 font-medium">
              Détection automatique du bloc · 6 étages
            </p>
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-sky-300 shrink-0" />
              <span>Saisir ou mettre à jour un lot</span>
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
        <div className="flex-1 overflow-y-auto px-5 py-3.5 space-y-3 bg-white">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm"
            >
              {error}
            </div>
          )}

          {/* Zone identification */}
          <div className="p-3 rounded-2xl bg-slate-50/90 space-y-2.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  N° Appt
                </label>
                <input
                  type="text"
                  required
                  value={numero}
                  onChange={(e) => handleNumeroChange(e.target.value)}
                  placeholder={numeroPlaceholder}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-900 font-mono-tabular shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Étage (1–6)
                </label>
                <select
                  value={etage}
                  onChange={(e) => setEtage(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-900 font-mono-tabular shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15"
                >
                  {['1', '2', '3', '4', '5', '6'].map((fl) => (
                    <option key={fl} value={fl}>
                      Étage {fl}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <span className="text-xs font-semibold text-slate-700">
                  Bloc attribué
                </span>
                <span
                  className={`text-xs font-medium ${
                    rangeHint.tone === 'ok'
                      ? 'text-emerald-700'
                      : rangeHint.tone === 'warn'
                        ? 'text-amber-700'
                        : 'text-slate-600'
                  }`}
                >
                  {rangeHint.text}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-200/70 rounded-xl">
                {(['A', 'B', 'C'] as const).map((b) => {
                  const active = bloc === b;
                  return (
                    <button
                      key={b}
                      type="button"
                      onClick={() => {
                        setBloc(b);
                        setBlocAuto(false);
                      }}
                      className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 ${
                        active
                          ? 'bg-[#0F2942] text-white shadow-sm'
                          : 'text-slate-700 hover:text-slate-900 hover:bg-white/60'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      <span>Bloc {b}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nom propriétaire
              </label>
              <input
                type="text"
                value={occupantNom}
                onChange={(e) => setOccupantNom(e.target.value)}
                placeholder="Nom et prénom"
                className="w-full min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Numéro de téléphone
              </label>
              <input
                type="tel"
                value={telephone}
                onChange={(e) => setTelephone(e.target.value)}
                placeholder="05 / 06 / 07..."
                className="w-full min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 font-mono-tabular shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                N° Marqueur (sous-compteur)
              </label>
              <input
                type="text"
                value={sousCompteurSerie}
                onChange={(e) => setSousCompteurSerie(e.target.value)}
                placeholder="Ex: 402918"
                className="w-full min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 font-mono-tabular shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1">
                Occupé / Vide
              </span>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                {(
                  [
                    { key: 'occupe', label: 'Occupé' },
                    { key: 'non_occupe', label: 'Vide' },
                  ] as const
                ).map((item) => {
                  const active = statutOccupation === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setStatutOccupation(item.key)}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-white text-[#0F2942] shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Pied de page fixe : boutons toujours accessibles */}
        <div className="shrink-0 px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 sm:flex-none min-h-[42px] px-5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-medium shadow-control hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 sm:flex-none min-h-[42px] px-6 rounded-xl bg-[#0F2942] text-white text-sm font-semibold shadow-md shadow-[#0F2942]/20 hover:bg-[#15385A] disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
          >
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </div>
  );
}
