import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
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
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-4 flex items-start justify-between">
        <div>
          <p className="text-xs font-semibold tracking-wider text-indigo-600 uppercase">
            Carte Adhérent MDLE
          </p>
          <h2 className="text-xl font-bold text-slate-900">
            {user.first_name} {user.last_name}
          </h2>
          <p className="text-sm text-slate-500">Classe : {user.class_name}</p>
        </div>

        {user.is_adherent ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" /> Adhérent
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
            <ShieldAlert className="h-3.5 w-3.5" /> Non cotisant
          </span>
        )}
      </div>

      <div className="flex flex-col items-center rounded-xl bg-slate-50 p-6">
        {qrToken ? (
          <div className="rounded-xl bg-white p-4 shadow-xs">
            <QRCodeSVG value={qrToken} size={200} level="M" />
          </div>
        ) : (
          <div className="flex h-[232px] w-[232px] items-center justify-center text-sm text-slate-400">
            Initialisation WASM...
          </div>
        )}

        <div className="mt-4 w-full max-w-[232px]">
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
      </div>
    </div>
  );
}