import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  RotateCcw,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  Apartment,
  AppUser,
  PermissionKey,
  RolePermissionsMap,
  UserRole,
} from '../types';
import { AuthCredential, apiRequest } from '../lib/api';
import {
  DEFAULT_ROLE_PERMISSIONS,
  DOMAIN_LABELS,
  EDITABLE_ROLES,
  PERMISSION_DEFINITIONS,
  PermissionDomain,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  ROLE_SHORT_LABELS,
  STAFF_CREATABLE_ROLES,
  getDelegateBlocForRole,
} from '../lib/permissions';

interface UsersRolesViewProps {
  currentUser: AppUser;
  authCred: AuthCredential;
  apartments: Apartment[];
  rolePermissions: RolePermissionsMap;
  onChanged: () => Promise<void>;
  onOpenOwnPasswordModal: () => void;
}

type UsersSubTab = 'rights' | 'profiles' | 'passwords';
type StaffCreatableRole = (typeof STAFF_CREATABLE_ROLES)[number];

const ROLE_ORDER: Record<UserRole, number> = {
  super_admin: 0,
  tresorier: 1,
  admin: 2,
  delegue_a: 3,
  delegue_b: 4,
  delegue_c: 5,
  controleur: 6,
  occupant: 7,
};

const PERMISSION_DOMAINS: PermissionDomain[] = ['finance', 'technique', 'audit'];

export function UsersRolesView({
  currentUser,
  authCred,
  apartments,
  rolePermissions,
  onChanged,
  onOpenOwnPasswordModal,
}: UsersRolesViewProps) {
  const [subTab, setSubTab] = useState<UsersSubTab>('rights');
  const [usersList, setUsersList] = useState<AppUser[]>([]);
  const [localPerms, setLocalPerms] = useState<RolePermissionsMap>(
    rolePermissions || DEFAULT_ROLE_PERMISSIONS
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [savingRolePerm, setSavingRolePerm] = useState<string | null>(null);

  // Liste des comptes appartements : uniquement sur demande
  const [showApartmentAccounts, setShowApartmentAccounts] = useState(false);
  const [aptSearchQuery, setAptSearchQuery] = useState('');

  // Attribution de profil à un appartement existant (pas de création de compte)
  const [showAssignPanel, setShowAssignPanel] = useState(false);
  const [assignAptId, setAssignAptId] = useState<string>('');
  const [assignRole, setAssignRole] = useState<StaffCreatableRole>('tresorier');
  const [assignBloc, setAssignBloc] = useState<'' | 'A' | 'B' | 'C'>('');
  const [assigning, setAssigning] = useState(false);

  // Gestion des mots de passe
  const [selectedAptUserId, setSelectedAptUserId] = useState<string>('');
  const [customAptPassword, setCustomAptPassword] = useState('');
  const [staffPasswordDrafts, setStaffPasswordDrafts] = useState<
    Record<number, string>
  >({});
  const [editingStaffPwdId, setEditingStaffPwdId] = useState<number | null>(null);
  const [showAllAptPasswords, setShowAllAptPasswords] = useState(false);

  useEffect(() => {
    setLocalPerms(rolePermissions);
  }, [rolePermissions]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ users: AppUser[] }>(
        authCred,
        '/api/users'
      );
      setUsersList(data.users);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, [authCred]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const staffUsers = useMemo(
    () =>
      usersList
        .filter((u) => u.role !== 'occupant')
        .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.id - b.id),
    [usersList]
  );

  const occupantUsers = useMemo(
    () =>
      usersList
        .filter((u) => u.role === 'occupant')
        .sort((a, b) =>
          (a.username || a.displayName).localeCompare(
            b.username || b.displayName,
            'fr',
            { numeric: true, sensitivity: 'base' }
          )
        ),
    [usersList]
  );

  const filteredOccupants = useMemo(() => {
    const q = aptSearchQuery.trim().toLowerCase();
    if (!q) return occupantUsers;
    return occupantUsers.filter((u) => {
      const apt = apartments.find((a) => a.id === u.apartmentId);
      return (
        (u.username || '').toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        (apt
          ? `${apt.numero} ${apt.occupantNom} bloc ${apt.bloc}`
              .toLowerCase()
              .includes(q)
          : false)
      );
    });
  }, [occupantUsers, aptSearchQuery, apartments]);

  const sortedApartments = useMemo(
    () =>
      [...apartments].sort((a, b) =>
        a.numero.localeCompare(b.numero, 'fr', { numeric: true, sensitivity: 'base' })
      ),
    [apartments]
  );

  const selectedAptUser = useMemo(
    () =>
      occupantUsers.find((u) => String(u.id) === selectedAptUserId) || null,
    [occupantUsers, selectedAptUserId]
  );

  const handleToggleRolePermission = async (
    targetRole: (typeof EDITABLE_ROLES)[number],
    key: PermissionKey,
    nextVal: boolean
  ) => {
    setSavingRolePerm(`${targetRole}:${key}`);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiRequest<{ rolePermissions: RolePermissionsMap }>(
        authCred,
        `/api/role-permissions/${targetRole}`,
        {
          method: 'PUT',
          body: JSON.stringify({ [key]: nextVal }),
        }
      );
      setLocalPerms(res.rolePermissions);
      await onChanged();
      setSuccessMsg(
        `Droits du profil ${ROLE_LABELS[targetRole]} enregistrés.`
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de modifier ce droit.'
      );
    } finally {
      setSavingRolePerm(null);
    }
  };

  const handleResetDefaultPermissions = async () => {
    setSavingRolePerm('reset');
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiRequest<{ rolePermissions: RolePermissionsMap }>(
        authCred,
        '/api/role-permissions/reset',
        { method: 'POST' }
      );
      setLocalPerms(res.rolePermissions);
      await onChanged();
      setSuccessMsg('Droits par profil rétablis aux valeurs par défaut.');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Réinitialisation impossible.'
      );
    } finally {
      setSavingRolePerm(null);
    }
  };

  const handleUpdateUser = async (
    targetId: number,
    updates: Partial<{
      role: UserRole;
      apartmentId: number | null;
      blocReferent: 'A' | 'B' | 'C' | null;
      canViewDetailedBalances: boolean;
      isActive: boolean;
    }>
  ) => {
    setSavingId(targetId);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(authCred, `/api/users/${targetId}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      await loadUsers();
      await onChanged();
      setSuccessMsg('Attribution mise à jour.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    } finally {
      setSavingId(null);
    }
  };

  const handleAssignApartmentRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignAptId) {
      setError('Veuillez choisir un appartement dans la liste.');
      return;
    }
    setAssigning(true);
    setError(null);
    setSuccessMsg(null);
    const forcedBloc = getDelegateBlocForRole(assignRole);
    try {
      await apiRequest(authCred, '/api/users/assign-apartment', {
        method: 'POST',
        body: JSON.stringify({
          apartmentId: Number(assignAptId),
          role: assignRole,
          blocReferent:
            forcedBloc ?? (assignRole === 'admin' && assignBloc ? assignBloc : null),
        }),
      });
      const chosenApt = apartments.find((a) => String(a.id) === assignAptId);
      setAssignAptId('');
      setAssignBloc('');
      setShowAssignPanel(false);
      await loadUsers();
      await onChanged();
      setSuccessMsg(
        chosenApt
          ? `Profil ${ROLE_LABELS[assignRole]} attribué à l’Appt ${chosenApt.numero}.`
          : `Profil ${ROLE_LABELS[assignRole]} attribué.`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Attribution impossible.');
    } finally {
      setAssigning(false);
    }
  };

  const handleResetPassword = async (u: AppUser, customPwd?: string) => {
    setSavingId(u.id);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(authCred, `/api/users/${u.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify(
          customPwd && customPwd.trim() ? { newPassword: customPwd.trim() } : {}
        ),
      });
      await loadUsers();
      setEditingStaffPwdId(null);
      setCustomAptPassword('');
      setStaffPasswordDrafts((prev) => {
        const copy = { ...prev };
        delete copy[u.id];
        return copy;
      });
      setSuccessMsg(
        customPwd && customPwd.trim()
          ? `Nouveau mot de passe défini pour ${u.displayName || u.username}.`
          : `Mot de passe réinitialisé sur le N° d'appartement (${u.username}).`
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Réinitialisation impossible.'
      );
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl shadow-elevated-table border border-slate-200/70 p-8 text-center text-sm text-slate-500">
        Chargement des profils et droits...
      </div>
    );
  }

  const isSuperAdmin = currentUser.role === 'super_admin';
  const forcedAssignBloc = getDelegateBlocForRole(assignRole);
  const selectedAssignApt =
    apartments.find((a) => String(a.id) === assignAptId) || null;

  return (
    <div className="space-y-5">
      {/* Navigation interne sobre en 3 volets */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white rounded-2xl shadow-control border border-slate-200/80 p-2.5">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              {
                key: 'rights',
                label: 'Droits par profil',
                icon: ShieldCheck,
              },
              {
                key: 'profiles',
                label: `Attribution des profils (${staffUsers.length})`,
                icon: UserCheck,
              },
              {
                key: 'passwords',
                label: 'Mots de passe',
                icon: KeyRound,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setSubTab(tab.key);
                  setError(null);
                  setSuccessMsg(null);
                }}
                className={`inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0F2942] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {subTab === 'profiles' && isSuperAdmin && (
          <button
            type="button"
            onClick={() => setShowAssignPanel((prev) => !prev)}
            className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 rounded-xl bg-[#0F2942] text-white text-xs font-semibold shadow-sm hover:bg-[#15385A] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>Attribuer un profil</span>
          </button>
        )}

        {subTab === 'rights' && isSuperAdmin && (
          <button
            type="button"
            disabled={savingRolePerm === 'reset'}
            onClick={handleResetDefaultPermissions}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Rétablir par défaut</span>
          </button>
        )}
      </div>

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

      {/* VOLET 1 : DÉFINITION DES DROITS PAR PROFIL */}
      {subTab === 'rights' && (
        <div className="space-y-4">
          {/* Rappel synthétique de la séparation des pouvoirs */}
          <div className="grid md:grid-cols-3 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-control p-4">
              <div className="text-xs font-bold text-[#0F2942]">
                Trésorier · Finances &amp; Caisse
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Encaissements des lots, règlements de factures et suivi des soldes. Aucune modification technique des fiches ni validation d’index.
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-control p-4">
              <div className="text-xs font-bold text-[#0F2942]">
                Délégués A / B / C &amp; Admin · Terrain
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Fiches appartements, statut Occupé / Vide et relevés sur leur bloc attribué (A, B ou C). Ne manipulent pas la caisse.
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-control p-4">
              <div className="text-xs font-bold text-[#0F2942]">
                Contrôleur · Vérification indépendante
              </div>
              <p className="text-xs text-slate-600 mt-1">
                2e contrôle des index de départ, vérification Occupé / Vide et audit du journal. Ne modifie ni les fiches ni la caisse.
              </p>
            </div>
          </div>

          {/* Desktop : Tableau complet des 8 profils groupé par domaine */}
          <div className="hidden lg:block bg-white rounded-3xl shadow-elevated-table border border-slate-200/70 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gradient-to-r from-[#0F2942] via-[#133554] to-[#1A4369] text-white text-xs font-semibold">
                    <th className="py-3.5 px-5">Droit / Action par domaine</th>
                    <th className="py-3.5 px-3 text-center whitespace-nowrap">
                      Super Admin
                    </th>
                    {EDITABLE_ROLES.map((r) => (
                      <th
                        key={r}
                        className="py-3.5 px-3 text-center whitespace-nowrap"
                        title={ROLE_DESCRIPTIONS[r]}
                      >
                        {ROLE_SHORT_LABELS[r]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PERMISSION_DOMAINS.map((domain) => {
                    const domainPerms = PERMISSION_DEFINITIONS.filter(
                      (p) => p.domain === domain
                    );
                    return (
                      <FragmentGroup
                        key={domain}
                        domain={domain}
                        domainPerms={domainPerms}
                        localPerms={localPerms}
                        isSuperAdmin={isSuperAdmin}
                        savingRolePerm={savingRolePerm}
                        onToggle={handleToggleRolePermission}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 text-xs text-slate-500">
              Les Délégués Bloc A, B et C interviennent uniquement sur leur bloc respectif. Le Super Admin conserve l’ensemble des droits.
            </div>
          </div>

          {/* Mobile / Tablette : Cartes par profil groupées par domaine */}
          <div className="lg:hidden space-y-3">
            {EDITABLE_ROLES.map((r) => (
              <div
                key={r}
                className="bg-white rounded-2xl shadow-control border border-slate-200/80 overflow-hidden"
              >
                <div className="bg-[#0F2942] px-4 py-3 text-white">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>{ROLE_LABELS[r]}</span>
                    {getDelegateBlocForRole(r) && (
                      <span className="text-sky-200 font-normal">
                        Périmètre : Bloc {getDelegateBlocForRole(r)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-sky-100/80 mt-0.5">
                    {ROLE_DESCRIPTIONS[r]}
                  </p>
                </div>

                <div>
                  {PERMISSION_DOMAINS.map((domain) => {
                    const domainPerms = PERMISSION_DEFINITIONS.filter(
                      (p) => p.domain === domain
                    );
                    return (
                      <div key={domain}>
                        <div className="bg-slate-50 px-4 py-2 text-[11px] font-bold uppercase tracking-wide text-[#0F2942] border-y border-slate-200/70">
                          {DOMAIN_LABELS[domain]}
                        </div>
                        <div className="divide-y divide-slate-100">
                          {domainPerms.map((perm) => {
                            const checked = localPerms[r]?.[perm.key] ?? false;
                            const busy = savingRolePerm === `${r}:${perm.key}`;
                            return (
                              <label
                                key={perm.key}
                                className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-[#0F2942]">
                                    {perm.label}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {perm.description}
                                  </div>
                                </div>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={!isSuperAdmin || busy}
                                  onChange={(e) =>
                                    handleToggleRolePermission(
                                      r,
                                      perm.key,
                                      e.target.checked
                                    )
                                  }
                                  className="w-5 h-5 rounded border-slate-300 accent-[#0F2942] shrink-0"
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VOLET 2 : ATTRIBUTION DES PROFILS */}
      {subTab === 'profiles' && (
        <div className="space-y-4">
          {showAssignPanel && isSuperAdmin && (
            <form
              onSubmit={handleAssignApartmentRole}
              className="bg-white rounded-2xl shadow-elevated-table border border-slate-200/80 overflow-hidden"
            >
              <div className="bg-gradient-to-r from-[#0F2942] to-[#1A4369] px-5 py-3.5 text-white flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold">
                    Attribuer un profil à un appartement
                  </h3>
                  <p className="text-[11px] text-sky-100/85 mt-0.5">
                    Choisissez un appartement existant dans la résidence et nommez-le Trésorier, Délégué, Contrôleur ou Admin.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAssignPanel(false)}
                  className="text-sky-100 hover:text-white cursor-pointer"
                  aria-label="Fermer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Appartement dans la liste
                    </label>
                    <select
                      required
                      value={assignAptId}
                      onChange={(e) => setAssignAptId(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white font-mono-tabular shadow-control focus:outline-none focus:border-[#0F2942]"
                    >
                      <option value="">Choisir un appartement...</option>
                      {sortedApartments.map((a) => {
                        const existingUser = usersList.find(
                          (u) => u.role !== 'super_admin' && u.apartmentId === a.id
                        );
                        const roleTag =
                          existingUser && existingUser.role !== 'occupant'
                            ? ` · ${ROLE_LABELS[existingUser.role]}`
                            : '';
                        return (
                          <option key={a.id} value={a.id}>
                            Appt {a.numero} (Bloc {a.bloc})
                            {a.occupantNom ? ` — ${a.occupantNom}` : ''}
                            {roleTag}
                          </option>
                        );
                      })}
                    </select>
                    {selectedAssignApt && (
                      <p className="text-[11px] text-slate-500 mt-1">
                        Lot personnel protégé automatiquement contre toute auto-validation (Appt {selectedAssignApt.numero} · Bloc {selectedAssignApt.bloc}).
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Profil à attribuer
                    </label>
                    <select
                      value={assignRole}
                      onChange={(e) => {
                        const nextR = e.target.value as StaffCreatableRole;
                        setAssignRole(nextR);
                        const autoBloc = getDelegateBlocForRole(nextR);
                        setAssignBloc(autoBloc ?? '');
                      }}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white shadow-control focus:outline-none focus:border-[#0F2942]"
                    >
                      {STAFF_CREATABLE_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {ROLE_DESCRIPTIONS[assignRole]}
                    </p>
                  </div>
                </div>

                {assignRole === 'admin' && (
                  <div className="sm:w-1/2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Référent de bloc (optionnel)
                    </label>
                    <select
                      value={assignBloc}
                      onChange={(e) =>
                        setAssignBloc(e.target.value as '' | 'A' | 'B' | 'C')
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white shadow-control focus:outline-none focus:border-[#0F2942]"
                    >
                      <option value="">Toute la résidence</option>
                      <option value="A">Bloc A</option>
                      <option value="B">Bloc B</option>
                      <option value="C">Bloc C</option>
                    </select>
                  </div>
                )}

                {forcedAssignBloc &&
                  selectedAssignApt &&
                  selectedAssignApt.bloc !== forcedAssignBloc && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      Remarque : l’Appt {selectedAssignApt.numero} est situé au Bloc {selectedAssignApt.bloc}, mais le profil {ROLE_LABELS[assignRole]} interviendra sur le Bloc {forcedAssignBloc}.
                    </div>
                  )}

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowAssignPanel(false)}
                    className="min-h-[40px] px-4 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={assigning || !assignAptId}
                    className="min-h-[40px] px-5 rounded-xl bg-[#0F2942] text-white text-xs font-semibold hover:bg-[#15385A] disabled:opacity-50 cursor-pointer"
                  >
                    {assigning ? 'Attribution...' : 'Attribuer ce profil'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Table légère des responsables en fonction uniquement */}
          <div className="bg-white rounded-2xl sm:rounded-3xl shadow-elevated-table border border-slate-200/70 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-gradient-to-r from-[#0F2942] via-[#133554] to-[#1A4369] text-white text-xs font-semibold">
                    <th className="py-3.5 px-4">Appartement / Compte</th>
                    <th className="py-3.5 px-4">Profil attribué</th>
                    <th className="py-3.5 px-4">Périmètre bloc</th>
                    <th className="py-3.5 px-4">Lot personnel</th>
                    {isSuperAdmin && <th className="py-3.5 px-4 text-right">Accès</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {staffUsers.map((u) => {
                    const isSuperAccount = u.role === 'super_admin';
                    const lockedBloc = getDelegateBlocForRole(u.role);
                    const linkedApt = apartments.find((a) => a.id === u.apartmentId);
                    return (
                      <tr
                        key={u.id}
                        className={`transition-colors ${
                          !u.isActive
                            ? 'bg-slate-50/70 opacity-65'
                            : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#0F2942]">
                            {linkedApt
                              ? `Appt ${linkedApt.numero}${linkedApt.occupantNom ? ` · ${linkedApt.occupantNom}` : ''}`
                              : u.displayName || 'Responsable'}
                          </div>
                          <div className="text-xs font-mono-tabular text-slate-500">
                            ID : {u.username || u.phone || u.email}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {isSuperAdmin && !isSuperAccount ? (
                            <select
                              value={u.role}
                              disabled={savingId === u.id}
                              onChange={(e) =>
                                handleUpdateUser(u.id, {
                                  role: e.target.value as UserRole,
                                })
                              }
                              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium bg-white shadow-control focus:outline-none focus:border-[#0F2942]"
                            >
                              {EDITABLE_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {ROLE_LABELS[r]}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs font-bold text-[#0F2942]">
                              {ROLE_LABELS[u.role]}
                            </span>
                          )}
                          <div className="text-[11px] text-slate-500 mt-1 max-w-xs">
                            {ROLE_DESCRIPTIONS[u.role]}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {isSuperAdmin ? (
                            <select
                              value={lockedBloc ?? (u.blocReferent ?? '')}
                              disabled={savingId === u.id || Boolean(lockedBloc)}
                              onChange={(e) =>
                                handleUpdateUser(u.id, {
                                  blocReferent: e.target.value
                                    ? (e.target.value as 'A' | 'B' | 'C')
                                    : null,
                                })
                              }
                              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-xs bg-white shadow-control disabled:bg-slate-100 focus:outline-none focus:border-[#0F2942]"
                            >
                              <option value="">Aucun</option>
                              <option value="A">Bloc A</option>
                              <option value="B">Bloc B</option>
                              <option value="C">Bloc C</option>
                            </select>
                          ) : (
                            <span className="text-xs text-slate-700">
                              {u.blocReferent ? `Bloc ${u.blocReferent}` : '—'}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          {isSuperAdmin ? (
                            <select
                              value={u.apartmentId ?? ''}
                              disabled={savingId === u.id}
                              onChange={(e) =>
                                handleUpdateUser(u.id, {
                                  apartmentId: e.target.value
                                    ? Number(e.target.value)
                                    : null,
                                })
                              }
                              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-xs bg-white font-mono-tabular shadow-control focus:outline-none focus:border-[#0F2942]"
                            >
                              <option value="">Aucun</option>
                              {apartments.map((a) => (
                                <option key={a.id} value={a.id}>
                                  Appt {a.numero} (Bloc {a.bloc})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs font-mono-tabular text-slate-700">
                              {apartments.find((a) => a.id === u.apartmentId)
                                ?.numero || '—'}
                            </span>
                          )}
                        </td>
                        {isSuperAdmin && (
                          <td className="py-3.5 px-4 text-right">
                            {!isSuperAccount ? (
                              <button
                                type="button"
                                disabled={savingId === u.id}
                                onClick={() =>
                                  handleUpdateUser(u.id, { isActive: !u.isActive })
                                }
                                className={`text-xs font-semibold cursor-pointer ${
                                  u.isActive
                                    ? 'text-emerald-700 hover:underline'
                                    : 'text-red-700 hover:underline'
                                }`}
                              >
                                {u.isActive ? 'Actif' : 'Suspendu'}
                              </button>
                            ) : (
                              <span className="text-xs font-semibold text-emerald-700">
                                Actif
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Comptes appartements : masqués par défaut, affichés uniquement sur demande */}
          <div className="bg-white rounded-2xl shadow-control border border-slate-200/80 overflow-hidden">
            <div className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0F2942]">
                  Comptes des appartements ({occupantUsers.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Masqués par défaut · recherchez un numéro ou affichez la liste sur demande pour attribuer un profil (Trésorier, Délégué, Contrôleur...).
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                <div className="relative sm:w-52">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={aptSearchQuery}
                    onChange={(e) => setAptSearchQuery(e.target.value)}
                    placeholder="Chercher N° (ex: 42)..."
                    className="w-full min-h-[40px] pl-9 pr-8 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:bg-white focus:outline-none focus:border-[#0F2942]"
                  />
                  {aptSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setAptSearchQuery('')}
                      aria-label="Effacer"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowApartmentAccounts((prev) => !prev)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#0F2942] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  {showApartmentAccounts ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Masquer la liste</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Afficher les appartements</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {(showApartmentAccounts || aptSearchQuery.trim().length > 0) && (
              <div className="border-t border-slate-100 overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 text-xs font-semibold border-b border-slate-200">
                      <th className="py-3 px-4">Compte appartement</th>
                      <th className="py-3 px-4">Profil attribué</th>
                      <th className="py-3 px-4">Soldes détaillés</th>
                      {isSuperAdmin && <th className="py-3 px-4 text-right">Accès</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOccupants.length === 0 ? (
                      <tr>
                        <td
                          colSpan={isSuperAdmin ? 4 : 3}
                          className="py-6 px-4 text-center text-xs text-slate-500"
                        >
                          Aucun compte appartement ne correspond à « {aptSearchQuery} ».
                        </td>
                      </tr>
                    ) : (
                      filteredOccupants.map((u) => (
                        <tr key={u.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4">
                            <span className="font-semibold text-[#0F2942] font-mono-tabular">
                              {u.displayName}
                            </span>
                            <span className="text-xs text-slate-500 ml-2 font-mono-tabular">
                              ID : {u.username}
                            </span>
                          </td>
                          <td className="py-2.5 px-4">
                            {isSuperAdmin ? (
                              <select
                                value={u.role}
                                disabled={savingId === u.id}
                                onChange={(e) =>
                                  handleUpdateUser(u.id, {
                                    role: e.target.value as UserRole,
                                  })
                                }
                                className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#0F2942]"
                              >
                                {EDITABLE_ROLES.map((r) => (
                                  <option key={r} value={r}>
                                    {ROLE_LABELS[r]}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-xs">{ROLE_LABELS[u.role]}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            {isSuperAdmin ? (
                              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={u.canViewDetailedBalances}
                                  disabled={savingId === u.id}
                                  onChange={(e) =>
                                    handleUpdateUser(u.id, {
                                      canViewDetailedBalances: e.target.checked,
                                    })
                                  }
                                  className="w-4 h-4 rounded border-slate-300 accent-[#0F2942]"
                                />
                                <span>
                                  {u.canViewDetailedBalances ? 'Autorisé' : 'Par profil'}
                                </span>
                              </label>
                            ) : (
                              <span className="text-xs text-slate-600">
                                {u.canViewDetailedBalances ? 'Autorisé' : 'Par profil'}
                              </span>
                            )}
                          </td>
                          {isSuperAdmin && (
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                disabled={savingId === u.id}
                                onClick={() =>
                                  handleUpdateUser(u.id, { isActive: !u.isActive })
                                }
                                className={`text-xs font-semibold cursor-pointer ${
                                  u.isActive
                                    ? 'text-emerald-700 hover:underline'
                                    : 'text-red-700 hover:underline'
                                }`}
                              >
                                {u.isActive ? 'Actif' : 'Suspendu'}
                              </button>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VOLET 3 : GESTION DES MOTS DE PASSE */}
      {subTab === 'passwords' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl shadow-control border border-slate-200/80 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0F2942]">
                Mon mot de passe personnel
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Compte connecté : {currentUser.username || currentUser.phone || currentUser.email}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenOwnPasswordModal}
              className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-xl bg-[#0F2942] text-white text-xs font-semibold shadow-sm hover:bg-[#15385A] cursor-pointer whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-4 h-4" />
              <span>Modifier mon mot de passe</span>
            </button>
          </div>

          {isSuperAdmin && (
            <>
              <div className="bg-white rounded-2xl shadow-elevated-table border border-slate-200/70 overflow-hidden">
                <div className="bg-gradient-to-r from-[#0F2942] to-[#1A4369] px-5 py-3 text-white">
                  <h3 className="text-sm font-bold">
                    Réinitialiser le mot de passe d’un appartement
                  </h3>
                </div>

                <div className="p-5 space-y-4">
                  <div className="grid sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Sélectionner l’appartement concerné
                      </label>
                      <select
                        value={selectedAptUserId}
                        onChange={(e) => {
                          setSelectedAptUserId(e.target.value);
                          setCustomAptPassword('');
                        }}
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm font-mono-tabular shadow-control focus:outline-none focus:border-[#0F2942]"
                      >
                        <option value="">Choisir un numéro...</option>
                        {occupantUsers.map((u) => (
                          <option key={u.id} value={u.id}>
                            Appt {u.username} ·{' '}
                            {u.mustChangePassword ? 'Mot de passe initial' : 'Personnalisé'}
                          </option>
                        ))}
                      </select>
                    </div>

                    {selectedAptUser && (
                      <div className="text-xs text-slate-600 pb-2.5">
                        Statut actuel :{' '}
                        <span className="font-semibold text-[#0F2942]">
                          {selectedAptUser.mustChangePassword
                            ? `Initial (identique au N° ${selectedAptUser.username})`
                            : 'Mot de passe personnalisé par l’occupant'}
                        </span>
                      </div>
                    )}
                  </div>

                  {selectedAptUser && (
                    <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center gap-3">
                      <button
                        type="button"
                        disabled={savingId === selectedAptUser.id}
                        onClick={() => handleResetPassword(selectedAptUser)}
                        className="min-h-[42px] px-4 rounded-xl bg-[#0F2942] text-white text-xs font-semibold hover:bg-[#15385A] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        Réinitialiser sur le N° ({selectedAptUser.username})
                      </button>

                      <div className="flex-1 flex items-center gap-2">
                        <input
                          type="text"
                          value={customAptPassword}
                          onChange={(e) => setCustomAptPassword(e.target.value)}
                          placeholder="Ou saisir un mot de passe temporaire..."
                          className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-xs shadow-control focus:outline-none focus:border-[#0F2942]"
                        />
                        <button
                          type="button"
                          disabled={
                            savingId === selectedAptUser.id ||
                            customAptPassword.trim().length < 4
                          }
                          onClick={() =>
                            handleResetPassword(selectedAptUser, customAptPassword)
                          }
                          className="min-h-[42px] px-4 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#0F2942] hover:bg-slate-50 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                        >
                          Définir
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white rounded-2xl shadow-elevated-table border border-slate-200/70 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100">
                  <h3 className="text-sm font-bold text-[#0F2942]">
                    Mots de passe des responsables ({staffUsers.length})
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 text-xs font-semibold border-b border-slate-200">
                        <th className="py-3 px-4">Responsable</th>
                        <th className="py-3 px-4">Profil</th>
                        <th className="py-3 px-4">État</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {staffUsers.map((u) => {
                        const isSelf = u.id === currentUser.id;
                        const isEditing = editingStaffPwdId === u.id;
                        const draft = staffPasswordDrafts[u.id] || '';
                        return (
                          <tr key={u.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              <div className="font-semibold text-[#0F2942]">
                                {u.displayName}
                              </div>
                              <div className="text-xs font-mono-tabular text-slate-500">
                                {u.username || u.phone || u.email}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-xs font-semibold text-slate-700">
                              {ROLE_LABELS[u.role]}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-600">
                              {u.mustChangePassword
                                ? 'Temporaire (à changer)'
                                : 'Personnalisé'}
                            </td>
                            <td className="py-3 px-4 text-right">
                              {isSelf ? (
                                <button
                                  type="button"
                                  onClick={onOpenOwnPasswordModal}
                                  className="text-xs font-semibold text-[#0F2942] hover:underline cursor-pointer"
                                >
                                  Modifier le mien
                                </button>
                              ) : isEditing ? (
                                <div className="inline-flex items-center gap-2 justify-end">
                                  <input
                                    type="password"
                                    minLength={6}
                                    value={draft}
                                    onChange={(e) =>
                                      setStaffPasswordDrafts((prev) => ({
                                        ...prev,
                                        [u.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="6 car. min"
                                    className="w-32 min-h-[36px] px-2.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-[#0F2942]"
                                  />
                                  <button
                                    type="button"
                                    disabled={
                                      savingId === u.id || draft.trim().length < 6
                                    }
                                    onClick={() => handleResetPassword(u, draft)}
                                    className="min-h-[36px] px-3 rounded-lg bg-[#0F2942] text-white text-xs font-semibold disabled:opacity-45 cursor-pointer"
                                  >
                                    Valider
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingStaffPwdId(null)}
                                    className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                                  >
                                    Annuler
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setEditingStaffPwdId(u.id)}
                                  className="text-xs font-semibold text-[#0F2942] hover:underline cursor-pointer"
                                >
                                  Définir nouveau mot de passe
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white rounded-2xl shadow-control border border-slate-200/80 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAllAptPasswords((prev) => !prev)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
                >
                  <div>
                    <span className="text-sm font-bold text-[#0F2942]">
                      État des mots de passe de tous les appartements (
                      {occupantUsers.length})
                    </span>
                    <span className="block text-xs text-slate-500 mt-0.5">
                      Affichage sur demande uniquement
                    </span>
                  </div>
                  {showAllAptPasswords ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                </button>

                {showAllAptPasswords && (
                  <div className="border-t border-slate-100 overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 text-xs font-semibold border-b border-slate-200">
                          <th className="py-2.5 px-4">Appartement</th>
                          <th className="py-2.5 px-4">État du mot de passe</th>
                          <th className="py-2.5 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {occupantUsers.map((u) => (
                          <tr key={u.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 font-mono-tabular font-semibold text-[#0F2942]">
                              Appt {u.username}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-600">
                              {u.mustChangePassword
                                ? 'Mot de passe initial'
                                : 'Personnalisé'}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                disabled={savingId === u.id}
                                onClick={() => handleResetPassword(u)}
                                className="text-xs font-semibold text-[#0F2942] hover:underline cursor-pointer"
                              >
                                Réinitialiser ({u.username})
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function FragmentGroup({
  domain,
  domainPerms,
  localPerms,
  isSuperAdmin,
  savingRolePerm,
  onToggle,
}: {
  domain: PermissionDomain;
  domainPerms: Array<{
    key: PermissionKey;
    domain: PermissionDomain;
    label: string;
    description: string;
  }>;
  localPerms: RolePermissionsMap;
  isSuperAdmin: boolean;
  savingRolePerm: string | null;
  onToggle: (
    targetRole: (typeof EDITABLE_ROLES)[number],
    key: PermissionKey,
    nextVal: boolean
  ) => void;
}) {
  return (
    <>
      <tr className="bg-slate-50/95 border-y border-slate-200/80">
        <td
          colSpan={EDITABLE_ROLES.length + 2}
          className="py-2 px-5 text-[11px] font-bold uppercase tracking-wider text-[#0F2942]"
        >
          {DOMAIN_LABELS[domain]}
        </td>
      </tr>
      {domainPerms.map((perm) => (
        <tr
          key={perm.key}
          className="border-b border-slate-100 hover:bg-slate-50/70 transition-colors"
        >
          <td className="py-3.5 px-5">
            <div className="font-semibold text-[#0F2942]">{perm.label}</div>
            <div className="text-xs text-slate-500 mt-0.5">
              {perm.description}
            </div>
          </td>

          <td className="py-3.5 px-3 text-center">
            <input
              type="checkbox"
              checked={true}
              disabled
              aria-label={`${perm.label} pour Super Admin`}
              className="w-4 h-4 rounded border-slate-300 accent-[#0F2942] opacity-60"
            />
          </td>

          {EDITABLE_ROLES.map((r) => {
            const checked = localPerms[r]?.[perm.key] ?? false;
            const busy = savingRolePerm === `${r}:${perm.key}`;
            return (
              <td key={r} className="py-3.5 px-3 text-center">
                <label className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!isSuperAdmin || busy}
                    onChange={(e) =>
                      onToggle(r, perm.key, e.target.checked)
                    }
                    aria-label={`${perm.label} pour ${ROLE_LABELS[r]}`}
                    className="w-4 h-4 rounded border-slate-300 accent-[#0F2942] cursor-pointer disabled:cursor-not-allowed"
                  />
                </label>
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
