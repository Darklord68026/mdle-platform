import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ShieldCheck, ShieldAlert, Shield, Maximize2, X } from 'lucide-react';
import init, {
  generate_dynamic_pass,
  get_pass_remaining_seconds,
} from '../wasm-pkg/wasm_core';
import type { UserProfile } from '../types';

interface StudentPassCardProps {
  user: UserProfile;
  clockOffsetSec?: number;
}

export function StudentPassCard({ user, clockOffsetSec = 0 }: StudentPassCardProps) {
  const [wasmReady, setWasmReady] = useState(false);
  const [qrToken, setQrToken] = useState('');
  const [remaining, setRemaining] = useState(30);
  const [fullScreenScan, setFullScreenScan] = useState(false);

  const isBureau = user.role === 'staff' || user.role === 'admin';
  const hasAccess = user.is_adherent || isBureau;

  useEffect(() => {
    init().then(() => setWasmReady(true));
  }, []);

  useEffect(() => {
    if (!wasmReady) return;

    const tick = () => {
      const syncedUnixSec = Math.floor(Date.now() / 1000) + clockOffsetSec;
      const nowSec = BigInt(syncedUnixSec);
      setQrToken(generate_dynamic_pass(user.id, user.pass_secret, nowSec));
      setRemaining(get_pass_remaining_seconds(nowSec));
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [wasmReady, user.id, user.pass_secret, clockOffsetSec]);

  return (
    <>
      <div
        className={`relative overflow-hidden rounded-3xl p-6 text-white shadow-lg transition ${
          hasAccess
            ? 'bg-gradient-to-br from-indigo-600 via-indigo-700 to-emerald-600'
            : 'bg-gradient-to-br from-slate-800 via-slate-900 to-amber-900'
        }`}
      >
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold tracking-widest uppercase opacity-80">
              Carte Adhérent MDLE
            </p>
            <h2 className="mt-0.5 text-xl font-black tracking-tight">
              {user.first_name} {user.last_name}
            </h2>
            <p className="text-xs font-medium opacity-90">Classe : {user.class_name}</p>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            {user.role === 'admin' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold backdrop-blur-xs">
                <Shield className="h-3 w-3" /> Admin Bureau
              </span>
            ) : user.role === 'staff' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold backdrop-blur-xs">
                <Shield className="h-3 w-3" /> Bureau
              </span>
            ) : null}

            {user.is_adherent ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/25 px-2.5 py-0.5 text-[11px] font-bold text-emerald-100">
                <ShieldCheck className="h-3 w-3" /> Adhérent
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/25 px-2.5 py-0.5 text-[11px] font-bold text-amber-100">
                <ShieldAlert className="h-3 w-3" /> Non cotisant
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col items-center rounded-2xl bg-white p-5 text-slate-900 shadow-inner">
          {qrToken ? (
            <QRCodeSVG value={qrToken} size={200} level="M" />
          ) : (
            <div className="flex h-[200px] w-[200px] items-center justify-center text-sm text-slate-400">
              Initialisation WASM...
            </div>
          )}

          <div className="mt-4 w-full max-w-[220px]">
            <div className="mb-1 flex justify-between text-xs text-slate-500">
              <span>Signature HMAC-SHA256</span>
              <span className="font-mono font-semibold text-slate-700">{remaining}s</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full bg-indigo-600 transition-all duration-500"
                style={{ width: `${(remaining / 30) * 100}%` }}
              />
            </div>
            {Math.abs(clockOffsetSec) >= 5 && (
              <p className="mt-1.5 text-center text-[11px] text-indigo-600">
                Horloge synchronisée avec le serveur ({clockOffsetSec > 0 ? `+${clockOffsetSec}` : clockOffsetSec}s)
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={!qrToken}
            onClick={() => setFullScreenScan(true)}
            className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            <Maximize2 className="h-3.5 w-3.5" /> Mode Scan plein écran
          </button>
        </div>
      </div>

      {fullScreenScan && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-white p-6 text-slate-900">
          <button
            type="button"
            onClick={() => setFullScreenScan(false)}
            className="absolute top-5 right-5 inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200"
          >
            <X className="h-4 w-4" /> Fermer
          </button>

          <p className="text-xs font-bold tracking-widest text-indigo-600 uppercase">
            Présente cet écran à l&apos;entrée
          </p>
          <h3 className="mt-1 text-2xl font-black">
            {user.first_name} {user.last_name}
          </h3>
          <p className="mb-6 text-sm font-medium text-slate-500">Classe {user.class_name}</p>

          <div className="rounded-3xl border-4 border-slate-900 bg-white p-5 shadow-xl">
            {qrToken && <QRCodeSVG value={qrToken} size={260} level="M" />}
          </div>

          <p className="mt-5 font-mono text-xs font-semibold text-slate-600">
            Renouvellement dans {remaining}s
          </p>
        </div>
      )}
    </>
  );
}