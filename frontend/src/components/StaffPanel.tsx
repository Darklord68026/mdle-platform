import { useState } from 'react';
import { DoorOpen, QrCode, CheckCircle2, XCircle } from 'lucide-react';
import { apiFetch } from '../api';
import type { FoyerStatus, VerifyPassResponse } from '../types';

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

  async function handleVerifyPass(e: React.SubmitEvent) {
    e.preventDefault();
    if (!scanInput.trim()) return;
    setScanning(true);
    setScanResult(null);
    try {
      const res = await apiFetch<VerifyPassResponse>(
        '/pass/verify',
        {
          method: 'POST',
          body: JSON.stringify({ token: scanInput.trim() }),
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
  }

  return (
    <div className="space-y-6">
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

        <form onSubmit={handleVerifyPass} className="space-y-3">
          <input
            type="text"
            placeholder="Coller le jeton QR scanné..."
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
                Élève : <strong>{scanResult.student.first_name} {scanResult.student.last_name}</strong> ({scanResult.student.class_name})
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}