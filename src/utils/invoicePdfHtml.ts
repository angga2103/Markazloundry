import QRCode from 'qrcode';
import type { AppSettings, Order } from '../types';
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_META, WORK_STATUS_META } from '../types';
import { resolveTermsText, THANK_YOU_TEXT } from './constants';
import { formatDateID, formatDateTimeID } from './date';
import { formatCurrency } from './format';

export type PdfPaperSize = 'A4' | 'A5';

function escapeHtml(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function buildInvoicePdfHtml(
  order: Order,
  settings: AppSettings,
  paperSize: PdfPaperSize = 'A4'
): Promise<string> {
  const qrDataUrl = await QRCode.toDataURL(order.pickupCode, {
    width: 220,
    margin: 4,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#ffffff' },
  });

  const isA5 = paperSize === 'A5';
  const pageSizeCss = isA5 ? 'A5 portrait' : 'A4 portrait';
  const pageMargin = isA5 ? '9mm' : '14mm';
  const baseFont = isA5 ? '10.5px' : '12px';
  const h1Size = isA5 ? '18px' : '22px';
  const invoiceTitleSize = isA5 ? '20px' : '26px';

  const outletName = settings.outletName || 'Markaz Laundry';
  const outletAddress = settings.outletAddress || '-';
  const outletPhone = settings.outletPhone || '-';
  const termsText = resolveTermsText(settings.footerNote);
  const remaining = Math.max(0, order.total - order.paidAmount);

  const payBadgeBg =
    order.paymentStatus === 'paid' ? '#ecfdf5' : order.paymentStatus === 'partial' ? '#fffbeb' : '#fef2f2';
  const payBadgeText =
    order.paymentStatus === 'paid' ? '#065f46' : order.paymentStatus === 'partial' ? '#92400e' : '#991b1b';
  const payBadgeBorder =
    order.paymentStatus === 'paid' ? '#a7f3d0' : order.paymentStatus === 'partial' ? '#fde68a' : '#fecaca';

  const itemRowsHtml = order.items
    .map((item, idx) => {
      const sub = item.qty * item.price;
      return `
        <tr>
          <td class="col-no">${idx + 1}</td>
          <td class="col-name">${escapeHtml(item.name)}</td>
          <td class="col-qty">${item.qty}</td>
          <td class="col-unit">${escapeHtml(item.unit)}</td>
          <td class="col-price">${formatCurrency(item.price)}</td>
          <td class="col-sub">${formatCurrency(sub)}</td>
        </tr>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Invoice ${escapeHtml(order.invoiceNo)} - ${escapeHtml(outletName)}</title>
  <style>
    @page {
      size: ${pageSizeCss};
      margin: ${pageMargin};
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: 'Segoe UI', Roboto, Arial, sans-serif;
      font-size: ${baseFont};
      line-height: 1.45;
    }
    .sheet {
      width: 100%;
      max-width: 100%;
      margin: 0 auto;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding-bottom: ${isA5 ? '10px' : '14px'};
      border-bottom: 2.5px solid #4f46e5;
    }
    .brand {
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }
    .brand-logo {
      max-width: ${isA5 ? '88px' : '116px'};
      max-height: ${isA5 ? '42px' : '54px'};
      object-fit: contain;
      border-radius: 8px;
      background: #ffffff;
      flex-shrink: 0;
    }
    .brand-mark {
      width: ${isA5 ? '32px' : '40px'};
      height: ${isA5 ? '32px' : '40px'};
      border-radius: 10px;
      background: #4f46e5;
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: ${isA5 ? '14px' : '18px'};
      flex-shrink: 0;
    }
    .brand-name {
      margin: 0;
      font-size: ${h1Size};
      font-weight: 800;
      color: #1e1b4b;
      letter-spacing: -0.02em;
    }
    .brand-meta {
      margin: 2px 0 0;
      color: #475569;
      font-size: ${isA5 ? '9.5px' : '11px'};
    }
    .invoice-head {
      text-align: right;
    }
    .invoice-title {
      margin: 0;
      font-size: ${invoiceTitleSize};
      font-weight: 800;
      letter-spacing: 0.06em;
      color: #4f46e5;
    }
    .invoice-no {
      margin: 2px 0 0;
      font-weight: 700;
      font-size: ${isA5 ? '11px' : '13px'};
      color: #0f172a;
    }
    .pay-pill {
      display: inline-block;
      margin-top: 5px;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: ${isA5 ? '9px' : '10.5px'};
      font-weight: 700;
      text-transform: uppercase;
      background: ${payBadgeBg};
      color: ${payBadgeText};
      border: 1px solid ${payBadgeBorder};
    }

    .info-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: ${isA5 ? '10px' : '16px'};
      margin-top: ${isA5 ? '12px' : '16px'};
    }
    .info-box {
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: ${isA5 ? '8px 10px' : '10px 14px'};
      background: #f8fafc;
    }
    .info-label {
      margin: 0 0 6px;
      font-size: ${isA5 ? '9px' : '10px'};
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #4f46e5;
    }
    .kv-row {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 3px;
    }
    .kv-row:last-child {
      margin-bottom: 0;
    }
    .kv-k {
      color: #64748b;
    }
    .kv-v {
      font-weight: 600;
      text-align: right;
      color: #0f172a;
      word-break: break-word;
    }

    table.items-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: ${isA5 ? '12px' : '16px'};
    }
    table.items-table thead {
      display: table-header-group;
    }
    table.items-table th {
      background: #4f46e5;
      color: #ffffff;
      font-weight: 700;
      font-size: ${isA5 ? '9.5px' : '11px'};
      text-transform: uppercase;
      letter-spacing: 0.03em;
      padding: ${isA5 ? '6px 7px' : '8px 10px'};
      text-align: left;
      border: 1px solid #4f46e5;
    }
    table.items-table td {
      padding: ${isA5 ? '6px 7px' : '8px 10px'};
      border-bottom: 1px solid #e2e8f0;
      border-left: 1px solid #f1f5f9;
      border-right: 1px solid #f1f5f9;
      vertical-align: top;
    }
    table.items-table tbody tr:nth-child(even) {
      background: #f8fafc;
    }
    table.items-table tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .col-no { width: 32px; text-align: center !important; }
    .col-name { font-weight: 600; word-break: break-word; }
    .col-qty { width: 48px; text-align: right !important; }
    .col-unit { width: 54px; text-align: center !important; }
    .col-price { width: ${isA5 ? '76px' : '96px'}; text-align: right !important; white-space: nowrap; }
    .col-sub { width: ${isA5 ? '82px' : '105px'}; text-align: right !important; font-weight: 700; white-space: nowrap; }

    .notes-box {
      margin-top: 10px;
      padding: 7px 10px;
      border-radius: 6px;
      background: #f8fafc;
      border: 1px dashed #cbd5e1;
      font-size: ${isA5 ? '9.5px' : '11px'};
      color: #334155;
      break-inside: avoid;
    }

    .bottom-grid {
      display: grid;
      grid-template-columns: 1.05fr 1fr;
      gap: ${isA5 ? '12px' : '18px'};
      margin-top: ${isA5 ? '12px' : '18px'};
      align-items: start;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .pickup-card {
      border: 1.5px solid #c7d2fe;
      background: #eef2ff;
      border-radius: 10px;
      padding: ${isA5 ? '9px' : '12px'};
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .pickup-qr {
      width: ${isA5 ? '64px' : '80px'};
      height: ${isA5 ? '64px' : '80px'};
      background: #ffffff;
      padding: 3px;
      border-radius: 6px;
      border: 1px solid #c7d2fe;
      flex-shrink: 0;
    }
    .pickup-code {
      font-family: 'Courier New', Courier, monospace;
      font-size: ${isA5 ? '17px' : '21px'};
      font-weight: 800;
      letter-spacing: 0.12em;
      color: #312e81;
      margin: 2px 0;
    }
    .pickup-sub {
      font-size: ${isA5 ? '9px' : '10.5px'};
      color: #475569;
    }

    .summary-card {
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      overflow: hidden;
    }
    .summary-rows {
      padding: ${isA5 ? '8px 10px' : '10px 14px'};
    }
    .sum-row {
      display: flex;
      justify-content: space-between;
      margin-bottom: 4px;
    }
    .sum-row:last-child {
      margin-bottom: 0;
    }
    .sum-total-bar {
      background: #4f46e5;
      color: #ffffff;
      padding: ${isA5 ? '8px 10px' : '10px 14px'};
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-weight: 800;
      font-size: ${isA5 ? '12px' : '14.5px'};
    }
    .sum-balance {
      background: #fff1f2;
      color: #9f1239;
      padding: 6px 14px;
      display: flex;
      justify-content: space-between;
      font-weight: 700;
      font-size: ${isA5 ? '10px' : '11.5px'};
      border-top: 1px solid #fecdd3;
    }

    .footer {
      margin-top: ${isA5 ? '14px' : '22px'};
      padding-top: ${isA5 ? '8px' : '12px'};
      border-top: 1px solid #cbd5e1;
      text-align: center;
      color: #475569;
      font-size: ${isA5 ? '9.5px' : '11px'};
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .footer-thanks {
      margin: 0 0 4px;
      font-weight: 700;
      color: #0f172a;
    }
    .footer-terms {
      margin: 0;
    }

    @media print {
      body {
        background: #ffffff !important;
      }
      .header {
        border-bottom-color: #312e81 !important;
      }
      table.items-table th {
        background: #312e81 !important;
        color: #ffffff !important;
      }
      .sum-total-bar {
        background: #312e81 !important;
        color: #ffffff !important;
      }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <header class="header">
      <div class="brand">
        ${
          settings.logoDataUrl
            ? `<img class="brand-logo" src="${settings.logoDataUrl}" alt="Logo ${escapeHtml(outletName)}" />`
            : `<div class="brand-mark">ML</div>`
        }
        <div>
          <h1 class="brand-name">${escapeHtml(outletName)}</h1>
          <p class="brand-meta">${escapeHtml(outletAddress)}</p>
          <p class="brand-meta">WhatsApp: ${escapeHtml(outletPhone)}</p>
        </div>
      </div>
      <div class="invoice-head">
        <h2 class="invoice-title">INVOICE</h2>
        <p class="invoice-no">${escapeHtml(order.invoiceNo)}</p>
        <span class="pay-pill">${escapeHtml(PAYMENT_STATUS_META[order.paymentStatus].label)}</span>
      </div>
    </header>

    <section class="info-grid">
      <div class="info-box">
        <p class="info-label">Informasi Pelanggan</p>
        <div class="kv-row"><span class="kv-k">Nama</span><span class="kv-v">${escapeHtml(order.customerName || '-')}</span></div>
        <div class="kv-row"><span class="kv-k">No. HP / WA</span><span class="kv-v">${escapeHtml(order.customerPhone || '-')}</span></div>
        <div class="kv-row"><span class="kv-k">Status Cucian</span><span class="kv-v">${escapeHtml(WORK_STATUS_META[order.workStatus].label)}</span></div>
      </div>
      <div class="info-box">
        <p class="info-label">Detail Transaksi</p>
        <div class="kv-row"><span class="kv-k">Tanggal Masuk</span><span class="kv-v">${escapeHtml(formatDateTimeID(order.createdAt))}</span></div>
        <div class="kv-row"><span class="kv-k">Estimasi Selesai</span><span class="kv-v">${escapeHtml(formatDateID(order.dueAt))}</span></div>
        <div class="kv-row"><span class="kv-k">Metode Bayar</span><span class="kv-v">${escapeHtml(PAYMENT_METHOD_LABELS[order.paymentMethod])}</span></div>
      </div>
    </section>

    <table class="items-table">
      <thead>
        <tr>
          <th class="col-no">No</th>
          <th>Layanan</th>
          <th class="col-qty">Qty</th>
          <th class="col-unit">Satuan</th>
          <th class="col-price">Harga Satuan</th>
          <th class="col-sub">Subtotal</th>
        </tr>
      </thead>
      <tbody>
        ${itemRowsHtml}
      </tbody>
    </table>

    ${order.notes ? `<div class="notes-box"><strong>Catatan:</strong> ${escapeHtml(order.notes)}</div>` : ''}

    <section class="bottom-grid">
      <div class="pickup-card">
        <img class="pickup-qr" src="${qrDataUrl}" alt="QR ${escapeHtml(order.pickupCode)}" />
        <div>
          <div class="pickup-sub" style="font-weight:700;text-transform:uppercase;color:#4f46e5;">Kode Pengambilan</div>
          <div class="pickup-code">${escapeHtml(order.pickupCode)}</div>
          <div class="pickup-sub">Scan QR Code ini saat mengambil cucian Anda.</div>
          <div class="pickup-sub" style="margin-top:2px;">Status: <strong>${escapeHtml(WORK_STATUS_META[order.workStatus].label)}</strong> • <strong>${escapeHtml(PAYMENT_STATUS_META[order.paymentStatus].label)}</strong></div>
        </div>
      </div>

      <div class="summary-card">
        <div class="summary-rows">
          <div class="sum-row"><span>Subtotal</span><strong>${formatCurrency(order.subtotal)}</strong></div>
          ${order.discount > 0 ? `<div class="sum-row" style="color:#dc2626;"><span>Diskon</span><strong>- ${formatCurrency(order.discount)}</strong></div>` : ''}
          ${order.isExpress && order.expressFee > 0 ? `<div class="sum-row" style="color:#4f46e5;"><span>Biaya Express</span><strong>+ ${formatCurrency(order.expressFee)}</strong></div>` : ''}
          ${order.paidAmount > 0 && order.paidAmount < order.total ? `<div class="sum-row" style="color:#059669;"><span>Sudah Dibayar (DP)</span><strong>${formatCurrency(order.paidAmount)}</strong></div>` : ''}
        </div>
        <div class="sum-total-bar">
          <span>TOTAL TAGIHAN</span>
          <span>${formatCurrency(order.total)}</span>
        </div>
        ${remaining > 0 && order.paidAmount > 0 ? `<div class="sum-balance"><span>Sisa Tagihan</span><span>${formatCurrency(remaining)}</span></div>` : ''}
      </div>
    </section>

    <footer class="footer">
      <p class="footer-thanks">${escapeHtml(THANK_YOU_TEXT)}</p>
      <p class="footer-terms">${escapeHtml(termsText)}</p>
    </footer>
  </div>
</body>
</html>`;
}
