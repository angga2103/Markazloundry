import { useMemo, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Download,
  Edit3,
  Plus,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type { Order, PaymentMethod, Transaction, TransactionType } from '../types';
import { EXPENSE_CATEGORIES, PAYMENT_METHOD_LABELS } from '../types';
import type { ConfirmState } from './ConfirmModal';
import { getDB } from '../db/database';
import { exportTransactionsCsv } from '../services/backupService';
import { formatDateID, formatMonthLabelID, getLocalMonthKey, toLocalDateString, toLocalDateTimeString } from '../utils/date';
import { formatCurrency, generateId } from '../utils/format';

export function FinanceView({
  transactions,
  orders,
  onRefresh,
  onToast,
  onConfirm,
}: {
  transactions: Transaction[];
  orders: Order[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onConfirm: (cfg: ConfirmState) => void;
}) {
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getLocalMonthKey(new Date()));
  const [showForm, setShowForm] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const [txType, setTxType] = useState<TransactionType>('expense');
  const [txDate, setTxDate] = useState(() => toLocalDateString(new Date()));
  const [txCategory, setTxCategory] = useState<string>('Deterjen & Pewangi');
  const [txAmount, setTxAmount] = useState('');
  const [txMethod, setTxMethod] = useState<PaymentMethod>('cash');
  const [txNote, setTxNote] = useState('');

  const monthOptions = useMemo(() => {
    const keys = new Set<string>([getLocalMonthKey(new Date())]);
    for (const t of transactions) {
      if (t.date?.length >= 7) keys.add(t.date.slice(0, 7));
    }
    return ['all', ...Array.from(keys).sort().reverse()];
  }, [transactions]);

  const filteredTx = useMemo(() => {
    if (selectedMonth === 'all') return transactions;
    return transactions.filter((t) => t.date.startsWith(selectedMonth));
  }, [transactions, selectedMonth]);

  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const t of filteredTx) {
      if (t.type === 'income') income += t.amount;
      else expense += t.amount;
    }
    const receivables = orders
      .filter((o) => o.paymentStatus !== 'paid')
      .reduce((sum, o) => sum + Math.max(0, o.total - o.paidAmount), 0);

    return { income, expense, net: income - expense, receivables };
  }, [filteredTx, orders]);

  const chartDays = useMemo(() => {
    // Last 7 days with activity or calendar last 7 days
    const days: Array<{ label: string; date: string; income: number; expense: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = toLocalDateString(d);
      const dayTx = transactions.filter((t) => t.date === key);
      days.push({
        label: `${d.getDate()}/${d.getMonth() + 1}`,
        date: key,
        income: dayTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0),
        expense: dayTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0),
      });
    }
    return days;
  }, [transactions]);

  const maxChartVal = useMemo(
    () => Math.max(10000, ...chartDays.map((d) => Math.max(d.income, d.expense))),
    [chartDays]
  );

  const openAddForm = (type: TransactionType) => {
    setEditingTx(null);
    setTxType(type);
    setTxDate(toLocalDateString(new Date()));
    setTxCategory(type === 'expense' ? 'Deterjen & Pewangi' : 'Pendapatan Lainnya');
    setTxAmount('');
    setTxMethod('cash');
    setTxNote('');
    setShowForm(true);
  };

  const openEditForm = (tx: Transaction) => {
    setEditingTx(tx);
    setTxType(tx.type);
    setTxDate(tx.date);
    setTxCategory(tx.category);
    setTxAmount(String(tx.amount));
    setTxMethod(tx.method);
    setTxNote(tx.note);
    setShowForm(true);
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(txAmount) || 0;
    if (!txNote.trim() || amt <= 0) {
      onToast('Keterangan dan jumlah wajib diisi.', 'error');
      return;
    }

    const db = await getDB();
    const record: Transaction = {
      id: editingTx?.id || generateId('tx'),
      orderId: editingTx?.orderId,
      date: txDate || toLocalDateString(new Date()),
      type: txType,
      category: txType === 'expense' ? txCategory : txCategory || 'Pendapatan Lainnya',
      amount: amt,
      method: txMethod,
      note: txNote.trim(),
      createdAt: editingTx?.createdAt || toLocalDateTimeString(new Date()),
    };
    await db.put('transactions', record);
    await onRefresh();
    setShowForm(false);
    onToast(editingTx ? 'Transaksi diperbarui!' : 'Transaksi disimpan!', 'success');
  };

  const handleDeleteTx = (tx: Transaction) => {
    onConfirm({
      title: 'Hapus Transaksi?',
      message: `Hapus "${tx.note}" (${formatCurrency(tx.amount)})?`,
      confirmText: 'Hapus',
      danger: true,
      onConfirm: async () => {
        const db = await getDB();
        await db.delete('transactions', tx.id);
        await onRefresh();
        onToast('Transaksi dihapus.', 'success');
      },
    });
  };

  return (
    <div className="space-y-4">
      {/* Header & Month Filter */}
      <div className="flex items-center justify-between gap-2">
        <select
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
          className="flex-1 sm:flex-none rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm font-bold shadow-sm min-w-0"
        >
          {monthOptions.map((m) => (
            <option key={m} value={m}>
              {m === 'all' ? 'Semua Bulan' : formatMonthLabelID(m)}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              exportTransactionsCsv(filteredTx, selectedMonth);
              onToast('Rekap CSV siap disimpan!', 'success');
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs font-bold shadow-sm"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => openAddForm('expense')}
            className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 text-white px-3 py-2 text-xs font-bold shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" /> Catat Kas
          </button>
        </div>
      </div>

      {/* Responsive 2-column layout on Tablet/Desktop */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
        <div className="md:col-span-5 space-y-4">
          {/* Summary Grid */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
              <p className="text-[11px] font-semibold text-slate-500">Kas Masuk</p>
              <p className="mt-1 text-base font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatCurrency(summary.income)}
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
              <p className="text-[11px] font-semibold text-slate-500">Pengeluaran</p>
              <p className="mt-1 text-base font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                {formatCurrency(summary.expense)}
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
              <p className="text-[11px] font-semibold text-slate-500">Arus Kas Bersih</p>
              <p className="mt-1 text-base font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                {formatCurrency(summary.net)}
              </p>
            </div>
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-3.5">
              <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">Piutang Belum Lunas</p>
              <p className="mt-1 text-base font-extrabold text-amber-700 dark:text-amber-300 tabular-nums">
                {formatCurrency(summary.receivables)}
              </p>
            </div>
          </div>

          {/* 7-Day Cashflow Bar Chart */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Wallet className="w-4 h-4 text-indigo-500" /> Arus Kas 7 Hari
              </h3>
              <div className="flex items-center gap-3 text-[11px] font-semibold">
                <span className="flex items-center gap-1 text-emerald-600">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" /> Masuk
                </span>
                <span className="flex items-center gap-1 text-rose-600">
                  <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" /> Keluar
                </span>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-2 items-end h-32 pt-2">
              {chartDays.map((d) => {
                const incH = Math.round((d.income / maxChartVal) * 100);
                const expH = Math.round((d.expense / maxChartVal) * 100);
                return (
                  <div key={d.date} className="flex flex-col items-center h-full justify-end gap-1">
                    <div className="w-full flex items-end justify-center gap-1 flex-1">
                      <div
                        title={`Masuk: ${formatCurrency(d.income)}`}
                        style={{ height: `${Math.max(4, incH)}%` }}
                        className="w-2.5 sm:w-3 rounded-t bg-emerald-500 transition-all"
                      />
                      <div
                        title={`Keluar: ${formatCurrency(d.expense)}`}
                        style={{ height: `${Math.max(4, expH)}%` }}
                        className="w-2.5 sm:w-3 rounded-t bg-rose-500 transition-all"
                      />
                    </div>
                    <span className="text-[10px] font-medium text-slate-500">{d.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Transaction List */}
        <div className="md:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Riwayat Transaksi ({filteredTx.length})
          </h3>

          {filteredTx.length === 0 ? (
            <p className="text-center py-8 text-sm text-slate-500">Belum ada transaksi di periode ini.</p>
          ) : (
            <div className="space-y-2.5">
              {filteredTx.map((t) => {
                const isInc = t.type === 'income';
                return (
                  <div
                    key={t.id}
                    className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800"
                  >
                    {isInc ? (
                      <ArrowUpCircle className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                    ) : (
                      <ArrowDownCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug break-words">
                          {t.note}
                        </p>
                        <span
                          className={`text-xs sm:text-sm font-extrabold tabular-nums shrink-0 ${
                            isInc ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {isInc ? '+' : '-'} {formatCurrency(t.amount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDateID(t.date)} • {t.category} • {PAYMENT_METHOD_LABELS[t.method]}
                        </p>
                        {!t.orderId && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditForm(t)}
                              className="p-1.5 rounded-lg bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                              aria-label="Edit transaksi"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTx(t)}
                              className="p-1.5 rounded-lg bg-rose-100 dark:bg-rose-900/50 text-rose-600 dark:text-rose-300"
                              aria-label="Hapus transaksi"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Add/Edit Transaction Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4">
          <form
            onSubmit={handleSaveTx}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                {editingTx ? 'Edit Transaksi' : 'Catat Transaksi Kas'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTxType('expense')}
                className={`py-2 rounded-xl text-xs font-bold border ${
                  txType === 'expense'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                }`}
              >
                Pengeluaran
              </button>
              <button
                type="button"
                onClick={() => setTxType('income')}
                className={`py-2 rounded-xl text-xs font-bold border ${
                  txType === 'income'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                }`}
              >
                Pemasukan Lain
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold mb-1">Tanggal</label>
                <input
                  type="date"
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Metode</label>
                <select
                  value={txMethod}
                  onChange={(e) => setTxMethod(e.target.value as PaymentMethod)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
                >
                  <option value="cash">Tunai</option>
                  <option value="qris">QRIS</option>
                  <option value="transfer">Transfer</option>
                </select>
              </div>
            </div>

            {txType === 'expense' && (
              <div>
                <label className="block text-xs font-semibold mb-1">Kategori</label>
                <select
                  value={txCategory}
                  onChange={(e) => setTxCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">Keterangan</label>
              <input
                type="text"
                value={txNote}
                onChange={(e) => setTxNote(e.target.value)}
                placeholder="Contoh: Beli deterjen cair 5L"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Jumlah (Rp)</label>
              <input
                type="number"
                min="0"
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm font-bold"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm"
            >
              Simpan Transaksi
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
