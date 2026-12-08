import { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Building2, KeyRound, Lock, Phone, ShieldCheck } from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { publicPost } from '../lib/api';
import { BlocRange, detectBlocFromNumero } from '../lib/residence';
import { AppUser } from '../types';

interface AuthGateProps {
  onSessionLogin: (token: string, user: AppUser) => void;
}

export function AuthGate({ onSessionLogin }: AuthGateProps) {
  const [mode, setMode] = useState<'login' | 'bootstrap'>('login');
  const [superAdminExists, setSuperAdminExists] = useState(true);
  const [installCodeRequired, setInstallCodeRequired] = useState(false);
  const [blocRanges, setBlocRanges] = useState<BlocRange[]>([]);

  // Login form (téléphone pour admin/superadmin, ou n° apprt 29..64 pour utilisateur)
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Bootstrap Super Admin form
  const [saPhone, setSaPhone] = useState('');
  const [saName, setSaName] = useState('');
  const [saPassword, setSaPassword] = useState('');
  const [installCode, setInstallCode] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/auth/status')
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.superAdminExists === 'boolean') {
          setSuperAdminExists(data.superAdminExists);
          if (!data.superAdminExists) {
            setMode('bootstrap');
          }
        }
        if (typeof data.installCodeRequired === 'boolean') {
          setInstallCodeRequired(data.installCodeRequired);
        }
        if (Array.isArray(data.blocRanges)) {
          setBlocRanges(data.blocRanges);
        }
      })
      .catch(() => {
        // Garde le mode login par défaut
      });
  }, []);

  const handleCredentialsLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await publicPost<{ token: string; user: AppUser }>(
        '/api/auth/login',
        { identifier, password }
      );
      onSessionLogin(res.token, res.user);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Identifiant ou mot de passe incorrect.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrapSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await publicPost<{ token: string; user: AppUser }>(
        '/api/auth/bootstrap-superadmin',
        {
          phone: saPhone,
          displayName: saName,
          password: saPassword,
          installCode,
        }
      );
      onSessionLogin(res.token, res.user);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de créer le Super Admin.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de finaliser la connexion Google.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-65px)] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3 text-slate-700">
          <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">
              Copropriété · Blocs A, B, C
              {blocRanges.some((r) => r.count > 0)
                ? ` · ${blocRanges.reduce((s, r) => s + r.count, 0)} lots`
                : ''}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight text-balance">
              Accès Résidence Électricité & Charges
            </h1>
          </div>
        </div>

        {!superAdminExists && (
          <div className="flex p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('bootstrap');
                setError(null);
              }}
              className={`flex-1 min-h-[40px] px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                mode === 'bootstrap'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              1er démarrage : Super Admin
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 min-h-[40px] px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Connexion (Appt / Tél)
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm"
          >
            {error}
          </div>
        )}

        {mode === 'bootstrap' && !superAdminExists ? (
          <form onSubmit={handleBootstrapSuperAdmin} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
              Aucun Super Admin n'est encore enregistré. Créez ce compte unique
              avec votre <strong>numéro de téléphone</strong> et votre mot de
              passe pour gérer les admins et les appartements (29 à 64).
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Numéro de téléphone (identifiant Super Admin)
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  required
                  value={saPhone}
                  onChange={(e) => setSaPhone(e.target.value)}
                  placeholder="Ex: 0550123456"
                  className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-slate-300 text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nom complet
              </label>
              <input
                type="text"
                value={saName}
                onChange={(e) => setSaName(e.target.value)}
                placeholder="Ex: Fateh (Propriétaire)"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Mot de passe (6 caractères minimum)
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={saPassword}
                  onChange={(e) => setSaPassword(e.target.value)}
                  placeholder="Choisissez un mot de passe solide"
                  className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            </div>

            {installCodeRequired && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Code d'installation secret
                </label>
                <input
                  type="password"
                  required
                  value={installCode}
                  onChange={(e) => setInstallCode(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-slate-900 text-white font-semibold text-sm hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Création en cours...' : 'Créer le compte Super Admin'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleCredentialsLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Identifiant (N° d'appartement, ou N° de téléphone)
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Ex: 29 ou 0550123456"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm font-mono-tabular focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              {detectBlocFromNumero(identifier, blocRanges) && (
                <p className="text-xs text-emerald-700 font-medium mt-1">
                  Appartement {identifier.trim()} · Bloc{' '}
                  {detectBlocFromNumero(identifier, blocRanges)} détecté automatiquement
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Mot de passe
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="N° d'appartement ou mot de passe"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed space-y-1">
              <p>
                <strong>Utilisateur (appartements) :</strong> utilisez votre
                numéro d'appartement comme identifiant et mot de passe initial
                (ex. <span className="font-mono-tabular">29</span> /{' '}
                <span className="font-mono-tabular">29</span>).
              </p>
              <p>
                <strong>Super Admin / Admin :</strong> connectez-vous avec votre
                numéro de téléphone et votre mot de passe.
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-slate-900 text-white font-semibold text-sm hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Connexion...' : 'Se connecter'}
            </button>
          </form>
        )}

        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-4 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              Contrôle mutuel
            </span>
            <span className="inline-flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-slate-600" />
              Accès protégé
            </span>
          </div>
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="min-h-[40px] px-4 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            Connexion Google (optionnel)
          </button>
        </div>
      </div>
    </div>
  );
}
