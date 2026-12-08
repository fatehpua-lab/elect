import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  Check,
  CheckCircle2,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { Apartment, AppUser, OccupationStatut, ProfilePermissions } from '../types';
import { AuthCredential, apiRequest } from '../lib/api';
import { getDelegateBlocForRole } from '../lib/permissions';
import {
  BlocRange,
  detectBlocFromNumero,
  suggestFloorFromNumero,
} from '../lib/residence';

interface ApartmentDrawerProps {
  apartment: Apartment | null;
  currentUser: AppUser;
  myPermissions?: ProfilePermissions;
  authCred: AuthCredential;
  totalLots: number;
  blocRanges: BlocRange[];
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

const DEPART_STATUT_LABEL: Record<Apartment['departStatut'], string> = {
  a_saisir: 'Index de départ à saisir',
  attente_admin2: 'En attente de validation (2e admin)',
  attente_occupant: 'En attente de confirmation occupant',
  confirme: 'Confirmé par occupant',
  conteste: 'Contesté — vérification requise',
};

export function ApartmentDrawer({
  apartment,
  currentUser,
  myPermissions,
  authCred,
  totalLots,
  blocRanges,
  onClose,
  onUpdated,
}: ApartmentDrawerProps) {
  const [bloc, setBloc] = useState<'A' | 'B' | 'C'>('A');
  const [numero, setNumero] = useState('');
  const [etage, setEtage] = useState('1');
  const [blocAutoDetected, setBlocAutoDetected] = useState(false);
  const [occupantNom, setOccupantNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [sousCompteurSerie, setSousCompteurSerie] = useState('');
  const [coefficient, setCoefficient] = useState('1.0000');
  const [peutSaisirIndex, setPeutSaisirIndex] = useState(false);

  const [statutOccupation, setStatutOccupation] =
    useState<OccupationStatut>('occupe');

  const [indexDepartInput, setIndexDepartInput] = useState('');
  const [contestationMotif, setContestationMotif] = useState('');
  const [showContestForm, setShowContestForm] = useState(false);

  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentCompte, setPaymentCompte] = useState<'electricite' | 'appels_fonds'>('electricite');
  const [paymentMontant, setPaymentMontant] = useState('');
  const [paymentRef, setPaymentRef] = useState('');

  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!apartment) return;
    setBloc(apartment.bloc);
    setNumero(apartment.numero);
    setBlocAutoDetected(false);
    setEtage(['1', '2', '3', '4', '5', '6'].includes(apartment.etage) ? apartment.etage : '1');
    setOccupantNom(apartment.occupantNom);
    setTelephone(apartment.telephone);
    setSousCompteurSerie(apartment.sousCompteurSerie);
    setCoefficient(apartment.coefficient);
    setPeutSaisirIndex(apartment.peutSaisirIndex);
    setStatutOccupation(apartment.statutOccupation);
    setIndexDepartInput(apartment.indexDepart || '');
    setContestationMotif('');
    setShowContestForm(false);
    setShowPaymentForm(false);
    setPaymentCompte('electricite');
    setPaymentMontant('');
    setPaymentRef('');
    setConfirmDelete(false);
    setError(null);
    setSuccessMsg(null);
  }, [apartment]);

  const handleNumeroChange = (nextVal: string) => {
    setNumero(nextVal);
    const detected = detectBlocFromNumero(nextVal, blocRanges);
    if (detected) {
      setBloc(detected);
      setBlocAutoDetected(true);
      const suggestedFloor = suggestFloorFromNumero(nextVal, blocRanges);
      if (suggestedFloor) setEtage(suggestedFloor);
    } else {
      setBlocAutoDetected(false);
    }
  };

  if (!apartment) return null;

  const delegateBloc = getDelegateBlocForRole(currentUser.role);
  const inDelegateScope = !delegateBloc || delegateBloc === apartment.bloc;

  const canEditFiches =
    inDelegateScope &&
    (myPermissions
      ? myPermissions.canEditApartments
      : currentUser.role === 'super_admin' || currentUser.role === 'admin');
  const canManageOcc =
    inDelegateScope &&
    (myPermissions
      ? myPermissions.canManageOccupation
      : currentUser.role === 'super_admin' ||
        currentUser.role === 'admin' ||
        currentUser.role === 'controleur');
  const canValIdx =
    inDelegateScope &&
    (myPermissions
      ? myPermissions.canValidateIndex
      : currentUser.role === 'super_admin' ||
        currentUser.role === 'admin' ||
        currentUser.role === 'controleur');

  const canCollectPayments = myPermissions
    ? myPermissions.canCollectPayments
    : currentUser.role === 'super_admin' || currentUser.role === 'tresorier';
  const canCollectOnThisApt =
    canCollectPayments &&
    (currentUser.role === 'super_admin' || currentUser.apartmentId !== apartment.id);

  const canEditStatus = canManageOcc && currentUser.apartmentId !== apartment.id;
  const canValidateInitial =
    canValIdx &&
    (apartment.departStatut === 'attente_admin2' ||
      apartment.departStatut === 'conteste') &&
    apartment.departSaisiParUid !== currentUser.uid &&
    (currentUser.apartmentId !== apartment.id ||
      currentUser.role === 'controleur');
  const isLinkedOccupant = currentUser.apartmentId === apartment.id;

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(authCred, `/api/apartments/${apartment.id}/payment`, {
        method: 'POST',
        body: JSON.stringify({
          compte: paymentCompte,
          montant: paymentMontant,
          referenceRecu: paymentRef,
        }),
      });
      setPaymentMontant('');
      setPaymentRef('');
      setShowPaymentForm(false);
      await onUpdated();
      setSuccessMsg('Encaissement enregistré et journalisé.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Encaissement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(authCred, `/api/apartments/${apartment.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          bloc,
          numero,
          etage,
          occupantNom,
          telephone,
          sousCompteurSerie,
          coefficient,
          peutSaisirIndex,
        }),
      });
      await onUpdated();
      setSuccessMsg('Fiche de l’appartement enregistrée.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur de sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOccupation = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(
        authCred,
        `/api/apartments/${apartment.id}/occupation`,
        {
          method: 'POST',
          body: JSON.stringify({
            statutOccupation,
          }),
        }
      );
      await onUpdated();
      setSuccessMsg('Statut (Occupé / Vide) mis à jour.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur de mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveInitialIndex = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(
        authCred,
        `/api/apartments/${apartment.id}/initial-index`,
        {
          method: 'POST',
          body: JSON.stringify({ indexDepart: indexDepartInput }),
        }
      );
      await onUpdated();
      setSuccessMsg(
        'Index de départ enregistré. En attente de validation par un second administrateur.'
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    } finally {
      setSaving(false);
    }
  };

  const handleValidateInitialIndex = async () => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(
        authCred,
        `/api/apartments/${apartment.id}/validate-initial-index`,
        { method: 'POST' }
      );
      await onUpdated();
      setSuccessMsg(
        "Index de départ validé en 2e contrôle. L'occupant peut maintenant le confirmer."
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Validation impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleOccupantDecision = async (decision: 'confirme' | 'conteste') => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(
        authCred,
        `/api/apartments/${apartment.id}/respond-initial-index`,
        {
          method: 'POST',
          body: JSON.stringify({
            decision,
            motif: contestationMotif,
          }),
        }
      );
      await onUpdated();
      setShowContestForm(false);
      setSuccessMsg(
        decision === 'confirme'
          ? 'Votre index de départ est confirmé.'
          : 'Contestation enregistrée. Vérification demandée.'
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLot = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiRequest(authCred, `/api/apartments/${apartment.id}`, {
        method: 'DELETE',
      });
      await onUpdated();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-[#0F2942]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Détails appartement ${apartment.numero}`}
    >
      <div className="w-full sm:max-w-lg bg-white h-[92vh] sm:h-full rounded-t-3xl sm:rounded-none flex flex-col overflow-hidden shadow-elevated-drawer animate-drawer-enter">
        {/* En-tête thématique de la fiche */}
        <div className="bg-gradient-to-br from-[#0F2942] via-[#133554] to-[#1A4369] px-6 pt-3 pb-5 sm:py-5 text-white shadow-md shrink-0">
          <div className="sm:hidden w-10 h-1.5 bg-white/30 rounded-full mx-auto mb-3" />
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-sky-200/90 font-medium">
                Lot {apartment.lotOrder}/{totalLots} · Bloc {apartment.bloc} · Étage{' '}
                {apartment.etage || '—'}
                {apartment.occupantNom ? ` · ${apartment.occupantNom}` : ''}
              </p>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-0.5 flex items-center gap-2.5">
                <Building2 className="w-5 h-5 text-sky-300 shrink-0" />
                <span className="font-mono-tabular">
                  Appartement N° {apartment.numero}
                </span>
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-sky-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6 bg-white">
          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm shadow-control"
            >
              {error}
            </div>
          )}
          {successMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm shadow-control">
              {successMsg}
            </div>
          )}

          {/* Synthèse financière et état liste */}
          <div className="p-4 rounded-2xl bg-slate-50 shadow-control space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-600">
                Situation liste résidence
              </span>
              <span
                className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
                  apartment.couleurListe === 'vert'
                    ? 'text-emerald-700'
                    : 'text-red-700'
                }`}
              >
                {apartment.couleurListe === 'vert' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                {apartment.couleurListe === 'vert' ? 'À jour (Vert)' : 'En retard (Rouge)'}
              </span>
            </div>

            {apartment.soldeElectricite !== null ? (
              <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-200/80">
                <div>
                  <p className="text-xs text-slate-500">Solde Électricité</p>
                  <p className="text-lg font-bold text-[#0F2942] font-mono-tabular mt-0.5">
                    {apartment.soldeElectricite} DA
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Solde Appels de fonds</p>
                  <p className="text-lg font-bold text-[#0F2942] font-mono-tabular mt-0.5">
                    {apartment.soldeAppelsFonds} DA
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 pt-2.5 border-t border-slate-200/80">
                Les montants exacts des autres appartements restent privés
                (seul l’état À jour / En retard est visible par tous).
              </p>
            )}

            {canCollectPayments && (
              <div className="pt-3 border-t border-slate-200/80">
                {!canCollectOnThisApt ? (
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Règle anti-fraude : vous ne pouvez pas encaisser un
                      paiement sur votre propre appartement.
                    </span>
                  </div>
                ) : !showPaymentForm ? (
                  <button
                    type="button"
                    onClick={() => setShowPaymentForm(true)}
                    className="w-full min-h-[42px] px-4 rounded-xl bg-[#0F2942] text-white text-xs font-semibold shadow-sm hover:bg-[#15385A] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Banknote className="w-4 h-4" />
                    <span>Enregistrer un encaissement (Espèces)</span>
                  </button>
                ) : (
                  <form
                    onSubmit={handleRecordPayment}
                    className="p-3.5 rounded-xl bg-white border border-slate-200 shadow-control space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#0F2942]">
                        Nouvel encaissement en espèces
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPaymentForm(false)}
                        className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Fermer
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                      {(
                        [
                          { key: 'electricite', label: 'Électricité' },
                          { key: 'appels_fonds', label: 'Appels de fonds' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setPaymentCompte(opt.key)}
                          className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            paymentCompte === opt.key
                              ? 'bg-[#0F2942] text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Montant (DA)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          required
                          value={paymentMontant}
                          onChange={(e) => setPaymentMontant(e.target.value)}
                          placeholder="Ex: 5000"
                          className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-sm font-mono-tabular focus:outline-none focus:border-[#0F2942]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          N° Reçu (optionnel)
                        </label>
                        <input
                          type="text"
                          value={paymentRef}
                          onChange={(e) => setPaymentRef(e.target.value)}
                          placeholder="Ex: REC-104"
                          className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-sm font-mono-tabular focus:outline-none focus:border-[#0F2942]"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={saving}
                      className="w-full min-h-[42px] px-4 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      Valider l’encaissement
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* Fiche de mise à jour de l'appartement */}
          {canEditFiches && (
            <form
              onSubmit={handleSaveMetadata}
              className="space-y-4 pt-5 border-t border-slate-200/80"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#0F2942]">
                  Informations du lot
                </h3>
                {blocAutoDetected && (
                  <span className="text-xs font-medium text-emerald-700">
                    Bloc {bloc} détecté automatiquement
                  </span>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-slate-50/90 space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      N° Appt
                    </label>
                    <input
                      type="text"
                      value={numero}
                      onChange={(e) => handleNumeroChange(e.target.value)}
                      required
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-900 font-mono-tabular shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15 transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Étage (1–6)
                    </label>
                    <select
                      value={etage}
                      onChange={(e) => setEtage(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-slate-900 font-mono-tabular shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15 transition-all"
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
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <span className="text-xs font-semibold text-slate-700">
                      Bloc
                    </span>
                    {(() => {
                      const activeRange = blocRanges.find((r) => r.bloc === bloc);
                      const detected = detectBlocFromNumero(numero, blocRanges);
                      if (detected && detected !== bloc) {
                        const other = blocRanges.find((r) => r.bloc === detected);
                        return (
                          <span className="text-xs font-medium text-amber-700">
                            {other
                              ? `N° ${numero.trim()} est dans la plage du Bloc ${detected} (${other.start}–${other.end})`
                              : `N° ${numero.trim()} correspond au Bloc ${detected}`}
                          </span>
                        );
                      }
                      if (activeRange && activeRange.count > 0) {
                        return (
                          <span className="text-xs text-slate-600">
                            Plage Bloc {bloc} : N° {activeRange.start} à {activeRange.end}
                          </span>
                        );
                      }
                      return null;
                    })()}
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
                            setBlocAutoDetected(false);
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nom propriétaire
                  </label>
                  <input
                    type="text"
                    value={occupantNom}
                    onChange={(e) => setOccupantNom(e.target.value)}
                    placeholder="Nom et prénom"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Numéro de téléphone
                  </label>
                  <input
                    type="tel"
                    value={telephone}
                    onChange={(e) => setTelephone(e.target.value)}
                    placeholder="05 / 06 / 07..."
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 font-mono-tabular shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15 transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    N° Marqueur (sous-compteur)
                  </label>
                  <input
                    type="text"
                    value={sousCompteurSerie}
                    onChange={(e) => setSousCompteurSerie(e.target.value)}
                    placeholder="Ex: 402918"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 font-mono-tabular shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Coefficient
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={coefficient}
                    onChange={(e) => setCoefficient(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 font-mono-tabular shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15 transition-all"
                  />
                </div>
              </div>

              {currentUser.role === 'super_admin' && (
                <label className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 cursor-pointer hover:bg-slate-100/80 transition-colors">
                  <input
                    type="checkbox"
                    checked={peutSaisirIndex}
                    onChange={(e) => setPeutSaisirIndex(e.target.checked)}
                    className="w-5 h-5 rounded border-slate-300 accent-[#0F2942]"
                  />
                  <span className="text-sm text-slate-700">
                    Autoriser l’occupant à saisir son index (caméra)
                  </span>
                </label>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#0F2942] text-white text-sm font-semibold shadow-md shadow-[#0F2942]/20 hover:bg-[#15385A] disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
              >
                Enregistrer les informations
              </button>
            </form>
          )}

          {/* Statut Occupé / Vide */}
          {canManageOcc && (
            <form
              onSubmit={handleSaveOccupation}
              className="space-y-4 pt-5 border-t border-slate-200/80"
            >
              <h3 className="text-sm font-bold text-[#0F2942]">
                Occupation (Occupé ou Vide)
              </h3>

              {!canEditStatus ? (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs shadow-control">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Règle anti-fraude : vous ne pouvez pas modifier le statut de
                    votre propre appartement. Un autre responsable ou le contrôleur
                    doit le faire.
                  </span>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                    {(
                      [
                        { key: 'occupe', label: 'Occupé' },
                        { key: 'non_occupe', label: 'Vide' },
                      ] as const
                    ).map((opt) => {
                      const active = statutOccupation === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setStatutOccupation(opt.key)}
                          className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-[#0F2942] text-white shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-white border border-slate-300 text-[#0F2942] text-sm font-semibold shadow-control hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Valider Occupé / Vide
                  </button>
                </>
              )}
            </form>
          )}

          {/* Index de départ du marqueur */}
          <div className="space-y-3.5 pt-5 border-t border-slate-200/80">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F2942]">
                Index de départ du marqueur
              </h3>
              <span className="text-xs text-slate-600">
                {DEPART_STATUT_LABEL[apartment.departStatut]}
              </span>
            </div>

            <div className="flex items-baseline justify-between p-3.5 rounded-xl bg-slate-50 text-sm">
              <span className="text-slate-600">Valeur enregistrée :</span>
              <span className="font-mono-tabular font-bold text-[#0F2942]">
                {apartment.indexDepart ? `${apartment.indexDepart} kWh` : 'Non saisi'}
              </span>
            </div>

            {apartment.departContestationMotif && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                Motif de contestation : {apartment.departContestationMotif}
              </div>
            )}

            {currentUser.role === 'super_admin' && (
              <form onSubmit={handleSaveInitialIndex} className="flex gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={indexDepartInput}
                  onChange={(e) => setIndexDepartInput(e.target.value)}
                  placeholder="Ex: 1425.5"
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-mono-tabular shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15 transition-all"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-4 rounded-xl bg-[#0F2942] text-white text-sm font-semibold shadow-sm hover:bg-[#15385A] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Enregistrer index
                </button>
              </form>
            )}

            {canValidateInitial && (
              <button
                type="button"
                onClick={handleValidateInitialIndex}
                disabled={saving}
                className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-700 text-white text-sm font-semibold shadow-md shadow-emerald-900/15 hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                Valider cet index de départ (2e contrôle)
              </button>
            )}

            {isLinkedOccupant &&
              apartment.departStatut === 'attente_occupant' && (
                <div className="space-y-3 pt-2">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleOccupantDecision('confirme')}
                      disabled={saving}
                      className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-700 text-white text-sm font-semibold shadow-sm hover:bg-emerald-800 cursor-pointer"
                    >
                      Confirmer mon index
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowContestForm((prev) => !prev)}
                      className="min-h-[44px] px-4 rounded-xl border border-red-300 text-red-700 text-sm font-semibold hover:bg-red-50 cursor-pointer"
                    >
                      Contester
                    </button>
                  </div>

                  {showContestForm && (
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        value={contestationMotif}
                        onChange={(e) => setContestationMotif(e.target.value)}
                        placeholder="Expliquez l'écart constaté sur votre marqueur..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15"
                      />
                      <button
                        type="button"
                        onClick={() => handleOccupantDecision('conteste')}
                        disabled={saving}
                        className="w-full min-h-[44px] px-4 rounded-xl bg-red-700 text-white text-sm font-semibold shadow-sm hover:bg-red-800 cursor-pointer"
                      >
                        Envoyer la contestation
                      </button>
                    </div>
                  )}
                </div>
              )}
          </div>

          {currentUser.role === 'super_admin' && totalLots > 1 && (
            <div className="pt-4 border-t border-slate-200/80 space-y-2">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-2 text-xs font-medium text-red-700 hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Retirer ce numéro</span>
                </button>
              ) : (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 space-y-2 shadow-control">
                  <p className="text-xs text-red-800">
                    Confirmer la suppression du lot n° {apartment.numero} ?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs cursor-pointer"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteLot}
                      disabled={saving}
                      className="px-3 py-1.5 rounded-lg bg-red-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Supprimer ce lot
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
