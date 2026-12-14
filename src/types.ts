export type WorkStatus = 'queued' | 'washing' | 'ironing' | 'ready' | 'picked_up';
export type PaymentStatus = 'unpaid' | 'partial' | 'paid';
export type PaymentMethod = 'cash' | 'qris' | 'transfer';
export type ServiceUnit = 'Kg' | 'Pcs' | 'm²' | 'Paket';

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface LaundryService {
  id: string;
  name: string;
  unit: ServiceUnit;
  price: number;
  defaultDurationHours: number;
  isActive: boolean;
}

export interface OrderItem {
  serviceId?: string;
  name: string;
  qty: number;
  unit: ServiceUnit;
  price: number;
}

export interface OrderActivity {
  action: string;
  actor: string;
  at: string;
  note?: string;
}

export interface ActivityLogEntry {
  id: string;
  orderId: string;
  invoiceNo: string;
  pickupCode: string;
  action: 'PICKUP_CONFIRMED' | 'PAYMENT_RECORDED' | 'STATUS_CHANGED';
  actor: string;
  timestamp: string;
  details: string;
}

export interface Order {
  id: string;
  invoiceNo: string;
  pickupCode: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  expressFee: number;
  isExpress: boolean;
  total: number;
  paidAmount: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  workStatus: WorkStatus;
  notes: string;
  createdAt: string; // Local ISO-like YYYY-MM-DDTHH:mm
  dueAt: string; // Local YYYY-MM-DDTHH:mm or YYYY-MM-DD
  paidAt?: string;
  pickedUpAt?: string;
  pickedUpBy?: string;
  activityLog?: OrderActivity[];
  updatedAt: string;
}

export type TransactionType = 'income' | 'expense';

export interface Transaction {
  id: string;
  orderId?: string;
  date: string; // Local YYYY-MM-DD
  type: TransactionType;
  category: string;
  amount: number;
  method: PaymentMethod;
  note: string;
  createdAt: string;
}

export interface AppSettings {
  id: 'app_settings';
  outletName: string;
  outletAddress: string;
  outletPhone: string;
  logoDataUrl?: string;
  cashierName?: string;
  footerNote: string;
  expressFee: number;
  expressDurationHours: number;
  defaultDurationHours: number;
  theme: 'light' | 'dark';
  pinEnabled: boolean;
  pinCode: string;
  printerWidth: 58 | 80;
  savedPrinterAddress?: string;
  savedPrinterName?: string;
  lastBackupAt?: string;
  lastBackupOrderCount?: number;
}

export type AppTab = 'dashboard' | 'pos' | 'orders' | 'finance' | 'more';

export const WORK_STATUS_META: Record<
  WorkStatus,
  { label: string; shortLabel: string; badgeClass: string; next?: WorkStatus; nextLabel?: string }
> = {
  queued: {
    label: 'Antrean',
    shortLabel: 'Antrean',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    next: 'washing',
    nextLabel: 'Mulai Cuci',
  },
  washing: {
    label: 'Proses Cuci',
    shortLabel: 'Cuci',
    badgeClass: 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300',
    next: 'ironing',
    nextLabel: 'Setrika',
  },
  ironing: {
    label: 'Proses Setrika',
    shortLabel: 'Setrika',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300',
    next: 'ready',
    nextLabel: 'Siap Ambil',
  },
  ready: {
    label: 'Siap Diambil',
    shortLabel: 'Siap',
    badgeClass: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300',
    next: 'picked_up',
    nextLabel: 'Sudah Diambil',
  },
  picked_up: {
    label: 'Sudah Diambil',
    shortLabel: 'Selesai',
    badgeClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
  },
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; badgeClass: string }> = {
  unpaid: {
    label: 'Belum Lunas',
    badgeClass: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
  },
  partial: {
    label: 'DP / Sebagian',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300',
  },
  paid: {
    label: 'Lunas',
    badgeClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
  },
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Tunai',
  qris: 'QRIS',
  transfer: 'Transfer',
};

export const EXPENSE_CATEGORIES = [
  'Deterjen & Pewangi',
  'Listrik & Air',
  'Gas & Setrika',
  'Gaji Karyawan',
  'Sewa Tempat',
  'Perawatan Mesin',
  'Lainnya',
] as const;
