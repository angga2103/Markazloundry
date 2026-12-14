import {
  AlertCircle,
  ArrowRight,
  Clock,
  CreditCard,
  PackageCheck,
  Plus,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { AppTab, Order, Transaction } from '../types';
import { WORK_STATUS_META } from '../types';
import { formatDateID, toLocalDateString } from '../utils/date';
import { formatCurrency } from '../utils/format';

export function DashboardView({
  orders,
  transactions,
  onNavigate,
  onQuickOpenOrder,
}: {
  orders: Order[];
  transactions: Transaction[];
  onNavigate: (tab: AppTab, filter?: string) => void;
  onQuickOpenOrder: (order: Order) => void;
}) {
  const today = toLocalDateString(new Date());

  const todayIncome = transactions
    .filter((t) => t.type === 'income' && t.date === today)
    .reduce((sum, t) => sum + t.amount, 0);

  const todayOrders = orders.filter((o) => toLocalDateString(o.createdAt) === today);
  const activeOrders = orders.filter((o) => o.workStatus !== 'picked_up');
  const readyOrders = orders.filter((o) => o.workStatus === 'ready');
  const unpaidOrders = orders.filter((o) => o.paymentStatus !== 'paid');
  const totalReceivables = unpaidOrders.reduce((sum, o) => sum + Math.max(0, o.total - o.paidAmount), 0);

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
      <div className="rounded-2xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 text-white p-5 shadow-lg shadow-indigo-500/20">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-indigo-100">
              Kas Masuk Hari Ini
            </p>
            <p className="mt-1 text-3xl font-extrabold tracking-tight">{formatCurrency(todayIncome)}</p>
            <p className="mt-1 text-xs text-indigo-100">
              {todayOrders.length} order masuk hari ini • {activeOrders.length} cucian aktif
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-white text-indigo-700 font-bold text-sm px-4 py-2.5 shadow-md active:scale-95 transition"
          >
            <Plus className="w-4 h-4" />
            Order Baru
          </button>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-2 pt-4 border-t border-white/15 text-center">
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
              className="rounded-xl bg-white/10 hover:bg-white/20 py-2 px-1 transition"
            >
              <p className="text-lg font-extrabold">{count}</p>
              <p className="text-[11px] text-indigo-100">{WORK_STATUS_META[status].shortLabel}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Quick KPI Cards */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('orders', 'unpaid')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 p-4 border border-slate-200 dark:border-slate-800 shadow-sm hover:border-rose-300 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Piutang Aktif</span>
            <CreditCard className="w-4 h-4 text-rose-500" />
          </div>
          <p className="mt-2 text-lg font-bold text-rose-600 dark:text-rose-400">
            {formatCurrency(totalReceivables)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {unpaidOrders.length} order belum lunas
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders', 'ready')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 p-4 border border-slate-200 dark:border-slate-800 shadow-sm hover:border-indigo-300 transition"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Siap Diambil</span>
            <PackageCheck className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-lg font-bold text-indigo-600 dark:text-indigo-400">
            {readyOrders.length} Order
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Siap kirim tiket WA
          </p>
        </button>
      </div>

      {/* Due Today / Overdue Section */}
      {dueTodayOrOverdue.length > 0 && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold text-sm">
              <Clock className="w-4 h-4" />
              Jatuh Tempo Hari Ini / Terlambat ({dueTodayOrOverdue.length})
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders', 'active')}
              className="text-xs font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1"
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
                className="w-full text-left flex items-center justify-between rounded-xl bg-white dark:bg-slate-900 px-3 py-2.5 border border-amber-200/80 dark:border-amber-900/50"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                      {o.customerName}
                    </span>
                    {o.isExpress && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300">
                        <Sparkles className="w-2.5 h-2.5" /> EXPRESS
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {o.invoiceNo} • Target: {formatDateID(o.dueAt)}
                  </p>
                </div>
                <span className={`text-[11px] font-semibold px-2 py-1 rounded-lg ${WORK_STATUS_META[o.workStatus].badgeClass}`}>
                  {WORK_STATUS_META[o.workStatus].shortLabel}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Recent Orders */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <Wallet className="w-4 h-4 text-indigo-500" />
            Order Terbaru
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('orders', 'all')}
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-1"
          >
            Semua Order <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {orders.length === 0 ? (
          <div className="text-center py-8 text-slate-500 dark:text-slate-400 text-sm">
            <AlertCircle className="w-8 h-8 mx-auto mb-2 opacity-40" />
            Belum ada order. Ketuk <strong>Order Baru</strong> untuk memulai!
          </div>
        ) : (
          <div className="space-y-2">
            {orders.slice(0, 5).map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => onQuickOpenOrder(o)}
                className="w-full text-left flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 hover:bg-indigo-50 dark:hover:bg-slate-800 transition"
              >
                <div className="min-w-0 pr-3">
                  <p className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                    {o.customerName}{' '}
                    <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400">
                      #{o.pickupCode}
                    </span>
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {o.items.map((i) => `${i.name} (${i.qty} ${i.unit})`).join(', ')}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold text-sm text-slate-900 dark:text-white">{formatCurrency(o.total)}</p>
                  <span className={`inline-block mt-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full ${WORK_STATUS_META[o.workStatus].badgeClass}`}>
                    {WORK_STATUS_META[o.workStatus].shortLabel}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
