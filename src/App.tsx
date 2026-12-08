import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  Building2,
  FileText,
  KeyRound,
  Plus,
  Settings2,
  Users,
} from 'lucide-react';
import { auth } from './lib/firebase';
import { AuthCredential, apiRequest } from './lib/api';
import { deriveBlocRanges } from './lib/residence';
import {
  DEFAULT_ROLE_PERMISSIONS,
  ROLE_LABELS,
  getDefaultPermissionsForRole,
} from './lib/permissions';
import {
  Apartment,
  AppUser,
  ProfilePermissions,
  RolePermissionsMap,
} from './types';
import { AuthGate } from './components/AuthGate';
import { ApartmentsTable } from './components/ApartmentsTable';
import { ApartmentDrawer } from './components/ApartmentDrawer';
import { AddApartmentModal } from './components/AddApartmentModal';
import { BlocDistributionModal } from './components/BlocDistributionModal';
import { UsersRolesView } from './components/UsersRolesView';
import { AuditLogView } from './components/AuditLogView';
import { ChangePasswordModal } from './components/ChangePasswordModal';

type ActiveTab = 'apartments' | 'users' | 'audit';

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [rolePermissions, setRolePermissions] = useState<RolePermissionsMap>(
    DEFAULT_ROLE_PERMISSIONS
  );
  const [myPermissions, setMyPermissions] = useState<ProfilePermissions>(
    DEFAULT_ROLE_PERMISSIONS.occupant
  );
  const [superAdminExists, setSuperAdminExists] = useState(true);
  const [installCodeRequired, setInstallCodeRequired] = useState(false);

  const [claimPhone, setClaimPhone] = useState('');
  const [claimPassword, setClaimPassword] = useState('');
  const [installCodeInput, setInstallCodeInput] = useState('');
  const [claimingSuperAdmin, setClaimingSuperAdmin] = useState(false);

  const [apartments, setApartments] = useState<Apartment[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('apartments');

  const [selectedApartment, setSelectedApartment] = useState<Apartment | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showBlocModal, setShowBlocModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const authCred: AuthCredential | null = useMemo(() => {
    if (sessionToken) return { type: 'session', token: sessionToken };
    if (firebaseUser) return { type: 'firebase', user: firebaseUser };
    return null;
  }, [sessionToken, firebaseUser]);

  const loadResidenceData = useCallback(async (cred: AuthCredential) => {
    setLoadingData(true);
    setError(null);
    try {
      const meRes = await apiRequest<{
        user: AppUser;
        superAdminExists: boolean;
        installCodeRequired: boolean;
        rolePermissions?: RolePermissionsMap;
        myPermissions?: ProfilePermissions;
      }>(cred, '/api/me');
      setCurrentUser(meRes.user);
      setSuperAdminExists(meRes.superAdminExists);
      setInstallCodeRequired(meRes.installCodeRequired);
      if (meRes.rolePermissions) {
        setRolePermissions(meRes.rolePermissions);
      }
      setMyPermissions(
        meRes.myPermissions || getDefaultPermissionsForRole(meRes.user.role)
      );

      const aptRes = await apiRequest<{ apartments: Apartment[] }>(
        cred,
        '/api/apartments'
      );
      setApartments(aptRes.apartments);
      setSelectedApartment((prev) =>
        prev ? aptRes.apartments.find((a) => a.id === prev.id) || null : null
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les données de la résidence.'
      );
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (authCred) {
      loadResidenceData(authCred);
    } else {
      setCurrentUser(null);
      setApartments([]);
    }
  }, [authCred, loadResidenceData]);

  const handleSessionLogin = (token: string, user: AppUser) => {
    setSessionToken(token);
    setCurrentUser(user);
  };

  const handleClaimSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authCred) return;
    setClaimingSuperAdmin(true);
    setError(null);
    try {
      await apiRequest(authCred, '/api/auth/claim-super-admin', {
        method: 'POST',
        body: JSON.stringify({
          phone: claimPhone,
          password: claimPassword,
          installCode: installCodeInput,
        }),
      });
      await loadResidenceData(authCred);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible d'activer le rôle Super Admin."
      );
    } finally {
      setClaimingSuperAdmin(false);
    }
  };

  const handleSignOut = async () => {
    setSessionToken(null);
    setCurrentUser(null);
    setApartments([]);
    setActiveTab('apartments');
    if (firebaseUser) {
      await signOut(auth);
    }
  };

  const canAccessAdminTabs = Boolean(
    currentUser && currentUser.role !== 'occupant'
  );

  const canViewJournalTab = myPermissions.canViewJournal;

  const canViewAnyDetails =
    myPermissions.canViewDetailedBalances ||
    Boolean(currentUser?.canViewDetailedBalances);

  const blocRanges = useMemo(
    () => deriveBlocRanges(apartments),
    [apartments]
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract : 3 zones, 1 ligne */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-8">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('apartments');
          }}
          className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          Gestion Résidence
        </a>

        {authCred && currentUser && (
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('apartments')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'apartments'
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Table Appartements
            </button>
            {(canAccessAdminTabs || canViewJournalTab) && (
              <>
                {canAccessAdminTabs && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('users')}
                    className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTab === 'users'
                        ? 'border-slate-900 text-slate-900'
                        : 'border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Comptes & Rôles
                  </button>
                )}
                {canViewJournalTab && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('audit')}
                    className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTab === 'audit'
                        ? 'border-slate-900 text-slate-900'
                        : 'border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Journal
                  </button>
                )}
              </>
            )}
          </nav>
        )}

        <div className="flex items-center gap-3 shrink-0">
          {authCred && (
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Déconnexion
            </button>
          )}
        </div>
      </header>

      {!authReady ? (
        <main className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500">
          Vérification de la session...
        </main>
      ) : !authCred ? (
        <main className="flex-1">
          <AuthGate onSessionLogin={handleSessionLogin} />
        </main>
      ) : (
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-10 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500">
                Identifiant :{' '}
                <span className="font-mono-tabular">
                  {currentUser?.username ||
                    currentUser?.phone ||
                    currentUser?.email}
                </span>
                {currentUser ? ` · Profil : ${ROLE_LABELS[currentUser.role]}` : ''}
                {currentUser?.apartmentId
                  ? ` · Mon appartement : N° ${
                      apartments.find((a) => a.id === currentUser.apartmentId)
                        ?.numero || '—'
                    }`
                  : ''}
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#0F2942] tracking-tight mt-0.5 text-balance">
                {activeTab === 'apartments'
                  ? `Table des ${apartments.length > 0 ? `${apartments.length} ` : ''}appartements`
                  : activeTab === 'users'
                    ? 'Profils, comptes et droits d’accès'
                    : 'Journal des opérations'}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {activeTab !== 'users' && (
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(true)}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-white border border-slate-300 text-sm font-medium text-slate-900 shadow-control hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Mot de passe</span>
                </button>
              )}

              {activeTab === 'apartments' && myPermissions.canEditApartments && (
                <button
                  type="button"
                  onClick={() => setShowAddModal(true)}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-[#0F2942] text-sm font-semibold text-white shadow-sm shadow-[#0F2942]/20 hover:bg-[#15385A] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>Saisir un appartement</span>
                </button>
              )}

              {activeTab === 'apartments' &&
                currentUser?.role === 'super_admin' && (
                  <button
                    type="button"
                    onClick={() => setShowBlocModal(true)}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-white border border-slate-300 text-sm font-medium text-slate-900 shadow-control hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <Settings2 className="w-4 h-4" />
                    <span>Répartition Blocs (A/B/C)</span>
                  </button>
                )}
            </div>
          </div>

          {currentUser?.mustChangePassword && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-sm text-amber-900">
                Vous utilisez encore votre mot de passe initial. Pour sécuriser
                votre compte, changez votre mot de passe dès maintenant.
              </p>
              <button
                type="button"
                onClick={() => setShowPasswordModal(true)}
                className="min-h-[40px] px-4 rounded-xl bg-amber-900 text-white text-xs font-semibold hover:bg-amber-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                Changer mon mot de passe
              </button>
            </div>
          )}

          {currentUser && !superAdminExists && (
            <form
              onSubmit={handleClaimSuperAdmin}
              className="bg-white border border-slate-300 rounded-2xl p-5 space-y-4"
            >
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Initialisation de la résidence : activer le compte Super Admin
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Enregistrez votre numéro de téléphone et un mot de passe pour
                  devenir le Super Admin unique de la résidence.
                </p>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <input
                  type="tel"
                  required
                  value={claimPhone}
                  onChange={(e) => setClaimPhone(e.target.value)}
                  placeholder="N° téléphone (ex: 0550123456)"
                  className="min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={claimPassword}
                  onChange={(e) => setClaimPassword(e.target.value)}
                  placeholder="Mot de passe (6 car. min)"
                  className="min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm"
                />
                {installCodeRequired && (
                  <input
                    type="password"
                    required
                    value={installCodeInput}
                    onChange={(e) => setInstallCodeInput(e.target.value)}
                    placeholder="Code d'installation"
                    className="min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm"
                  />
                )}
                <button
                  type="submit"
                  disabled={claimingSuperAdmin}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {claimingSuperAdmin ? 'Activation...' : 'Activer Super Admin'}
                </button>
              </div>
            </form>
          )}

          {error && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm"
            >
              {error}
            </div>
          )}

          {activeTab === 'apartments' && (
            <ApartmentsTable
              apartments={apartments}
              blocRanges={blocRanges}
              canViewAnyDetails={canViewAnyDetails}
              loading={loadingData}
              onSelectApartment={setSelectedApartment}
            />
          )}

          {activeTab === 'users' && currentUser && canAccessAdminTabs && (
            <UsersRolesView
              currentUser={currentUser}
              authCred={authCred}
              apartments={apartments}
              rolePermissions={rolePermissions}
              onChanged={() => loadResidenceData(authCred)}
              onOpenOwnPasswordModal={() => setShowPasswordModal(true)}
            />
          )}

          {activeTab === 'audit' && canViewJournalTab && (
            <AuditLogView authCred={authCred} />
          )}
        </main>
      )}

      {authCred && currentUser && canAccessAdminTabs && (
        <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-3 items-center">
          <button
            type="button"
            onClick={() => setActiveTab('apartments')}
            className={`h-full flex flex-col items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'apartments' ? 'text-slate-900 font-semibold' : 'text-slate-500'
            }`}
          >
            <Building2 className="w-5 h-5" />
            <span className="text-[11px]">{apartments.length} Lots</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`h-full flex flex-col items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'users' ? 'text-slate-900 font-semibold' : 'text-slate-500'
            }`}
          >
            <Users className="w-5 h-5" />
            <span className="text-[11px]">Comptes</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`h-full flex flex-col items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'audit' ? 'text-slate-900 font-semibold' : 'text-slate-500'
            }`}
          >
            <FileText className="w-5 h-5" />
            <span className="text-[11px]">Journal</span>
          </button>
        </nav>
      )}

      {authCred && currentUser && (
        <>
          <ApartmentDrawer
            apartment={selectedApartment}
            currentUser={currentUser}
            myPermissions={myPermissions}
            authCred={authCred}
            totalLots={apartments.length}
            blocRanges={blocRanges}
            onClose={() => setSelectedApartment(null)}
            onUpdated={() => loadResidenceData(authCred)}
          />
          <AddApartmentModal
            isOpen={showAddModal}
            blocRanges={blocRanges}
            authCred={authCred}
            onClose={() => setShowAddModal(false)}
            onSuccess={() => loadResidenceData(authCred)}
          />
          <BlocDistributionModal
            isOpen={showBlocModal}
            blocRanges={blocRanges}
            totalLots={apartments.length}
            authCred={authCred}
            onClose={() => setShowBlocModal(false)}
            onSuccess={() => loadResidenceData(authCred)}
          />
          <ChangePasswordModal
            isOpen={showPasswordModal}
            authCred={authCred}
            onClose={() => setShowPasswordModal(false)}
            onSuccess={() => loadResidenceData(authCred)}
          />
        </>
      )}
    </div>
  );
}
