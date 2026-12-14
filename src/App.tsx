import { useCallback, useEffect, useState } from 'react';
import {
  ClipboardList,
  Home,
  Menu,
  Moon,
  PlusCircle,
  Sun,
  Wallet,
} from 'lucide-react';
import { ConfirmModal, type ConfirmState } from './components/ConfirmModal';
import { DashboardView } from './components/DashboardView';
import { FinanceView } from './components/FinanceView';
import { MoreView } from './components/MoreView';
import { OrdersView, type OrderFilter } from './components/OrdersView';
import { PinLockScreen } from './components/PinLockScreen';
import { PosView } from './components/PosView';
import { QrScannerModal } from './components/QrScannerModal';
import { ToastContainer, type ToastItem } from './components/Toast';
import { DEFAULT_SETTINGS, getDB, loadAllData } from './db/database';
import { migrateLegacyLocalStorageIfNeeded } from './db/migration';
import type {
  AppSettings,
  AppTab,
  Customer,
  LaundryService,
  Order,
  Transaction,
} from './types';
import { androidBridge } from './utils/androidBridge';
import { generateId } from './utils/format';

export function App() {
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<AppTab>('dashboard');
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('active');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [services, setServices] = useState<LaundryService[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const showToast = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'info') => {
      const id = generateId('toast');
      setToasts((prev) => [...prev, { id, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  const refreshData = useCallback(async () => {
    const data = await loadAllData();
    setCustomers(data.customers);
    setOrders(data.orders);
    setTransactions(data.transactions);
    setServices(data.services);
    setSettings(data.settings);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const migrated = await migrateLegacyLocalStorageIfNeeded();
        await refreshData();
        if (migrated) {
          showToast('Data lama berhasil dimigrasikan ke Markaz Laundry v3!', 'success');
        }
      } catch (e) {
        console.error(e);
        showToast('Gagal memuat database lokal.', 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshData, showToast]);

  // Apply Dark/Light Theme + Android System Bar Theme
  useEffect(() => {
    const root = document.documentElement;
    const isDark = settings.theme === 'dark';
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    androidBridge.setSystemBarTheme(isDark);
  }, [settings.theme]);

  // Android Back Button Hook
  useEffect(() => {
    window.__onModalBackRequest = () => {
      if (confirmState) {
        setConfirmState(null);
        return true;
      }
      if (scannerOpen) {
        setScannerOpen(false);
        return true;
      }
      if (selectedOrder) {
        setSelectedOrder(null);
        return true;
      }
      if (tab !== 'dashboard') {
        setTab('dashboard');
        return true;
      }
      return false;
    };
    return () => {
      delete window.__onModalBackRequest;
    };
  }, [confirmState, scannerOpen, selectedOrder, tab]);

  const handleToggleTheme = async () => {
    const nextTheme: 'light' | 'dark' = settings.theme === 'dark' ? 'light' : 'dark';
    const updated: AppSettings = { ...settings, theme: nextTheme };
    setSettings(updated);
    const db = await getDB();
    await db.put('settings', updated);
  };

  const handleNavigate = (nextTab: AppTab, filter?: string) => {
    if (nextTab === 'orders' && filter) {
      setOrderFilter(filter as OrderFilter);
    }
    setTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-900 via-indigo-600 to-violet-600 text-white flex items-center justify-center animate-pulse mb-3 shadow-md">
          <svg viewBox="0 0 512 512" className="w-8 h-8">
            <path
              d="M126 364 V178 C126 156 152 146 168 162 L256 254 L344 162 C360 146 386 156 386 178 V364"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="46"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M256 102 C256 102 284 134 284 152 C284 167.5 271.5 180 256 180 C240.5 180 228 167.5 228 152 C228 134 256 102 256 102 Z"
              fill="#A5B4FC"
            />
          </svg>
        </div>
        <p className="text-sm font-semibold">Memuat Markaz Laundry...</p>
      </div>
    );
  }

  if (settings.pinEnabled && !pinUnlocked) {
    return (
      <PinLockScreen
        outletName={settings.outletName}
        expectedPin={settings.pinCode || '1234'}
        onUnlock={() => setPinUnlocked(true)}
      />
    );
  }

  const unbackedCount = Math.max(0, orders.length - (settings.lastBackupOrderCount || 0));

  const navItems: Array<{ id: AppTab; label: string; icon: typeof Home; badge?: number }> = [
    { id: 'dashboard', label: 'Beranda', icon: Home },
    { id: 'pos', label: 'Kasir', icon: PlusCircle },
    {
      id: 'orders',
      label: 'Antrean',
      icon: ClipboardList,
      badge: orders.filter((o) => o.workStatus !== 'picked_up').length,
    },
    { id: 'finance', label: 'Keuangan', icon: Wallet },
    { id: 'more', label: 'Lainnya', icon: Menu, badge: unbackedCount > 5 ? 1 : undefined },
  ];

  return (
    <div className="app-shell bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
      <ConfirmModal state={confirmState} onClose={() => setConfirmState(null)} />
      {scannerOpen && (
        <QrScannerModal
          settings={settings}
          onClose={() => setScannerOpen(false)}
          onConfirmed={refreshData}
          onToast={showToast}
        />
      )}

      {/* Top Header */}
      <header className="sticky top-0 z-30 safe-top bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-5 py-2.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0 md:shrink-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-900 via-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-indigo-500/20">
              {settings.logoDataUrl ? (
                <img
                  src={settings.logoDataUrl}
                  alt={settings.outletName}
                  className="w-full h-full object-contain rounded-xl bg-white p-0.5"
                />
              ) : (
                <svg viewBox="0 0 512 512" className="w-6 h-6">
                  <path
                    d="M126 364 V178 C126 156 152 146 168 162 L256 254 L344 162 C360 146 386 156 386 178 V364"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="46"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M256 102 C256 102 284 134 284 152 C284 167.5 271.5 180 256 180 C240.5 180 228 167.5 228 152 C228 134 256 102 256 102 Z"
                    fill="#A5B4FC"
                  />
                </svg>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="font-extrabold text-sm sm:text-base leading-tight truncate md:whitespace-nowrap text-slate-900 dark:text-white">
                {settings.outletName}
              </h1>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                POS Laundry v3.0
              </p>
            </div>
          </div>

          {/* Tablet / Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`relative inline-flex items-center gap-1.5 px-3 lg:px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                    active
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-rose-500 text-white">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleToggleTheme}
            className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
            aria-label="Ganti tema"
          >
            {settings.theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-indigo-600" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-3.5 sm:px-5 pt-4 main-safe-bottom md:pb-10 safe-x">
        {tab === 'dashboard' && (
          <DashboardView
            orders={orders}
            transactions={transactions}
            onNavigate={handleNavigate}
            onQuickOpenOrder={(o) => {
              setSelectedOrder(o);
              setTab('orders');
            }}
            onOpenScanner={() => setScannerOpen(true)}
          />
        )}

        {tab === 'pos' && (
          <PosView
            customers={customers}
            services={services}
            settings={settings}
            editingOrder={editingOrder}
            onCancelEdit={() => setEditingOrder(null)}
            onOrderSaved={async (_saved, isEdit) => {
              await refreshData();
              showToast(
                isEdit ? 'Order & laporan kas diperbarui!' : 'Order baru berhasil disimpan!',
                'success'
              );
            }}
            onToast={showToast}
          />
        )}

        {tab === 'orders' && (
          <OrdersView
            orders={orders}
            settings={settings}
            initialFilter={orderFilter}
            selectedOrder={selectedOrder}
            onSelectOrder={setSelectedOrder}
            onEditOrder={(order) => {
              setEditingOrder(order);
              setTab('pos');
            }}
            onRefresh={refreshData}
            onOpenScanner={() => setScannerOpen(true)}
            onToast={showToast}
            onConfirm={setConfirmState}
          />
        )}

        {tab === 'finance' && (
          <FinanceView
            transactions={transactions}
            orders={orders}
            onRefresh={refreshData}
            onToast={showToast}
            onConfirm={setConfirmState}
          />
        )}

        {tab === 'more' && (
          <MoreView
            customers={customers}
            orders={orders}
            services={services}
            settings={settings}
            onRefresh={refreshData}
            onOpenOrder={(o) => {
              setSelectedOrder(o);
              setTab('orders');
            }}
            onToast={showToast}
            onConfirm={setConfirmState}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 safe-bottom bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-2 pt-1.5 pb-1.5">
        <div className="grid grid-cols-5 gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`flex flex-col items-center justify-center min-h-[52px] py-1.5 rounded-xl transition ${
                  active
                    ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50/90 dark:bg-indigo-950/60'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center shadow-sm">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-bold mt-1 leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
export default App;
