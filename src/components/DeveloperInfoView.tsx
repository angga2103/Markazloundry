import { useState } from 'react';
import {
  Check,
  Code2,
  Coffee,
  Copy,
  ExternalLink,
  Heart,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';

const DEVELOPER_NAMES = 'Mas Angga / Mas Ansor';
const CONTACT_NUMBER = '081775700114';
const CONTACT_WA_INTL = '6281775700114';

interface WalletOption {
  id: string;
  name: string;
  badgeClass: string;
  dotClass: string;
  hint: string;
}

const WALLETS: WalletOption[] = [
  {
    id: 'dana',
    name: 'DANA',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/80',
    dotClass: 'bg-sky-500',
    hint: 'Transfer bebas ribet via DANA',
  },
  {
    id: 'shopeepay',
    name: 'ShopeePay',
    badgeClass:
      'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800/80',
    dotClass: 'bg-orange-500',
    hint: 'Kirim instan lewat ShopeePay',
  },
  {
    id: 'gopay',
    name: 'GoPay',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/80',
    dotClass: 'bg-emerald-500',
    hint: 'Mudah & cepat melalui GoPay',
  },
];

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function DeveloperInfoView({
  onToast,
}: {
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyNumber = async (id: string, label: string) => {
    const ok = await copyTextWithFallback(CONTACT_NUMBER);
    if (ok) {
      setCopiedId(id);
      onToast(`Nomor ${label} (${CONTACT_NUMBER}) berhasil disalin!`, 'success');
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2200);
    } else {
      onToast(`Salin manual nomor: ${CONTACT_NUMBER}`, 'info');
    }
  };

  const handleOpenWhatsApp = (presetMessage: string) => {
    const url = `https://wa.me/${CONTACT_WA_INTL}?text=${encodeURIComponent(presetMessage)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      {/* 1. HERO APP & DEVELOPER CARD */}
      <div className="rounded-2xl overflow-hidden bg-gradient-to-br from-indigo-700 via-violet-700 to-purple-800 text-white shadow-md">
        <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-16 h-16 rounded-2xl overflow-hidden bg-white/15 ring-2 ring-white/30 shadow-lg shrink-0 self-start sm:self-center">
            <img
              src="icons/logo.png"
              alt="Markaz Laundry"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="flex-1 min-w-0 space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-bold tracking-wide">
              <Sparkles className="w-3 h-3" /> POS LAUNDRY v3.0.2
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold leading-tight">
              Markaz Laundry POS
            </h2>
            <p className="text-xs sm:text-sm text-indigo-100 leading-relaxed">
              Dikembangkan dengan sepenuh hati untuk membantu UMKM laundry bekerja lebih cepat,
              rapi, dan profesional tanpa biaya berlangganan.
            </p>
          </div>
        </div>
      </div>

      {/* 2. DEVELOPER CONTACT & SUPPORT + DONATION GRID */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
        {/* Developer Profile & Quick WhatsApp */}
        <div className="md:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Code2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Info Developer
              </p>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {DEVELOPER_NAMES}
              </h3>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Butuh bantuan pasang printer thermal, punya ide fitur baru, menemukan kendala, atau
            ingin diskusi pengembangan aplikasi? Silakan hubungi langsung lewat WhatsApp — dengan
            senang hati kami siap membantu!
          </p>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                WhatsApp Developer
              </p>
              <p className="text-sm font-extrabold font-mono text-slate-900 dark:text-white mt-0.5">
                {CONTACT_NUMBER}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopyNumber('wa', 'WhatsApp')}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              {copiedId === 'wa' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" /> Tersalin
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Salin
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              handleOpenWhatsApp(
                'Halo Mas Angga / Mas Ansor, saya pengguna aplikasi Markaz Laundry POS. Saya ingin bertanya / menyapa developer.'
              )
            }
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-sm transition"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Chat WhatsApp Sekarang</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-80" />
          </button>
        </div>

        {/* Friendly & Practical Donation Card */}
        <div className="md:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-900/60 p-4 sm:p-5 space-y-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-500 flex items-center justify-center shrink-0">
                <Coffee className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  Dukungan Sukarela
                </p>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  Traktir Kopi &amp; Dukung Update Gratis
                </h3>
              </div>
            </div>
            <Heart className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
          </div>

          <div className="rounded-xl bg-gradient-to-br from-indigo-50/90 to-violet-50/80 dark:from-indigo-950/40 dark:to-violet-950/30 border border-indigo-100 dark:border-indigo-900/60 p-3.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed space-y-1.5">
            <p>
              Assalamu&apos;alaikum &amp; salam hangat rekan pengusaha laundry! Aplikasi{' '}
              <strong>Markaz Laundry POS</strong> hadir gratis agar usaha Anda semakin tertata dan
              berkah.
            </p>
            <p>
              Jika aplikasi ini terasa membantu operasional harian Anda, yuk kirim dukungan
              seikhlasnya — berapapun nilainya sangat berarti sebagai penyemangat{' '}
              <strong>{DEVELOPER_NAMES}</strong> untuk terus menghadirkan perbaikan dan fitur baru
              di masa depan. 🙏✨
            </p>
          </div>

          {/* Primary Copy-All E-Wallet Box */}
          <div className="rounded-xl border-2 border-dashed border-indigo-300 dark:border-indigo-700 bg-slate-50/80 dark:bg-slate-800/50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                <span>Nomor E-Wallet (DANA • ShopeePay • GoPay)</span>
              </p>
              <p className="text-lg sm:text-xl font-extrabold font-mono tracking-wide text-slate-900 dark:text-white mt-0.5">
                {CONTACT_NUMBER}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                a.n. {DEVELOPER_NAMES}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopyNumber('all', 'E-Wallet')}
              className={`shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-extrabold shadow-sm transition ${
                copiedId === 'all'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white'
              }`}
            >
              {copiedId === 'all' ? (
                <>
                  <Check className="w-4 h-4" /> Nomor Tersalin!
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" /> Salin Nomor E-Wallet
                </>
              )}
            </button>
          </div>

          {/* Individual E-Wallet Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {WALLETS.map((w) => {
              const isCopied = copiedId === w.id;
              return (
                <div
                  key={w.id}
                  className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 ${w.badgeClass}`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                        <span className={`w-2 h-2 rounded-full ${w.dotClass}`} />
                        {w.name}
                      </span>
                    </div>
                    <p className="font-mono text-xs font-bold mt-1">{CONTACT_NUMBER}</p>
                    <p className="text-[10px] opacity-80 mt-0.5">{w.hint}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyNumber(w.id, w.name)}
                    className="w-full inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-white/85 dark:bg-slate-900/75 text-slate-800 dark:text-slate-100 text-[11px] font-bold hover:bg-white dark:hover:bg-slate-900 transition shadow-sm whitespace-nowrap"
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" /> Salin Nomor
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              100% sukarela — semua fitur aplikasi tetap terbuka gratis untuk Anda.
            </span>
            <button
              type="button"
              onClick={() =>
                handleOpenWhatsApp(
                  'Halo Mas Angga / Mas Ansor! Saya baru saja kirim dukungan kopi untuk Markaz Laundry POS. Sukses dan sehat selalu ya!'
                )
              }
              className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline text-left sm:text-right shrink-0"
            >
              Sapa / Konfirmasi via WA →
            </button>
          </div>
        </div>
      </div>

      {/* 3. APP CAPABILITIES & FOOTER NOTE */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div>
          <span className="font-bold text-slate-700 dark:text-slate-200">Markaz Laundry POS v3.0.2</span>
          <span className="mx-2">•</span>
          <span>Offline-First Database • Struk PNG • Invoice PDF A4/A5 • Thermal ESC/POS • QR Pickup</span>
        </div>
        <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
          Terima kasih telah menggunakan Markaz Laundry 💜
        </span>
      </div>
    </div>
  );
}
