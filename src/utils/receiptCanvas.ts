import QRCode from 'qrcode';
import type { AppSettings, Order } from '../types';
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_META, WORK_STATUS_META } from '../types';
import { resolveTermsText } from './constants';
import { formatDateID, formatDateTimeID } from './date';
import { formatCurrency, formatRupiah } from './format';
import { computeScaledDimensions, loadImageElement } from './imageOptimizer';

const LOGICAL_WIDTH = 540;
const SCALE = 2; // 1080px wide crisp PNG for mobile/WhatsApp
const PAD_X = 32;
const CONTENT_WIDTH = LOGICAL_WIDTH - PAD_X * 2;
const FONT_FAMILY = "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
const MONO_FAMILY = "'Courier New', Courier, monospace";

export interface RenderedReceiptPng {
  dataUrl: string;
  width: number;
  height: number;
  logicalHeight: number;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const raw = String(text || '').trim();
  if (!raw) return [''];
  const paragraphs = raw.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (!current) {
        if (ctx.measureText(word).width <= maxWidth) {
          current = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
        continue;
      }

      const candidate = `${current} ${word}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        if (ctx.measureText(word).width <= maxWidth) {
          current = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

export async function renderReceiptPng(order: Order, settings: AppSettings): Promise<RenderedReceiptPng> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  let logoImg: HTMLImageElement | null = null;
  let logoDrawW = 0;
  let logoDrawH = 0;
  if (settings.logoDataUrl) {
    try {
      logoImg = await loadImageElement(settings.logoDataUrl);
      const scaled = computeScaledDimensions(logoImg.naturalWidth, logoImg.naturalHeight, 76);
      logoDrawW = scaled.width;
      logoDrawH = scaled.height;
    } catch {
      logoImg = null;
    }
  }

  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = 10;
  measureCanvas.height = 10;
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) throw new Error('Canvas context tidak tersedia');

  const outletName = settings.outletName || 'Markaz Laundry';
  const outletAddress = settings.outletAddress || '-';
  const outletPhone = settings.outletPhone || '-';
  const termsText = resolveTermsText(settings.footerNote);
  const thankYouText = `Terima kasih telah mempercayakan cucian Anda kepada ${outletName}.`;

  // --- PASS 1: MEASURE ALL TEXT & LAYOUT ---
  mCtx.font = `700 24px ${FONT_FAMILY}`;
  const outletNameLines = wrapText(mCtx, outletName, CONTENT_WIDTH);

  mCtx.font = `400 14px ${FONT_FAMILY}`;
  const outletAddrLines = wrapText(mCtx, outletAddress, CONTENT_WIDTH);
  const logoBannerExtra = logoImg ? logoDrawH + 28 : 0;
  const headerHeight =
    logoBannerExtra + 28 + outletNameLines.length * 30 + outletAddrLines.length * 20 + 24 + 24;

  const valueMaxW = CONTENT_WIDTH * 0.58;
  mCtx.font = `600 14px ${FONT_FAMILY}`;
  const metaItems: Array<{ label: string; lines: string[] }> = [
    { label: 'Pelanggan', lines: wrapText(mCtx, order.customerName || '-', valueMaxW) },
    { label: 'No. WhatsApp', lines: wrapText(mCtx, order.customerPhone || '-', valueMaxW) },
    { label: 'Tanggal Masuk', lines: [formatDateTimeID(order.createdAt)] },
    { label: 'Estimasi Selesai', lines: [formatDateID(order.dueAt)] },
    { label: 'Status Cucian', lines: [WORK_STATUS_META[order.workStatus].label] },
    {
      label: 'Pembayaran',
      lines: [`${PAYMENT_STATUS_META[order.paymentStatus].label} (${PAYMENT_METHOD_LABELS[order.paymentMethod]})`],
    },
  ];
  const metaHeight = metaItems.reduce((sum, r) => sum + Math.max(1, r.lines.length) * 21 + 6, 0);

  mCtx.font = `600 15px ${FONT_FAMILY}`;
  const measuredItems = order.items.map((item, index) => {
    const titleLines = wrapText(mCtx, `${index + 1}. ${item.name}`, CONTENT_WIDTH);
    const detailLeft = `${item.qty} ${item.unit} × Rp ${formatRupiah(item.price)}`;
    const detailRight = formatCurrency(item.qty * item.price);
    return { titleLines, detailLeft, detailRight };
  });
  const itemsBlockHeight = measuredItems.reduce(
    (sum, it) => sum + it.titleLines.length * 20 + 24 + 10,
    0
  );

  mCtx.font = `400 13px ${FONT_FAMILY}`;
  const notesLines = order.notes ? wrapText(mCtx, `Catatan: ${order.notes}`, CONTENT_WIDTH - 24) : [];
  const notesHeight = notesLines.length > 0 ? notesLines.length * 18 + 26 : 0;

  const remaining = Math.max(0, order.total - order.paidAmount);
  const summaryRowsCount =
    1 +
    (order.discount > 0 ? 1 : 0) +
    (order.isExpress && order.expressFee > 0 ? 1 : 0);
  const partialRowsHeight = order.paidAmount > 0 && order.paidAmount < order.total ? 54 : 0;
  const summaryHeight = summaryRowsCount * 26 + 14 + 54 + partialRowsHeight;

  mCtx.font = `600 14px ${FONT_FAMILY}`;
  const thankYouLines = wrapText(mCtx, thankYouText, CONTENT_WIDTH);
  mCtx.font = `400 12px ${FONT_FAMILY}`;
  const termsLines = wrapText(mCtx, termsText, CONTENT_WIDTH - 24);

  const invoiceBarHeight = 64;
  const sectionHeaderH = 26;
  const qrBlockHeight = 278;
  const footerHeight = thankYouLines.length * 20 + 18 + (termsLines.length * 17 + 26) + 28;

  const logicalHeight =
    headerHeight +
    20 +
    invoiceBarHeight +
    14 +
    metaHeight +
    18 +
    sectionHeaderH +
    itemsBlockHeight +
    notesHeight +
    16 +
    summaryHeight +
    20 +
    qrBlockHeight +
    16 +
    footerHeight;

  // Standard high-contrast black-on-white QR code with 4-module quiet zone
  const qrSizeLogical = 164;
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, order.pickupCode, {
    width: qrSizeLogical * SCALE,
    margin: 4,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#ffffff' },
  });

  // --- PASS 2: DRAW CRISP 2X CANVAS ---
  const canvas = document.createElement('canvas');
  canvas.width = LOGICAL_WIDTH * SCALE;
  canvas.height = Math.ceil(logicalHeight * SCALE);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context tidak tersedia');

  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, LOGICAL_WIDTH, logicalHeight);

  // 1. Purple Header Banner + Business Logo
  const grad = ctx.createLinearGradient(0, 0, LOGICAL_WIDTH, headerHeight);
  grad.addColorStop(0, '#4f46e5');
  grad.addColorStop(1, '#6d28d9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, headerHeight);

  let y = 26;
  if (logoImg) {
    const boxW = logoDrawW + 16;
    const boxH = logoDrawH + 14;
    const boxX = (LOGICAL_WIDTH - boxW) / 2;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(boxX, y, boxW, boxH, 14);
    ctx.fill();
    ctx.drawImage(logoImg, boxX + 8, y + 7, logoDrawW, logoDrawH);
    y += boxH + 22;
  } else {
    y = 32;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 24px ${FONT_FAMILY}`;
  for (const line of outletNameLines) {
    ctx.fillText(line, LOGICAL_WIDTH / 2, y);
    y += 30;
  }

  ctx.fillStyle = '#e0e7ff';
  ctx.font = `400 14px ${FONT_FAMILY}`;
  for (const line of outletAddrLines) {
    ctx.fillText(line, LOGICAL_WIDTH / 2, y);
    y += 20;
  }
  ctx.fillText(`WA: ${outletPhone}`, LOGICAL_WIDTH / 2, y + 2);

  y = headerHeight + 24;

  // 2. Invoice Bar & Payment Status Pill
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748b';
  ctx.font = `600 11px ${FONT_FAMILY}`;
  ctx.fillText('BUKTI TRANSAKSI / NOTA', PAD_X, y);

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 20px ${FONT_FAMILY}`;
  ctx.fillText(order.invoiceNo, PAD_X, y + 24);

  const payMeta = PAYMENT_STATUS_META[order.paymentStatus];
  const badgeColor =
    order.paymentStatus === 'paid' ? '#059669' : order.paymentStatus === 'partial' ? '#d97706' : '#dc2626';
  ctx.font = `700 12px ${FONT_FAMILY}`;
  const badgeText = payMeta.label.toUpperCase();
  const badgeW = Math.max(108, ctx.measureText(badgeText).width + 26);
  ctx.fillStyle = badgeColor;
  ctx.beginPath();
  ctx.roundRect(LOGICAL_WIDTH - PAD_X - badgeW, y - 4, badgeW, 30, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, LOGICAL_WIDTH - PAD_X - badgeW / 2, y + 15);

  y += invoiceBarHeight;

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD_X, y - 10);
  ctx.lineTo(LOGICAL_WIDTH - PAD_X, y - 10);
  ctx.stroke();

  // 3. Metadata Rows
  for (const row of metaItems) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = `400 14px ${FONT_FAMILY}`;
    ctx.fillText(row.label, PAD_X, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = `600 14px ${FONT_FAMILY}`;
    let rowY = y;
    for (const line of row.lines) {
      ctx.fillText(line, LOGICAL_WIDTH - PAD_X, rowY);
      rowY += 21;
    }
    y += Math.max(1, row.lines.length) * 21 + 6;
  }

  y += 4;
  ctx.strokeStyle = '#cbd5e1';
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(PAD_X, y);
  ctx.lineTo(LOGICAL_WIDTH - PAD_X, y);
  ctx.stroke();
  ctx.setLineDash([]);
  y += 22;

  // 4. Rincian Layanan
  ctx.textAlign = 'left';
  ctx.fillStyle = '#4f46e5';
  ctx.font = `700 12px ${FONT_FAMILY}`;
  ctx.fillText('RINCIAN LAYANAN', PAD_X, y);
  y += 20;

  for (const item of measuredItems) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = `600 15px ${FONT_FAMILY}`;
    for (const line of item.titleLines) {
      ctx.fillText(line, PAD_X, y);
      y += 20;
    }
    ctx.fillStyle = '#475569';
    ctx.font = `400 13px ${FONT_FAMILY}`;
    ctx.fillText(item.detailLeft, PAD_X + 16, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 14px ${FONT_FAMILY}`;
    ctx.fillText(item.detailRight, LOGICAL_WIDTH - PAD_X, y);
    y += 24 + 10;
  }

  if (notesLines.length > 0) {
    const boxH = notesLines.length * 18 + 16;
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(PAD_X, y - 6, CONTENT_WIDTH, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = `400 13px ${FONT_FAMILY}`;
    let ny = y + 12;
    for (const line of notesLines) {
      ctx.fillText(line, PAD_X + 12, ny);
      ny += 18;
    }
    y += boxH + 10;
  }

  ctx.strokeStyle = '#cbd5e1';
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(PAD_X, y);
  ctx.lineTo(LOGICAL_WIDTH - PAD_X, y);
  ctx.stroke();
  ctx.setLineDash([]);
  y += 22;

  // 5. Ringkasan Pembayaran
  const drawSummaryLine = (label: string, value: string, color = '#0f172a') => {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = `400 14px ${FONT_FAMILY}`;
    ctx.fillText(label, PAD_X, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = color;
    ctx.font = `600 14px ${FONT_FAMILY}`;
    ctx.fillText(value, LOGICAL_WIDTH - PAD_X, y);
    y += 26;
  };

  drawSummaryLine('Subtotal', formatCurrency(order.subtotal));
  if (order.discount > 0) {
    drawSummaryLine('Diskon', `- ${formatCurrency(order.discount)}`, '#dc2626');
  }
  if (order.isExpress && order.expressFee > 0) {
    drawSummaryLine('Biaya Express', `+ ${formatCurrency(order.expressFee)}`, '#4f46e5');
  }

  y += 4;
  ctx.fillStyle = '#eef2ff';
  ctx.beginPath();
  ctx.roundRect(PAD_X, y, CONTENT_WIDTH, 50, 12);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#312e81';
  ctx.font = `700 17px ${FONT_FAMILY}`;
  ctx.fillText('TOTAL TAGIHAN', PAD_X + 16, y + 31);
  ctx.textAlign = 'right';
  ctx.font = `800 19px ${FONT_FAMILY}`;
  ctx.fillText(formatCurrency(order.total), LOGICAL_WIDTH - PAD_X - 16, y + 31);
  y += 62;

  if (order.paidAmount > 0 && order.paidAmount < order.total) {
    drawSummaryLine('Sudah Dibayar (DP)', formatCurrency(order.paidAmount), '#059669');
    drawSummaryLine('Sisa Tagihan', formatCurrency(remaining), '#dc2626');
  }

  y += 12;

  // 6. KODE PENGAMBILAN -> CODE TEXT -> QR CODE -> INSTRUCTION
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#c7d2fe';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(PAD_X, y, CONTENT_WIDTH, 264, 14);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#475569';
  ctx.font = `700 11px ${FONT_FAMILY}`;
  ctx.fillText('KODE PENGAMBILAN', LOGICAL_WIDTH / 2, y + 24);

  ctx.fillStyle = '#4f46e5';
  ctx.font = `700 28px ${MONO_FAMILY}`;
  ctx.fillText(order.pickupCode, LOGICAL_WIDTH / 2, y + 54);

  ctx.fillStyle = '#ffffff';
  ctx.drawImage(qrCanvas, LOGICAL_WIDTH / 2 - qrSizeLogical / 2, y + 66, qrSizeLogical, qrSizeLogical);

  ctx.fillStyle = '#475569';
  ctx.font = `500 12px ${FONT_FAMILY}`;
  ctx.fillText('Scan QR Code ini saat mengambil cucian Anda.', LOGICAL_WIDTH / 2, y + 250);

  y += 284;

  // 7. Thank You & Terms Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1e293b';
  ctx.font = `600 14px ${FONT_FAMILY}`;
  for (const line of thankYouLines) {
    ctx.fillText(line, LOGICAL_WIDTH / 2, y);
    y += 20;
  }

  y += 6;
  const termsBoxH = termsLines.length * 17 + 20;
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(PAD_X, y, CONTENT_WIDTH, termsBoxH, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#475569';
  ctx.font = `400 12px ${FONT_FAMILY}`;
  let ty = y + 20;
  for (const line of termsLines) {
    ctx.fillText(line, LOGICAL_WIDTH / 2, ty);
    ty += 17;
  }

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
    logicalHeight: Math.ceil(logicalHeight),
  };
}

export async function renderReceiptPngDataUrl(order: Order, settings: AppSettings): Promise<string> {
  const rendered = await renderReceiptPng(order, settings);
  return rendered.dataUrl;
}
