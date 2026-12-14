import QRCode from 'qrcode';
import type { AppSettings, Order } from '../types';
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_META } from '../types';
import { resolveTermsText } from './constants';
import { formatDateID, formatDateTimeID } from './date';
import { formatRupiah, padBoth } from './format';
import { computeScaledDimensions, loadImageElement } from './imageOptimizer';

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

/**
 * Converts an RGBA pixel buffer (with white background) into an ESC/POS GS v 0
 * 1-bit monochrome raster bitmap command compatible with 58mm and 80mm thermal printers.
 */
export function rgbaToEscPosRaster(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 175
): number[] {
  const widthBytes = Math.ceil(width / 8);
  const xL = widthBytes & 0xff;
  const xH = (widthBytes >> 8) & 0xff;
  const yL = height & 0xff;
  const yH = (height >> 8) & 0xff;

  const cmd: number[] = [GS, 0x76, 0x30, 0x00, xL, xH, yL, yH];

  for (let y = 0; y < height; y++) {
    for (let bx = 0; bx < widthBytes; bx++) {
      let byteVal = 0;
      for (let bit = 0; bit < 8; bit++) {
        const x = bx * 8 + bit;
        if (x < width) {
          const idx = (y * width + x) * 4;
          const a = rgba[idx + 3] / 255;
          // Alpha composite over white paper
          const r = rgba[idx] * a + 255 * (1 - a);
          const g = rgba[idx + 1] * a + 255 * (1 - a);
          const b = rgba[idx + 2] * a + 255 * (1 - a);
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (lum < threshold) {
            byteVal |= 1 << (7 - bit);
          }
        }
      }
      cmd.push(byteVal);
    }
  }
  return cmd;
}

/**
 * Native ESC/POS QR command (GS ( k) fallback when DOM canvas is unavailable.
 */
export function buildNativeEscPosQrBytes(data: string, moduleSize = 6): number[] {
  const payload = encodeAsciiSafe(data);
  const pLen = payload.length + 3;
  const pL = pLen & 0xff;
  const pH = (pLen >> 8) & 0xff;

  return [
    // Model 2
    GS, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00,
    // Module size
    GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, moduleSize,
    // Error correction M (49)
    GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31,
    // Store data
    GS, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30, ...payload,
    // Print symbol
    GS, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30,
  ];
}

async function logoToEscPosRaster(dataUrl: string, maxDotsWidth: number): Promise<number[]> {
  if (typeof document === 'undefined') return [];
  try {
    const img = await loadImageElement(dataUrl);
    const scaled = computeScaledDimensions(img.naturalWidth, img.naturalHeight, maxDotsWidth);
    const w = Math.max(8, Math.min(maxDotsWidth, scaled.width));
    const h = Math.max(8, Math.min(180, scaled.height));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return [];

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    return rgbaToEscPosRaster(imgData.data, w, h, 185);
  } catch {
    return [];
  }
}

async function qrToEscPosRaster(code: string, sizeDots: number): Promise<number[]> {
  if (typeof document === 'undefined') {
    return buildNativeEscPosQrBytes(code, sizeDots >= 240 ? 7 : 6);
  }
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, code, {
    width: sizeDots,
    margin: 4,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#ffffff' },
  });
  const ctx = qrCanvas.getContext('2d');
  if (!ctx) return buildNativeEscPosQrBytes(code, 6);
  const imgData = ctx.getImageData(0, 0, qrCanvas.width, qrCanvas.height);
  return rgbaToEscPosRaster(imgData.data, qrCanvas.width, qrCanvas.height, 128);
}

export async function buildEscPosReceiptBase64(order: Order, settings: AppSettings): Promise<string> {
  const is80mm = settings.printerWidth === 80;
  const width = is80mm ? 48 : 32;
  const divider = '-'.repeat(width);
  const heavyDivider = '='.repeat(width);

  const logoRaster = settings.logoDataUrl
    ? await logoToEscPosRaster(settings.logoDataUrl, is80mm ? 280 : 200)
    : [];
  const qrRaster = await qrToEscPosRaster(order.pickupCode, is80mm ? 240 : 200);

  const bytes: number[] = [
    ESC, 0x40, // Initialize printer
    ESC, 0x61, 0x01, // Center align
  ];

  if (logoRaster.length > 0) {
    bytes.push(...logoRaster, ...encodeAsciiSafe('\n'));
  }

  bytes.push(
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
    ...encodeAsciiSafe(`${divider}\n`)
  );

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
    ...encodeAsciiSafe(`${order.pickupCode}\n\n`),
    GS, 0x21, 0x00,
    ESC, 0x45, 0x00,
    ...qrRaster,
    ...encodeAsciiSafe('\nScan QR Code ini saat\nmengambil cucian Anda.\n\n'),
    ...encodeAsciiSafe(`${resolveTermsText(settings.footerNote)}\n\n\n`),
    GS, 0x56, 0x42, 0x00 // Partial cut
  );

  const uint8 = new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < uint8.length; i++) {
    binary += String.fromCharCode(uint8[i]);
  }
  return btoa(binary);
}
