import { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Image as ImageIcon,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  Receipt,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  Customer,
  LaundryService,
  Order,
  OrderItem,
  PaymentMethod,
  ServiceUnit,
} from '../types';
import { PAYMENT_METHOD_LABELS } from '../types';
import { computeOrderTotals, saveOrderWithSync } from '../services/orderService';
import {
  buildWhatsAppOrderMessage,
  openWhatsAppOrderReceipt,
  printReceiptBluetooth,
} from '../services/receiptService';
import { DocumentPreviewModal, type DocumentPreviewMode } from './DocumentPreviewModal';
import { addHoursLocal, toLocalDateString, toLocalDateTimeString } from '../utils/date';
import { formatCurrency, formatRupiah } from '../utils/format';

export function PosView({
  customers,
  services,
  settings,
  editingOrder,
  onCancelEdit,
  onOrderSaved,
  onToast,
}: {
  customers: Customer[];
  services: LaundryService[];
  settings: AppSettings;
  editingOrder: Order | null;
  onCancelEdit: () => void;
  onOrderSaved: (saved: Order, isEdit: boolean) => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const [customerId, setCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [items, setItems] = useState<OrderItem[]>([]);
  const [discountType, setDiscountType] = useState<'rp' | 'pct'>('rp');
  const [discountInput, setDiscountInput] = useState('');
  const [isExpress, setIsExpress] = useState(false);
  const [notes, setNotes] = useState('');
  const [createdAt, setCreatedAt] = useState(() => toLocalDateTimeString(new Date()));
  const [dueAt, setDueAt] = useState(() =>
    toLocalDateString(addHoursLocal(new Date(), settings.defaultDurationHours))
  );

  // Checkout Modal State
  const [showCheckout, setShowCheckout] = useState(false);
  const [payMode, setPayMode] = useState<'paid' | 'partial' | 'unpaid'>('unpaid');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [dpAmount, setDpAmount] = useState('');
  const [cashReceived, setCashReceived] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Post-save success modal
  const [savedOrder, setSavedOrder] = useState<Order | null>(null);
  const [docPreviewMode, setDocPreviewMode] = useState<DocumentPreviewMode | null>(null);

  // Populate when editingOrder changes
  useEffect(() => {
    if (editingOrder) {
      setCustomerId(editingOrder.customerId);
      setCustomerName(editingOrder.customerName);
      setCustomerPhone(editingOrder.customerPhone);
      setItems(editingOrder.items.map((i) => ({ ...i })));
      setDiscountType('rp');
      setDiscountInput(editingOrder.discount > 0 ? String(editingOrder.discount) : '');
      setIsExpress(editingOrder.isExpress);
      setNotes(editingOrder.notes || '');
      setCreatedAt(toLocalDateTimeString(editingOrder.createdAt));
      setDueAt(toLocalDateString(editingOrder.dueAt));
      setPayMode(editingOrder.paymentStatus);
      setPayMethod(editingOrder.paymentMethod);
      setDpAmount(editingOrder.paidAmount > 0 ? String(editingOrder.paidAmount) : '');
    } else {
      resetForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingOrder]);

  function resetForm() {
    const now = new Date();
    setCustomerId('');
    setCustomerName('');
    setCustomerPhone('');
    setItems([]);
    setDiscountType('rp');
    setDiscountInput('');
    setIsExpress(false);
    setNotes('');
    setCreatedAt(toLocalDateTimeString(now));
    setDueAt(toLocalDateString(addHoursLocal(now, settings.defaultDurationHours)));
    setPayMode('unpaid');
    setPayMethod('cash');
    setDpAmount('');
    setCashReceived('');
  }

  const activeServices = useMemo(() => services.filter((s) => s.isActive), [services]);

  const customerSuggestions = useMemo(() => {
    const q = customerName.trim().toLowerCase();
    if (!q || customerId) return [];
    return customers
      .filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q))
      .slice(0, 5);
  }, [customerName, customerId, customers]);

  const subtotal = useMemo(() => items.reduce((sum, i) => sum + i.qty * i.price, 0), [items]);
  const discountAmount = useMemo(() => {
    const val = parseFloat(discountInput) || 0;
    if (val <= 0) return 0;
    return discountType === 'pct' ? Math.round((subtotal * Math.min(100, val)) / 100) : val;
  }, [discountInput, discountType, subtotal]);

  const paidAmountForPreview = useMemo(() => {
    const expressVal = isExpress ? settings.expressFee : 0;
    const grand = Math.max(0, subtotal - discountAmount + expressVal);
    if (payMode === 'paid') return grand;
    if (payMode === 'partial') return Math.min(grand, parseFloat(dpAmount) || 0);
    return 0;
  }, [payMode, dpAmount, subtotal, discountAmount, isExpress, settings.expressFee]);

  const totals = useMemo(
    () => computeOrderTotals(items, discountAmount, isExpress, settings.expressFee, paidAmountForPreview),
    [items, discountAmount, isExpress, settings.expressFee, paidAmountForPreview]
  );

  const changeAmount = useMemo(() => {
    if (payMethod !== 'cash' || payMode === 'unpaid') return 0;
    const received = parseFloat(cashReceived) || 0;
    if (received <= 0) return 0;
    return Math.max(0, received - totals.paidAmount);
  }, [cashReceived, payMethod, payMode, totals.paidAmount]);

  const handleToggleExpress = (checked: boolean) => {
    setIsExpress(checked);
    if (!editingOrder) {
      const hours = checked ? settings.expressDurationHours : settings.defaultDurationHours;
      setDueAt(toLocalDateString(addHoursLocal(createdAt, hours)));
    }
  };

  const handleAddService = (svc: LaundryService) => {
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.serviceId === svc.id || i.name === svc.name);
      if (idx > -1) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: Number((next[idx].qty + 1).toFixed(2)) };
        return next;
      }
      return [
        ...prev,
        {
          serviceId: svc.id,
          name: svc.name,
          qty: 1,
          unit: svc.unit,
          price: svc.price,
        },
      ];
    });
  };

  const handleAddCustomItem = () => {
    setItems((prev) => [
      ...prev,
      {
        name: 'Layanan Kustom',
        qty: 1,
        unit: 'Pcs',
        price: 10000,
      },
    ]);
  };

  const updateItem = (idx: number, patch: Partial<OrderItem>) => {
    setItems((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  };

  const stepQty = (idx: number, delta: number) => {
    setItems((prev) => {
      const next = [...prev];
      const current = next[idx].qty;
      const step = next[idx].unit === 'Kg' ? 0.5 : 1;
      const updated = Number(Math.max(0, current + delta * step).toFixed(2));
      if (updated <= 0) {
        next.splice(idx, 1);
      } else {
        next[idx] = { ...next[idx], qty: updated };
      }
      return next;
    });
  };

  const handleOpenCheckout = () => {
    if (!customerName.trim()) {
      onToast('Nama pelanggan wajib diisi!', 'error');
      return;
    }
    const validItems = items.filter((i) => i.name.trim() && i.qty > 0);
    if (validItems.length === 0) {
      onToast('Pilih minimal 1 layanan dengan jumlah > 0!', 'error');
      return;
    }
    setShowCheckout(true);
  };

  const handleConfirmSave = async () => {
    if (isSaving) return;
    const validItems = items.filter((i) => i.name.trim() && i.qty > 0);
    if (!customerName.trim() || validItems.length === 0) return;

    if (payMode === 'partial' && (parseFloat(dpAmount) || 0) <= 0) {
      onToast('Masukkan nominal DP lebih dari 0.', 'error');
      return;
    }

    setIsSaving(true);
    try {
      const { order } = await saveOrderWithSync(
        {
          id: editingOrder?.id,
          customerId: customerId || undefined,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          items: validItems,
          discount: discountAmount,
          isExpress,
          paidAmount: totals.paidAmount,
          paymentMethod: payMethod,
          notes,
          createdAt,
          dueAt,
          workStatus: editingOrder?.workStatus,
        },
        settings
      );

      await onOrderSaved(order, Boolean(editingOrder));
      setShowCheckout(false);
      setSavedOrder(order);
      if (editingOrder) {
        onCancelEdit();
      } else {
        resetForm();
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Gagal menyimpan order.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className={items.length > 0 ? 'pb-24 md:pb-6' : 'pb-6'}>
      {editingOrder && (
        <div className="mb-4 flex items-center justify-between rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 px-4 py-3">
          <div>
            <p className="text-xs font-bold uppercase text-amber-700 dark:text-amber-300">Mode Edit Order</p>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {editingOrder.invoiceNo} • {editingOrder.customerName}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onCancelEdit();
              resetForm();
            }}
            className="text-xs font-bold px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 shrink-0"
          >
            Batal Edit
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
        {/* LEFT: Customer + Service Catalog */}
        <div className="md:col-span-7 space-y-4">
          {/* 1. Customer Card */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">1. Data Pelanggan</h2>
              {customerId && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomerId('');
                    setCustomerName('');
                    setCustomerPhone('');
                  }}
                  className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  <UserCheck className="w-3.5 h-3.5" /> Ganti
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="relative">
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Nama Pelanggan *
                </label>
                <input
                  type="text"
                  value={customerName}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    if (customerId) setCustomerId('');
                    setShowSuggestions(true);
                  }}
                  placeholder="Ketik nama pelanggan..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />

                {showSuggestions && customerSuggestions.length > 0 && (
                  <div className="absolute left-0 right-0 mt-1 z-30 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden">
                    {customerSuggestions.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setCustomerId(c.id);
                          setCustomerName(c.name);
                          setCustomerPhone(c.phone);
                          setShowSuggestions(false);
                        }}
                        className="w-full text-left px-3.5 py-2.5 text-sm hover:bg-indigo-50 dark:hover:bg-slate-700 flex items-center justify-between border-b last:border-b-0 border-slate-100 dark:border-slate-700"
                      >
                        <span className="font-semibold text-slate-900 dark:text-white">{c.name}</span>
                        <span className="text-xs text-slate-500 dark:text-slate-300">{c.phone || 'Tanpa WA'}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  No. WhatsApp
                </label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Contoh: 08123456789"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Tanggal Masuk
                </label>
                <input
                  type="datetime-local"
                  value={createdAt}
                  onChange={(e) => setCreatedAt(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Estimasi Selesai
                </label>
                <input
                  type="date"
                  value={dueAt}
                  onChange={(e) => setDueAt(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* 2. Tap-to-Add Services Grid */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                2. Pilih Layanan
              </h2>
              <button
                type="button"
                onClick={handleAddCustomItem}
                className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-xs font-bold text-indigo-600 dark:text-indigo-400"
              >
                <Plus className="w-3.5 h-3.5" /> Item Kustom
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {activeServices.map((svc) => {
                const inCart = items.find((i) => i.serviceId === svc.id || i.name === svc.name);
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => handleAddService(svc)}
                    className={`relative text-left p-3 rounded-xl border transition active:scale-[0.98] flex flex-col justify-between min-h-[78px] ${
                      inCart
                        ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 dark:border-indigo-500'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:border-indigo-300'
                    }`}
                  >
                    {inCart && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                        {inCart.qty} {inCart.unit}
                      </span>
                    )}
                    <p className="font-semibold text-xs text-slate-900 dark:text-white pr-8 line-clamp-2 leading-snug">
                      {svc.name}
                    </p>
                    <p className="mt-2 text-xs font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                      {formatCurrency(svc.price)} <span className="font-normal text-slate-500">/{svc.unit}</span>
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT: Cart & Inline Checkout Summary */}
        <div className="md:col-span-5 space-y-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                3. Keranjang ({items.length})
              </h2>
              {items.length > 0 && (
                <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
                  {formatCurrency(totals.total)}
                </span>
              )}
            </div>

            {items.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
                Ketuk kartu layanan untuk menambahkan ke keranjang.
              </div>
            ) : (
              <>
                <div className="space-y-2.5">
                  {items.map((item, idx) => (
                    <div
                      key={`${item.name}_${idx}`}
                      className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => updateItem(idx, { name: e.target.value })}
                          className="flex-1 min-w-0 bg-transparent font-semibold text-sm text-slate-900 dark:text-white focus:outline-none border-b border-transparent focus:border-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-900/40 rounded-lg shrink-0"
                          aria-label="Hapus layanan"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => stepQty(idx, -1)}
                            className="w-8 h-8 rounded-lg bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 flex items-center justify-center active:scale-95"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            value={item.qty || ''}
                            onChange={(e) => updateItem(idx, { qty: parseFloat(e.target.value) || 0 })}
                            className="w-14 text-center rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 py-1 text-sm font-bold"
                          />
                          <button
                            type="button"
                            onClick={() => stepQty(idx, 1)}
                            className="w-8 h-8 rounded-lg bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 flex items-center justify-center active:scale-95"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          <select
                            value={item.unit}
                            onChange={(e) => updateItem(idx, { unit: e.target.value as ServiceUnit })}
                            className="rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold"
                          >
                            <option value="Kg">Kg</option>
                            <option value="Pcs">Pcs</option>
                            <option value="m²">m²</option>
                            <option value="Paket">Paket</option>
                          </select>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="flex items-center text-xs text-slate-500">
                            <span>@</span>
                            <input
                              type="number"
                              min="0"
                              value={item.price || ''}
                              onChange={(e) => updateItem(idx, { price: parseInt(e.target.value, 10) || 0 })}
                              className="w-20 ml-1 text-right rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-semibold text-slate-900 dark:text-white"
                            />
                          </div>
                          <span className="font-bold text-sm text-indigo-600 dark:text-indigo-400 tabular-nums">
                            {formatCurrency(item.qty * item.price)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Discount, Express, Notes */}
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">Diskon</label>
                    <div className="flex items-center gap-1.5">
                      <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden text-xs font-bold">
                        <button
                          type="button"
                          onClick={() => setDiscountType('rp')}
                          className={`px-2.5 py-1.5 ${
                            discountType === 'rp'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          Rp
                        </button>
                        <button
                          type="button"
                          onClick={() => setDiscountType('pct')}
                          className={`px-2.5 py-1.5 ${
                            discountType === 'pct'
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          %
                        </button>
                      </div>
                      <input
                        type="number"
                        min="0"
                        value={discountInput}
                        onChange={(e) => setDiscountInput(e.target.value)}
                        placeholder="0"
                        className="w-24 text-right rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-sm font-semibold"
                      />
                    </div>
                  </div>

                  <label className="flex items-center justify-between p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={isExpress}
                        onChange={(e) => handleToggleExpress(e.target.checked)}
                        className="w-4 h-4 rounded text-indigo-600"
                      />
                      <div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5 text-indigo-500" /> Layanan Express
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Selesai cepat ({settings.expressDurationHours} jam)
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
                      + {formatCurrency(settings.expressFee)}
                    </span>
                  </label>

                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Catatan tambahan (pisah luntur, parfum, dll)"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs"
                  />
                </div>

                {/* Desktop / Tablet inline checkout CTA */}
                <button
                  type="button"
                  onClick={handleOpenCheckout}
                  className="hidden md:flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm py-3 shadow-md transition"
                >
                  <Receipt className="w-4 h-4" />
                  {editingOrder ? 'Simpan Perubahan' : `Bayar & Simpan (${formatCurrency(totals.total)})`}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Floating Summary Bar (Only visible when cart has items so it never obscures service catalog) */}
      {items.length > 0 && (
        <div className="md:hidden fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] left-0 right-0 z-30 px-3.5 pointer-events-none">
          <div className="max-w-lg mx-auto pointer-events-auto rounded-2xl bg-slate-900 dark:bg-indigo-950 text-white px-4 py-3 shadow-2xl border border-slate-800 dark:border-indigo-800 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] text-slate-300">
                Total ({items.length} item)
              </p>
              <p className="text-base font-extrabold tabular-nums">{formatCurrency(totals.total)}</p>
            </div>
            <button
              type="button"
              onClick={handleOpenCheckout}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 active:scale-95 text-white font-bold text-xs px-4 py-2.5 shadow-lg transition shrink-0"
            >
              <Receipt className="w-4 h-4" />
              {editingOrder ? 'Simpan Perubahan' : 'Bayar & Simpan'}
            </button>
          </div>
        </div>
      )}

      {/* Checkout & Payment Modal */}
      {showCheckout && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-lg text-slate-900 dark:text-white">Pembayaran & Konfirmasi</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {customerName} • Total {formatCurrency(totals.total)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCheckout(false)}
                className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Payment Status Choice */}
            <div>
              <p className="text-xs font-bold uppercase text-slate-500 mb-2">Status Pembayaran</p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['paid', 'Lunas'],
                    ['partial', 'DP / Sebagian'],
                    ['unpaid', 'Bayar Nanti'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPayMode(mode)}
                    className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition ${
                      payMode === mode
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {payMode === 'partial' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Nominal DP Dibayar (Rp)
                </label>
                <input
                  type="number"
                  min="0"
                  max={totals.total}
                  value={dpAmount}
                  onChange={(e) => setDpAmount(e.target.value)}
                  placeholder="Contoh: 20000"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm font-bold"
                />
              </div>
            )}

            {payMode !== 'unpaid' && (
              <>
                <div>
                  <p className="text-xs font-bold uppercase text-slate-500 mb-2">Metode Pembayaran</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(['cash', 'qris', 'transfer'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPayMethod(m)}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border ${
                          payMethod === m
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {PAYMENT_METHOD_LABELS[m]}
                      </button>
                    ))}
                  </div>
                </div>

                {payMethod === 'cash' && (
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3.5 space-y-2 border border-slate-200 dark:border-slate-700">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <span className="flex items-center gap-1">
                        <Calculator className="w-3.5 h-3.5" /> Uang Diterima (Kalkulator Kembalian)
                      </span>
                      <span>Dibayar: {formatCurrency(totals.paidAmount)}</span>
                    </div>
                    <input
                      type="number"
                      min="0"
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      placeholder={String(totals.paidAmount)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-bold"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {[totals.paidAmount, 20000, 50000, 100000].map((preset, i) => (
                        <button
                          key={`${preset}_${i}`}
                          type="button"
                          onClick={() => setCashReceived(String(preset))}
                          className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600"
                        >
                          {i === 0 ? 'Uang Pas' : formatRupiah(preset)}
                        </button>
                      ))}
                    </div>
                    {parseFloat(cashReceived) > 0 && (
                      <div className="flex items-center justify-between pt-1 text-sm font-bold">
                        <span className="text-slate-600 dark:text-slate-300">Kembalian</span>
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {formatCurrency(changeAmount)}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Mini Receipt Summary */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 text-xs space-y-1 border border-slate-200 dark:border-slate-700">
              <div className="flex justify-between">
                <span className="text-slate-500">Subtotal</span>
                <span className="font-semibold">{formatCurrency(totals.subtotal)}</span>
              </div>
              {totals.discount > 0 && (
                <div className="flex justify-between text-rose-600">
                  <span>Diskon</span>
                  <span>- {formatCurrency(totals.discount)}</span>
                </div>
              )}
              {totals.expressFee > 0 && (
                <div className="flex justify-between text-indigo-600">
                  <span>Biaya Express</span>
                  <span>+ {formatCurrency(totals.expressFee)}</span>
                </div>
              )}
              <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-slate-700 text-sm font-extrabold">
                <span>Total</span>
                <span>{formatCurrency(totals.total)}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={isSaving}
              onClick={handleConfirmSave}
              className="w-full py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-sm shadow-lg"
            >
              {isSaving ? 'Menyimpan...' : 'Konfirmasi & Simpan Order'}
            </button>
          </div>
        </div>
      )}

      {/* Post-Save Action Sheet */}
      {savedOrder && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="text-center">
              <div className="mx-auto w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mb-2">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h3 className="font-bold text-lg text-slate-900 dark:text-white">Order Tersimpan!</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {savedOrder.invoiceNo} • Kode Ambil:{' '}
                <span className="font-mono font-bold text-indigo-600">{savedOrder.pickupCode}</span>
              </p>
            </div>

            <pre className="nota-mono text-xs bg-slate-50 dark:bg-slate-800 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 max-h-48 overflow-y-auto whitespace-pre-wrap">
              {buildWhatsAppOrderMessage(savedOrder, settings)}
            </pre>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (!openWhatsAppOrderReceipt(savedOrder, settings)) {
                    onToast('Nomor WhatsApp pelanggan kosong.', 'info');
                  }
                }}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-emerald-600 text-white font-bold text-xs"
              >
                <MessageCircle className="w-4 h-4" /> Kirim WA
              </button>
              <button
                type="button"
                onClick={() => setDocPreviewMode('png')}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-indigo-600 text-white font-bold text-xs"
              >
                <ImageIcon className="w-4 h-4" /> Preview & Share PNG
              </button>
              <button
                type="button"
                onClick={() => setDocPreviewMode('pdf')}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white font-bold text-xs"
              >
                <Printer className="w-4 h-4" /> Invoice PDF (A4/A5)
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!settings.savedPrinterAddress) {
                    onToast('Pilih printer Bluetooth di tab Lainnya > Pengaturan dulu.', 'info');
                    return;
                  }
                  const res = await printReceiptBluetooth(
                    savedOrder,
                    settings,
                    settings.savedPrinterAddress
                  );
                  onToast(res.message, res.ok ? 'success' : 'error');
                }}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white font-bold text-xs"
              >
                <Printer className="w-4 h-4" /> Cetak Thermal
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSavedOrder(null)}
              className="w-full py-3 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white font-bold text-sm"
            >
              Selesai
            </button>
          </div>
        </div>
      )}

      {savedOrder && docPreviewMode && (
        <DocumentPreviewModal
          order={savedOrder}
          settings={settings}
          initialMode={docPreviewMode}
          onClose={() => setDocPreviewMode(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
}
