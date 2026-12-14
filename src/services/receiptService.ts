import type { AppSettings, Order } from '../types';
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_META } from '../types';
import { androidBridge } from '../utils/androidBridge';
import { formatDateID, formatDateTimeID } from '../utils/date';
import { buildEscPosReceiptBase64 } from '../utils/escpos';
import { formatPhoneWA, formatRupiah, padBoth } from '../utils/format';
import { renderReceiptPngDataUrl } from '../utils/receiptCanvas';

export function buildTextReceipt(order: Order, settings: AppSettings): string {
  const width = 32;
  let text = `*${settings.outletName}*\n${settings.outletAddress}\nWA: ${settings.outletPhone}\n`;
  text += `${'='.repeat(width)}\n`;
  text += `Nota     : ${order.invoiceNo}\n`;
  text += `Pelanggan: ${order.customerName || '-'}\n`;
  text += `No. HP   : ${order.customerPhone || '-'}\n`;
  text += `Masuk    : ${formatDateTimeID(order.createdAt)}\n`;
  text += `Selesai  : ${formatDateID(order.dueAt)}\n`;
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
  text += `\nKode Pengambilan: *${order.pickupCode}*\n\n${settings.footerNote}`;
  return text;
}

export function openWhatsAppOrderReceipt(order: Order, settings: AppSettings): boolean {
  const phone = formatPhoneWA(order.customerPhone);
  if (!phone) return false;
  const text = buildTextReceipt(order, settings);
  const url = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
  return true;
}

export function openWhatsAppReadyNotification(order: Order, settings: AppSettings): boolean {
  const phone = formatPhoneWA(order.customerPhone);
  if (!phone) return false;
  const remaining = Math.max(0, order.total - order.paidAmount);
  const msg =
    `Halo *${order.customerName}*,\n\n` +
    `Laundry Anda (*${order.invoiceNo}*) telah *SELESAI* dan siap diambil!\n\n` +
    `Kode Pengambilan: *${order.pickupCode}*\n` +
    `Total Tagihan: *Rp ${formatRupiah(order.total)}* (${PAYMENT_STATUS_META[order.paymentStatus].label})\n` +
    (remaining > 0 ? `Sisa Pembayaran: *Rp ${formatRupiah(remaining)}*\n` : '') +
    `\nMohon tunjukkan kode pengambilan di atas saat mengambil cucian.\nTerima kasih telah mempercayakan cucian Anda pada *${settings.outletName}*!`;

  const url = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  window.open(url, '_blank');
  return true;
}

export async function shareReceiptAsPng(order: Order, settings: AppSettings): Promise<void> {
  const dataUrl = await renderReceiptPngDataUrl(order, settings);
  const base64 = dataUrl.split(',')[1] || '';
  const filename = `nota_${order.invoiceNo}_${order.pickupCode}.png`;
  const caption = `Nota ${settings.outletName} - ${order.invoiceNo} (Kode: ${order.pickupCode})`;

  if (androidBridge.shareImage(base64, filename, caption)) {
    return;
  }

  // Web fallback: navigator.share or direct download
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title: caption, text: caption });
    return;
  }

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function printReceiptViaSystem(order: Order, settings: AppSettings): void {
  const text = buildTextReceipt(order, settings);
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br/>');

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8" />
        <style>
          body { font-family: monospace; font-size: 13px; padding: 16px; color: #111; }
          .receipt { max-width: 320px; margin: 0 auto; white-space: pre-wrap; }
        </style>
      </head>
      <body><div class="receipt">${escaped}</div></body>
    </html>
  `;

  if (!androidBridge.printHtml(html, `Nota_${order.invoiceNo}`)) {
    const win = window.open('', '_blank', 'width=400,height=600');
    if (win) {
      win.document.write(html);
      win.document.close();
      win.focus();
      win.print();
    }
  }
}

export async function printReceiptBluetooth(
  order: Order,
  settings: AppSettings,
  macAddress: string
): Promise<{ ok: boolean; message: string }> {
  const base64 = buildEscPosReceiptBase64(order, settings);
  return androidBridge.printEscPos(macAddress, base64);
}
