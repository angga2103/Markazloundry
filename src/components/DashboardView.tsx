import {
  AlertCircle,
  ArrowRight,
  Clock,
  CreditCard,
  PackageCheck,
  Plus,
  QrCode,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { AppTab, Order, Transaction } from '../types';
import { PAYMENT_STATUS_META, WORK_STATUS_META } from '../types';
import { formatDateID, toLocalDateString } from '../utils/date';
import { formatCurrency } from '../utils/format';

export function DashboardView({
  orders,
  transactions,
  onNavigate,
  onQuickOpenOrder,
  onOpenScanner,
}: {
  orders: Order[];
  transactions: Transaction[];
  onNavigate: (tab: AppTab, filter?: string) => void;
  onQuickOpenOrder: (order: Order) => void;
  onOpenScanner: () => void;
}) {
  const today = toLocalDateString(new Date());

  const todayIncome = transactions
    .filter((t) => t.type === 'income' && t.date === today)
    .reduce((sum, t) => sum + t.amount, 0);

  const todayOrders = orders.filter((o) => toLocalDateString(o.createdAt) === today);
  const activeOrders = orders.filter((o) => o.workStatus !== 'picked_up');
  const readyOrders = orders.filter((o) => o.workStatus === 'ready');
  const unpaidOrders = orders.filter((o) => o.paymentStatus !== 'paid');
  const totalReceivables = unpaidOrders.reduce(
    (sum, o) => sum + Math.max(0, o.total - o.paidAmount),
    0
  );

  const dueTodayOrOverdue = activeOrders.filter((o) => {
    const dueDate = toLocalDateString(o.dueAt);
    return dueDate <= today && o.workStatus !== 'ready';
  });

  const stageItems = [
    { status: 'queued' as const, label: 'Antrean', count: orders.filter((o) => o.workStatus === 'queued').length, dot: 'bg-slate-400' },
    { status: 'washing' as const, label: 'Cuci', count: orders.filter((o) => o.workStatus === 'washing').length, dot: 'bg-sky-500' },
    { status: 'ironing' as const, label: 'Setrika', count: orders.filter((o) => o.workStatus === 'ironing').length, dot: 'bg-amber-500' },
    { status: 'ready' as const, label: 'Siap', count: readyOrders.length, dot: 'bg-indigo-600' },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
      {/* LEFT COLUMN (Mobile full width, Tablet/Desktop 7 cols) */}
      <div className="md:col-span-7 space-y-4">
        {/* Compact Balanced Hero Card */}
        <section className="rounded-2xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-700 text-white p-4 sm:p-5 shadow-md shadow-indigo-500/20">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-100/90">
                <Wallet className="w-3.5 h-3.5" /> Kas Masuk Hari Ini
              </span>
              <p className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums">
                {formatCurrency(todayIncome)}
              </p>
              <p className="mt-1 text-xs text-indigo-100/90">
                {todayOrders.length} order masuk hari ini • {activeOrders.length} cucian aktif
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="shrink-0 p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition"
              aria-label="Lihat laporan keuangan"
            >
              <TrendingUp className="w-4 h-4" />
            </button>
          </div>

          {/* Balanced 50/50 Primary Action Buttons */}
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="h-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white text-indigo-700 font-extrabold text-xs sm:text-sm px-3 shadow-sm hover:bg-indigo-50 active:scale-[0.98] transition"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              Order Baru
            </button>
            <button
              type="button"
              onClick={onOpenScanner}
              className="h-11 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold text-xs sm:text-sm px-3 active:scale-[0.98] transition"
            >
              <QrCode className="w-4 h-4" />
              Scan QR
            </button>
          </div>
        </section>

        {/* Clean 4-Column Pipeline Strip */}
        <section className="grid grid-cols-4 gap-2 sm:gap-3">
          {stageItems.map((st) => (
            <button
              key={st.status}
              type="button"
              onClick={() => onNavigate('orders', st.status)}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 py-3 px-2 text-center shadow-sm hover:border-indigo-300 dark:hover:border-indigo-700 active:scale-[0.98] transition"
            >
              <div className="inline-flex items-center justify-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${st.dot}`} />
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {st.label}
                </span>
              </div>
              <p className="mt-1 text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tabular-nums leading-none">
                {st.count}
              </p>
            </button>
          ))}
        </section>

        {/* Mobile-only KPI Cards (shown above Recent Orders on mobile; moved to right column on tablet+) */}
        <section className="grid grid-cols-2 gap-3 md:hidden">
          <button
            type="button"
            onClick={() => onNavigate('orders', 'unpaid')}
            className="text-left rounded-2xl bg-white dark:bg-slate-900 p-3.5 border border-slate-200/90 dark:border-slate-800 shadow-sm flex flex-col justify-between"
          >
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <CreditCard className="w-3.5 h-3.5" />
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 truncate">
                Piutang Aktif
              </span>
            </div>
            <div className="mt-2.5">
              <p className="text-base font-extrabold text-rose-600 dark:text-rose-400 tabular-nums truncate">
                {formatCurrency(totalReceivables)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {unpaidOrders.length} order belum lunas
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('orders', 'ready')}
            className="text-left rounded-2xl bg-white dark:bg-slate-900 p-3.5 border border-slate-200/90 dark:border-slate-800 shadow-sm flex flex-col justify-between"
          >
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <PackageCheck className="w-3.5 h-3.5" />
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 truncate">
                Siap Diambil
              </span>
            </div>
            <div className="mt-2.5">
              <p className="text-base font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                {readyOrders.length} Order
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Siap kirim tiket WA
              </p>
            </div>
          </button>
        </section>

        {/* Recent Orders */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">Order Terbaru</h2>
            <button
              type="button"
              onClick={() => onNavigate('orders', 'all')}
              className="text-xs font-bold text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1"
            >
              Semua <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {orders.length === 0 ? (
            <div className="text-center py-8 text-slate-500 dark:text-slate-400 text-xs sm:text-sm">
              <AlertCircle className="w-8 h-8 mx-auto mb-2 opacity-40" />
              Belum ada order. Ketuk <strong>Order Baru</strong> untuk memulai!
            </div>
          ) : (
            <div className="space-y-2.5">
              {orders.slice(0, 5).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onQuickOpenOrder(o)}
                  className="w-full text-left p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/60 hover:bg-indigo-50/70 dark:hover:bg-slate-800 border border-slate-100 dark:border-slate-800 transition space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                        {o.customerName}
                      </span>
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 shrink-0">
                        #{o.pickupCode}
                      </span>
                    </div>
                    <span className="font-extrabold text-sm text-slate-900 dark:text-white tabular-nums shrink-0">
                      {formatCurrency(o.total)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {o.items.map((i) => `${i.name} (${i.qty} ${i.unit})`).join(', ')}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${PAYMENT_STATUS_META[o.paymentStatus].badgeClass}`}
                      >
                        {PAYMENT_STATUS_META[o.paymentStatus].label}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${WORK_STATUS_META[o.workStatus].badgeClass}`}
                      >
                        {WORK_STATUS_META[o.workStatus].shortLabel}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* RIGHT COLUMN (Tablet/Desktop 5 cols; Due alerts also appear on Mobile cleanly) */}
      <div className="md:col-span-5 space-y-4">
        {/* Tablet/Desktop KPI Cards */}
        <section className="hidden md:grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('orders', 'unpaid')}
            className="text-left rounded-2xl bg-white dark:bg-slate-900 p-4 border border-slate-200/90 dark:border-slate-800 shadow-sm hover:border-rose-300 transition flex flex-col justify-between"
          >
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <CreditCard className="w-4 h-4" />
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Piutang Aktif
              </span>
            </div>
            <div className="mt-3">
              <p className="text-lg font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                {formatCurrency(totalReceivables)}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {unpaidOrders.length} order belum lunas
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('orders', 'ready')}
            className="text-left rounded-2xl bg-white dark:bg-slate-900 p-4 border border-slate-200/90 dark:border-slate-800 shadow-sm hover:border-indigo-300 transition flex flex-col justify-between"
          >
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <PackageCheck className="w-4 h-4" />
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Siap Diambil
              </span>
            </div>
            <div className="mt-3">
              <p className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                {readyOrders.length} Order
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Siap kirim tiket WA
              </p>
            </div>
          </button>
        </section>

        {/* Due Today / Overdue Section */}
        {dueTodayOrOverdue.length > 0 ? (
          <section className="rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-300 font-bold text-sm">
                <Clock className="w-4 h-4 shrink-0" />
                <span>Jatuh Tempo ({dueTodayOrOverdue.length})</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('orders', 'active')}
                className="text-xs font-bold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1 shrink-0"
              >
                Lihat semua <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-2">
              {dueTodayOrOverdue.slice(0, 4).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onQuickOpenOrder(o)}
                  className="w-full text-left flex items-center justify-between gap-3 rounded-xl bg-white dark:bg-slate-900 px-3 py-2.5 border border-amber-200/80 dark:border-amber-900/50 hover:border-amber-400 transition"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                        {o.customerName}
                      </span>
                      {o.isExpress && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300 shrink-0">
                          <Sparkles className="w-2.5 h-2.5" /> EXPRESS
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {o.invoiceNo} • Target {formatDateID(o.dueAt)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-lg ${WORK_STATUS_META[o.workStatus].badgeClass}`}
                  >
                    {WORK_STATUS_META[o.workStatus].shortLabel}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <section className="hidden md:block rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-4 text-xs text-slate-500 dark:text-slate-400">
            <p className="font-bold text-slate-800 dark:text-slate-200 mb-1">Jadwal Cucian Aman</p>
            Semua cucian aktif masih berada dalam batas estimasi selesai.
          </section>
        )}
      </div>
    </div>
  );
}
