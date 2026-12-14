import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ActivityLogEntry, AppSettings, Customer, LaundryService, Order, Transaction } from '../types';

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'app_settings',
  outletName: 'Markaz Laundry',
  outletAddress: 'Jl. Bersih Selalu No. 1',
  outletPhone: '081234567890',
  cashierName: 'Kasir Utama',
  footerNote: 'Barang yang tidak diambil dalam waktu lebih dari 30 hari berada di luar tanggung jawab kami.',
  expressFee: 10000,
  expressDurationHours: 6,
  defaultDurationHours: 48,
  theme: 'light',
  pinEnabled: false,
  pinCode: '1234',
  printerWidth: 58,
};

export const DEFAULT_SERVICES: LaundryService[] = [
  { id: 'svc_cks', name: 'Cuci Kering Setrika', unit: 'Kg', price: 8000, defaultDurationHours: 48, isActive: true },
  { id: 'svc_ckl', name: 'Cuci Kering Lipat', unit: 'Kg', price: 6000, defaultDurationHours: 48, isActive: true },
  { id: 'svc_str', name: 'Setrika Saja', unit: 'Kg', price: 5000, defaultDurationHours: 24, isActive: true },
  { id: 'svc_bck', name: 'Bed Cover King', unit: 'Pcs', price: 25000, defaultDurationHours: 72, isActive: true },
  { id: 'svc_bcq', name: 'Bed Cover Queen', unit: 'Pcs', price: 20000, defaultDurationHours: 72, isActive: true },
  { id: 'svc_spt', name: 'Cuci Sepatu', unit: 'Pcs', price: 25000, defaultDurationHours: 72, isActive: true },
];

interface MarkazLaundryDB extends DBSchema {
  customers: {
    key: string;
    value: Customer;
    indexes: { 'by-name': string };
  };
  orders: {
    key: string;
    value: Order;
    indexes: { 'by-created': string; 'by-customer': string };
  };
  transactions: {
    key: string;
    value: Transaction;
    indexes: { 'by-date': string; 'by-order': string };
  };
  services: {
    key: string;
    value: LaundryService;
  };
  settings: {
    key: string;
    value: AppSettings;
  };
  activity_logs: {
    key: string;
    value: ActivityLogEntry;
    indexes: { 'by-order': string; 'by-timestamp': string };
  };
}

let dbPromise: Promise<IDBPDatabase<MarkazLaundryDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<MarkazLaundryDB>> {
  if (!dbPromise) {
    dbPromise = openDB<MarkazLaundryDB>('markaz_laundry_v3', 2, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('customers')) {
          const store = db.createObjectStore('customers', { keyPath: 'id' });
          store.createIndex('by-name', 'name');
        }
        if (!db.objectStoreNames.contains('orders')) {
          const store = db.createObjectStore('orders', { keyPath: 'id' });
          store.createIndex('by-created', 'createdAt');
          store.createIndex('by-customer', 'customerId');
        }
        if (!db.objectStoreNames.contains('transactions')) {
          const store = db.createObjectStore('transactions', { keyPath: 'id' });
          store.createIndex('by-date', 'date');
          store.createIndex('by-order', 'orderId');
        }
        if (!db.objectStoreNames.contains('services')) {
          db.createObjectStore('services', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('activity_logs')) {
          const logStore = db.createObjectStore('activity_logs', { keyPath: 'id' });
          logStore.createIndex('by-order', 'orderId');
          logStore.createIndex('by-timestamp', 'timestamp');
        }
      },
    });
  }
  return dbPromise;
}

export async function loadAllData() {
  const db = await getDB();
  const [customers, orders, transactions, services, storedSettings] = await Promise.all([
    db.getAll('customers'),
    db.getAll('orders'),
    db.getAll('transactions'),
    db.getAll('services'),
    db.get('settings', 'app_settings'),
  ]);

  let finalServices = services;
  if (finalServices.length === 0) {
    const tx = db.transaction('services', 'readwrite');
    for (const svc of DEFAULT_SERVICES) {
      await tx.store.put(svc);
    }
    await tx.done;
    finalServices = [...DEFAULT_SERVICES];
  }

  let finalSettings = storedSettings;
  if (!finalSettings) {
    finalSettings = { ...DEFAULT_SETTINGS };
    await db.put('settings', finalSettings);
  }

  return {
    customers: customers.sort((a, b) => a.name.localeCompare(b.name, 'id')),
    orders: orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    transactions: transactions.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    services: finalServices,
    settings: finalSettings,
  };
}
