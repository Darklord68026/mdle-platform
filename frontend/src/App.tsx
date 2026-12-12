import { useEffect, useState } from 'react';
import {
  LogOut,
  Radio,
  QrCode,
  Gamepad2,
  Shield,
  Megaphone,
  User,
} from 'lucide-react';
import { apiFetch } from './api';
import { AuthForm } from './components/AuthForm';
import { StudentPassCard } from './components/StudentPassCard';
import { StaffPanel } from './components/StaffPanel';
import { ConsoleBooking } from './components/ConsoleBooking';
import { CommunityPanel } from './components/CommunityPanel';
import { AccountPanel } from './components/AccountPanel';
import type { AuthResponse, ConsoleItem, FoyerStatus, UserProfile } from './types';

type HubTab = 'pass' | 'consoles' | 'community' | 'account' | 'staff';

export function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('mdle_token'));
  const [user, setUser] = useState<UserProfile | null>(null);
  const [clockOffsetSec, setClockOffsetSec] = useState(0);
  const [activeTab, setActiveTab] = useState<HubTab>('consoles');
  const [consoleSummary, setConsoleSummary] = useState<ConsoleItem | null>(null);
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
      setConsoleSummary(null);
      return;
    }
    apiFetch<UserProfile>('/auth/me', {}, token)
      .then((u) => {
        setUser(u);
        if (u.role === 'staff' || u.role === 'admin') {
          setActiveTab((prev) => (prev === 'consoles' ? 'staff' : prev));
        }
      })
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
    if (auth.user.role === 'staff' || auth.user.role === 'admin') {
      setActiveTab('staff');
    } else {
      setActiveTab('consoles');
    }
  }

  function handleLogout() {
    localStorage.removeItem('mdle_token');
    setToken(null);
    setUser(null);
  }

  const isBureau = user?.role === 'staff' || user?.role === 'admin';

  return (
    <div className="min-h-screen bg-slate-100 pb-20 text-slate-900 md:pb-10">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 font-black text-white shadow-2xs">
              M
            </div>
            <div>
              <h1 className="text-base font-extrabold leading-tight">Maison des Lycéens</h1>
              <p className="text-xs text-slate-500">Portail adhérents & services du foyer</p>
            </div>
          </div>

          {user && (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" /> Déconnexion
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        <section
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-2xs ${
            foyer.is_open
              ? 'border-emerald-200 bg-emerald-50/90 text-emerald-950'
              : 'border-rose-200 bg-rose-50/90 text-rose-950'
          }`}
        >
          <div className="flex items-center gap-3">
            <Radio
              className={`h-6 w-6 shrink-0 ${
                foyer.is_open ? 'animate-pulse text-emerald-600' : 'text-rose-600'
              }`}
            />
            <div>
              <p className="text-sm font-extrabold">
                Foyer {foyer.is_open ? 'OUVERT' : 'FERMÉ'}
              </p>
              <p className="text-xs opacity-90">{foyer.staff_note}</p>
            </div>
          </div>

          {user && (
            <div className="flex flex-wrap items-center gap-2">
              {consoleSummary && (
                <button
                  type="button"
                  onClick={() => setActiveTab('consoles')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold shadow-2xs transition ${
                    consoleSummary.is_active
                      ? 'bg-white/90 text-slate-800 hover:bg-white'
                      : 'bg-rose-600 text-white hover:bg-rose-700'
                  }`}
                >
                  <Gamepad2 className="h-3.5 w-3.5" />
                  <span>
                    Console : {consoleSummary.is_active ? 'En service' : 'Hors service'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveTab('community')}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-2xs hover:bg-white"
              >
                <Megaphone className="h-3.5 w-3.5 text-indigo-600" />
                <span>Actus & Sondages</span>
              </button>
            </div>
          )}
        </section>

        {!user || !token ? (
          <AuthForm onSuccess={handleAuthSuccess} />
        ) : (
          <div className="grid gap-6 md:grid-cols-12">
            <div
              className={`space-y-4 md:col-span-4 ${
                activeTab !== 'pass' ? 'hidden md:block' : ''
              }`}
            >
              <StudentPassCard user={user} clockOffsetSec={clockOffsetSec} />
            </div>

            <div className="space-y-4 md:col-span-8">
              <div className="hidden flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs md:flex">
                {isBureau && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('staff')}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                      activeTab === 'staff'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5" /> Bureau & Adhérents
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveTab('consoles')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                    activeTab === 'consoles' || (!isBureau && activeTab === 'pass')
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Gamepad2 className="h-3.5 w-3.5" /> Console
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('community')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                    activeTab === 'community'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Megaphone className="h-3.5 w-3.5" /> Actus & Sondages
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('account')}
                  className={`ml-auto inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                    activeTab === 'account'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <User className="h-3.5 w-3.5" /> Mon Compte
                </button>
              </div>

              {activeTab === 'staff' && isBureau && (
                <StaffPanel
                  token={token}
                  currentUserId={user.id}
                  currentUserRole={user.role}
                  foyer={foyer}
                  onFoyerUpdated={applyFoyerStatus}
                />
              )}

              {(activeTab === 'consoles' || (activeTab === 'pass' && !isBureau)) && (
                <div className={activeTab === 'pass' ? 'hidden md:block' : 'block'}>
                  <ConsoleBooking
                    token={token}
                    user={user}
                    onStatusLoaded={setConsoleSummary}
                  />
                </div>
              )}

              {activeTab === 'pass' && isBureau && (
                <div className="hidden md:block">
                  <StaffPanel
                    token={token}
                    currentUserId={user.id}
                    currentUserRole={user.role}
                    foyer={foyer}
                    onFoyerUpdated={applyFoyerStatus}
                  />
                </div>
              )}

              {activeTab === 'community' && <CommunityPanel token={token} user={user} />}

              {activeTab === 'account' && <AccountPanel token={token} user={user} />}
            </div>
          </div>
        )}
      </main>

      {user && (
        <nav className="fixed right-0 bottom-0 left-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-xs md:hidden">
          <div className={`grid ${isBureau ? 'grid-cols-5' : 'grid-cols-4'}`}>
            <button
              type="button"
              onClick={() => setActiveTab('pass')}
              className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold ${
                activeTab === 'pass' ? 'text-indigo-600' : 'text-slate-500'
              }`}
            >
              <QrCode className="h-4 w-4" />
              <span>Pass</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('consoles')}
              className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold ${
                activeTab === 'consoles' ? 'text-indigo-600' : 'text-slate-500'
              }`}
            >
              <Gamepad2 className="h-4 w-4" />
              <span>Console</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('community')}
              className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold ${
                activeTab === 'community' ? 'text-indigo-600' : 'text-slate-500'
              }`}
            >
              <Megaphone className="h-4 w-4" />
              <span>Actus</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('account')}
              className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold ${
                activeTab === 'account' ? 'text-indigo-600' : 'text-slate-500'
              }`}
            >
              <User className="h-4 w-4" />
              <span>Compte</span>
            </button>

            {isBureau && (
              <button
                type="button"
                onClick={() => setActiveTab('staff')}
                className={`flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold ${
                  activeTab === 'staff' ? 'text-indigo-600' : 'text-slate-500'
                }`}
              >
                <Shield className="h-4 w-4" />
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