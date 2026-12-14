import { useState } from 'react';
import { Lock, Delete } from 'lucide-react';

export function PinLockScreen({
  outletName,
  expectedPin,
  onUnlock,
}: {
  outletName: string;
  expectedPin: string;
  onUnlock: () => void;
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  const pressDigit = (d: string) => {
    if (pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    setError(false);
    if (next.length === 4) {
      if (next === expectedPin) {
        onUnlock();
      } else {
        setError(true);
        setTimeout(() => setPin(''), 450);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-[95] flex flex-col items-center justify-center bg-slate-950 text-white p-6">
      <div className="w-14 h-14 rounded-2xl bg-indigo-600 flex items-center justify-center mb-4 shadow-lg shadow-indigo-500/30">
        <Lock className="w-7 h-7" />
      </div>
      <h1 className="text-xl font-bold">{outletName}</h1>
      <p className="text-sm text-slate-400 mt-1">Masukkan 4-digit PIN kasir</p>

      <div className="flex gap-4 my-6">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className={`w-4 h-4 rounded-full border-2 transition-all ${
              error
                ? 'border-rose-500 bg-rose-500'
                : i < pin.length
                  ? 'border-indigo-400 bg-indigo-400 scale-110'
                  : 'border-slate-600'
            }`}
          />
        ))}
      </div>
      {error && <p className="text-xs text-rose-400 mb-3">PIN salah, coba lagi.</p>}

      <div className="grid grid-cols-3 gap-3 w-64">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => pressDigit(d)}
            className="h-14 rounded-2xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-xl font-bold transition"
          >
            {d}
          </button>
        ))}
        <div />
        <button
          type="button"
          onClick={() => pressDigit('0')}
          className="h-14 rounded-2xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-xl font-bold transition"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => {
            setPin((p) => p.slice(0, -1));
            setError(false);
          }}
          className="h-14 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 flex items-center justify-center text-slate-300"
          aria-label="Hapus"
        >
          <Delete className="w-6 h-6" />
        </button>
      </div>
    </div>
  );
}
