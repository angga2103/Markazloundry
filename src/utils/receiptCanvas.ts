import QRCode from 'qrcode';
import type { AppSettings, Order } from '../types';
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_META, WORK_STATUS_META } from '../types';
import { formatDateID, formatDateTimeID } from './date';
import { formatCurrency, formatRupiah } from './format';

export async function renderReceiptPngDataUrl(order: Order, settings: AppSettings): Promise<string> {
  const width = 680;
  const padX = 40;
  const lineHeight = 32;

  // Estimate dynamic height
  const itemLines = order.items.length * 56;
  const extraRows = (order.discount > 0 ? 34 : 0) + (order.isExpress ? 34 : 0) + (order.paidAmount > 0 && order.paidAmount < order.total ? 68 : 0);
  const height = 660 + itemLines + extraRows;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context tidak tersedia');

  // Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Top Indigo Banner
  ctx.fillStyle = '#4f46e5';
  ctx.fillRect(0, 0, width, 130);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(settings.outletName, width / 2, 54);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#e0e7ff';
  ctx.fillText(settings.outletAddress, width / 2, 84);
  ctx.fillText(`WhatsApp: ${settings.outletPhone}`, width / 2, 110);

  let y = 170;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(`NOTA ${order.invoiceNo}`, padX, y);

  // Payment Status Badge
  const payMeta = PAYMENT_STATUS_META[order.paymentStatus];
  const badgeColor =
    order.paymentStatus === 'paid' ? '#10b981' : order.paymentStatus === 'partial' ? '#f59e0b' : '#ef4444';
  ctx.fillStyle = badgeColor;
  ctx.beginPath();
  ctx.roundRect(width - padX - 155, y - 24, 155, 32, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText(payMeta.label.toUpperCase(), width - padX - 77, y - 2);

  y += 38;
  ctx.textAlign = 'left';
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#334155';
  const metaRows: Array<[string, string]> = [
    ['Pelanggan', order.customerName],
    ['No. WA', order.customerPhone || '-'],
    ['Tgl Masuk', formatDateTimeID(order.createdAt)],
    ['Est. Selesai', formatDateID(order.dueAt)],
    ['Status Cucian', WORK_STATUS_META[order.workStatus].label],
    ['Metode Bayar', PAYMENT_METHOD_LABELS[order.paymentMethod]],
  ];

  for (const [k, v] of metaRows) {
    ctx.fillStyle = '#64748b';
    ctx.fillText(k, padX, y);
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'right';
    ctx.fillText(v, width - padX, y);
    ctx.textAlign = 'left';
    y += lineHeight;
  }

  // Dashed divider
  y += 8;
  ctx.strokeStyle = '#cbd5e1';
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  ctx.setLineDash([]);
  y += 30;

  // Items
  for (const item of order.items) {
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(item.name, padX, y);
    y += 24;
    ctx.fillStyle = '#475569';
    ctx.font = '17px sans-serif';
    ctx.fillText(`${item.qty} ${item.unit} x Rp ${formatRupiah(item.price)}`, padX, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(formatCurrency(item.qty * item.price), width - padX, y);
    ctx.textAlign = 'left';
    y += 32;
  }

  // Divider
  ctx.strokeStyle = '#cbd5e1';
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  ctx.setLineDash([]);
  y += 30;

  // Totals
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#475569';
  ctx.fillText('Subtotal', padX, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f172a';
  ctx.fillText(formatCurrency(order.subtotal), width - padX, y);
  ctx.textAlign = 'left';
  y += 32;

  if (order.discount > 0) {
    ctx.fillStyle = '#475569';
    ctx.fillText('Diskon', padX, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#dc2626';
    ctx.fillText(`- ${formatCurrency(order.discount)}`, width - padX, y);
    ctx.textAlign = 'left';
    y += 32;
  }

  if (order.isExpress && order.expressFee > 0) {
    ctx.fillStyle = '#475569';
    ctx.fillText('Biaya Express', padX, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#4f46e5';
    ctx.fillText(`+ ${formatCurrency(order.expressFee)}`, width - padX, y);
    ctx.textAlign = 'left';
    y += 32;
  }

  // Grand total box
  ctx.fillStyle = '#eef2ff';
  ctx.beginPath();
  ctx.roundRect(padX, y - 6, width - padX * 2, 52, 12);
  ctx.fill();
  ctx.fillStyle = '#312e81';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('TOTAL TAGIHAN', padX + 16, y + 28);
  ctx.textAlign = 'right';
  ctx.fillText(formatCurrency(order.total), width - padX - 16, y + 28);
  ctx.textAlign = 'left';
  y += 66;

  if (order.paidAmount > 0 && order.paidAmount < order.total) {
    ctx.font = '18px sans-serif';
    ctx.fillStyle = '#059669';
    ctx.fillText('Sudah Dibayar (DP)', padX, y);
    ctx.textAlign = 'right';
    ctx.fillText(formatCurrency(order.paidAmount), width - padX, y);
    ctx.textAlign = 'left';
    y += 30;
    ctx.fillStyle = '#dc2626';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('Sisa Tagihan', padX, y);
    ctx.textAlign = 'right';
    ctx.fillText(formatCurrency(order.total - order.paidAmount), width - padX, y);
    ctx.textAlign = 'left';
    y += 34;
  }

  // QR Code & Pickup Code
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, order.pickupCode, {
    width: 150,
    margin: 1,
    color: { dark: '#1e1b4b', light: '#ffffff' },
  });
  ctx.drawImage(qrCanvas, width / 2 - 75, y, 150, 150);
  y += 174;

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = '15px sans-serif';
  ctx.fillText('KODE PENGAMBILAN', width / 2, y);
  y += 32;
  ctx.fillStyle = '#4f46e5';
  ctx.font = 'bold 30px monospace';
  ctx.fillText(order.pickupCode, width / 2, y);
  y += 34;

  ctx.fillStyle = '#64748b';
  ctx.font = '15px sans-serif';
  const noteText = settings.footerNote.slice(0, 75);
  ctx.fillText(noteText, width / 2, y);

  return canvas.toDataURL('image/png');
}
