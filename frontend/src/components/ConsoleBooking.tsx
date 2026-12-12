import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Gamepad2,
  Calendar,
  Clock,
  CheckCircle2,
  Trash2,
  Power,
  AlertCircle,
  Settings2,
  Plus,
  Pencil,
  Users,
  User,
  X,
  AlertTriangle,
  Coins,
  UserPlus,
  Banknote,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '../api';
import type {
  ConsoleBookingItem,
  ConsoleCashboxSummary,
  ConsoleItem,
  OpeningWindowItem,
  PlayerOption,
  UserProfile,
} from '../types';

interface ConsoleBookingProps {
  token: string;
  user: UserProfile;
  onStatusLoaded?: (consoleItem: ConsoleItem | null) => void;
}

const DAYS_FR = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

function toLocalDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatHour(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatMinutes(totalMin: number): string {
  const h = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const m = String(totalMin % 60).padStart(2, '0');
  return `${h}:${m}`;
}

function formatPrice(cents: number): string {
  if (cents <= 0) return 'Gratuit';
  return `${(cents / 100).toFixed(2).replace('.', ',')} €`;
}

function parseTimeToMinutes(value: string): number | null {
  const [hStr, mStr] = value.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

export function ConsoleBooking({ token, user, onStatusLoaded }: ConsoleBookingProps) {
  const [consoles, setConsoles] = useState<ConsoleItem[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>(() => toLocalDateInput(new Date()));
  const [windows, setWindows] = useState<OpeningWindowItem[]>([]);
  const [bookings, setBookings] = useState<ConsoleBookingItem[]>([]);
  const [players, setPlayers] = useState<PlayerOption[]>([]);
  const [cashbox, setCashbox] = useState<ConsoleCashboxSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  // Modal de réservation
  const [modalSlot, setModalSlot] = useState<{
    startSec: number;
    endSec: number;
    label: string;
  } | null>(null);
  const [selectedCoPlayers, setSelectedCoPlayers] = useState<PlayerOption[]>([]);
  const [guestNames, setGuestNames] = useState('');
  const [playerSearch, setPlayerSearch] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submittingModal, setSubmittingModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Édition console (Staff)
  const [editingConsole, setEditingConsole] = useState(false);
  const [editName, setEditName] = useState('');
  const [editGames, setEditGames] = useState('');
  const [editPerPlayerEuros, setEditPerPlayerEuros] = useState('1.00');
  const [editTerms, setEditTerms] = useState('');

  // Gestion plages d'ouverture (Staff)
  const [showScheduleEditor, setShowScheduleEditor] = useState(false);
  const [winDay, setWinDay] = useState<number>(() => new Date().getDay());
  const [winStart, setWinStart] = useState('12:00');
  const [winEnd, setWinEnd] = useState('13:40');
  const [winLabel, setWinLabel] = useState('Pause midi');

  const isStaff = user.role === 'staff';
  const canBook = user.is_adherent || isStaff;

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  const dayInfo = useMemo(() => {
    const [year, month, day] = selectedDate.split('-').map(Number);
    const start = new Date(year, month - 1, day, 0, 0, 0, 0);
    const end = new Date(year, month - 1, day + 1, 0, 0, 0, 0);
    return {
      fromSec: Math.floor(start.getTime() / 1000),
      toSec: Math.floor(end.getTime() / 1000),
      baseDate: start,
      dayOfWeek: start.getDay(),
    };
  }, [selectedDate]);

  useEffect(() => {
    setWinDay(dayInfo.dayOfWeek);
  }, [dayInfo.dayOfWeek]);

  const loadConsoles = useCallback(() => {
    apiFetch<ConsoleItem[]>('/consoles', {}, token)
      .then((list) => {
        setConsoles(list);
        onStatusLoaded?.(list[0] ?? null);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Erreur chargement console');
      });
  }, [token, onStatusLoaded]);

  const loadWindows = useCallback(() => {
    apiFetch<OpeningWindowItem[]>('/consoles/windows', {}, token)
      .then(setWindows)
      .catch(() => {});
  }, [token]);

  const loadPlayers = useCallback(() => {
    apiFetch<PlayerOption[]>('/consoles/players', {}, token)
      .then(setPlayers)
      .catch(() => {});
  }, [token]);

  const loadCashbox = useCallback(() => {
    if (!isStaff) return;
    apiFetch<ConsoleCashboxSummary>('/consoles/cashbox', {}, token)
      .then(setCashbox)
      .catch(() => {});
  }, [token, isStaff]);

  const loadBookings = useCallback(() => {
    setLoading(true);
    apiFetch<ConsoleBookingItem[]>(
      `/consoles/bookings?from=${dayInfo.fromSec}&to=${dayInfo.toSec}`,
      {},
      token,
    )
      .then(setBookings)
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Erreur chargement réservations');
      })
      .finally(() => setLoading(false));
  }, [token, dayInfo.fromSec, dayInfo.toSec]);

  useEffect(() => {
    loadConsoles();
    loadWindows();
    loadPlayers();
    loadCashbox();
  }, [loadConsoles, loadWindows, loadPlayers, loadCashbox]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const activeConsole = consoles[0] ?? null;

  const dayWindows = useMemo(
    () =>
      windows
        .filter((w) => w.day_of_week === dayInfo.dayOfWeek)
        .sort((a, b) => a.start_minute - b.start_minute),
    [windows, dayInfo.dayOfWeek],
  );

  const slots = useMemo(() => {
    const list: { startSec: number; endSec: number; label: string; windowLabel: string }[] = [];
    for (const win of dayWindows) {
      for (let m = win.start_minute; m + 20 <= win.end_minute; m += 20) {
        const start = new Date(dayInfo.baseDate);
        start.setHours(Math.floor(m / 60), m % 60, 0, 0);
        const startSec = Math.floor(start.getTime() / 1000);
        const endSec = startSec + 1200;
        list.push({
          startSec,
          endSec,
          label: `${formatHour(startSec)} – ${formatHour(endSec)}`,
          windowLabel: win.label,
        });
      }
    }
    return list;
  }, [dayWindows, dayInfo.baseDate]);

  const myUpcomingBooking = useMemo(
    () =>
      bookings.find(
        (b) =>
          (b.user_id === user.id || b.co_player_ids.includes(user.id)) &&
          b.end_at > nowSec &&
          (b.checked_in || b.is_paid || nowSec <= b.start_at + 300),
      ) ?? null,
    [bookings, user.id, nowSec],
  );

  const rawGuestList = useMemo(
    () =>
      guestNames
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [guestNames],
  );

  const effectiveGuestList = useMemo(
    () => rawGuestList.slice(0, Math.max(0, 3 - selectedCoPlayers.length)),
    [rawGuestList, selectedCoPlayers.length],
  );

  const remainingCoPlayerSlots = Math.max(
    0,
    3 - selectedCoPlayers.length - effectiveGuestList.length,
  );
  const totalPlayers = 1 + selectedCoPlayers.length + effectiveGuestList.length;

  function openBookingModal(slot: { startSec: number; endSec: number; label: string }) {
    setModalSlot(slot);
    setSelectedCoPlayers([]);
    setGuestNames('');
    setPlayerSearch('');
    setAcceptedTerms(false);
    setModalError(null);
  }

  function toggleCoPlayer(player: PlayerOption) {
    setSelectedCoPlayers((prev) => {
      if (prev.some((p) => p.id === player.id)) {
        return prev.filter((p) => p.id !== player.id);
      }
      if (prev.length + effectiveGuestList.length >= 3) return prev;
      return [...prev, player];
    });
  }

  async function handleConfirmBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConsole || !modalSlot) return;
    setModalError(null);
    setSubmittingModal(true);

    try {
      await apiFetch<ConsoleBookingItem>(
        '/consoles/bookings',
        {
          method: 'POST',
          body: JSON.stringify({
            console_id: activeConsole.id,
            start_at: modalSlot.startSec,
            end_at: modalSlot.endSec,
            co_player_ids: selectedCoPlayers.map((p) => p.id),
            guest_names: effectiveGuestList.join(', '),
            accepted_terms: acceptedTerms,
          }),
        },
        token,
      );
      setModalSlot(null);
      loadBookings();
      loadCashbox();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Impossible de confirmer la réservation');
    } finally {
      setSubmittingModal(false);
    }
  }

  async function handleCancelBooking(bookingId: string) {
    setError(null);
    try {
      await apiFetch(
        '/consoles/bookings/cancel',
        {
          method: 'POST',
          body: JSON.stringify({ booking_id: bookingId }),
        },
        token,
      );
      loadBookings();
      loadCashbox();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'annulation");
    }
  }

  async function handleToggleCheckin(bookingId: string) {
    setError(null);
    try {
      await apiFetch(
        '/consoles/bookings/checkin',
        {
          method: 'POST',
          body: JSON.stringify({ booking_id: bookingId }),
        },
        token,
      );
      loadBookings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur mise à jour présence');
    }
  }

  async function handleTogglePaid(bookingId: string) {
    setError(null);
    try {
      await apiFetch(
        '/consoles/bookings/pay',
        {
          method: 'POST',
          body: JSON.stringify({ booking_id: bookingId }),
        },
        token,
      );
      loadBookings();
      loadCashbox();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'encaissement");
    }
  }

  async function handleSaveConsoleDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConsole || !editName.trim()) return;
    setError(null);
    const perPlayerCents = Math.max(
      0,
      Math.round((Number(editPerPlayerEuros.replace(',', '.')) || 0) * 100),
    );
    try {
      const updated = await apiFetch<ConsoleItem>(
        '/consoles/update',
        {
          method: 'POST',
          body: JSON.stringify({
            console_id: activeConsole.id,
            name: editName.trim(),
            games_info: editGames.trim(),
            price_per_player_cents: perPlayerCents,
            terms_text: editTerms.trim(),
          }),
        },
        token,
      );
      setConsoles([updated]);
      onStatusLoaded?.(updated);
      setEditingConsole(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur modification console');
    }
  }

  async function handleToggleConsoleActive(consoleItem: ConsoleItem) {
    setError(null);
    try {
      const updated = await apiFetch<ConsoleItem>(
        '/consoles/toggle',
        {
          method: 'POST',
          body: JSON.stringify({
            console_id: consoleItem.id,
            is_active: !consoleItem.is_active,
          }),
        },
        token,
      );
      setConsoles([updated]);
      onStatusLoaded?.(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur statut console');
    }
  }

  async function handleAddWindow(e: React.FormEvent) {
    e.preventDefault();
    const startMin = parseTimeToMinutes(winStart);
    const endMin = parseTimeToMinutes(winEnd);
    if (startMin === null || endMin === null || endMin - startMin < 20) {
      setError('Veuillez saisir une plage valide d’au moins 20 minutes.');
      return;
    }
    setError(null);
    try {
      const created = await apiFetch<OpeningWindowItem>(
        '/consoles/windows',
        {
          method: 'POST',
          body: JSON.stringify({
            day_of_week: winDay,
            start_minute: startMin,
            end_minute: endMin,
            label: winLabel.trim() || 'Ouverture foyer',
          }),
        },
        token,
      );
      setWindows((prev) => [...prev, created]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur ajout plage horaire');
    }
  }

  async function handleDeleteWindow(windowId: string) {
    setError(null);
    try {
      await apiFetch(
        '/consoles/windows/delete',
        {
          method: 'POST',
          body: JSON.stringify({ window_id: windowId }),
        },
        token,
      );
      setWindows((prev) => prev.filter((w) => w.id !== windowId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur suppression plage');
    }
  }

  const filteredPlayers = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    if (!q) return players.slice(0, 6);
    return players
      .filter(
        (p) =>
          p.first_name.toLowerCase().includes(q) ||
          p.last_name.toLowerCase().includes(q) ||
          p.class_name.toLowerCase().includes(q),
      )
      .slice(0, 6);
  }, [players, playerSearch]);

  const todayStr = toLocalDateInput(new Date());
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = toLocalDateInput(tomorrow);

  const modalTotalPriceCents = activeConsole
    ? activeConsole.price_per_player_cents * totalPlayers
    : 0;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div
            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
              activeConsole && !activeConsole.is_active
                ? 'bg-rose-100 text-rose-600'
                : 'bg-indigo-50 text-indigo-600'
            }`}
          >
            <Gamepad2 className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                {activeConsole ? activeConsole.name : 'Console du Foyer'}
              </h2>
              {activeConsole &&
                (activeConsole.is_active ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                    EN SERVICE
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-2xs">
                    <AlertTriangle className="h-3 w-3" />
                    HORS SERVICE
                  </span>
                ))}
            </div>
            <p className="text-xs text-slate-500">
              Sessions de 20 min •{' '}
              <strong>
                {activeConsole ? formatPrice(activeConsole.price_per_player_cents) : '1,00 €'} / joueur
              </strong>
            </p>
          </div>
        </div>

        {activeConsole?.is_active && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedDate(todayStr)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                selectedDate === todayStr
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Aujourd&apos;hui
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(tomorrowStr)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                selectedDate === tomorrowStr
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Demain
            </button>
            <label className="relative inline-flex items-center">
              <Calendar className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-500" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                className="rounded-lg border border-slate-200 py-1.5 pr-2 pl-7 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
              />
            </label>
          </div>
        )}
      </div>

      {/* Suivi de caisse console pour le bureau (Staff) */}
      {isStaff && cashbox && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs">
          <div className="mb-2 flex items-center gap-1.5 font-bold text-emerald-950">
            <Wallet className="h-4 w-4 text-emerald-700" />
            <span>Caisse Console (Trésorerie MDLE)</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-white p-2.5 shadow-2xs">
              <p className="text-[11px] text-slate-500">Encaissé aujourd&apos;hui</p>
              <p className="mt-0.5 text-sm font-black text-emerald-700">
                {formatPrice(cashbox.today_paid_cents)}
              </p>
              <p className="text-[10px] text-slate-400">
                {cashbox.today_paid_sessions}{' '}
                {cashbox.today_paid_sessions > 1 ? 'parties réglées' : 'partie réglée'}
              </p>
            </div>
            <div className="rounded-lg bg-white p-2.5 shadow-2xs">
              <p className="text-[11px] text-slate-500">À encaisser (jour)</p>
              <p className="mt-0.5 text-sm font-black text-amber-600">
                {formatPrice(cashbox.today_pending_cents)}
              </p>
              <p className="text-[10px] text-slate-400">En attente comptoir</p>
            </div>
            <div className="rounded-lg bg-white p-2.5 shadow-2xs">
              <p className="text-[11px] text-slate-500">Cumul du mois</p>
              <p className="mt-0.5 text-sm font-black text-slate-800">
                {formatPrice(cashbox.month_paid_cents)}
              </p>
              <p className="text-[10px] text-slate-400">Amortissement matériel</p>
            </div>
          </div>
        </div>
      )}

      {activeConsole && (
        <div className="mb-4 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Jeux : <strong className="text-slate-800">{activeConsole.games_info || 'Standard'}</strong>
            </span>

            {isStaff && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditName(activeConsole.name);
                    setEditGames(activeConsole.games_info);
                    setEditPerPlayerEuros(
                      (activeConsole.price_per_player_cents / 100).toFixed(2),
                    );
                    setEditTerms(activeConsole.terms_text);
                    setEditingConsole((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-semibold text-slate-700 shadow-2xs hover:bg-slate-100"
                >
                  <Pencil className="h-3 w-3" /> Tarifs & Règles
                </button>
                <button
                  type="button"
                  onClick={() => setShowScheduleEditor((prev) => !prev)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                    showScheduleEditor
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white text-indigo-700 shadow-2xs hover:bg-indigo-50'
                  }`}
                >
                  <Settings2 className="h-3 w-3" /> Horaires
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleConsoleActive(activeConsole)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                    activeConsole.is_active
                      ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  <Power className="h-3 w-3" />
                  {activeConsole.is_active ? 'Mettre hors service' : 'Remettre en service'}
                </button>
              </div>
            )}
          </div>

          {isStaff && editingConsole && (
            <form
              onSubmit={handleSaveConsoleDetails}
              className="mt-3 space-y-2.5 border-t border-slate-200 pt-3"
            >
              <div className="grid gap-2 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">Nom</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Jeux installés
                  </label>
                  <input
                    type="text"
                    value={editGames}
                    onChange={(e) => setEditGames(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Tarif par joueur (€)
                  </label>
                  <input
                    type="number"
                    step="0.50"
                    min="0"
                    value={editPerPlayerEuros}
                    onChange={(e) => setEditPerPlayerEuros(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Conditions d&apos;utilisation affichées avant réservation
                </label>
                <textarea
                  rows={3}
                  value={editTerms}
                  onChange={(e) => setEditTerms(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs"
                />
              </div>

              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Enregistrer les paramètres
              </button>
            </form>
          )}
        </div>
      )}

      {isStaff && showScheduleEditor && (
        <div className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 text-xs">
          <p className="mb-2 font-bold text-indigo-950">
            Plages d&apos;ouverture hebdomadaires (créneaux de 20 min)
          </p>

          <form onSubmit={handleAddWindow} className="mb-3 grid gap-2 sm:grid-cols-5">
            <select
              value={winDay}
              onChange={(e) => setWinDay(Number(e.target.value))}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium"
            >
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <option key={d} value={d}>
                  {DAYS_FR[d]}
                </option>
              ))}
            </select>
            <input
              type="time"
              required
              value={winStart}
              onChange={(e) => setWinStart(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
            />
            <input
              type="time"
              required
              value={winEnd}
              onChange={(e) => setWinEnd(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
            />
            <input
              type="text"
              placeholder="Libellé (ex: Midi)"
              value={winLabel}
              onChange={(e) => setWinLabel(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" /> Ajouter
            </button>
          </form>

          <div className="max-h-40 divide-y divide-indigo-100 overflow-y-auto rounded-lg bg-white px-3">
            {windows.length === 0 ? (
              <p className="py-2 text-slate-500">Aucune plage configurée.</p>
            ) : (
              windows.map((w) => (
                <div key={w.id} className="flex items-center justify-between py-1.5">
                  <span>
                    <strong>{DAYS_FR[w.day_of_week]}</strong> • {formatMinutes(w.start_minute)} –{' '}
                    {formatMinutes(w.end_minute)}{' '}
                    {w.label && <span className="text-slate-500">({w.label})</span>}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteWindow(w.id)}
                    className="rounded p-1 text-rose-600 hover:bg-rose-50"
                    title="Supprimer cette plage"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {error && (
        <p className="mb-4 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      {activeConsole && !activeConsole.is_active ? (
        <div className="flex flex-col items-center rounded-xl border-2 border-rose-200 bg-rose-50/80 px-5 py-8 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <p className="text-base font-extrabold text-rose-950">
            Console actuellement hors service
          </p>
          <p className="mt-1 max-w-md text-xs text-rose-800">
            Les réservations sont temporairement fermées par le bureau MDLE (maintenance, charge des manettes ou indisponibilité matérielle).
          </p>
        </div>
      ) : (
        <>
          {!canBook && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                Consultation seule : faites valider votre cotisation MDLE au bureau pour réserver.
              </span>
            </div>
          )}

          {myUpcomingBooking && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-950">
              <div>
                <p className="font-bold">
                  Votre créneau : {formatHour(myUpcomingBooking.start_at)} –{' '}
                  {formatHour(myUpcomingBooking.end_at)} ({formatPrice(myUpcomingBooking.price_cents)})
                </p>
                <p className="mt-0.5">
                  {myUpcomingBooking.player_count > 1
                    ? `${myUpcomingBooking.player_count} joueurs${myUpcomingBooking.co_players ? ` (${myUpcomingBooking.co_players})` : ''}`
                    : 'Mode Solo (1 joueur)'}{' '}
                  •{' '}
                  {myUpcomingBooking.is_paid ? (
                    <strong className="text-emerald-700">Réglé au bureau</strong>
                  ) : (
                    <span>À régler au comptoir (retard max 5 min)</span>
                  )}
                </p>
              </div>
              {myUpcomingBooking.user_id === user.id && (
                <button
                  type="button"
                  onClick={() => handleCancelBooking(myUpcomingBooking.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 font-semibold text-rose-600 shadow-2xs hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Annuler
                </button>
              )}
            </div>
          )}

          {loading ? (
            <p className="py-6 text-center text-xs text-slate-400">Chargement des créneaux...</p>
          ) : !activeConsole ? (
            <p className="py-6 text-center text-xs text-slate-500">Aucune console configurée.</p>
          ) : slots.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
              <p className="font-semibold text-slate-700">
                Aucun créneau console prévu le {DAYS_FR[dayInfo.dayOfWeek].toLowerCase()}
              </p>
              <p className="mt-1">
                La console est accessible uniquement pendant les permanences configurées par le bureau.
              </p>
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {slots.map((slot) => {
                const rawBooking = bookings.find(
                  (b) =>
                    b.console_id === activeConsole.id &&
                    b.start_at < slot.endSec &&
                    b.end_at > slot.startSec,
                );
                const booking =
                  rawBooking &&
                  !rawBooking.checked_in &&
                  !rawBooking.is_paid &&
                  nowSec > rawBooking.start_at + 300
                    ? undefined
                    : rawBooking;

                const isExpiredToBook = nowSec > slot.startSec + 300;
                const isMine =
                  booking?.user_id === user.id ||
                  Boolean(booking?.co_player_ids.includes(user.id));
                const lateSecondsLeft =
                  booking && !booking.checked_in && !booking.is_paid && nowSec >= booking.start_at
                    ? Math.max(0, booking.start_at + 300 - nowSec)
                    : null;

                return (
                  <div
                    key={slot.startSec}
                    className={`flex flex-col justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs transition ${
                      isMine
                        ? 'border-indigo-300 bg-indigo-50/70'
                        : booking
                          ? 'border-slate-200 bg-slate-50'
                          : isExpiredToBook
                            ? 'border-slate-100 bg-slate-50/50 opacity-55'
                            : 'border-slate-200 bg-white hover:border-indigo-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-mono font-bold text-slate-800">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          <span>{slot.label}</span>
                          {slot.windowLabel && (
                            <span className="font-sans text-[10px] font-medium text-slate-400">
                              • {slot.windowLabel}
                            </span>
                          )}
                        </div>

                        {booking ? (
                          <div className="mt-0.5 text-slate-600">
                            <p className="truncate">
                              {isMine ? (
                                <strong className="text-indigo-700">Votre créneau</strong>
                              ) : (
                                <>
                                  {booking.user_first_name} {booking.user_last_name} ({booking.user_class})
                                </>
                              )}
                              <span className="ml-1 rounded bg-slate-200/80 px-1.5 py-0.2 text-[10px] font-semibold text-slate-700">
                                {booking.player_count}J • {formatPrice(booking.price_cents)}
                              </span>
                            </p>
                            {booking.co_players && (
                              <p className="truncate text-[11px] text-slate-500">
                                Avec : {booking.co_players}
                              </p>
                            )}
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {booking.is_paid ? (
                                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                  <CheckCircle2 className="h-2.5 w-2.5" /> Payé
                                </span>
                              ) : (
                                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                  Non payé
                                </span>
                              )}
                              {booking.checked_in && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700">
                                  • Installé
                                </span>
                              )}
                              {lateSecondsLeft !== null && (
                                <span className="text-[10px] font-semibold text-amber-600">
                                  • Retard ({Math.ceil(lateSecondsLeft / 60)} min)
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <p className="mt-0.5 text-slate-400">
                            {isExpiredToBook ? 'Créneau passé' : 'Disponible'}
                          </p>
                        )}
                      </div>

                      {!booking && !isExpiredToBook && (
                        <button
                          type="button"
                          disabled={!canBook}
                          onClick={() => openBookingModal(slot)}
                          className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                        >
                          Réserver
                        </button>
                      )}
                    </div>

                    {booking && (isStaff || booking.user_id === user.id) && (
                      <div className="flex flex-wrap items-center justify-end gap-1 border-t border-slate-200/70 pt-2">
                        {isStaff && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleTogglePaid(booking.id)}
                              title="Marquer la session comme encaissée"
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold transition ${
                                booking.is_paid
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                              }`}
                            >
                              <Banknote className="h-3 w-3" />
                              {booking.is_paid ? 'Encaissé' : 'Encaisser'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleCheckin(booking.id)}
                              title="Valider la présence à la console"
                              className={`rounded-lg px-2 py-1 font-semibold transition ${
                                booking.checked_in
                                  ? 'bg-slate-800 text-white'
                                  : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                              }`}
                            >
                              Présent
                            </button>
                          </>
                        )}
                        {(booking.user_id === user.id || isStaff) && (
                          <button
                            type="button"
                            onClick={() => handleCancelBooking(booking.id)}
                            title="Libérer le créneau"
                            className="rounded-lg bg-rose-50 px-2 py-1 font-semibold text-rose-600 hover:bg-rose-100"
                          >
                            Annuler
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {modalSlot && activeConsole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
                  Réservation de créneau
                </p>
                <h3 className="text-lg font-bold text-slate-900">
                  {activeConsole.name} • {modalSlot.label}
                </h3>
                <p className="text-xs text-slate-500">
                  {DAYS_FR[dayInfo.dayOfWeek]} {selectedDate.split('-').reverse().join('/')} (20 min •{' '}
                  {formatPrice(activeConsole.price_per_player_cents)} / joueur)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalSlot(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmBooking} className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <UserPlus className="h-4 w-4 text-indigo-600" />
                    <span>Avec qui joues-tu ? (optionnel)</span>
                  </label>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 shadow-2xs">
                    {totalPlayers > 1 ? <Users className="h-3 w-3" /> : <User className="h-3 w-3" />}
                    {totalPlayers} {totalPlayers > 1 ? 'joueurs' : 'joueur'}
                  </span>
                </div>

                <p className="mb-2.5 text-[11px] text-slate-500">
                  Tarif fixé à <strong>{formatPrice(activeConsole.price_per_player_cents)} par joueur</strong>. Le délai anti-squat de 48h s&apos;applique aussi aux camarades inscrits sélectionnés.
                </p>

                {selectedCoPlayers.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {selectedCoPlayers.map((p) => (
                      <span
                        key={p.id}
                        className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        {p.first_name} {p.last_name} ({p.class_name})
                        <button type="button" onClick={() => toggleCoPlayer(p)}>
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <input
                  type="text"
                  placeholder="Rechercher un élève inscrit (nom ou classe)..."
                  value={playerSearch}
                  onChange={(e) => setPlayerSearch(e.target.value)}
                  className="mb-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />

                {filteredPlayers.length > 0 && (
                  <div className="mb-2.5 flex flex-wrap gap-1.5">
                    {filteredPlayers.map((p) => {
                      const picked = selectedCoPlayers.some((sel) => sel.id === p.id);
                      const disabled = !picked && remainingCoPlayerSlots === 0;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => toggleCoPlayer(p)}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                            picked
                              ? 'border-indigo-600 bg-indigo-100 text-indigo-800'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40'
                          }`}
                        >
                          {p.first_name} {p.last_name} ({p.class_name})
                        </button>
                      );
                    })}
                  </div>
                )}

                <input
                  type="text"
                  placeholder="Ou ajouter un invité non inscrit (séparés par une virgule)..."
                  value={guestNames}
                  onChange={(e) => setGuestNames(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-3">
                <div className="flex items-center gap-2 text-xs text-indigo-950">
                  <Coins className="h-4 w-4 shrink-0 text-indigo-600" />
                  <div>
                    <p className="font-bold">
                      Total à régler ({totalPlayers} ×{' '}
                      {formatPrice(activeConsole.price_per_player_cents)})
                    </p>
                    <p className="text-[11px] text-indigo-800">À payer au comptoir avant la partie</p>
                  </div>
                </div>
                <span className="text-lg font-black text-indigo-700">
                  {formatPrice(modalTotalPriceCents)}
                </span>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-bold text-slate-700">
                  Conditions d&apos;utilisation du matériel
                </p>
                <div className="max-h-28 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs whitespace-pre-line text-slate-600">
                  {activeConsole.terms_text}
                </div>

                <label className="mt-2.5 flex cursor-pointer items-start gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    required
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-indigo-600"
                  />
                  <span>
                    J&apos;ai lu et j&apos;accepte les conditions d&apos;utilisation et le règlement du foyer.
                  </span>
                </label>
              </div>

              {modalError && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {modalError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setModalSlot(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={!acceptedTerms || submittingModal}
                  className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submittingModal ? 'Validation...' : 'Confirmer la réservation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}