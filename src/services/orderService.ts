import { getDB } from '../db/database';
import type {
  ActivityLogEntry,
  AppSettings,
  Customer,
  Order,
  OrderItem,
  PaymentMethod,
  PaymentStatus,
  Transaction,
  WorkStatus,
} from '../types';
import { toLocalDateString, toLocalDateTimeString } from '../utils/date';
import { generateId, generateInvoiceNo, generateUniquePickupCode } from '../utils/format';

export function computeOrderTotals(
  items: OrderItem[],
  discount: number,
  isExpress: boolean,
  expressFeeAmount: number,
  paidAmountRaw: number
) {
  const subtotal = items.reduce((sum, item) => sum + item.qty * item.price, 0);
  const cleanDiscount = Math.max(0, Number(discount) || 0);
  const expressFee = isExpress ? Math.max(0, Number(expressFeeAmount) || 0) : 0;
  const total = Math.max(0, subtotal - cleanDiscount + expressFee);
  const paidAmount = Math.min(total, Math.max(0, Number(paidAmountRaw) || 0));

  let paymentStatus: PaymentStatus = 'unpaid';
  if (total === 0 || paidAmount >= total) {
    paymentStatus = 'paid';
  } else if (paidAmount > 0) {
    paymentStatus = 'partial';
  }

  return {
    subtotal,
    discount: cleanDiscount,
    expressFee,
    total,
    paidAmount,
    paymentStatus,
  };
}

export interface SaveOrderInput {
  id?: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  items: OrderItem[];
  discount: number;
  isExpress: boolean;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  notes: string;
  createdAt: string;
  dueAt: string;
  workStatus?: WorkStatus;
}

export async function saveOrderWithSync(input: SaveOrderInput, settings: AppSettings): Promise<{ order: Order; customer: Customer }> {
  const db = await getDB();
  const now = toLocalDateTimeString(new Date());
  const allCustomers = await db.getAll('customers');
  const allOrders = await db.getAll('orders');
  const existingOrder = input.id ? allOrders.find((o) => o.id === input.id) : undefined;

  const trimmedName = input.customerName.trim();
  const trimmedPhone = input.customerPhone.trim();

  // Resolve or create customer record cleanly
  let customer =
    (input.customerId ? allCustomers.find((c) => c.id === input.customerId) : undefined) ||
    allCustomers.find(
      (c) =>
        c.name.toLowerCase() === trimmedName.toLowerCase() &&
        (c.phone === trimmedPhone || !c.phone || !trimmedPhone)
    );

  if (!customer) {
    customer = {
      id: generateId('cust'),
      name: trimmedName,
      phone: trimmedPhone,
      address: input.customerAddress?.trim() || '',
      notes: '',
      createdAt: now,
      updatedAt: now,
    };
  } else {
    customer = {
      ...customer,
      name: trimmedName,
      phone: trimmedPhone || customer.phone,
      address: input.customerAddress?.trim() || customer.address,
      updatedAt: now,
    };
  }

  const totals = computeOrderTotals(
    input.items,
    input.discount,
    input.isExpress,
    settings.expressFee,
    input.paidAmount
  );

  const existingCodes = new Set(allOrders.map((o) => o.pickupCode));
  const createdLocal = toLocalDateTimeString(input.createdAt || now);
  const createdDate = toLocalDateString(createdLocal);
  const todayOrderCount = allOrders.filter((o) => toLocalDateString(o.createdAt) === createdDate).length;

  const order: Order = {
    id: existingOrder?.id || generateId('ord'),
    invoiceNo: existingOrder?.invoiceNo || generateInvoiceNo(todayOrderCount, createdDate),
    pickupCode: existingOrder?.pickupCode || generateUniquePickupCode(existingCodes),
    customerId: customer.id,
    customerName: customer.name,
    customerPhone: customer.phone,
    items: input.items,
    subtotal: totals.subtotal,
    discount: totals.discount,
    expressFee: totals.expressFee,
    isExpress: input.isExpress,
    total: totals.total,
    paidAmount: totals.paidAmount,
    paymentStatus: totals.paymentStatus,
    paymentMethod: input.paymentMethod,
    workStatus: input.workStatus || existingOrder?.workStatus || 'queued',
    notes: input.notes.trim(),
    createdAt: createdLocal,
    dueAt: input.dueAt || createdDate,
    paidAt:
      totals.paymentStatus === 'paid'
        ? existingOrder?.paidAt || now
        : totals.paidAmount > 0
          ? existingOrder?.paidAt || now
          : undefined,
    pickedUpAt:
      (input.workStatus || existingOrder?.workStatus) === 'picked_up'
        ? existingOrder?.pickedUpAt || now
        : undefined,
    updatedAt: now,
  };

  // Sync linked cashflow transaction accurately
  const allTx = await db.getAll('transactions');
  const linkedTxList = allTx.filter((t) => t.orderId === order.id && t.type === 'income');

  const txDb = db.transaction(['customers', 'orders', 'transactions'], 'readwrite');
  await txDb.objectStore('customers').put(customer);
  await txDb.objectStore('orders').put(order);

  // Replace linked income transactions with exact synced cash received
  for (const oldTx of linkedTxList) {
    await txDb.objectStore('transactions').delete(oldTx.id);
  }
  if (order.paidAmount > 0) {
    const label = order.paymentStatus === 'paid' ? 'Pelunasan' : 'DP';
    const syncedTx: Transaction = {
      id: `tx_${order.id}`,
      orderId: order.id,
      date: toLocalDateString(order.paidAt || order.createdAt),
      type: 'income',
      category: 'Pendapatan Laundry',
      amount: order.paidAmount,
      method: order.paymentMethod,
      note: `${label} ${order.invoiceNo} - ${order.customerName}`,
      createdAt: now,
    };
    await txDb.objectStore('transactions').put(syncedTx);
  }

  await txDb.done;
  return { order, customer };
}

export async function recordOrderPayment(
  orderId: string,
  addPaymentAmount: number,
  method: PaymentMethod
): Promise<Order | null> {
  const db = await getDB();
  const order = await db.get('orders', orderId);
  if (!order) return null;

  const now = toLocalDateTimeString(new Date());
  const newPaid = Math.min(order.total, Math.max(0, order.paidAmount + addPaymentAmount));
  const paymentStatus: PaymentStatus =
    newPaid >= order.total ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';

  const updated: Order = {
    ...order,
    paidAmount: newPaid,
    paymentStatus,
    paymentMethod: method,
    paidAt: newPaid > 0 ? now : undefined,
    updatedAt: now,
  };

  const allTx = await db.getAll('transactions');
  const linkedTx = allTx.filter((t) => t.orderId === order.id && t.type === 'income');

  const txDb = db.transaction(['orders', 'transactions'], 'readwrite');
  await txDb.objectStore('orders').put(updated);
  for (const oldTx of linkedTx) {
    await txDb.objectStore('transactions').delete(oldTx.id);
  }
  if (updated.paidAmount > 0) {
    const label = updated.paymentStatus === 'paid' ? 'Pelunasan' : 'DP';
    await txDb.objectStore('transactions').put({
      id: `tx_${updated.id}`,
      orderId: updated.id,
      date: toLocalDateString(now),
      type: 'income',
      category: 'Pendapatan Laundry',
      amount: updated.paidAmount,
      method,
      note: `${label} ${updated.invoiceNo} - ${updated.customerName}`,
      createdAt: now,
    });
  }
  await txDb.done;
  return updated;
}

export async function updateOrderWorkStatus(orderId: string, workStatus: WorkStatus): Promise<Order | null> {
  const db = await getDB();
  const order = await db.get('orders', orderId);
  if (!order) return null;

  const now = toLocalDateTimeString(new Date());
  const updated: Order = {
    ...order,
    workStatus,
    pickedUpAt: workStatus === 'picked_up' ? now : undefined,
    updatedAt: now,
  };
  await db.put('orders', updated);
  return updated;
}

export async function deleteOrderWithSync(orderId: string): Promise<void> {
  const db = await getDB();
  const allTx = await db.getAll('transactions');
  const linked = allTx.filter((t) => t.orderId === orderId);

  const txDb = db.transaction(['orders', 'transactions'], 'readwrite');
  await txDb.objectStore('orders').delete(orderId);
  for (const t of linked) {
    await txDb.objectStore('transactions').delete(t.id);
  }
  await txDb.done;
}

export async function cleanupPickedUpOrders(olderThanDays: number): Promise<number> {
  const db = await getDB();
  const orders = await db.getAll('orders');
  const nowMs = Date.now();
  const toDelete = orders.filter((o) => {
    if (o.workStatus !== 'picked_up') return false;
    if (olderThanDays <= 0) return true;
    const refTime = new Date(o.pickedUpAt || o.createdAt).getTime();
    const diffDays = (nowMs - refTime) / (1000 * 60 * 60 * 24);
    return diffDays > olderThanDays;
  });

  if (toDelete.length === 0) return 0;
  const txDb = db.transaction('orders', 'readwrite');
  for (const o of toDelete) {
    await txDb.store.delete(o.id);
  }
  await txDb.done;
  return toDelete.length;
}

export async function findOrderByPickupCode(rawCode: string): Promise<Order | null> {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) return null;
  const db = await getDB();
  const orders = await db.getAll('orders');
  return orders.find((o) => o.pickupCode.trim().toUpperCase() === normalized) || null;
}

export interface ConfirmPickupResult {
  ok: boolean;
  reason?: 'NOT_FOUND' | 'ALREADY_PICKED_UP';
  order?: Order;
}

/**
 * Atomically confirms order pickup inside a single IndexedDB readwrite transaction
 * to prevent duplicate / concurrent double-pickup.
 */
export async function confirmOrderPickup(options: {
  orderId: string;
  cashierName: string;
  settleRemainingMethod?: PaymentMethod;
}): Promise<ConfirmPickupResult> {
  const db = await getDB();
  const now = toLocalDateTimeString(new Date());
  const actor = options.cashierName.trim() || 'Kasir';

  const txDb = db.transaction(['orders', 'transactions', 'activity_logs'], 'readwrite');
  const orderStore = txDb.objectStore('orders');
  const txStore = txDb.objectStore('transactions');
  const logStore = txDb.objectStore('activity_logs');

  const current = await orderStore.get(options.orderId);
  if (!current) {
    await txDb.done;
    return { ok: false, reason: 'NOT_FOUND' };
  }

  if (current.workStatus === 'picked_up') {
    await txDb.done;
    return { ok: false, reason: 'ALREADY_PICKED_UP', order: current };
  }

  let updatedPaidAmount = current.paidAmount;
  let updatedPayStatus = current.paymentStatus;
  let updatedPayMethod = current.paymentMethod;
  let updatedPaidAt = current.paidAt;

  if (options.settleRemainingMethod && current.paymentStatus !== 'paid') {
    updatedPaidAmount = current.total;
    updatedPayStatus = 'paid';
    updatedPayMethod = options.settleRemainingMethod;
    updatedPaidAt = now;

    // Sync income transaction inside the same atomic transaction
    const existingTx = await txStore.get(`tx_${current.id}`);
    const syncedTx: Transaction = {
      id: `tx_${current.id}`,
      orderId: current.id,
      date: toLocalDateString(now),
      type: 'income',
      category: 'Pendapatan Laundry',
      amount: current.total,
      method: updatedPayMethod,
      note: `Pelunasan ${current.invoiceNo} - ${current.customerName}`,
      createdAt: existingTx?.createdAt || now,
    };
    await txStore.put(syncedTx);
  }

  const pickupNote =
    options.settleRemainingMethod && current.paymentStatus !== 'paid'
      ? `Pengambilan dikonfirmasi & dilunasi via ${updatedPayMethod.toUpperCase()}`
      : 'Pengambilan cucian dikonfirmasi';

  const updatedOrder: Order = {
    ...current,
    paidAmount: updatedPaidAmount,
    paymentStatus: updatedPayStatus,
    paymentMethod: updatedPayMethod,
    paidAt: updatedPaidAt,
    workStatus: 'picked_up',
    pickedUpAt: now,
    pickedUpBy: actor,
    activityLog: [
      ...(current.activityLog || []),
      {
        action: 'PICKUP_CONFIRMED',
        actor,
        at: now,
        note: pickupNote,
      },
    ],
    updatedAt: now,
  };

  const logEntry: ActivityLogEntry = {
    id: generateId('log'),
    orderId: current.id,
    invoiceNo: current.invoiceNo,
    pickupCode: current.pickupCode,
    action: 'PICKUP_CONFIRMED',
    actor,
    timestamp: now,
    details: `${pickupNote} (${current.customerName})`,
  };

  await orderStore.put(updatedOrder);
  await logStore.put(logEntry);
  await txDb.done;

  return { ok: true, order: updatedOrder };
}
