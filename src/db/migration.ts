import type {
  AppSettings,
  Customer,
  LaundryService,
  Order,
  OrderItem,
  ServiceUnit,
  Transaction,
  WorkStatus,
} from '../types';
import { DEFAULT_SERVICES, DEFAULT_SETTINGS, getDB } from './database';
import { toLocalDateString, toLocalDateTimeString } from '../utils/date';
import { generateId } from '../utils/format';

export const LEGACY_KEYS = {
  orders: 'data_laundry_app_v7',
  config: 'config_laundry_app_v2',
  rekap: 'rekap_laundry_app_v1',
  migratedFlag: 'markaz_v3_migrated',
};

const LEGACY_STATUS_MAP: Record<string, WorkStatus> = {
  Diterima: 'queued',
  'Proses Cuci': 'washing',
  'Proses Setrika': 'ironing',
  'Siap Diambil': 'ready',
  'Sudah Diambil': 'picked_up',
};

function normalizeUnit(unit?: string): ServiceUnit {
  if (unit === 'Pcs' || unit === 'm²' || unit === 'Paket') return unit;
  return 'Kg';
}

export interface LegacyPayload {
  [key: string]: unknown;
}

export function parseLegacyData(raw: LegacyPayload) {
  const customersMap = new Map<string, Customer>();
  const orders: Order[] = [];
  const transactions: Transaction[] = [];
  const services: LaundryService[] = [];
  let settings: AppSettings | null = null;

  const rawConfig = raw[LEGACY_KEYS.config] as
    | {
        nama?: string;
        alamat?: string;
        wa?: string;
        layanan?: Record<string, { harga?: number; satuan?: string }>;
      }
    | undefined;

  if (rawConfig && typeof rawConfig === 'object') {
    settings = {
      ...DEFAULT_SETTINGS,
      outletName: rawConfig.nama?.trim() || DEFAULT_SETTINGS.outletName,
      outletAddress: rawConfig.alamat?.trim() || DEFAULT_SETTINGS.outletAddress,
      outletPhone: rawConfig.wa?.trim() || DEFAULT_SETTINGS.outletPhone,
    };
    if (rawConfig.layanan && typeof rawConfig.layanan === 'object') {
      let idx = 0;
      for (const [name, info] of Object.entries(rawConfig.layanan)) {
        if (!name.trim()) continue;
        services.push({
          id: `svc_legacy_${idx++}`,
          name: name.trim(),
          price: Number(info?.harga) || 0,
          unit: normalizeUnit(info?.satuan),
          defaultDurationHours: 48,
          isActive: true,
        });
      }
    }
  }

  const rawOrders = raw[LEGACY_KEYS.orders] as
    | Record<
        string,
        Array<{
          id?: string;
          pelanggan?: string;
          noHp?: string;
          tglMasuk?: string;
          tglSelesai?: string;
          layanan?: Array<{ nama?: string; qty?: number; satuan?: string; harga?: number }>;
          diskon?: number;
          isExpress?: boolean;
          hargaExpress?: number;
          kodeUnik?: string;
          statusPengerjaan?: string;
          statusPembayaran?: string;
          status?: string;
        }>
      >
    | undefined;

  if (rawOrders && typeof rawOrders === 'object') {
    const now = toLocalDateTimeString(new Date());
    let seq = 1;
    for (const [custKey, custOrders] of Object.entries(rawOrders)) {
      if (!Array.isArray(custOrders)) continue;
      for (const o of custOrders) {
        const custName = (o.pelanggan || custKey || 'Pelanggan').trim();
        const phone = (o.noHp || '').trim();
        const dedupeKey = `${custName.toLowerCase()}::${phone}`;
        let customer = customersMap.get(dedupeKey);
        if (!customer) {
          customer = {
            id: generateId('cust'),
            name: custName,
            phone,
            address: '',
            notes: '',
            createdAt: now,
            updatedAt: now,
          };
          customersMap.set(dedupeKey, customer);
        }

        const items: OrderItem[] = Array.isArray(o.layanan)
          ? o.layanan.map((it) => ({
              name: it.nama || 'Layanan',
              qty: Number(it.qty) || 0,
              unit: normalizeUnit(it.satuan),
              price: Number(it.harga) || 0,
            }))
          : [];
        const subtotal = items.reduce((sum, it) => sum + it.qty * it.price, 0);
        const discount = Number(o.diskon) || 0;
        const expressFee = o.isExpress ? Number(o.hargaExpress) || 10000 : 0;
        const total = Math.max(0, subtotal - discount + expressFee);
        const isPaid = o.statusPembayaran === 'Lunas';
        const workStatus: WorkStatus =
          LEGACY_STATUS_MAP[o.statusPengerjaan || ''] || (o.status === 'selesai' ? 'picked_up' : 'queued');
        const createdAt = o.tglMasuk ? toLocalDateTimeString(o.tglMasuk) : now;
        const dueAt = o.tglSelesai || toLocalDateString(createdAt);
        const orderId = o.id || generateId('ord');

        orders.push({
          id: orderId,
          invoiceNo: `ML-LGC-${String(seq++).padStart(3, '0')}`,
          pickupCode: o.kodeUnik || `L${String(seq).padStart(4, '0')}`,
          customerId: customer.id,
          customerName: customer.name,
          customerPhone: customer.phone,
          items,
          subtotal,
          discount,
          expressFee,
          isExpress: Boolean(o.isExpress),
          total,
          paidAmount: isPaid ? total : 0,
          paymentStatus: isPaid ? 'paid' : 'unpaid',
          paymentMethod: 'cash',
          workStatus,
          notes: '',
          createdAt,
          dueAt,
          paidAt: isPaid ? createdAt : undefined,
          pickedUpAt: workStatus === 'picked_up' ? createdAt : undefined,
          updatedAt: now,
        });
      }
    }
  }

  const rawRekap = raw[LEGACY_KEYS.rekap] as
    | Array<{
        id?: string;
        tanggal?: string;
        keterangan?: string;
        jumlah?: number;
        tipe?: string;
        kategori?: string | null;
        orderId?: string;
      }>
    | undefined;

  if (Array.isArray(rawRekap)) {
    const orderById = new Map(orders.map((o) => [o.id, o]));
    for (const tx of rawRekap) {
      const linkedOrder = tx.orderId ? orderById.get(tx.orderId) : undefined;
      // Only migrate order income if the order is actually paid, fixing legacy unpaid-as-income bug
      if (linkedOrder && linkedOrder.paymentStatus === 'unpaid') {
        continue;
      }
      transactions.push({
        id: tx.id || generateId('tx'),
        orderId: tx.orderId,
        date: tx.tanggal ? toLocalDateString(tx.tanggal) : toLocalDateString(new Date()),
        type: tx.tipe === 'pengeluaran' ? 'expense' : 'income',
        category: tx.kategori || (tx.tipe === 'pengeluaran' ? 'Lainnya' : 'Pendapatan Laundry'),
        amount: Number(tx.jumlah) || 0,
        method: 'cash',
        note: tx.keterangan || '',
        createdAt: toLocalDateTimeString(new Date()),
      });
    }
  }

  return {
    customers: Array.from(customersMap.values()),
    orders,
    transactions,
    services: services.length > 0 ? services : [...DEFAULT_SERVICES],
    settings,
  };
}

export async function migrateLegacyLocalStorageIfNeeded(): Promise<boolean> {
  if (typeof localStorage === 'undefined') return false;
  if (localStorage.getItem(LEGACY_KEYS.migratedFlag) === '1') return false;

  const rawOrdersStr = localStorage.getItem(LEGACY_KEYS.orders);
  const rawConfigStr = localStorage.getItem(LEGACY_KEYS.config);
  const rawRekapStr = localStorage.getItem(LEGACY_KEYS.rekap);

  if (!rawOrdersStr && !rawConfigStr && !rawRekapStr) {
    localStorage.setItem(LEGACY_KEYS.migratedFlag, '1');
    return false;
  }

  const db = await getDB();
  const existingOrders = await db.count('orders');
  if (existingOrders > 0) {
    localStorage.setItem(LEGACY_KEYS.migratedFlag, '1');
    return false;
  }

  const parsed = parseLegacyData({
    [LEGACY_KEYS.orders]: rawOrdersStr ? JSON.parse(rawOrdersStr) : undefined,
    [LEGACY_KEYS.config]: rawConfigStr ? JSON.parse(rawConfigStr) : undefined,
    [LEGACY_KEYS.rekap]: rawRekapStr ? JSON.parse(rawRekapStr) : undefined,
  });

  const tx = db.transaction(['customers', 'orders', 'transactions', 'services', 'settings'], 'readwrite');
  for (const c of parsed.customers) await tx.objectStore('customers').put(c);
  for (const o of parsed.orders) await tx.objectStore('orders').put(o);
  for (const t of parsed.transactions) await tx.objectStore('transactions').put(t);
  if (parsed.services.length > 0) {
    await tx.objectStore('services').clear();
    for (const s of parsed.services) await tx.objectStore('services').put(s);
  }
  if (parsed.settings) {
    await tx.objectStore('settings').put(parsed.settings);
  }
  await tx.done;

  localStorage.setItem(LEGACY_KEYS.migratedFlag, '1');
  return true;
}
