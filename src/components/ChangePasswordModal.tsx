import { useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import { AuthCredential, apiRequest } from '../lib/api';

interface ChangePasswordModalProps {
  isOpen: boolean;
  authCred: AuthCredential;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

export function ChangePasswordModal({
  isOpen,
  authCred,
  onClose,
  onSuccess,
}: ChangePasswordModalProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setError('Les deux nouveaux mots de passe ne correspondent pas.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiRequest(authCred, '/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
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
      aria-label="Changer mon mot de passe"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md max-h-[90vh] bg-white rounded-2xl sm:rounded-3xl shadow-elevated-modal flex flex-col overflow-hidden animate-panel-enter"
      >
        <div className="shrink-0 bg-gradient-to-br from-[#0F2942] via-[#133554] to-[#1A4369] px-5 py-3.5 text-white flex items-center justify-between gap-4 shadow-sm">
          <h2 className="text-base sm:text-lg font-bold tracking-tight text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-sky-300 shrink-0" />
            <span>Modifier mon mot de passe</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-sky-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5 bg-white">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Mot de passe actuel
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-sm shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nouveau mot de passe
            </label>
            <input
              type="password"
              required
              minLength={4}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-sm shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Confirmer le nouveau mot de passe
            </label>
            <input
              type="password"
              required
              minLength={4}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-sm shadow-control focus:outline-none focus:border-[#0F2942] focus:ring-2 focus:ring-[#0F2942]/15"
            />
          </div>
        </div>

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
            disabled={saving}
            className="flex-1 sm:flex-none min-h-[44px] px-6 rounded-xl bg-[#0F2942] text-white text-sm font-semibold shadow-md shadow-[#0F2942]/20 hover:bg-[#15385A] disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
          >
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </div>
  );
}
