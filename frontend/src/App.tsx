import { useEffect, useState } from 'react';
import { LogOut, Radio, QrCode, Gamepad2, Shield } from 'lucide-react';
import { apiFetch } from './api';
import { AuthForm } from './components/AuthForm';
import { StudentPassCard } from './components/StudentPassCard';
import { StaffPanel } from './components/StaffPanel';
import { ConsoleBooking } from './components/ConsoleBooking';
import type { AuthResponse, FoyerStatus, UserProfile } from './types';

type MobileTab = 'pass' | 'consoles' | 'staff';

export function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('mdle_token'));
  const [user, setUser] = useState<UserProfile | null>(null);
  const [clockOffsetSec, setClockOffsetSec] = useState(0);
  const [mobileTab, setMobileTab] = useState<MobileTab>('pass');
  const [foyer, setFoyer] = useState<FoyerStatus>({
    is_open: false,
    staff_note: 'Chargement du statut...',
    updated_at: '',
  });

  function applyFoyerStatus(data: FoyerStatus) {
    setFoyer(data);
    if (typeof data.server_time === 'number' && data.server_time > 0) {
      const localSec = Math.floor(Date.now() / 1000);
      setClockOffsetSec(data.server_time - localSec);
    }
  }

  useEffect(() => {
    const fetchFoyer = () => {
      apiFetch<FoyerStatus>('/foyer/status')
        .then(applyFoyerStatus)
        .catch(() =>
          setFoyer({
            is_open: false,
            staff_note: 'Serveur API hors ligne',
            updated_at: '',
          }),
        );
    };

    fetchFoyer();
    const interval = setInterval(fetchFoyer, 15000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!token) {
      setUser(null);
      return;
    }
    apiFetch<UserProfile>('/auth/me', {}, token)
      .then(setUser)
      .catch(() => {
        localStorage.removeItem('mdle_token');
        setToken(null);
        setUser(null);
      });
  }, [token]);

  function handleAuthSuccess(auth: AuthResponse) {
    localStorage.setItem('mdle_token', auth.token);
    setToken(auth.token);
    setUser(auth.user);
  }

  function handleLogout() {
    localStorage.removeItem('mdle_token');
    setToken(null);
    setUser(null);
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-20 text-slate-900 md:pb-10">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 font-bold text-white">
              M
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight">Plateforme MDLE</h1>
              <p className="text-xs text-slate-500">Maison des Lycéens</p>
            </div>
          </div>

          {user && (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" /> Déconnexion
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <section
          className={`flex items-center justify-between rounded-2xl border p-5 shadow-xs ${
            foyer.is_open
              ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950'
              : 'border-rose-200 bg-rose-50/80 text-rose-950'
          }`}
        >
          <div className="flex items-center gap-3">
            <Radio
              className={`h-6 w-6 ${
                foyer.is_open ? 'animate-pulse text-emerald-600' : 'text-rose-600'
              }`}
            />
            <div>
              <p className="text-sm font-bold">
                Foyer {foyer.is_open ? 'OUVERT' : 'FERMÉ'}
              </p>
              <p className="text-sm opacity-90">{foyer.staff_note}</p>
            </div>
          </div>
        </section>

        {!user || !token ? (
          <AuthForm onSuccess={handleAuthSuccess} />
        ) : (
          <div className="grid gap-6 md:grid-cols-12">
            <div
              className={`space-y-6 ${
                user.role === 'staff' ? 'md:col-span-7' : 'md:col-span-5'
              } ${mobileTab !== 'pass' ? 'hidden md:block' : ''}`}
            >
              <StudentPassCard user={user} clockOffsetSec={clockOffsetSec} />
              <div className="hidden md:block">
                <ConsoleBooking token={token} user={user} />
              </div>
            </div>

            <div className={mobileTab !== 'consoles' ? 'hidden' : 'md:hidden'}>
              <ConsoleBooking token={token} user={user} />
            </div>

            {user.role === 'staff' ? (
              <div
                className={`md:col-span-5 ${mobileTab !== 'staff' ? 'hidden md:block' : ''}`}
              >
                <StaffPanel
                  token={token}
                  currentUserId={user.id}
                  foyer={foyer}
                  onFoyerUpdated={applyFoyerStatus}
                />
              </div>
            ) : (
              <div className="hidden md:col-span-7 md:block">
                <ConsoleBooking token={token} user={user} />
              </div>
            )}
          </div>
        )}
      </main>

      {user && (
        <nav className="fixed right-0 bottom-0 left-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-xs md:hidden">
          <div className={`grid ${user.role === 'staff' ? 'grid-cols-3' : 'grid-cols-2'}`}>
            <button
              type="button"
              onClick={() => setMobileTab('pass')}
              className={`flex flex-col items-center gap-1 py-2.5 text-xs font-semibold ${
                mobileTab === 'pass' ? 'text-indigo-600' : 'text-slate-500'
              }`}
            >
              <QrCode className="h-5 w-5" />
              <span>Mon Pass</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileTab('consoles')}
              className={`flex flex-col items-center gap-1 py-2.5 text-xs font-semibold ${
                mobileTab === 'consoles' ? 'text-indigo-600' : 'text-slate-500'
              }`}
            >
              <Gamepad2 className="h-5 w-5" />
              <span>Console</span>
            </button>

            {user.role === 'staff' && (
              <button
                type="button"
                onClick={() => setMobileTab('staff')}
                className={`flex flex-col items-center gap-1 py-2.5 text-xs font-semibold ${
                  mobileTab === 'staff' ? 'text-indigo-600' : 'text-slate-500'
                }`}
              >
                <Shield className="h-5 w-5" />
                <span>Bureau</span>
              </button>
            )}
          </div>
        </nav>
      )}
    </div>
  );
}

export default App;