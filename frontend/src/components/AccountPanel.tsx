import { useState } from 'react';
import { KeyRound, User, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../api';
import type { UserProfile } from '../types';

interface AccountPanelProps {
  token: string;
  user: UserProfile;
}

export function AccountPanel({ token, user }: AccountPanelProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    setSaving(true);
    try {
      await apiFetch(
        '/users/me/password',
        {
          method: 'POST',
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword,
          }),
        },
        token,
      );
      setCurrentPassword('');
      setNewPassword('');
      setStatusMsg('Votre mot de passe a bien été mis à jour.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur modification mot de passe');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2">
          <User className="h-4 w-4 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">Informations du compte</h2>
        </div>
        <div className="grid gap-2.5 text-xs text-slate-600 sm:grid-cols-2">
          <p>
            Identité :{' '}
            <strong className="text-slate-900">
              {user.first_name} {user.last_name}
            </strong>
          </p>
          <p>
            Classe : <strong className="text-slate-900">{user.class_name}</strong>
          </p>
          <p>
            E-mail : <strong className="text-slate-900">{user.email}</strong>
          </p>
          <p>
            Statut MDLE :{' '}
            <strong className={user.is_adherent ? 'text-emerald-700' : 'text-amber-700'}>
              {user.is_adherent ? 'Adhérent à jour' : 'En attente de cotisation'}
            </strong>
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">Changer mon mot de passe</h2>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-3 text-xs">
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="password"
              required
              placeholder="Mot de passe actuel"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Nouveau mot de passe (6 car. min)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {statusMsg && (
            <p className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4" /> {statusMsg}
            </p>
          )}
          {errorMsg && (
            <p className="rounded-xl bg-red-50 px-3 py-2 font-medium text-red-700">{errorMsg}</p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-slate-900 px-4 py-2 font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? 'Enregistrement...' : 'Mettre à jour le mot de passe'}
          </button>
        </form>
      </div>
    </div>
  );
}