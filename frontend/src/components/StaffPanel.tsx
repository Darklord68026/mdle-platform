import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  DoorOpen,
  QrCode,
  CheckCircle2,
  XCircle,
  Users,
  Camera,
  CameraOff,
  Search,
  History,
  Shield,
} from 'lucide-react';
import { apiFetch } from '../api';
import type {
  AccessLogsResponse,
  FoyerStatus,
  VerifyPassResponse,
} from '../types';

interface StudentItem {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  class_name: string;
  role: string;
  is_adherent: boolean;
}

interface StaffPanelProps {
  token: string;
  currentUserId: string;
  foyer: FoyerStatus;
  onFoyerUpdated: (updated: FoyerStatus) => void;
}

function playScanSound(success: boolean) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(success ? 880 : 220, ctx.currentTime);
    if (success) {
      osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.08);
    }
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);

    osc.start();
    osc.stop(ctx.currentTime + 0.22);
  } catch {
    // Ignorer si l'audio est bloqué par le navigateur
  }
}

export function StaffPanel({ token, currentUserId, foyer, onFoyerUpdated }: StaffPanelProps) {
  const [isOpen, setIsOpen] = useState(foyer.is_open);
  const [staffNote, setStaffNote] = useState(foyer.staff_note);
  const [savingFoyer, setSavingFoyer] = useState(false);

  const [scanResult, setScanResult] = useState<VerifyPassResponse | null>(null);
  const [flashStatus, setFlashStatus] = useState<'valid' | 'invalid' | null>(null);
  const [scanning, setScanning] = useState(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [students, setStudents] = useState<StudentItem[]>([]);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [logsData, setLogsData] = useState<AccessLogsResponse>({ today_count: 0, logs: [] });

  useEffect(() => {
    setIsOpen(foyer.is_open);
    setStaffNote(foyer.staff_note);
  }, [foyer]);

  useEffect(() => {
    if (!flashStatus) return;
    const timer = window.setTimeout(() => setFlashStatus(null), 1800);
    return () => clearTimeout(timer);
  }, [flashStatus]);

  const loadLogs = useCallback(() => {
    apiFetch<AccessLogsResponse>('/pass/logs', {}, token)
      .then(setLogsData)
      .catch(() => {});
  }, [token]);

  const loadStudents = useCallback(() => {
    setUsersError(null);
    apiFetch<StudentItem[]>('/users', {}, token)
      .then(setStudents)
      .catch((err) => {
        setStudents([]);
        setUsersError(
          err instanceof Error
            ? `Impossible de charger les adhérents : ${err.message}`
            : 'Impossible de charger les adhérents',
        );
      });
  }, [token]);

  useEffect(() => {
    loadStudents();
    loadLogs();
  }, [loadStudents, loadLogs]);

  const verifyToken = useCallback(
    async (rawToken: string) => {
      if (!rawToken.trim()) return;
      setScanning(true);
      setScanResult(null);
      try {
        const res = await apiFetch<VerifyPassResponse>(
          '/pass/verify',
          {
            method: 'POST',
            body: JSON.stringify({ token: rawToken.trim() }),
          },
          token,
        );
        setScanResult(res);
        setFlashStatus(res.valid ? 'valid' : 'invalid');
        playScanSound(res.valid);
        if (res.valid) {
          loadLogs();
        }
      } catch (err) {
        playScanSound(false);
        setFlashStatus('invalid');
        setScanResult({
          valid: false,
          reason: err instanceof Error ? err.message : 'Erreur de vérification',
          student: null,
        });
      } finally {
        setScanning(false);
      }
    },
    [token, loadLogs],
  );

  useEffect(() => {
    if (!cameraActive) return;

    let stream: MediaStream | null = null;
    let timerId: number | null = null;
    let cancelled = false;

    async function startCamera() {
      setCameraError(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Caméra inaccessible : vérifiez que la page est ouverte en HTTPS ou sur localhost.',
        );
        setCameraActive(false);
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });

        if (cancelled || !videoRef.current) return;

        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        timerId = window.setInterval(() => {
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (!video || !canvas || video.readyState < video.HAVE_ENOUGH_DATA) return;

          const width = video.videoWidth;
          const height = video.videoHeight;
          if (width === 0 || height === 0) return;

          canvas.width = width;
          canvas.height = height;

          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;

          ctx.drawImage(video, 0, 0, width, height);
          const imageData = ctx.getImageData(0, 0, width, height);
          const code = jsQR(imageData.data, imageData.width, imageData.height);

          if (code?.data) {
            setCameraActive(false);
            void verifyToken(code.data);
          }
        }, 250);
      } catch {
        setCameraError(
          "Impossible d'accéder à la caméra (permission refusée, HTTPS requis ou capteur occupé).",
        );
        setCameraActive(false);
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      if (timerId !== null) clearInterval(timerId);
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [cameraActive, verifyToken]);

  async function handleFoyerSave(e: React.FormEvent) {
    e.preventDefault();
    setSavingFoyer(true);
    try {
      const updated = await apiFetch<FoyerStatus>(
        '/foyer/status',
        {
          method: 'PATCH',
          body: JSON.stringify({ is_open: isOpen, staff_note: staffNote }),
        },
        token,
      );
      onFoyerUpdated(updated);
    } finally {
      setSavingFoyer(false);
    }
  }

  async function toggleAdherent(student: StudentItem) {
    setUsersError(null);
    try {
      const updated = await apiFetch<StudentItem>(
        '/users/adherent',
        {
          method: 'POST',
          body: JSON.stringify({
            user_id: student.id,
            is_adherent: !student.is_adherent,
          }),
        },
        token,
      );
      setStudents((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour cotisation');
    }
  }

  async function toggleStaffRole(student: StudentItem) {
    setUsersError(null);
    const nextRole = student.role === 'staff' ? 'student' : 'staff';
    try {
      const updated = await apiFetch<StudentItem>(
        '/users/role',
        {
          method: 'POST',
          body: JSON.stringify({
            user_id: student.id,
            role: nextRole,
          }),
        },
        token,
      );
      setStudents((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Erreur lors du changement de rôle');
    }
  }

  const filteredStudents = students.filter((s) => {
    const q = searchQuery.toLowerCase();
    return (
      s.first_name.toLowerCase().includes(q) ||
      s.last_name.toLowerCase().includes(q) ||
      s.class_name.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {flashStatus && (
        <div
          onClick={() => setFlashStatus(null)}
          className={`fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center p-6 text-center text-white transition-opacity ${
            flashStatus === 'valid' ? 'bg-emerald-600/95' : 'bg-rose-600/95'
          }`}
        >
          {flashStatus === 'valid' ? (
            <CheckCircle2 className="mb-4 h-24 w-24 stroke-[2.5]" />
          ) : (
            <XCircle className="mb-4 h-24 w-24 stroke-[2.5]" />
          )}
          <p className="text-3xl font-black tracking-wide uppercase">
            {flashStatus === 'valid' ? 'ACCÈS AUTORISÉ' : 'ACCÈS REFUSÉ'}
          </p>
          {scanResult?.student && (
            <p className="mt-3 text-xl font-bold">
              {scanResult.student.first_name} {scanResult.student.last_name} ({scanResult.student.class_name})
            </p>
          )}
          {scanResult?.reason && (
            <p className="mt-2 max-w-md text-base font-medium text-white/90">{scanResult.reason}</p>
          )}
          <p className="mt-6 text-xs tracking-wider text-white/75 uppercase">
            Appuyer pour fermer
          </p>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <DoorOpen className="h-5 w-5 text-indigo-600" />
          <h2 className="text-lg font-bold text-slate-900">Pilotage du Foyer</h2>
        </div>

        <form onSubmit={handleFoyerSave} className="space-y-4">
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3">
            <span className="text-sm font-medium text-slate-800">
              Statut actuel : <strong>{isOpen ? 'OUVERT' : 'FERMÉ'}</strong>
            </span>
            <input
              type="checkbox"
              checked={isOpen}
              onChange={(e) => setIsOpen(e.target.checked)}
              className="h-5 w-5 accent-indigo-600"
            />
          </label>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Message affiché aux élèves
            </label>
            <input
              type="text"
              required
              value={staffNote}
              onChange={(e) => setStaffNote(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={savingFoyer}
            className="w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {savingFoyer ? 'Enregistrement...' : 'Mettre à jour le foyer'}
          </button>
        </form>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <QrCode className="h-5 w-5 text-indigo-600" />
          <h2 className="text-lg font-bold text-slate-900">Contrôle d'accès QR</h2>
        </div>

        <canvas ref={canvasRef} className="hidden" />

        {cameraActive && (
          <div className="relative mb-4 overflow-hidden rounded-2xl border-2 border-indigo-500 bg-black">
            <video
              ref={videoRef}
              className="aspect-square w-full object-cover"
              autoPlay
              muted
              playsInline
            />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-48 w-48 rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            </div>
          </div>
        )}

        {cameraError && (
          <p className="mb-4 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
            {cameraError}
          </p>
        )}

        <button
          type="button"
          disabled={scanning}
          onClick={() => setCameraActive((prev) => !prev)}
          className={`flex w-full items-center justify-center gap-2.5 rounded-xl py-3.5 text-base font-bold text-white shadow-xs transition disabled:opacity-50 ${
            cameraActive
              ? 'bg-rose-600 hover:bg-rose-700'
              : 'bg-indigo-600 hover:bg-indigo-700'
          }`}
        >
          {scanning ? (
            <span>Vérification en cours...</span>
          ) : cameraActive ? (
            <>
              <CameraOff className="h-5 w-5" />
              <span>Fermer la caméra</span>
            </>
          ) : (
            <>
              <Camera className="h-5 w-5" />
              <span>{scanResult ? 'Scanner un autre élève' : 'Ouvrir la caméra pour scanner'}</span>
            </>
          )}
        </button>

        {scanResult && (
          <div
            className={`mt-4 rounded-xl border p-4 ${
              scanResult.valid
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            <div className="flex items-center gap-2 font-bold">
              {scanResult.valid ? (
                <>
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  <span>ACCÈS AUTORISÉ</span>
                </>
              ) : (
                <>
                  <XCircle className="h-5 w-5 text-red-600" />
                  <span>ACCÈS REFUSÉ</span>
                </>
              )}
            </div>
            {scanResult.reason && <p className="mt-1 text-xs font-medium">{scanResult.reason}</p>}
            {scanResult.student && (
              <p className="mt-2 text-xs">
                Élève :{' '}
                <strong>
                  {scanResult.student.first_name} {scanResult.student.last_name}
                </strong>{' '}
                ({scanResult.student.class_name})
              </p>
            )}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-900">Derniers passages</h2>
          </div>
          <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
            {logsData.today_count} aujourd&apos;hui
          </span>
        </div>

        {logsData.logs.length === 0 ? (
          <p className="text-xs text-slate-500">Aucun passage enregistré pour le moment.</p>
        ) : (
          <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto">
            {logsData.logs.map((log) => (
              <div key={log.id} className="flex items-center justify-between py-2 text-xs">
                <span className="font-medium text-slate-800">
                  {log.student_first_name} {log.student_last_name}{' '}
                  <span className="text-slate-500">({log.student_class})</span>
                </span>
                <span className="font-mono text-slate-500">
                  {new Date(log.scanned_at * 1000).toLocaleTimeString('fr-FR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-900">Adhérents & Bureau ({students.length})</h2>
          </div>
        </div>

        {usersError && (
          <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {usersError}
          </p>
        )}

        <div className="relative mb-3">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Rechercher par nom ou classe..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-xs focus:border-indigo-500 focus:outline-none"
          />
        </div>

        {filteredStudents.length === 0 && !usersError ? (
          <p className="py-4 text-center text-xs text-slate-500">Aucun compte trouvé.</p>
        ) : (
          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {filteredStudents.map((student) => (
              <div key={student.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">
                    {student.first_name} {student.last_name}{' '}
                    <span className="text-xs text-slate-500">({student.class_name})</span>
                  </p>
                  <p className="truncate text-xs text-slate-500">{student.email}</p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {student.id !== currentUserId && (
                    <button
                      type="button"
                      onClick={() => toggleStaffRole(student)}
                      title={student.role === 'staff' ? 'Retirer du bureau' : 'Nommer membre du bureau'}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                        student.role === 'staff'
                          ? 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      <Shield className="h-3 w-3" />
                      {student.role === 'staff' ? 'Staff' : '+ Staff'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleAdherent(student)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      student.is_adherent
                        ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {student.is_adherent ? 'Adhérent' : 'Cotisation'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}