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
} from 'lucide-react';
import { apiFetch } from '../api';
import type { FoyerStatus, VerifyPassResponse } from '../types';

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
  foyer: FoyerStatus;
  onFoyerUpdated: (updated: FoyerStatus) => void;
}

export function StaffPanel({ token, foyer, onFoyerUpdated }: StaffPanelProps) {
  const [isOpen, setIsOpen] = useState(foyer.is_open);
  const [staffNote, setStaffNote] = useState(foyer.staff_note);
  const [savingFoyer, setSavingFoyer] = useState(false);

  const [scanInput, setScanInput] = useState('');
  const [scanResult, setScanResult] = useState<VerifyPassResponse | null>(null);
  const [scanning, setScanning] = useState(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [students, setStudents] = useState<StudentItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setIsOpen(foyer.is_open);
    setStaffNote(foyer.staff_note);
  }, [foyer]);

  useEffect(() => {
    apiFetch<StudentItem[]>('/users', {}, token)
      .then(setStudents)
      .catch(() => setStudents([]));
  }, [token]);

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
      } catch (err) {
        setScanResult({
          valid: false,
          reason: err instanceof Error ? err.message : 'Erreur de vérification',
          student: null,
        });
      } finally {
        setScanning(false);
      }
    },
    [token],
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
            setScanInput(code.data);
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

  async function handleVerifyForm(e: React.FormEvent) {
    e.preventDefault();
    await verifyToken(scanInput);
  }

  async function toggleAdherent(student: StudentItem) {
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
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <DoorOpen className="h-5 w-5 text-indigo-600"/>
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
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-indigo-600"/>
            <h2 className="text-lg font-bold text-slate-900">Contrôle d'accès QR</h2>
          </div>

          <button
            type="button"
            onClick={() => setCameraActive((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {cameraActive ? (
              <>
                <CameraOff className="h-3.5 w-3.5 text-rose-600"/> Couper caméra
              </>
            ) : (
              <>
                <Camera className="h-3.5 w-3.5 text-indigo-600"/> Scanner caméra
              </>
            )}
          </button>
        </div>

        <canvas ref={canvasRef} className="hidden" />

        {cameraActive && (
          <div className="mb-4 overflow-hidden rounded-xl border border-slate-200 bg-black">
            <video
              ref={videoRef}
              className="aspect-video w-full object-cover"
              autoPlay
              muted
              playsInline
            />
          </div>
        )}

        {cameraError && (
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{cameraError}</p>
        )}

        <form onSubmit={handleVerifyForm} className="space-y-3">
          <input
            type="text"
            placeholder="Ou coller le jeton QR manuellement..."
            value={scanInput}
            onChange={(e) => setScanInput(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={scanning}
            className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {scanning ? 'Vérification...' : 'Vérifier le pass'}
          </button>
        </form>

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
                  <CheckCircle2 className="h-5 w-5 text-emerald-600"/>
                  <span>ACCÈS AUTORISÉ</span>
                </>
              ) : (
                <>
                  <XCircle className="h-5 w-5 text-red-600"/>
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
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-indigo-600"/>
            <h2 className="text-lg font-bold text-slate-900">Adhérents ({students.length})</h2>
          </div>
        </div>

        <div className="relative mb-3">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400"/>
          <input
            type="text"
            placeholder="Rechercher par nom ou classe..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-xs focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
          {filteredStudents.map((student) => (
            <div key={student.id} className="flex items-center justify-between py-2.5 text-sm">
              <div>
                <p className="font-medium text-slate-900">
                  {student.first_name} {student.last_name}{' '}
                  <span className="text-xs text-slate-500">({student.class_name})</span>
                </p>
                <p className="text-xs text-slate-500">{student.email}</p>
              </div>
              <button
                type="button"
                onClick={() => toggleAdherent(student)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  student.is_adherent
                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {student.is_adherent ? 'Adhérent' : 'Valider cotisation'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}