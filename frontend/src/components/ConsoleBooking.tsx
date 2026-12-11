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
} from 'lucide-react';
import { apiFetch } from '../api';
import type {
  ConsoleBookingItem,
  ConsoleItem,
  OpeningWindowItem,
  UserProfile,
} from '../types';

interface ConsoleBookingProps {
  token: string;
  user: UserProfile;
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

function parseTimeToMinutes(value: string): number | null {
  const [hStr, mStr] = value.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

export function ConsoleBooking({ token, user }: ConsoleBookingProps) {
  const [consoles, setConsoles] = useState<ConsoleItem[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>(() => toLocalDateInput(new Date()));
  const [windows, setWindows] = useState<OpeningWindowItem[]>([]);
  const [bookings, setBookings] = useState<ConsoleBookingItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [submittingSlot, setSubmittingSlot] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  const [editingConsole, setEditingConsole] = useState(false);
  const [editName, setEditName] = useState('');
  const [editGames, setEditGames] = useState('');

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
      .then(setConsoles)
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Erreur chargement console');
      });
  }, [token]);

  const loadWindows = useCallback(() => {
    apiFetch<OpeningWindowItem[]>('/consoles/windows', {}, token)
      .then(setWindows)
      .catch(() => {});
  }, [token]);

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
  }, [loadConsoles, loadWindows]);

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
          b.user_id === user.id &&
          b.end_at > nowSec &&
          (b.checked_in || nowSec <= b.start_at + 300),
      ) ?? null,
    [bookings, user.id, nowSec],
  );

  async function handleBookSlot(startSec: number, endSec: number) {
    if (!activeConsole) return;
    setError(null);
    setSubmittingSlot(startSec);
    try {
      await apiFetch<ConsoleBookingItem>(
        '/consoles/bookings',
        {
          method: 'POST',
          body: JSON.stringify({
            console_id: activeConsole.id,
            start_at: startSec,
            end_at: endSec,
          }),
        },
        token,
      );
      loadBookings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de réserver ce créneau');
    } finally {
      setSubmittingSlot(null);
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

  async function handleSaveConsoleDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConsole || !editName.trim()) return;
    setError(null);
    try {
      const updated = await apiFetch<ConsoleItem>(
        '/consoles/update',
        {
          method: 'POST',
          body: JSON.stringify({
            console_id: activeConsole.id,
            name: editName.trim(),
            games_info: editGames.trim(),
          }),
        },
        token,
      );
      setConsoles([updated]);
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

  const todayStr = toLocalDateInput(new Date());
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = toLocalDateInput(tomorrow);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Gamepad2 className="h-5 w-5 text-indigo-600" />
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {activeConsole ? activeConsole.name : 'Console du Foyer'}
            </h2>
            <p className="text-xs text-slate-500">
              Créneaux de 20 min • 48h entre deux parties • Retard max 5 min
            </p>
          </div>
        </div>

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
      </div>

      {activeConsole && (
        <div className="mb-4 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Jeux : <strong className="text-slate-800">{activeConsole.games_info || 'Standard'}</strong>
            </span>

            {isStaff && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditName(activeConsole.name);
                    setEditGames(activeConsole.games_info);
                    setEditingConsole((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-semibold text-slate-700 shadow-2xs hover:bg-slate-100"
                >
                  <Pencil className="h-3 w-3" /> Modifier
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
                      ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                      : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                  }`}
                >
                  <Power className="h-3 w-3" />
                  {activeConsole.is_active ? 'Active' : 'Hors service'}
                </button>
              </div>
            )}
          </div>

          {isStaff && editingConsole && (
            <form
              onSubmit={handleSaveConsoleDetails}
              className="mt-3 grid gap-2 border-t border-slate-200 pt-3 sm:grid-cols-3"
            >
              <input
                type="text"
                required
                placeholder="Nom de la console"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                placeholder="Jeux installés"
                value={editGames}
                onChange={(e) => setEditGames(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Enregistrer
              </button>
            </form>
          )}
        </div>
      )}

      {isStaff && showScheduleEditor && (
        <div className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 text-xs">
          <p className="mb-2 font-bold text-indigo-950">
            Plages d&apos;ouverture hebdomadaires (créneaux de 20 min générés automatiquement)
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
            <p className="font-bold">Votre créneau réservé (20 min)</p>
            <p className="mt-0.5">
              <strong>
                {formatHour(myUpcomingBooking.start_at)} – {formatHour(myUpcomingBooking.end_at)}
              </strong>{' '}
              • Présentez-vous dans les 5 premières minutes
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleCancelBooking(myUpcomingBooking.id)}
            className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 font-semibold text-rose-600 shadow-2xs hover:bg-rose-50"
          >
            <Trash2 className="h-3.5 w-3.5" /> Annuler
          </button>
        </div>
      )}

      {error && (
        <p className="mb-4 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
          {error}
        </p>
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
              rawBooking && !rawBooking.checked_in && nowSec > rawBooking.start_at + 300
                ? undefined
                : rawBooking;

            const isExpiredToBook = nowSec > slot.startSec + 300;
            const isMine = booking?.user_id === user.id;
            const lateSecondsLeft =
              booking && !booking.checked_in && nowSec >= booking.start_at
                ? Math.max(0, booking.start_at + 300 - nowSec)
                : null;

            return (
              <div
                key={slot.startSec}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs transition ${
                  isMine
                    ? 'border-indigo-300 bg-indigo-50/70'
                    : booking
                      ? 'border-slate-200 bg-slate-50'
                      : isExpiredToBook || !activeConsole.is_active
                        ? 'border-slate-100 bg-slate-50/50 opacity-55'
                        : 'border-slate-200 bg-white hover:border-indigo-300'
                }`}
              >
                <div className="min-w-0 pr-2">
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
                    <p className="mt-0.5 truncate text-slate-600">
                      {isMine ? (
                        <strong className="text-indigo-700">Votre créneau</strong>
                      ) : (
                        <>
                          {booking.user_first_name} {booking.user_last_name} ({booking.user_class})
                        </>
                      )}
                      {booking.checked_in ? (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" /> Installé
                        </span>
                      ) : lateSecondsLeft !== null ? (
                        <span className="ml-1.5 font-semibold text-amber-600">
                          • Retard ({Math.ceil(lateSecondsLeft / 60)} min)
                        </span>
                      ) : null}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-slate-400">
                      {!activeConsole.is_active
                        ? 'Hors service'
                        : isExpiredToBook
                          ? 'Créneau passé'
                          : 'Disponible'}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {booking ? (
                    <>
                      {isStaff && (
                        <button
                          type="button"
                          onClick={() => handleToggleCheckin(booking.id)}
                          title="Valider la présence à la console"
                          className={`rounded-lg px-2 py-1.5 font-semibold transition ${
                            booking.checked_in
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                          }`}
                        >
                          Présent
                        </button>
                      )}
                      {(isMine || isStaff) && (
                        <button
                          type="button"
                          onClick={() => handleCancelBooking(booking.id)}
                          title="Libérer le créneau"
                          className="rounded-lg bg-rose-50 px-2 py-1.5 font-semibold text-rose-600 hover:bg-rose-100"
                        >
                          Annuler
                        </button>
                      )}
                    </>
                  ) : (
                    !isExpiredToBook &&
                    activeConsole.is_active && (
                      <button
                        type="button"
                        disabled={!canBook || submittingSlot === slot.startSec}
                        onClick={() => handleBookSlot(slot.startSec, slot.endSec)}
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                      >
                        {submittingSlot === slot.startSec ? '...' : 'Réserver'}
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}