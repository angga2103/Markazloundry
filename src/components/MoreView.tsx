import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bluetooth,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  Heart,
  Image as ImageIcon,
  Lock,
  Moon,
  Plus,
  Printer,
  Search,
  Store,
  Sun,
  Tag,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type {
  ActivityLogEntry,
  AppSettings,
  Customer,
  LaundryService,
  Order,
  ServiceUnit,
} from '../types';
import { DeveloperInfoView } from './DeveloperInfoView';
import type { ConfirmState } from './ConfirmModal';
import { getDB } from '../db/database';
import { exportFullBackup, restoreFromJsonString } from '../services/backupService';
import { cleanupPickedUpOrders } from '../services/orderService';
import { printReceiptBluetooth } from '../services/receiptService';
import { androidBridge, type BluetoothPrinterDevice } from '../utils/androidBridge';
import { formatDateTimeID, toLocalDateTimeString } from '../utils/date';
import { formatCurrency, generateId } from '../utils/format';
import { optimizeLogoFile, type OptimizedLogoResult } from '../utils/imageOptimizer';

type MoreSubTab = 'customers' | 'services' | 'outlet' | 'printer' | 'data' | 'developer';

export function MoreView({
  customers,
  orders,
  services,
  settings,
  onRefresh,
  onOpenOrder,
  onToast,
  onConfirm,
}: {
  customers: Customer[];
  orders: Order[];
  services: LaundryService[];
  settings: AppSettings;
  onRefresh: () => Promise<void>;
  onOpenOrder: (o: Order) => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onConfirm: (cfg: ConfirmState) => void;
}) {
  const [subTab, setSubTab] = useState<MoreSubTab>('customers');

  // Customers state
  const [custSearch, setCustSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);

  // Services state
  const [svcDrafts, setSvcDrafts] = useState<LaundryService[]>(services);
  const [svcDirty, setSvcDirty] = useState(false);

  // Settings state
  const [outletName, setOutletName] = useState(settings.outletName);
  const [outletAddress, setOutletAddress] = useState(settings.outletAddress);
  const [outletPhone, setOutletPhone] = useState(settings.outletPhone);
  const [cashierName, setCashierName] = useState(settings.cashierName || 'Kasir Utama');
  const [logoPreview, setLogoPreview] = useState<OptimizedLogoResult | null>(null);
  const [footerNote, setFooterNote] = useState(settings.footerNote);
  const [expressFee, setExpressFee] = useState(String(settings.expressFee));
  const [expressHours, setExpressHours] = useState(String(settings.expressDurationHours));
  const [defaultHours, setDefaultHours] = useState(String(settings.defaultDurationHours));
  const [printerWidth, setPrinterWidth] = useState<58 | 80>(settings.printerWidth);
  const [pinEnabled, setPinEnabled] = useState(settings.pinEnabled);
  const [pinCode, setPinCode] = useState(settings.pinCode || '1234');
  const [btDevices, setBtDevices] = useState<BluetoothPrinterDevice[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>([]);

  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (subTab === 'data') {
      getDB()
        .then((db) => db.getAll('activity_logs'))
        .then((logs) => {
          setActivityLogs(logs.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 20));
        })
        .catch(() => {});
    }
  }, [subTab, orders]);

  const customerStats = useMemo(() => {
    const map = new Map<string, { count: number; totalSpent: number; orders: Order[] }>();
    for (const o of orders) {
      const entry = map.get(o.customerId) || { count: 0, totalSpent: 0, orders: [] };
      entry.count += 1;
      entry.totalSpent += o.total;
      entry.orders.push(o);
      map.set(o.customerId, entry);
    }
    return map;
  }, [orders]);

  const filteredCustomers = useMemo(() => {
    const q = custSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)
    );
  }, [customers, custSearch]);

  const handleSaveServices = async () => {
    const valid = svcDrafts.filter((s) => s.name.trim() && s.price > 0);
    if (valid.length === 0) {
      onToast('Minimal harus ada 1 layanan aktif dengan harga > 0.', 'error');
      return;
    }
    const db = await getDB();
    const tx = db.transaction('services', 'readwrite');
    await tx.store.clear();
    for (const s of valid) {
      await tx.store.put({ ...s, name: s.name.trim() });
    }
    await tx.done;
    setSvcDirty(false);
    await onRefresh();
    onToast('Daftar layanan berhasil disimpan!', 'success');
  };

  const handleSaveSettings = async (overrideTheme?: 'light' | 'dark', overrideWidth?: 58 | 80) => {
    if (pinEnabled && !/^\d{4}$/.test(pinCode)) {
      onToast('PIN harus tepat 4 digit angka.', 'error');
      return;
    }
    const db = await getDB();
    const updated: AppSettings = {
      ...settings,
      outletName: outletName.trim() || 'Markaz Laundry',
      outletAddress: outletAddress.trim(),
      outletPhone: outletPhone.trim(),
      cashierName: cashierName.trim() || 'Kasir Utama',
      footerNote: footerNote.trim(),
      expressFee: Math.max(0, parseInt(expressFee, 10) || 0),
      expressDurationHours: Math.max(1, parseInt(expressHours, 10) || 6),
      defaultDurationHours: Math.max(1, parseInt(defaultHours, 10) || 48),
      printerWidth: overrideWidth || printerWidth,
      pinEnabled,
      pinCode,
      theme: overrideTheme || settings.theme,
    };
    await db.put('settings', updated);
    await onRefresh();
    onToast('Pengaturan berhasil disimpan!', 'success');
  };

  const handleSelectLogoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const optimized = await optimizeLogoFile(file);
      setLogoPreview(optimized);
      onToast('Preview logo siap — klik "Simpan Logo" untuk menyimpan permanen.', 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gagal memproses file logo.', 'error');
    }
  };

  const handleSaveLogo = async () => {
    if (!logoPreview) return;
    const db = await getDB();
    await db.put('settings', {
      ...settings,
      logoDataUrl: logoPreview.dataUrl,
    });
    setLogoPreview(null);
    await onRefresh();
    onToast('Logo usaha berhasil disimpan permanen!', 'success');
  };

  const handleDeleteLogo = () => {
    onConfirm({
      title: 'Hapus Logo Usaha?',
      message: 'Logo akan dihapus dari dokumen nota berikutnya (transaksi lama tidak terubah).',
      confirmText: 'Ya, Hapus',
      danger: true,
      onConfirm: async () => {
        const db = await getDB();
        const updated: AppSettings = { ...settings };
        delete updated.logoDataUrl;
        await db.put('settings', updated);
        setLogoPreview(null);
        await onRefresh();
        onToast('Logo usaha dihapus.', 'success');
      },
    });
  };

  const handleScanBluetooth = () => {
    const res = androidBridge.getPairedPrinters();
    if (res.error) {
      onToast(res.error, 'info');
      return;
    }
    setBtDevices(res.devices);
    if (res.devices.length === 0) {
      onToast(
        'Tidak ada printer Bluetooth ter-pair. Pair printer di Pengaturan Bluetooth Android dulu.',
        'info'
      );
    } else {
      onToast(`Ditemukan ${res.devices.length} perangkat Bluetooth ter-pair.`, 'success');
    }
  };

  const handleSelectPrinter = async (dev: BluetoothPrinterDevice) => {
    const db = await getDB();
    await db.put('settings', {
      ...settings,
      printerWidth,
      savedPrinterAddress: dev.address,
      savedPrinterName: dev.name,
    });
    await onRefresh();
    onToast(`Printer "${dev.name}" berhasil dipilih!`, 'success');
  };

  const handleTestPrintBluetooth = async () => {
    if (!settings.savedPrinterAddress) {
      onToast('Pilih printer Bluetooth terlebih dahulu.', 'info');
      return;
    }
    const sampleOrder: Order = {
      id: 'test_print',
      invoiceNo: 'TEST-001',
      pickupCode: 'DEMO1',
      customerId: 'cust_demo',
      customerName: 'Pelanggan Demo',
      customerPhone: '08123456789',
      items: [{ name: 'Cuci Kering Setrika', qty: 3, unit: 'Kg', price: 8000 }],
      subtotal: 24000,
      discount: 0,
      expressFee: 0,
      isExpress: false,
      total: 24000,
      paidAmount: 24000,
      paymentStatus: 'paid',
      paymentMethod: 'cash',
      workStatus: 'queued',
      notes: '',
      createdAt: toLocalDateTimeString(new Date()),
      dueAt: toLocalDateTimeString(new Date()),
      updatedAt: toLocalDateTimeString(new Date()),
    };
    const res = await printReceiptBluetooth(sampleOrder, settings, settings.savedPrinterAddress);
    onToast(res.message, res.ok ? 'success' : 'error');
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      onConfirm({
        title: 'Timpa Data Saat Ini?',
        message:
          'Semua order, pelanggan, transaksi, dan pengaturan akan diganti dengan data dari file backup.',
        confirmText: 'Ya, Restore',
        danger: true,
        onConfirm: async () => {
          try {
            const stats = await restoreFromJsonString(text);
            await onRefresh();
            onToast(
              `Data dipulihkan: ${stats.ordersCount} order, ${stats.customersCount} pelanggan.`,
              'success'
            );
          } catch (err) {
            onToast(err instanceof Error ? err.message : 'File backup tidak valid.', 'error');
          }
        },
      });
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  const subTabs: Array<{ id: MoreSubTab; label: string; icon: typeof Users }> = [
    { id: 'customers', label: 'Pelanggan', icon: Users },
    { id: 'services', label: 'Layanan', icon: Tag },
    { id: 'outlet', label: 'Usaha', icon: Store },
    { id: 'printer', label: 'Printer', icon: Printer },
    { id: 'data', label: 'Data', icon: Database },
    { id: 'developer', label: 'Developer', icon: Heart },
  ];

  return (
    <div className="space-y-4">
      {/* 6 Clean Sub-Navigation Pills */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 rounded-2xl bg-white dark:bg-slate-900 p-1.5 border border-slate-200 dark:border-slate-800 shadow-sm">
        {subTabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSubTab(t.id);
                if (t.id === 'services' && !svcDirty) {
                  setSvcDrafts(services);
                }
              }}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1 py-2 px-1 rounded-xl text-[10px] sm:text-xs font-bold transition ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. CUSTOMERS CRM */}
      {subTab === 'customers' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={custSearch}
              onChange={(e) => setCustSearch(e.target.value)}
              placeholder="Cari nama atau nomor WhatsApp pelanggan..."
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-3 text-sm"
            />
          </div>

          {selectedCustomer ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-white">
                    {selectedCustomer.name}
                  </h3>
                  <p className="text-xs text-slate-500">{selectedCustomer.phone || 'Tanpa nomor WA'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCustomer(null)}
                  className="text-xs font-bold px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800"
                >
                  Kembali
                </button>
              </div>
              <div className="space-y-2">
                {(customerStats.get(selectedCustomer.id)?.orders || []).map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => onOpenOrder(o)}
                    className="w-full text-left flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60"
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {o.invoiceNo} • #{o.pickupCode}
                      </p>
                      <p className="text-[11px] text-slate-500">{o.createdAt.slice(0, 10)}</p>
                    </div>
                    <span className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400">
                      {formatCurrency(o.total)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : filteredCustomers.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
              Belum ada data pelanggan.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {filteredCustomers.map((c) => {
                const stat = customerStats.get(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCustomer(c)}
                    className="w-full text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between shadow-sm"
                  >
                    <div>
                      <p className="font-bold text-sm text-slate-900 dark:text-white">{c.name}</p>
                      <p className="text-xs text-slate-500">{c.phone || 'Tanpa nomor WA'}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                        {stat?.count || 0} Order
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatCurrency(stat?.totalSpent || 0)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 2. SERVICES & PRICING */}
      {subTab === 'services' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">Daftar Layanan &amp; Tarif</h3>
              <p className="text-xs text-slate-500">Atur layanan yang tampil di halaman Kasir POS.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSvcDirty(true);
                setSvcDrafts((prev) => [
                  ...prev,
                  {
                    id: generateId('svc'),
                    name: '',
                    unit: 'Kg',
                    price: 8000,
                    defaultDurationHours: 48,
                    isActive: true,
                  },
                ]);
              }}
              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah
            </button>
          </div>

          <div className="space-y-2.5">
            {svcDrafts.map((svc, idx) => (
              <div
                key={svc.id}
                className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700"
              >
                <input
                  type="text"
                  value={svc.name}
                  placeholder="Nama layanan"
                  onChange={(e) => {
                    setSvcDirty(true);
                    setSvcDrafts((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, name: e.target.value } : s))
                    );
                  }}
                  className="col-span-5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-semibold"
                />
                <input
                  type="number"
                  value={svc.price || ''}
                  placeholder="Harga"
                  onChange={(e) => {
                    setSvcDirty(true);
                    setSvcDrafts((prev) =>
                      prev.map((s, i) =>
                        i === idx ? { ...s, price: parseInt(e.target.value, 10) || 0 } : s
                      )
                    );
                  }}
                  className="col-span-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-2 text-xs font-bold text-right"
                />
                <select
                  value={svc.unit}
                  onChange={(e) => {
                    setSvcDirty(true);
                    setSvcDrafts((prev) =>
                      prev.map((s, i) =>
                        i === idx ? { ...s, unit: e.target.value as ServiceUnit } : s
                      )
                    );
                  }}
                  className="col-span-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-1.5 py-2 text-xs font-semibold"
                >
                  <option value="Kg">Kg</option>
                  <option value="Pcs">Pcs</option>
                  <option value="m²">m²</option>
                  <option value="Paket">Paket</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setSvcDirty(true);
                    setSvcDrafts((prev) => prev.filter((_, i) => i !== idx));
                  }}
                  className="col-span-1 flex items-center justify-center p-1.5 text-rose-500"
                  aria-label="Hapus layanan"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={handleSaveServices}
            className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm"
          >
            Simpan Daftar Layanan
          </button>
        </div>
      )}

      {/* 3. OUTLET IDENTITY, LOGO, THEME & PIN */}
      {subTab === 'outlet' && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <Store className="w-4 h-4 text-indigo-500" /> Identitas Usaha &amp; Nota
            </h3>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Nama Laundry</label>
              <input
                type="text"
                value={outletName}
                onChange={(e) => setOutletName(e.target.value)}
                placeholder="Nama Laundry"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Alamat Outlet</label>
              <input
                type="text"
                value={outletAddress}
                onChange={(e) => setOutletAddress(e.target.value)}
                placeholder="Alamat Laundry"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Nomor WhatsApp Toko</label>
                <input
                  type="tel"
                  value={outletPhone}
                  onChange={(e) => setOutletPhone(e.target.value)}
                  placeholder="081234567890"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Nama Kasir Aktif</label>
                <input
                  type="text"
                  value={cashierName}
                  onChange={(e) => setCashierName(e.target.value)}
                  placeholder="Kasir Utama"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Ketentuan Nota</label>
              <textarea
                rows={2}
                value={footerNote}
                onChange={(e) => setFooterNote(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Biaya Express</label>
                <input
                  type="number"
                  value={expressFee}
                  onChange={(e) => setExpressFee(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Jam Express</label>
                <input
                  type="number"
                  value={expressHours}
                  onChange={(e) => setExpressHours(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Jam Reguler</label>
                <input
                  type="number"
                  value={defaultHours}
                  onChange={(e) => setDefaultHours(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs font-bold"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-indigo-500" /> Kunci PIN Kasir Saat Buka Aplikasi
                </span>
                <input
                  type="checkbox"
                  checked={pinEnabled}
                  onChange={(e) => setPinEnabled(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600"
                />
              </label>
              {pinEnabled && (
                <input
                  type="password"
                  maxLength={4}
                  inputMode="numeric"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="4-digit PIN (contoh: 1234)"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm font-mono tracking-widest"
                />
              )}
            </div>

            <button
              type="button"
              onClick={() => handleSaveSettings()}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm"
            >
              Simpan Pengaturan Usaha
            </button>
          </div>

          <div className="md:col-span-5 space-y-4">
            {/* Theme Card */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between shadow-sm">
              <div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-white">Tampilan Aplikasi</h3>
                <p className="text-xs text-slate-500">Mode Terang / Gelap</p>
              </div>
              <button
                type="button"
                onClick={() => handleSaveSettings(settings.theme === 'dark' ? 'light' : 'dark')}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                {settings.theme === 'dark' ? (
                  <>
                    <Sun className="w-4 h-4 text-amber-400" /> Terang
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4 text-indigo-600" /> Gelap
                  </>
                )}
              </button>
            </div>

            {/* LOGO USAHA */}
            <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900/60 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4" /> Logo Usaha
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  PNG (transparan) atau JPG/JPEG, maks. 5 MB. Tampil di Struk PNG, PDF A4/A5, &amp; Thermal.
                </p>
              </div>

              {(logoPreview || settings.logoDataUrl) ? (
                <div className="flex flex-col items-center gap-3">
                  <div
                    className="w-28 h-28 rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-center p-2 overflow-hidden"
                    style={{
                      backgroundImage:
                        'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                      backgroundSize: '12px 12px',
                      backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px',
                      backgroundColor: '#ffffff',
                    }}
                  >
                    <img
                      src={logoPreview ? logoPreview.dataUrl : settings.logoDataUrl}
                      alt="Preview Logo Usaha"
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                  <div className="text-center space-y-2 w-full">
                    {logoPreview ? (
                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                        Preview Baru ({logoPreview.width}×{logoPreview.height}px •{' '}
                        {Math.round(logoPreview.sizeBytes / 1024)} KB) — belum disimpan
                      </p>
                    ) : (
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Logo aktif tersimpan permanen
                      </p>
                    )}

                    <div className="flex flex-wrap justify-center gap-2">
                      {logoPreview && (
                        <button
                          type="button"
                          onClick={handleSaveLogo}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold"
                        >
                          Simpan Logo
                        </button>
                      )}
                      {logoPreview && (
                        <button
                          type="button"
                          onClick={() => setLogoPreview(null)}
                          className="px-3 py-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-xs font-bold"
                        >
                          Batal
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => logoInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold"
                      >
                        Ganti Logo
                      </button>
                      {settings.logoDataUrl && (
                        <button
                          type="button"
                          onClick={handleDeleteLogo}
                          className="px-3 py-1.5 rounded-lg bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300 text-xs font-bold"
                        >
                          Hapus Logo
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="w-full py-4 rounded-xl border-2 border-dashed border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center justify-center gap-2 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition"
                >
                  <Upload className="w-4 h-4" /> Upload Logo Usaha (PNG / JPG)
                </button>
              )}

              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,.png,.jpg,.jpeg"
                onChange={handleSelectLogoFile}
                className="hidden"
              />
            </div>
          </div>
        </div>
      )}

      {/* 4. DEDICATED BLUETOOTH THERMAL PRINTER TAB (Always front-and-center, never cut off!) */}
      {subTab === 'printer' && (
        <div className="max-w-2xl mx-auto space-y-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white flex items-center gap-2">
                  <Bluetooth className="w-4 h-4 text-indigo-500" /> Printer Thermal Bluetooth
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mendukung cetak logo &amp; QR Code ESC/POS pada kertas 58mm atau 80mm.
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden text-xs font-bold shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setPrinterWidth(58);
                    void handleSaveSettings(undefined, 58);
                  }}
                  className={`px-3 py-1.5 ${
                    printerWidth === 58 ? 'bg-indigo-600 text-white' : 'bg-slate-50 dark:bg-slate-800'
                  }`}
                >
                  58mm
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPrinterWidth(80);
                    void handleSaveSettings(undefined, 80);
                  }}
                  className={`px-3 py-1.5 ${
                    printerWidth === 80 ? 'bg-indigo-600 text-white' : 'bg-slate-50 dark:bg-slate-800'
                  }`}
                >
                  80mm
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500">Printer Terpilih</p>
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate mt-0.5">
                  {settings.savedPrinterName
                    ? `${settings.savedPrinterName} (${settings.savedPrinterAddress})`
                    : 'Belum dipilih'}
                </p>
              </div>
              {settings.savedPrinterAddress && (
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleScanBluetooth}
                className="flex items-center justify-center gap-1.5 py-3 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm"
              >
                <Bluetooth className="w-4 h-4" /> Cari Printer Pair
              </button>
              <button
                type="button"
                onClick={handleTestPrintBluetooth}
                className="flex items-center justify-center gap-1.5 py-3 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white text-xs font-bold"
              >
                <Printer className="w-4 h-4" /> Tes Cetak
              </button>
            </div>

            {btDevices.length > 0 && (
              <div className="space-y-2 pt-1">
                <p className="text-xs font-bold text-slate-500 uppercase">
                  Perangkat Ter-Pair ({btDevices.length})
                </p>
                {btDevices.map((dev) => (
                  <button
                    key={dev.address}
                    type="button"
                    onClick={() => handleSelectPrinter(dev)}
                    className={`w-full text-left px-3.5 py-3 rounded-xl border text-xs flex items-center justify-between ${
                      settings.savedPrinterAddress === dev.address
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 font-bold'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50'
                    }`}
                  >
                    <span>{dev.name || 'Printer Bluetooth'}</span>
                    <span className="font-mono text-[11px] text-slate-500">{dev.address}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900 p-3 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
              <p className="font-bold text-indigo-800 dark:text-indigo-300">Panduan Pairing Cepat:</p>
              <p>1. Nyalakan printer thermal dan pasangkan (pair) lewat Pengaturan Bluetooth HP Android.</p>
              <p>2. Ketuk <strong>Cari Printer Pair</strong> di atas, pilih printer Anda, lalu uji dengan <strong>Tes Cetak</strong>.</p>
            </div>
          </div>
        </div>
      )}

      {/* 5. BACKUP, RESTORE, CLEANUP & PICKUP LOGS */}
      {subTab === 'data' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          <div className="space-y-4">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm">
              <h3 className="font-bold text-sm text-slate-900 dark:text-white">Backup &amp; Restore Data</h3>
              <p className="text-xs text-slate-500">
                Simpan seluruh data order, pelanggan, logo, layanan, transaksi keuangan, dan pengaturan ke file JSON. Mendukung format v2 &amp; v3.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={async () => {
                    await exportFullBackup();
                    await onRefresh();
                    onToast('Backup JSON siap disimpan!', 'success');
                  }}
                  className="flex items-center justify-center gap-2 py-3 rounded-xl bg-indigo-600 text-white font-bold text-xs"
                >
                  <Download className="w-4 h-4" /> Backup JSON
                </button>
                <button
                  type="button"
                  onClick={() => restoreInputRef.current?.click()}
                  className="flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 text-white font-bold text-xs"
                >
                  <Upload className="w-4 h-4" /> Restore JSON
                </button>
                <input
                  ref={restoreInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleRestoreFile}
                  className="hidden"
                />
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm">
              <h3 className="font-bold text-sm text-rose-600">Pembersihan Data Order Selesai</h3>
              <p className="text-xs text-slate-500">
                Menghapus order yang berstatus <strong>Sudah Diambil</strong> (catatan keuangan tidak ikut terhapus).
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    onConfirm({
                      title: 'Hapus Order > 7 Hari?',
                      message: 'Hapus permanen order berstatus Sudah Diambil yang berusia > 7 hari?',
                      confirmText: 'Ya, Bersihkan',
                      danger: true,
                      onConfirm: async () => {
                        const count = await cleanupPickedUpOrders(7);
                        await onRefresh();
                        onToast(`${count} order selesai (>7 hari) dihapus.`, 'success');
                      },
                    })
                  }
                  className="py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
                >
                  Selesai &gt; 7 Hari
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onConfirm({
                      title: 'Hapus Semua Order Selesai?',
                      message: 'Hapus permanen semua order berstatus Sudah Diambil?',
                      confirmText: 'Ya, Hapus Semua',
                      danger: true,
                      onConfirm: async () => {
                        const count = await cleanupPickedUpOrders(0);
                        await onRefresh();
                        onToast(`${count} order selesai dihapus.`, 'success');
                      },
                    })
                  }
                  className="py-2.5 px-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-bold"
                >
                  Hapus Semua Selesai
                </button>
              </div>
            </div>
          </div>

          {/* Pickup Activity Audit Log */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-sm">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-indigo-500" /> Riwayat Pengambilan Cucian
            </h3>
            {activityLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Belum ada riwayat konfirmasi pengambilan.
              </p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {activityLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {log.invoiceNo} • #{log.pickupCode}
                      </span>
                      <span className="text-[11px] text-slate-500">{formatDateTimeID(log.timestamp)}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{log.details}</p>
                    <p className="text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold">
                      Kasir: {log.actor}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. DEVELOPER INFO & DONATION */}
      {subTab === 'developer' && <DeveloperInfoView onToast={onToast} />}
    </div>
  );
}
