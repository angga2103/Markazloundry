import {
  AlertCircle,
  ArrowRight,
  Clock,
  CreditCard,
  PackageCheck,
  Plus,
  QrCode,
  Sparkles,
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

  const stageCounts = {
    queued: orders.filter((o) => o.workStatus === 'queued').length,
    washing: orders.filter((o) => o.workStatus === 'washing').length,
    ironing: orders.filter((o) => o.workStatus === 'ironing').length,
    ready: readyOrders.length,
  };

  return (
    <div className="space-y-5">
      {/* Hero Summary Card */}
      <section className="rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-700 text-white p-5 sm:p-6 shadow-lg shadow-indigo-500/20">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-100/90">
              <Wallet className="w-3.5 h-3.5" /> Kas Masuk Hari Ini
            </span>
            <p className="mt-1.5 text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums">
              {formatCurrency(todayIncome)}
            </p>
            <p className="mt-1.5 text-xs text-indigo-100/90">
              {todayOrders.length} order masuk hari ini • {activeOrders.length} cucian aktif
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={onOpenScanner}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-2xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold text-sm px-4 py-3 active:scale-[0.98] transition"
            >
              <QrCode className="w-4 h-4" />
              Scan QR
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-2xl bg-white text-indigo-700 font-extrabold text-sm px-5 py-3 shadow-md hover:bg-indigo-50 active:scale-[0.98] transition"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              Order Baru
            </button>
          </div>
        </div>

        {/* 4 Stage Quick Stats */}
        <div className="mt-5 grid grid-cols-4 gap-2 sm:gap-3 pt-4 border-t border-white/15">
          {(
            [
              ['queued', stageCounts.queued],
              ['washing', stageCounts.washing],
              ['ironing', stageCounts.ironing],
              ['ready', stageCounts.ready],
            ] as const
          ).map(([status, count]) => (
            <button
              key={status}
              type="button"
              onClick={() => onNavigate('orders', status)}
              className="rounded-2xl bg-white/12 hover:bg-white/20 active:scale-[0.98] py-2.5 px-1.5 text-center transition"
            >
              <p className="text-lg sm:text-xl font-extrabold tabular-nums leading-tight">{count}</p>
              <p className="text-[11px] font-medium text-indigo-100 mt-0.5 truncate">
                {WORK_STATUS_META[status].shortLabel}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Quick KPI Cards */}
      <section className="grid grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={() => onNavigate('orders', 'unpaid')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 p-4 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm hover:border-rose-300 dark:hover:border-rose-700 transition"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Piutang Aktif</span>
            <span className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-500 flex items-center justify-center shrink-0">
              <CreditCard className="w-4 h-4" />
            </span>
          </div>
          <p className="mt-2.5 text-lg sm:text-xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums truncate">
            {formatCurrency(totalReceivables)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {unpaidOrders.length} order belum lunas
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders', 'ready')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 p-4 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm hover:border-indigo-300 dark:hover:border-indigo-700 transition"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">Siap Diambil</span>
            <span className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <PackageCheck className="w-4 h-4" />
            </span>
          </div>
          <p className="mt-2.5 text-lg sm:text-xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
            {readyOrders.length} Order
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Siap kirim tiket WA
          </p>
        </button>
      </section>

      {/* Due Today / Overdue Section */}
      {dueTodayOrOverdue.length > 0 && (
        <section className="rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-300 font-bold text-sm">
              <Clock className="w-4 h-4 shrink-0" />
              <span>Jatuh Tempo / Terlambat ({dueTodayOrOverdue.length})</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders', 'active')}
              className="text-xs font-bold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1 shrink-0"
            >
              Lihat semua <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2.5">
            {dueTodayOrOverdue.slice(0, 4).map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => onQuickOpenOrder(o)}
                className="w-full text-left flex items-center justify-between gap-3 rounded-xl bg-white dark:bg-slate-900 px-3.5 py-3 border border-amber-200/80 dark:border-amber-900/50 hover:border-amber-400 transition"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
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
      )}

      {/* Recent Orders */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 shadow-sm">
        <div className="flex items-center justify-between mb-3.5">
          <h2 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">
            Order Terbaru
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('orders', 'all')}
            className="text-xs font-bold text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1"
          >
            Semua Order <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {orders.length === 0 ? (
          <div className="text-center py-10 text-slate-500 dark:text-slate-400 text-sm">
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
                className="w-full text-left flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50/90 dark:bg-slate-800/60 hover:bg-indigo-50/70 dark:hover:bg-slate-800 border border-slate-100 dark:border-slate-800 transition"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                      {o.customerName}
                    </span>
                    <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 shrink-0">
                      #{o.pickupCode}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-1">
                    {o.items.map((i) => `${i.name} (${i.qty} ${i.unit})`).join(', ')}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-extrabold text-sm text-slate-900 dark:text-white tabular-nums">
                    {formatCurrency(o.total)}
                  </p>
                  <div className="flex items-center justify-end gap-1 mt-1">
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
  );
}
