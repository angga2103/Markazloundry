import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  CreditCard,
  Edit3,
  Image as ImageIcon,
  MessageCircle,
  Printer,
  QrCode,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AppSettings, Order, PaymentMethod, WorkStatus } from '../types';
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_META, WORK_STATUS_META } from '../types';
import type { ConfirmState } from './ConfirmModal';
import {
  deleteOrderWithSync,
  recordOrderPayment,
  updateOrderWorkStatus,
} from '../services/orderService';
import {
  openWhatsAppOrderReceipt,
  openWhatsAppReadyNotification,
  printReceiptBluetooth,
} from '../services/receiptService';
import { DocumentPreviewModal, type DocumentPreviewMode } from './DocumentPreviewModal';
import { formatDateID, formatDateTimeID } from '../utils/date';
import { formatCurrency } from '../utils/format';

export type OrderFilter = 'all' | 'active' | 'unpaid' | WorkStatus;

export function OrdersView({
  orders,
  settings,
  initialFilter,
  selectedOrder,
  onSelectOrder,
  onEditOrder,
  onRefresh,
  onOpenScanner,
  onToast,
  onConfirm,
}: {
  orders: Order[];
  settings: AppSettings;
  initialFilter: OrderFilter;
  selectedOrder: Order | null;
  onSelectOrder: (o: Order | null) => void;
  onEditOrder: (o: Order) => void;
  onRefresh: () => Promise<void>;
  onOpenScanner: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onConfirm: (cfg: ConfirmState) => void;
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<OrderFilter>(initialFilter || 'active');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Payment settle modal
  const [payTarget, setPayTarget] = useState<Order | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [docPreviewMode, setDocPreviewMode] = useState<DocumentPreviewMode | null>(null);

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  useEffect(() => {
    if (!selectedOrder) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(selectedOrder.pickupCode, { width: 160, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [selectedOrder]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter === 'active' && o.workStatus === 'picked_up') return false;
      else if (filter === 'unpaid' && o.paymentStatus === 'paid') return false;
      else if (
        filter !== 'all' &&
        filter !== 'active' &&
        filter !== 'unpaid' &&
        o.workStatus !== filter
      ) {
        return false;
      }

      if (!q) return true;
      return (
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        o.pickupCode.toLowerCase().includes(q) ||
        o.invoiceNo.toLowerCase().includes(q)
      );
    });
  }, [orders, filter, search]);

  const handleStatusChange = async (order: Order, nextStatus: WorkStatus) => {
    const updated = await updateOrderWorkStatus(order.id, nextStatus);
    await onRefresh();
    if (updated && selectedOrder?.id === updated.id) {
      onSelectOrder(updated);
    }
    onToast(`Status diubah ke "${WORK_STATUS_META[nextStatus].label}"`, 'success');

    if (nextStatus === 'ready' && order.workStatus !== 'ready' && order.customerPhone) {
      onConfirm({
        title: 'Kirim Tiket Siap Diambil?',
        message: `Kirim notifikasi WhatsApp beserta kode pengambilan (${order.pickupCode}) ke ${order.customerName}?`,
        confirmText: 'Kirim WA',
        onConfirm: () => {
          openWhatsAppReadyNotification(updated || order, settings);
        },
      });
    }
  };

  const handleOpenPayModal = (order: Order) => {
    const remaining = Math.max(0, order.total - order.paidAmount);
    setPayTarget(order);
    setPayAmount(String(remaining));
    setPayMethod(order.paymentMethod || 'cash');
  };

  const handleConfirmPayment = async () => {
    if (!payTarget) return;
    const amt = parseFloat(payAmount) || 0;
    if (amt <= 0) {
      onToast('Masukkan nominal pembayaran > 0', 'error');
      return;
    }
    const updated = await recordOrderPayment(payTarget.id, amt, payMethod);
    await onRefresh();
    if (updated && selectedOrder?.id === updated.id) {
      onSelectOrder(updated);
    }
    setPayTarget(null);
    onToast('Pembayaran berhasil dicatat & disinkronkan ke Keuangan!', 'success');
  };

  const handleDeleteOrder = (order: Order) => {
    onConfirm({
      title: 'Hapus Order?',
      message: `Hapus order ${order.invoiceNo} (${order.customerName})? Transaksi pendapatan terkait juga akan dihapus agar laporan keuangan tetap sinkron.`,
      confirmText: 'Ya, Hapus',
      danger: true,
      onConfirm: async () => {
        await deleteOrderWithSync(order.id);
        await onRefresh();
        if (selectedOrder?.id === order.id) onSelectOrder(null);
        onToast('Order dan transaksi terkait telah dihapus.', 'success');
      },
    });
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onToast(`Kode ${code} disalin!`, 'success');
    } catch {
      onToast('Gagal menyalin kode.', 'error');
    }
  };

  const filterTabs: Array<{ id: OrderFilter; label: string }> = [
    { id: 'active', label: 'Aktif' },
    { id: 'queued', label: 'Antrean' },
    { id: 'washing', label: 'Cuci' },
    { id: 'ironing', label: 'Setrika' },
    { id: 'ready', label: 'Siap Ambil' },
    { id: 'unpaid', label: 'Belum Lunas' },
    { id: 'picked_up', label: 'Selesai' },
    { id: 'all', label: 'Semua' },
  ];

  return (
    <div className="space-y-4">
      {/* Search Bar & Scan QR Pengambilan */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, no HP, no nota, atau kode ambil..."
            className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-9 py-3 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onOpenScanner}
          className="shrink-0 inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white font-bold text-xs sm:text-sm px-4 py-3 shadow-sm transition"
        >
          <QrCode className="w-4 h-4" />
          <span>Scan QR Pengambilan</span>
        </button>
      </div>

      {/* Filter Pills */}
      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {filterTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold transition ${
              filter === tab.id
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Order Cards */}
      {filteredOrders.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Tidak ada order yang cocok dengan filter ini.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredOrders.map((order) => {
            const workMeta = WORK_STATUS_META[order.workStatus];
            const payMeta = PAYMENT_STATUS_META[order.paymentStatus];
            const remaining = Math.max(0, order.total - order.paidAmount);

            return (
              <div
                key={order.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between gap-3"
              >
                <div
                  onClick={() => onSelectOrder(order)}
                  className="cursor-pointer space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                        {order.customerName}
                      </h3>
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 shrink-0">
                        {order.pickupCode}
                      </span>
                      {order.isExpress && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300 shrink-0">
                          <Sparkles className="w-2.5 h-2.5" /> EXPRESS
                        </span>
                      )}
                    </div>
                    <p className="font-extrabold text-sm text-slate-900 dark:text-white tabular-nums shrink-0">
                      {formatCurrency(order.total)}
                    </p>
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {order.invoiceNo} • Masuk {formatDateTimeID(order.createdAt)} • Est. {formatDateID(order.dueAt)}
                  </p>

                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-1">
                    {order.items.map((i) => `${i.name} (${i.qty} ${i.unit})`).join(', ')}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${payMeta.badgeClass}`}>
                      {payMeta.label}
                    </span>
                    <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${workMeta.badgeClass}`}>
                      {workMeta.label}
                    </span>
                  </div>
                </div>

                {/* Quick Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-1.5">
                    {order.paymentStatus !== 'paid' && (
                      <button
                        type="button"
                        onClick={() => handleOpenPayModal(order)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-bold"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        Lunasi ({formatCurrency(remaining)})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectOrder(order)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
                    >
                      Detail &amp; Cetak
                    </button>
                  </div>

                  {workMeta.next && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange(order, workMeta.next!)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                    >
                      {workMeta.nextLabel} <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  {selectedOrder.invoiceNo}
                </p>
                <h3 className="font-bold text-lg text-slate-900 dark:text-white">
                  {selectedOrder.customerName}
                </h3>
                <p className="text-xs text-slate-500">{selectedOrder.customerPhone || 'Tanpa No. WA'}</p>
              </div>
              <button
                type="button"
                onClick={() => onSelectOrder(null)}
                className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* QR & Pickup Code */}
            <div className="flex items-center justify-between gap-4 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 p-3.5 border border-indigo-200 dark:border-indigo-900">
              <div>
                <p className="text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-300">
                  Kode Pengambilan
                </p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="font-mono text-2xl font-extrabold tracking-widest text-indigo-900 dark:text-white">
                    {selectedOrder.pickupCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyCode(selectedOrder.pickupCode)}
                    className="p-1.5 rounded-lg bg-white dark:bg-slate-800 text-indigo-600 shadow-sm"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Masuk: {formatDateTimeID(selectedOrder.createdAt)}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Target Selesai: {formatDateID(selectedOrder.dueAt)}
                </p>
              </div>
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt={`QR ${selectedOrder.pickupCode}`}
                  className="w-20 h-20 rounded-xl bg-white p-1 border border-indigo-200 shrink-0"
                />
              )}
            </div>

            {/* Stage Selector */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Tahap Pengerjaan
                </label>
                <select
                  value={selectedOrder.workStatus}
                  onChange={(e) => handleStatusChange(selectedOrder, e.target.value as WorkStatus)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold"
                >
                  {(Object.keys(WORK_STATUS_META) as WorkStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {WORK_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                  Pembayaran ({PAYMENT_METHOD_LABELS[selectedOrder.paymentMethod]})
                </label>
                {selectedOrder.paymentStatus === 'paid' ? (
                  <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                    <CheckCircle2 className="w-4 h-4" /> Lunas ({formatCurrency(selectedOrder.total)})
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleOpenPayModal(selectedOrder)}
                    className="w-full py-2 px-3 rounded-xl bg-rose-600 text-white text-xs font-bold"
                  >
                    Bayar / Lunasi ({formatCurrency(selectedOrder.total - selectedOrder.paidAmount)})
                  </button>
                )}
              </div>
            </div>

            {/* Items Breakdown */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2 text-xs">
              {selectedOrder.items.map((item, i) => (
                <div key={i} className="flex justify-between">
                  <span className="text-slate-700 dark:text-slate-300">
                    {item.name} ({item.qty} {item.unit} × {formatCurrency(item.price)})
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {formatCurrency(item.qty * item.price)}
                  </span>
                </div>
              ))}
              {selectedOrder.discount > 0 && (
                <div className="flex justify-between text-rose-600">
                  <span>Diskon</span>
                  <span>- {formatCurrency(selectedOrder.discount)}</span>
                </div>
              )}
              {selectedOrder.isExpress && selectedOrder.expressFee > 0 && (
                <div className="flex justify-between text-indigo-600">
                  <span>Biaya Express</span>
                  <span>+ {formatCurrency(selectedOrder.expressFee)}</span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 text-sm font-extrabold">
                <span>Total</span>
                <span>{formatCurrency(selectedOrder.total)}</span>
              </div>
              {selectedOrder.paidAmount > 0 && selectedOrder.paidAmount < selectedOrder.total && (
                <div className="flex justify-between text-emerald-600 font-semibold">
                  <span>Sudah Dibayar (DP)</span>
                  <span>{formatCurrency(selectedOrder.paidAmount)}</span>
                </div>
              )}
              {selectedOrder.notes && (
                <p className="pt-1 text-slate-500 italic">Catatan: {selectedOrder.notes}</p>
              )}
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!openWhatsAppOrderReceipt(selectedOrder, settings)) {
                    onToast('Nomor WA pelanggan belum diisi.', 'info');
                  }
                }}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold"
              >
                <MessageCircle className="w-4 h-4" /> Nota WA
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!openWhatsAppReadyNotification(selectedOrder, settings)) {
                    onToast('Nomor WA pelanggan belum diisi.', 'info');
                  }
                }}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-teal-600 text-white text-xs font-bold"
              >
                <MessageCircle className="w-4 h-4" /> Tiket Siap WA
              </button>
              <button
                type="button"
                onClick={() => setDocPreviewMode('png')}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-indigo-600 text-white text-xs font-bold"
              >
                <ImageIcon className="w-4 h-4" /> Preview & Share PNG
              </button>
              <button
                type="button"
                onClick={() => setDocPreviewMode('pdf')}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white text-xs font-bold"
              >
                <Printer className="w-4 h-4" /> Invoice PDF (A4/A5)
              </button>
              {settings.savedPrinterAddress && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await printReceiptBluetooth(
                      selectedOrder,
                      settings,
                      settings.savedPrinterAddress!
                    );
                    onToast(res.message, res.ok ? 'success' : 'error');
                  }}
                  className="col-span-2 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-800 text-white text-xs font-bold"
                >
                  <Printer className="w-4 h-4" /> Cetak Thermal Bluetooth ({settings.savedPrinterName || 'Printer'})
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const target = selectedOrder;
                  onSelectOrder(null);
                  onEditOrder(target);
                }}
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-bold"
              >
                <Edit3 className="w-4 h-4" /> Edit Order
              </button>
              <button
                type="button"
                onClick={() => handleDeleteOrder(selectedOrder)}
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-bold"
              >
                <Trash2 className="w-4 h-4" /> Hapus Order
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settle / DP Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">Catat Pembayaran</h3>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              {payTarget.customerName} • Sisa tagihan:{' '}
              <strong className="text-rose-600">
                {formatCurrency(Math.max(0, payTarget.total - payTarget.paidAmount))}
              </strong>
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">Nominal Dibayar (Rp)</label>
              <input
                type="number"
                min="0"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm font-bold"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['cash', 'qris', 'transfer'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPayMethod(m)}
                  className={`py-2 rounded-xl text-xs font-bold border ${
                    payMethod === m
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {PAYMENT_METHOD_LABELS[m]}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleConfirmPayment}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm"
            >
              Simpan Pembayaran
            </button>
          </div>
        </div>
      )}
      {selectedOrder && docPreviewMode && (
        <DocumentPreviewModal
          order={selectedOrder}
          settings={settings}
          initialMode={docPreviewMode}
          onClose={() => setDocPreviewMode(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
}
