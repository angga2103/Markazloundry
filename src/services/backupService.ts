import { DEFAULT_SERVICES, DEFAULT_SETTINGS, getDB, loadAllData } from '../db/database';
import { LEGACY_KEYS, parseLegacyData } from '../db/migration';
import type { AppSettings, Customer, LaundryService, Order, Transaction } from '../types';
import { PAYMENT_METHOD_LABELS } from '../types';
import { androidBridge } from '../utils/androidBridge';
import { toLocalDateString } from '../utils/date';

export interface BackupPayloadV3 {
  backupVersion: '3.0';
  exportedAt: string;
  customers: Customer[];
  orders: Order[];
  transactions: Transaction[];
  services: LaundryService[];
  settings: AppSettings;
}

export async function exportFullBackup(): Promise<string> {
  const data = await loadAllData();
  const nowIso = new Date().toISOString();
  const payload: BackupPayloadV3 = {
    backupVersion: '3.0',
    exportedAt: nowIso,
    customers: data.customers,
    orders: data.orders,
    transactions: data.transactions,
    services: data.services,
    settings: data.settings,
  };

  const json = JSON.stringify(payload, null, 2);
  const filename = `markaz_laundry_backup_${toLocalDateString(new Date())}.json`;

  if (androidBridge.isAvailable() && typeof window.AndroidBridge?.saveBackupFile === 'function') {
    window.AndroidBridge.saveBackupFile(filename, json);
  } else {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const db = await getDB();
  await db.put('settings', {
    ...data.settings,
    lastBackupAt: nowIso,
    lastBackupOrderCount: data.orders.length,
  });

  return filename;
}

export async function restoreFromJsonString(jsonText: string): Promise<{
  ordersCount: number;
  customersCount: number;
  transactionsCount: number;
}> {
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  const db = await getDB();

  // Support v3 backups
  if (parsed.backupVersion === '3.0' && Array.isArray(parsed.orders)) {
    const v3 = parsed as unknown as BackupPayloadV3;
    const tx = db.transaction(
      ['customers', 'orders', 'transactions', 'services', 'settings'],
      'readwrite'
    );
    await Promise.all([
      tx.objectStore('customers').clear(),
      tx.objectStore('orders').clear(),
      tx.objectStore('transactions').clear(),
      tx.objectStore('services').clear(),
    ]);

    for (const c of v3.customers || []) await tx.objectStore('customers').put(c);
    for (const o of v3.orders || []) await tx.objectStore('orders').put(o);
    for (const t of v3.transactions || []) await tx.objectStore('transactions').put(t);
    const services = v3.services?.length ? v3.services : DEFAULT_SERVICES;
    for (const s of services) await tx.objectStore('services').put(s);

    const restoredSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...(v3.settings || {}),
      id: 'app_settings',
      lastBackupAt: new Date().toISOString(),
      lastBackupOrderCount: (v3.orders || []).length,
    };
    await tx.objectStore('settings').put(restoredSettings);
    await tx.done;

    return {
      ordersCount: (v3.orders || []).length,
      customersCount: (v3.customers || []).length,
      transactionsCount: (v3.transactions || []).length,
    };
  }

  // Support legacy v2 backups
  if (parsed[LEGACY_KEYS.orders] || parsed[LEGACY_KEYS.config] || parsed[LEGACY_KEYS.rekap]) {
    const legacy = parseLegacyData(parsed);
    const tx = db.transaction(
      ['customers', 'orders', 'transactions', 'services', 'settings'],
      'readwrite'
    );
    await Promise.all([
      tx.objectStore('customers').clear(),
      tx.objectStore('orders').clear(),
      tx.objectStore('transactions').clear(),
      tx.objectStore('services').clear(),
    ]);
    for (const c of legacy.customers) await tx.objectStore('customers').put(c);
    for (const o of legacy.orders) await tx.objectStore('orders').put(o);
    for (const t of legacy.transactions) await tx.objectStore('transactions').put(t);
    for (const s of legacy.services) await tx.objectStore('services').put(s);
    await tx.objectStore('settings').put({
      ...(legacy.settings || DEFAULT_SETTINGS),
      lastBackupAt: new Date().toISOString(),
      lastBackupOrderCount: legacy.orders.length,
    });
    await tx.done;

    return {
      ordersCount: legacy.orders.length,
      customersCount: legacy.customers.length,
      transactionsCount: legacy.transactions.length,
    };
  }

  throw new Error('Format file backup tidak dikenali.');
}

export function exportTransactionsCsv(transactions: Transaction[], label = 'semua'): void {
  const header = ['Tanggal', 'Tipe', 'Kategori', 'Metode', 'Jumlah (Rp)', 'Keterangan'];
  const rows = transactions.map((t) => [
    t.date,
    t.type === 'income' ? 'Pendapatan' : 'Pengeluaran',
    t.category,
    PAYMENT_METHOD_LABELS[t.method] || t.method,
    String(t.amount),
    `"${(t.note || '').replace(/"/g, '""')}"`,
  ]);
  const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const filename = `rekap_keuangan_${label}_${toLocalDateString(new Date())}.csv`;

  if (androidBridge.isAvailable() && typeof window.AndroidBridge?.saveBackupFile === 'function') {
    window.AndroidBridge.saveBackupFile(filename, csv);
  } else {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
