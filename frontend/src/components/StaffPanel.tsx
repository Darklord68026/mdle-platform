import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  UserPlus,
  KeyRound,
  Trash2,
  Pencil,
  Copy,
  Check,
} from 'lucide-react';
import { apiFetch } from '../api';
import type {
  AccessLogsResponse,
  FoyerStatus,
  ManagedUserItem,
  VerifyPassResponse,
} from '../types';

interface StaffPanelProps {
  token: string;
  currentUserId: string;
  currentUserRole?: string;
  foyer: FoyerStatus;
  onFoyerUpdated: (updated: FoyerStatus) => void;
}

type UserFilter = 'all' | 'adherent' | 'pending' | 'bureau';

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

export function StaffPanel({
  token,
  currentUserId,
  currentUserRole = 'staff',
  foyer,
  onFoyerUpdated,
}: StaffPanelProps) {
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

  const [students, setStudents] = useState<ManagedUserItem[]>([]);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<UserFilter>('all');
  const [logsData, setLogsData] = useState<AccessLogsResponse>({ today_count: 0, logs: [] });

  // Inscription rapide au comptoir
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [qcFirstName, setQcFirstName] = useState('');
  const [qcLastName, setQcLastName] = useState('');
  const [qcClass, setQcClass] = useState('');
  const [qcEmail, setQcEmail] = useState('');
  const [qcAdherent, setQcAdherent] = useState(true);

  // Mot de passe provisoire généré
  const [tempCredential, setTempCredential] = useState<{
    label: string;
    password: string;
  } | null>(null);
  const [copiedPwd, setCopiedPwd] = useState(false);

  // Édition de classe & confirmation de suppression
  const [editingClassUserId, setEditingClassUserId] = useState<string | null>(null);
  const [editingClassValue, setEditingClassValue] = useState('');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  const isAdmin = currentUserRole === 'admin';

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
    apiFetch<ManagedUserItem[]>('/users', {}, token)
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

  async function toggleAdherent(student: ManagedUserItem) {
    setUsersError(null);
    try {
      await apiFetch(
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
      loadStudents();
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour cotisation');
    }
  }

  async function handleRoleChange(student: ManagedUserItem, nextRole: string) {
    setUsersError(null);
    try {
      await apiFetch(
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
      loadStudents();
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Erreur lors du changement de rôle');
    }
  }

  async function handleSaveClass(userId: string) {
    if (!editingClassValue.trim()) return;
    setUsersError(null);
    try {
      await apiFetch(
        '/users/class',
        {
          method: 'POST',
          body: JSON.stringify({
            user_id: userId,
            class_name: editingClassValue.trim(),
          }),
        },
        token,
      );
      setEditingClassUserId(null);
      loadStudents();
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Erreur lors de la modification de classe');
    }
  }

  async function handleResetPassword(student: ManagedUserItem) {
    setUsersError(null);
    try {
      const res = await apiFetch<{ temporary_password: string }>(
        '/users/reset-password',
        {
          method: 'POST',
          body: JSON.stringify({ user_id: student.id }),
        },
        token,
      );
      setTempCredential({
        label: `Code provisoire pour ${student.first_name} ${student.last_name}`,
        password: res.temporary_password,
      });
      setCopiedPwd(false);
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Erreur lors de la réinitialisation');
    }
  }

  async function handleQuickCreate(e: React.FormEvent) {
    e.preventDefault();
    setUsersError(null);
    try {
      const res = await apiFetch<{ user: ManagedUserItem; temporary_password: string }>(
        '/users/quick-create',
        {
          method: 'POST',
          body: JSON.stringify({
            first_name: qcFirstName.trim(),
            last_name: qcLastName.trim(),
            class_name: qcClass.trim(),
            email: qcEmail.trim(),
            is_adherent: qcAdherent,
          }),
        },
        token,
      );
      setTempCredential({
        label: `Compte créé pour ${res.user.first_name} ${res.user.last_name} (${res.user.email})`,
        password: res.temporary_password,
      });
      setCopiedPwd(false);
      setQcFirstName('');
      setQcLastName('');
      setQcClass('');
      setQcEmail('');
      setShowQuickCreate(false);
      loadStudents();
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Erreur lors de la création du compte');
    }
  }

  async function handleDeleteUser(userId: string) {
    setUsersError(null);
    try {
      await apiFetch(
        '/users/delete',
        {
          method: 'POST',
          body: JSON.stringify({ user_id: userId }),
        },
        token,
      );
      setConfirmDeleteUserId(null);
      loadStudents();
    } catch (err) {
      setUsersError(err instanceof Error ? err.message : 'Erreur lors de la suppression du compte');
    }
  }

  const userStats = useMemo(() => {
    const adherents = students.filter((s) => s.is_adherent).length;
    const bureau = students.filter((s) => s.role === 'staff' || s.role === 'admin').length;
    return { adherents, bureau };
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return students.filter((s) => {
      if (filterMode === 'adherent' && !s.is_adherent) return false;
      if (filterMode === 'pending' && s.is_adherent) return false;
      if (filterMode === 'bureau' && s.role !== 'staff' && s.role !== 'admin') return false;
      if (!q) return true;
      return (
        s.first_name.toLowerCase().includes(q) ||
        s.last_name.toLowerCase().includes(q) ||
        s.class_name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
      );
    });
  }, [students, searchQuery, filterMode]);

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
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-indigo-600" />
              <h2 className="text-lg font-bold text-slate-900">
                Adhérents & Bureau ({students.length})
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {userStats.adherents} cotisants • {userStats.bureau} membres du bureau
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowQuickCreate((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Inscrire au comptoir</span>
          </button>
        </div>

        {tempCredential && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
            <div>
              <p className="font-bold">{tempCredential.label}</p>
              <p className="mt-0.5">
                Mot de passe provisoire :{' '}
                <code className="rounded bg-white px-2 py-0.5 font-mono font-bold text-indigo-700">
                  {tempCredential.password}
                </code>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(tempCredential.password);
                setCopiedPwd(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 font-semibold text-slate-800 shadow-2xs hover:bg-slate-100"
            >
              {copiedPwd ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" /> Copié
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copier
                </>
              )}
            </button>
          </div>
        )}

        {showQuickCreate && (
          <form
            onSubmit={handleQuickCreate}
            className="mb-4 space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs"
          >
            <p className="font-bold text-indigo-950">Création rapide d&apos;un compte élève</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Prénom"
                value={qcFirstName}
                onChange={(e) => setQcFirstName(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Nom"
                value={qcLastName}
                onChange={(e) => setQcLastName(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Classe (ex: 1ère G2)"
                value={qcClass}
                onChange={(e) => setQcClass(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <input
                type="email"
                required
                placeholder="Adresse e-mail"
                value={qcEmail}
                onChange={(e) => setQcEmail(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="flex items-center gap-1.5 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={qcAdherent}
                  onChange={(e) => setQcAdherent(e.target.checked)}
                  className="accent-emerald-600"
                />
                Cotisation encaissée immédiatement
              </label>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-3.5 py-1.5 font-semibold text-white hover:bg-slate-800"
              >
                Créer le compte
              </button>
            </div>
          </form>
        )}

        {usersError && (
          <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {usersError}
          </p>
        )}

        <div className="relative mb-2.5">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Rechercher par nom, classe ou e-mail..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-xs focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="mb-3 flex flex-wrap gap-1.5 text-[11px]">
          {(
            [
              ['all', 'Tous'],
              ['adherent', 'Cotisants'],
              ['pending', 'Non cotisants'],
              ['bureau', 'Bureau'],
            ] as [UserFilter, string][]
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilterMode(mode)}
              className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                filterMode === mode
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {filteredStudents.length === 0 && !usersError ? (
          <p className="py-4 text-center text-xs text-slate-500">Aucun compte trouvé.</p>
        ) : (
          <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {filteredStudents.map((student) => {
              const isSelf = student.id === currentUserId;
              return (
                <div
                  key={student.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate font-medium text-slate-900">
                        {student.first_name} {student.last_name}
                      </span>

                      {editingClassUserId === student.id ? (
                        <span className="inline-flex items-center gap-1">
                          <input
                            type="text"
                            value={editingClassValue}
                            onChange={(e) => setEditingClassValue(e.target.value)}
                            className="w-24 rounded border border-slate-300 px-1.5 py-0.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveClass(student.id)}
                            className="rounded bg-indigo-600 px-1.5 py-0.5 text-[11px] font-semibold text-white"
                          >
                            OK
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingClassUserId(student.id);
                            setEditingClassValue(student.class_name);
                          }}
                          title="Modifier la classe"
                          className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600 hover:bg-slate-200"
                        >
                          <span>{student.class_name}</span>
                          <Pencil className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </div>

                    <p className="truncate text-xs text-slate-500">{student.email}</p>

                    {student.is_adherent && student.adherent_validated_at && (
                      <p className="mt-0.5 text-[11px] text-emerald-700">
                        Cotisation validée le{' '}
                        {new Date(student.adherent_validated_at * 1000).toLocaleDateString('fr-FR')}
                        {student.adherent_validated_by ? ` par ${student.adherent_validated_by}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700">
                      <Shield className="h-3 w-3 text-indigo-600" />
                      <select
                        disabled={isSelf || (!isAdmin && student.role === 'admin')}
                        value={student.role}
                        onChange={(e) => handleRoleChange(student, e.target.value)}
                        className="bg-transparent focus:outline-none disabled:opacity-50"
                      >
                        <option value="student">Élève</option>
                        <option value="staff">Bureau</option>
                        <option value="admin">Admin</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleAdherent(student)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                        student.is_adherent
                          ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {student.is_adherent ? 'Adhérent ✓' : 'Cotisation'}
                    </button>

                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() => handleResetPassword(student)}
                        title="Générer un mot de passe provisoire"
                        className="rounded-lg bg-slate-100 p-1.5 text-slate-600 transition hover:bg-slate-200"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {isAdmin && !isSelf && (
                      confirmDeleteUserId === student.id ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(student.id)}
                          onBlur={() => setConfirmDeleteUserId(null)}
                          className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-rose-700"
                        >
                          Confirmer
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteUserId(student.id)}
                          title="Supprimer ce compte"
                          className="rounded-lg bg-rose-50 p-1.5 text-rose-600 transition hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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
    </div>
  );
}