import { useEffect, useState } from 'react';
import { LogOut, Radio, QrCode, Gamepad2, Shield, Info } from 'lucide-react';
import { apiFetch } from './api';
import { AuthForm } from './components/AuthForm';
import { StudentPassCard } from './components/StudentPassCard';
import { StaffPanel } from './components/StaffPanel';
import { ConsoleBooking } from './components/ConsoleBooking';
import type { AuthResponse, ConsoleItem, FoyerStatus, UserProfile } from './types';

type ActiveTab = 'pass' | 'consoles' | 'staff';

export function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('mdle_token'));
  const [user, setUser] = useState<UserProfile | null>(null);
  const [clockOffsetSec, setClockOffsetSec] = useState(0);
  const [activeTab, setActiveTab] = useState<ActiveTab>('pass');
  const [staffDesktopTab, setStaffDesktopTab] = useState<'staff' | 'consoles'>('staff');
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
              <h1 className="text-base font-bold leading-tight">Maison des Lycéens</h1>
              <p className="text-xs text-slate-500">Espace adhérents & vie du foyer</p>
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
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-5 shadow-xs ${
            foyer.is_open
              ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950'
              : 'border-rose-200 bg-rose-50/80 text-rose-950'
          }`}
        >
          <div className="flex items-center gap-3">
            <Radio
              className={`h-6 w-6 shrink-0 ${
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

          {user && consoleSummary && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('consoles');
                setStaffDesktopTab('consoles');
              }}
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
        </section>

        {!user || !token ? (
          <AuthForm onSuccess={handleAuthSuccess} />
        ) : (
          <div className="grid gap-6 md:grid-cols-12">
            {/* Colonne gauche : Carte Adhérent & Infos MDLE */}
            <div
              className={`space-y-6 md:col-span-5 ${
                activeTab !== 'pass' ? 'hidden md:block' : ''
              }`}
            >
              <StudentPassCard user={user} clockOffsetSec={clockOffsetSec} />

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-3 flex items-center gap-2">
                  <Info className="h-4 w-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-slate-900">Vie de la MDLE</h3>
                </div>
                <ul className="space-y-2 text-xs text-slate-600">
                  <li>
                    • <strong>Accès au foyer :</strong> présente ton pass QR dynamique à l&apos;entrée (renouvelé toutes les 30s).
                  </li>
                  <li>
                    • <strong>Cotisation annuelle :</strong> validée directement au bureau pour accéder aux activités et réservations.
                  </li>
                  <li>
                    • <strong>Permanences :</strong> ouverture assurée par les élèves du bureau selon leurs créneaux de cours.
                  </li>
                </ul>
              </div>
            </div>

            {/* Colonne droite : Activités & Gestion */}
            <div className="md:col-span-7">
              {user.role === 'staff' ? (
                <>
                  <div className="mb-4 hidden rounded-xl border border-slate-200 bg-white p-1 shadow-2xs md:grid md:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setStaffDesktopTab('staff')}
                      className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition ${
                        staffDesktopTab === 'staff'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Shield className="h-4 w-4" /> Gestion Bureau & Scan QR
                    </button>
                    <button
                      type="button"
                      onClick={() => setStaffDesktopTab('consoles')}
                      className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition ${
                        staffDesktopTab === 'consoles'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Gamepad2 className="h-4 w-4" /> Planning & Horaires Console
                    </button>
                  </div>

                  <div
                    className={`${activeTab === 'staff' ? 'block' : 'hidden'} ${
                      staffDesktopTab === 'staff' ? 'md:block' : 'md:hidden'
                    }`}
                  >
                    <StaffPanel
                      token={token}
                      currentUserId={user.id}
                      foyer={foyer}
                      onFoyerUpdated={applyFoyerStatus}
                    />
                  </div>

                  <div
                    className={`${activeTab === 'consoles' ? 'block' : 'hidden'} ${
                      staffDesktopTab === 'consoles' ? 'md:block' : 'md:hidden'
                    }`}
                  >
                    <ConsoleBooking
                      token={token}
                      user={user}
                      onStatusLoaded={setConsoleSummary}
                    />
                  </div>
                </>
              ) : (
                <div className={`space-y-4 ${activeTab !== 'consoles' ? 'hidden md:block' : ''}`}>
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-sm font-bold tracking-wide text-slate-700 uppercase">
                      Activités & Réservations du Foyer
                    </h2>
                  </div>
                  <ConsoleBooking
                    token={token}
                    user={user}
                    onStatusLoaded={setConsoleSummary}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {user && (
        <nav className="fixed right-0 bottom-0 left-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-xs md:hidden">
          <div className={`grid ${user.role === 'staff' ? 'grid-cols-3' : 'grid-cols-2'}`}>
            <button
              type="button"
              onClick={() => setActiveTab('pass')}
              className={`flex flex-col items-center gap-1 py-2.5 text-xs font-semibold ${
                activeTab === 'pass' ? 'text-indigo-600' : 'text-slate-500'
              }`}
            >
              <QrCode className="h-5 w-5" />
              <span>Mon Pass</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('consoles')}
              className={`flex flex-col items-center gap-1 py-2.5 text-xs font-semibold ${
                activeTab === 'consoles' ? 'text-indigo-600' : 'text-slate-500'
              }`}
            >
              <Gamepad2 className="h-5 w-5" />
              <span>Console</span>
            </button>

            {user.role === 'staff' && (
              <button
                type="button"
                onClick={() => setActiveTab('staff')}
                className={`flex flex-col items-center gap-1 py-2.5 text-xs font-semibold ${
                  activeTab === 'staff' ? 'text-indigo-600' : 'text-slate-500'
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