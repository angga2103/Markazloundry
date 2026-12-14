import type { AppSettings, Order } from '../types';
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_META } from '../types';
import { resolveTermsText } from './constants';
import { formatDateID, formatDateTimeID } from './date';
import { formatRupiah, padBoth } from './format';

const ESC = 0x1b;
const GS = 0x1d;

function encodeAsciiSafe(text: string): number[] {
  const normalized = text
    .replace(/[•·]/g, '-')
    .replace(/[²]/g, '2')
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7E\n]/g, ' ');
  const bytes: number[] = [];
  for (let i = 0; i < normalized.length; i++) {
    bytes.push(normalized.charCodeAt(i) & 0xff);
  }
  return bytes;
}

export function buildEscPosReceiptBase64(order: Order, settings: AppSettings): string {
  const width = settings.printerWidth === 80 ? 48 : 32;
  const divider = '-'.repeat(width);
  const heavyDivider = '='.repeat(width);

  const bytes: number[] = [
    ESC, 0x40, // Initialize printer
    ESC, 0x61, 0x01, // Center align
    ESC, 0x45, 0x01, // Bold ON
    GS, 0x21, 0x11, // Double width & height
    ...encodeAsciiSafe(`${settings.outletName}\n`),
    GS, 0x21, 0x00, // Normal size
    ESC, 0x45, 0x00, // Bold OFF
    ...encodeAsciiSafe(`${settings.outletAddress}\n`),
    ...encodeAsciiSafe(`WA: ${settings.outletPhone}\n`),
    ...encodeAsciiSafe(`${heavyDivider}\n`),

    ESC, 0x61, 0x00, // Left align
    ...encodeAsciiSafe(`No Nota  : ${order.invoiceNo}\n`),
    ...encodeAsciiSafe(`Pelanggan: ${order.customerName}\n`),
    ...encodeAsciiSafe(`No. HP   : ${order.customerPhone || '-'}\n`),
    ...encodeAsciiSafe(`Masuk    : ${formatDateTimeID(order.createdAt)}\n`),
    ...encodeAsciiSafe(`Selesai  : ${formatDateID(order.dueAt)}\n`),
    ...encodeAsciiSafe(`Bayar    : ${PAYMENT_STATUS_META[order.paymentStatus].label} (${PAYMENT_METHOD_LABELS[order.paymentMethod]})\n`),
    ...encodeAsciiSafe(`${divider}\n`),
  ];

  for (const item of order.items) {
    const lineTotal = item.qty * item.price;
    bytes.push(...encodeAsciiSafe(`${item.name}\n`));
    bytes.push(
      ...encodeAsciiSafe(
        `${padBoth(`${item.qty} ${item.unit} x ${formatRupiah(item.price)}`, `Rp ${formatRupiah(lineTotal)}`, width)}\n`
      )
    );
  }

  bytes.push(...encodeAsciiSafe(`${divider}\n`));
  bytes.push(...encodeAsciiSafe(`${padBoth('Subtotal:', `Rp ${formatRupiah(order.subtotal)}`, width)}\n`));
  if (order.discount > 0) {
    bytes.push(...encodeAsciiSafe(`${padBoth('Diskon:', `- Rp ${formatRupiah(order.discount)}`, width)}\n`));
  }
  if (order.isExpress && order.expressFee > 0) {
    bytes.push(...encodeAsciiSafe(`${padBoth('Express:', `+ Rp ${formatRupiah(order.expressFee)}`, width)}\n`));
  }
  bytes.push(...encodeAsciiSafe(`${heavyDivider}\n`));
  bytes.push(ESC, 0x45, 0x01); // Bold ON
  bytes.push(...encodeAsciiSafe(`${padBoth('TOTAL:', `Rp ${formatRupiah(order.total)}`, width)}\n`));
  if (order.paidAmount > 0 && order.paidAmount < order.total) {
    bytes.push(...encodeAsciiSafe(`${padBoth('Dibayar:', `Rp ${formatRupiah(order.paidAmount)}`, width)}\n`));
    bytes.push(
      ...encodeAsciiSafe(
        `${padBoth('Sisa Tagihan:', `Rp ${formatRupiah(order.total - order.paidAmount)}`, width)}\n`
      )
    );
  }
  bytes.push(ESC, 0x45, 0x00); // Bold OFF
  bytes.push(...encodeAsciiSafe(`${divider}\n`));

  bytes.push(
    ESC, 0x61, 0x01, // Center
    ...encodeAsciiSafe('KODE PENGAMBILAN\n'),
    ESC, 0x45, 0x01,
    GS, 0x21, 0x11,
    ...encodeAsciiSafe(`${order.pickupCode}\n`),
    GS, 0x21, 0x00,
    ESC, 0x45, 0x00,
    ...encodeAsciiSafe(`${resolveTermsText(settings.footerNote)}\n\n\n`),
    GS, 0x56, 0x42, 0x00 // Partial cut (ignored safely on printers without cutter)
  );

  const uint8 = new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < uint8.length; i++) {
    binary += String.fromCharCode(uint8[i]);
  }
  return btoa(binary);
}
