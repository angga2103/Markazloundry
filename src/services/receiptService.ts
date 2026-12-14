import type { AppSettings, Order } from '../types';
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_META, WORK_STATUS_META } from '../types';
import { androidBridge } from '../utils/androidBridge';
import { resolveTermsText } from '../utils/constants';
import { formatDateID, formatDateTimeID } from '../utils/date';
import { buildEscPosReceiptBase64 } from '../utils/escpos';
import { formatCurrency, formatPhoneWA, formatRupiah, padBoth } from '../utils/format';
import { buildInvoicePdfHtml, type PdfPaperSize } from '../utils/invoicePdfHtml';
import { renderReceiptPng, type RenderedReceiptPng } from '../utils/receiptCanvas';

const WA_DIVIDER = '━━━━━━━━━━━━━━━━━━';

/**
 * Compact 32-char thermal receipt text (for thermal fallback / monospace preview).
 */
export function buildTextReceipt(order: Order, settings: AppSettings): string {
  const width = 32;
  const termsText = resolveTermsText(settings.footerNote);
  let text = `*${settings.outletName}*\n${settings.outletAddress}\nWA: ${settings.outletPhone}\n`;
  text += `${'='.repeat(width)}\n`;
  text += `Nota     : ${order.invoiceNo}\n`;
  text += `Pelanggan: ${order.customerName || '-'}\n`;
  text += `No. HP   : ${order.customerPhone || '-'}\n`;
  text += `Masuk    : ${formatDateTimeID(order.createdAt)}\n`;
  text += `Selesai  : ${formatDateID(order.dueAt)}\n`;
  text += `Status   : ${WORK_STATUS_META[order.workStatus].label}\n`;
  text += `Bayar    : ${PAYMENT_STATUS_META[order.paymentStatus].label} (${PAYMENT_METHOD_LABELS[order.paymentMethod]})\n`;
  text += `${'-'.repeat(width)}\n`;

  for (const item of order.items) {
    const lineTotal = item.qty * item.price;
    text += `${item.name}\n`;
    text += `${padBoth(`${item.qty} ${item.unit} x ${formatRupiah(item.price)}`, `Rp ${formatRupiah(lineTotal)}`, width)}\n`;
  }

  text += `${'-'.repeat(width)}\n`;
  text += `${padBoth('Subtotal:', `Rp ${formatRupiah(order.subtotal)}`, width)}\n`;
  if (order.discount > 0) {
    text += `${padBoth('Diskon:', `- Rp ${formatRupiah(order.discount)}`, width)}\n`;
  }
  if (order.isExpress && order.expressFee > 0) {
    text += `${padBoth('Biaya Express:', `+ Rp ${formatRupiah(order.expressFee)}`, width)}\n`;
  }
  text += `${'='.repeat(width)}\n`;
  text += `${padBoth('TOTAL:', `Rp ${formatRupiah(order.total)}`, width)}\n`;
  if (order.paidAmount > 0 && order.paidAmount < order.total) {
    text += `${padBoth('Sudah Bayar:', `Rp ${formatRupiah(order.paidAmount)}`, width)}\n`;
    text += `${padBoth('Sisa Tagihan:', `Rp ${formatRupiah(order.total - order.paidAmount)}`, width)}\n`;
  }
  text += `\nKode Pengambilan: *${order.pickupCode}*\n\n${termsText}`;
  return text;
}

/**
 * Clean, hierarchical WhatsApp message (Single Source of Truth from Order & Settings).
 */
export function buildWhatsAppOrderMessage(order: Order, settings: AppSettings): string {
  const outletName = (settings.outletName || 'Markaz Laundry').toUpperCase();
  const termsText = resolveTermsText(settings.footerNote);
  const remaining = Math.max(0, order.total - order.paidAmount);

  const lines: string[] = [
    `*${outletName}*`,
    settings.outletAddress || '-',
    `WA: ${settings.outletPhone || '-'}`,
    '',
    WA_DIVIDER,
    `*INVOICE: ${order.invoiceNo}*`,
    WA_DIVIDER,
    '',
    '👤 *DATA PELANGGAN*',
    `Nama: ${order.customerName || '-'}`,
    `No. HP: ${order.customerPhone || '-'}`,
    '',
    '📅 *INFORMASI PESANAN*',
    `Masuk: ${formatDateTimeID(order.createdAt)}`,
    `Estimasi selesai: ${formatDateID(order.dueAt)}`,
    `Status Cucian: ${WORK_STATUS_META[order.workStatus].label}`,
    `Pembayaran: *${PAYMENT_STATUS_META[order.paymentStatus].label}* (${PAYMENT_METHOD_LABELS[order.paymentMethod]})`,
    '',
    WA_DIVIDER,
    '*RINCIAN LAYANAN*',
    WA_DIVIDER,
  ];

  order.items.forEach((item, index) => {
    const lineTotal = item.qty * item.price;
    lines.push('');
    lines.push(`${index + 1}. ${item.name}`);
    lines.push(`   ${item.qty} ${item.unit} × Rp${formatRupiah(item.price)} = Rp${formatRupiah(lineTotal)}`);
  });

  if (order.notes) {
    lines.push('');
    lines.push(`Catatan: ${order.notes}`);
  }

  lines.push('');
  lines.push(WA_DIVIDER);
  lines.push('*RINGKASAN PEMBAYARAN*');
  lines.push(`Subtotal: Rp${formatRupiah(order.subtotal)}`);
  if (order.discount > 0) {
    lines.push(`Diskon: -Rp${formatRupiah(order.discount)}`);
  }
  if (order.isExpress && order.expressFee > 0) {
    lines.push(`Biaya Express: +Rp${formatRupiah(order.expressFee)}`);
  }
  lines.push(`*TOTAL: Rp${formatRupiah(order.total)}*`);
  if (order.paidAmount > 0 && order.paidAmount < order.total) {
    lines.push(`Sudah Dibayar (DP): Rp${formatRupiah(order.paidAmount)}`);
    lines.push(`*Sisa Tagihan: Rp${formatRupiah(remaining)}*`);
  } else if (order.paymentStatus === 'unpaid') {
    lines.push(`*Sisa Tagihan: Rp${formatRupiah(order.total)}*`);
  }
  lines.push(WA_DIVIDER);
  lines.push('');
  lines.push('🎫 *KODE PENGAMBILAN*');
  lines.push(`*${order.pickupCode}*`);
  lines.push('Scan QR Code pada nota untuk mempermudah proses pengambilan cucian.');
  lines.push('');
  lines.push(`Terima kasih telah mempercayakan cucian Anda kepada ${settings.outletName}. 🙏`);
  lines.push('');
  lines.push(WA_DIVIDER);
  lines.push('⚠️ *INFORMASI PENTING*');
  lines.push('');
  lines.push(termsText);

  return lines.join('\n');
}

export function buildWhatsAppReadyMessage(order: Order, settings: AppSettings): string {
  const outletName = (settings.outletName || 'Markaz Laundry').toUpperCase();
  const termsText = resolveTermsText(settings.footerNote);
  const remaining = Math.max(0, order.total - order.paidAmount);

  const lines: string[] = [
    `*${outletName}*`,
    `WA: ${settings.outletPhone || '-'}`,
    '',
    WA_DIVIDER,
    `*LAUNDRY SIAP DIAMBIL*`,
    WA_DIVIDER,
    '',
    `Halo *${order.customerName}*,`,
    `Pesanan Anda (*${order.invoiceNo}*) telah *SELESAI* dan siap untuk diambil.`,
    '',
    '🎫 *KODE PENGAMBILAN*',
    `*${order.pickupCode}*`,
    '',
    '💳 *STATUS PEMBAYARAN*',
    `Total Tagihan: *${formatCurrency(order.total)}*`,
    `Status: *${PAYMENT_STATUS_META[order.paymentStatus].label}*`,
  ];

  if (remaining > 0) {
    lines.push(`*Sisa Tagihan: ${formatCurrency(remaining)}*`);
  }

  lines.push('');
  lines.push('Mohon tunjukkan kode pengambilan di atas saat mengambil cucian.');
  lines.push(`Terima kasih telah mempercayakan cucian Anda kepada ${settings.outletName}. 🙏`);
  lines.push('');
  lines.push(WA_DIVIDER);
  lines.push('⚠️ *INFORMASI PENTING*');
  lines.push(termsText);

  return lines.join('\n');
}

export function openWhatsAppOrderReceipt(order: Order, settings: AppSettings): boolean {
  const phone = formatPhoneWA(order.customerPhone);
  if (!phone) return false;
  const text = buildWhatsAppOrderMessage(order, settings);
  const url = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
  return true;
}

export function openWhatsAppReadyNotification(order: Order, settings: AppSettings): boolean {
  const phone = formatPhoneWA(order.customerPhone);
  if (!phone) return false;
  const msg = buildWhatsAppReadyMessage(order, settings);
  const url = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  window.open(url, '_blank');
  return true;
}

export async function generateReceiptPngForPreview(
  order: Order,
  settings: AppSettings
): Promise<RenderedReceiptPng> {
  return renderReceiptPng(order, settings);
}

export async function sharePreRenderedPng(
  order: Order,
  settings: AppSettings,
  dataUrl: string
): Promise<'android' | 'webshare' | 'download'> {
  const base64 = dataUrl.split(',')[1] || '';
  const filename = `nota_${order.invoiceNo}_${order.pickupCode}.png`;
  const caption = buildWhatsAppOrderMessage(order, settings);

  if (androidBridge.shareImage(base64, filename, caption)) {
    return 'android';
  }

  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title: `Nota ${order.invoiceNo}`, text: caption });
    return 'webshare';
  }

  downloadPngDataUrl(dataUrl, filename);
  return 'download';
}

export function downloadPngDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function shareReceiptAsPng(order: Order, settings: AppSettings): Promise<void> {
  const rendered = await renderReceiptPng(order, settings);
  await sharePreRenderedPng(order, settings, rendered.dataUrl);
}

export async function printInvoicePdf(
  order: Order,
  settings: AppSettings,
  paperSize: PdfPaperSize = 'A4'
): Promise<void> {
  const html = await buildInvoicePdfHtml(order, settings, paperSize);
  const jobName = `Invoice_${order.invoiceNo}_${paperSize}`;

  if (androidBridge.printHtml(html, jobName)) {
    return;
  }

  // Web fallback using hidden iframe so print dialog opens reliably without popup blockers
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 1500);
    }, 300);
  }
}

export function printReceiptViaSystem(order: Order, settings: AppSettings): void {
  void printInvoicePdf(order, settings, 'A4');
}

export async function printReceiptBluetooth(
  order: Order,
  settings: AppSettings,
  macAddress: string
): Promise<{ ok: boolean; message: string }> {
  const base64 = await buildEscPosReceiptBase64(order, settings);
  return androidBridge.printEscPos(macAddress, base64);
}
