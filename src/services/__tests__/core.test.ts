import { describe, expect, it } from 'vitest';
import { isValidPickupQrPayload } from '../../components/QrScannerModal';
import { DEFAULT_SETTINGS } from '../../db/database';
import { LEGACY_KEYS, parseLegacyData } from '../../db/migration';
import type { AppSettings, Order } from '../../types';
import { resolveTermsText, STANDARD_TERMS_TEXT } from '../../utils/constants';
import { toLocalDateString } from '../../utils/date';
import { buildEscPosReceiptBase64, rgbaToEscPosRaster } from '../../utils/escpos';
import { computeScaledDimensions, validateLogoFile } from '../../utils/imageOptimizer';
import { buildInvoicePdfHtml } from '../../utils/invoicePdfHtml';
import { computeOrderTotals } from '../orderService';
import { buildWhatsAppOrderMessage, buildWhatsAppReadyMessage } from '../receiptService';

const SAMPLE_LOGO_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mNk+M9QzwAEjDAGACCKAoFFv78YAAAAAElFTkSuQmCC';

const sixItemOrder: Order = {
  id: 'ord_6',
  invoiceNo: 'ML-261214-002',
  pickupCode: 'Z7SB3',
  customerId: 'cust_angga',
  customerName: 'Angga',
  customerPhone: '081775700114',
  items: [
    { name: 'Setrika Saja', qty: 3, unit: 'Kg', price: 5000 },
    { name: 'Cuci Sepatu', qty: 1, unit: 'Pcs', price: 25000 },
    { name: 'Cuci Kering Lipat', qty: 1, unit: 'Kg', price: 6000 },
    { name: 'Cuci Kering Setrika', qty: 1, unit: 'Kg', price: 8000 },
    { name: 'Bed Cover Queen', qty: 1, unit: 'Pcs', price: 20000 },
    { name: 'Bed Cover King', qty: 1, unit: 'Pcs', price: 25000 },
  ],
  subtotal: 99000,
  discount: 0,
  expressFee: 0,
  isExpress: false,
  total: 99000,
  paidAmount: 99000,
  paymentStatus: 'paid',
  paymentMethod: 'cash',
  workStatus: 'queued',
  notes: '',
  createdAt: '2026-12-14T14:23',
  dueAt: '2026-12-16',
  updatedAt: '2026-12-14T14:23',
};

describe('Date, Accounting, Logo, QR, Document & Scanner Logic', () => {
  it('formats local date without UTC shift', () => {
    const earlyMorning = new Date(2026, 11, 14, 1, 30, 0);
    expect(toLocalDateString(earlyMorning)).toBe('2026-12-14');
  });

  it('computes order totals and payment status accurately', () => {
    const items = [
      { name: 'Cuci Setrika', qty: 3.5, unit: 'Kg' as const, price: 8000 },
      { name: 'Bed Cover', qty: 1, unit: 'Pcs' as const, price: 25000 },
    ];
    const unpaid = computeOrderTotals(items, 3000, true, 10000, 0);
    expect(unpaid.subtotal).toBe(53000);
    expect(unpaid.total).toBe(60000);
    expect(unpaid.paymentStatus).toBe('unpaid');

    const partial = computeOrderTotals(items, 3000, true, 10000, 20000);
    expect(partial.paidAmount).toBe(20000);
    expect(partial.paymentStatus).toBe('partial');

    const paid = computeOrderTotals(items, 3000, true, 10000, 60000);
    expect(paid.paidAmount).toBe(60000);
    expect(paid.paymentStatus).toBe('paid');
  });

  it('migrates legacy v2 data and drops fake income for unpaid orders', () => {
    const legacy = parseLegacyData({
      [LEGACY_KEYS.config]: {
        nama: 'Laundry Test',
        alamat: 'Jl. Merdeka',
        wa: '08123',
        layanan: {
          'Cuci Komplit': { harga: 7000, satuan: 'Kg' },
        },
      },
      [LEGACY_KEYS.orders]: {
        Budi: [
          {
            id: 'ord_unpaid',
            pelanggan: 'Budi',
            noHp: '08111',
            tglMasuk: '2026-12-10T10:00',
            tglSelesai: '2026-12-12',
            layanan: [{ nama: 'Cuci Komplit', qty: 2, satuan: 'Kg', harga: 7000 }],
            diskon: 0,
            isExpress: false,
            kodeUnik: 'ABC12',
            statusPengerjaan: 'Proses Cuci',
            statusPembayaran: 'Belum Lunas',
          },
          {
            id: 'ord_paid',
            pelanggan: 'Budi',
            noHp: '08111',
            tglMasuk: '2026-12-11T10:00',
            tglSelesai: '2026-12-13',
            layanan: [{ nama: 'Cuci Komplit', qty: 3, satuan: 'Kg', harga: 7000 }],
            diskon: 0,
            isExpress: false,
            kodeUnik: 'XYZ99',
            statusPengerjaan: 'Sudah Diambil',
            statusPembayaran: 'Lunas',
          },
        ],
      },
      [LEGACY_KEYS.rekap]: [
        { id: 'tx_1', orderId: 'ord_unpaid', tanggal: '2026-12-10', keterangan: 'Unpaid', jumlah: 14000, tipe: 'pendapatan' },
        { id: 'tx_2', orderId: 'ord_paid', tanggal: '2026-12-11', keterangan: 'Paid', jumlah: 21000, tipe: 'pendapatan' },
        { id: 'tx_3', tanggal: '2026-12-11', keterangan: 'Deterjen', jumlah: 15000, tipe: 'pengeluaran', kategori: 'Deterjen & Pewangi' },
      ],
    });

    expect(legacy.customers).toHaveLength(1);
    expect(legacy.orders).toHaveLength(2);
    expect(legacy.orders[0].workStatus).toBe('washing');
    expect(legacy.orders[1].workStatus).toBe('picked_up');
    expect(legacy.transactions).toHaveLength(2);
    expect(legacy.transactions.map((t) => t.id)).toEqual(['tx_2', 'tx_3']);
  });

  it('validates and scales business logos preserving aspect ratio', () => {
    const validPng = new File(['abc'], 'logo.png', { type: 'image/png' });
    expect(validateLogoFile(validPng)).toBeNull();

    const validJpg = new File(['abc'], 'logo.jpg', { type: 'image/jpeg' });
    expect(validateLogoFile(validJpg)).toBeNull();

    const invalidPdf = new File(['abc'], 'doc.pdf', { type: 'application/pdf' });
    expect(validateLogoFile(invalidPdf)).toContain('Format file tidak didukung');

    const scaledWide = computeScaledDimensions(1200, 600, 420);
    expect(scaledWide).toEqual({ width: 420, height: 210 });

    const scaledSmall = computeScaledDimensions(200, 100, 420);
    expect(scaledSmall).toEqual({ width: 200, height: 100 });
  });

  it('validates QR pickup code payloads cleanly', () => {
    expect(isValidPickupQrPayload('z7sb3')).toBe('Z7SB3');
    expect(isValidPickupQrPayload('  ABC12  ')).toBe('ABC12');
    expect(isValidPickupQrPayload('https://evil.example.com/phish')).toBeNull();
    expect(isValidPickupQrPayload('ab')).toBeNull();
  });

  it('resolves standard terms text consistently without legacy wording errors', () => {
    expect(resolveTermsText('')).toBe(STANDARD_TERMS_TEXT);
    expect(resolveTermsText('Barang yang tidak disukai lebih dari 30 hari.')).toBe(STANDARD_TERMS_TEXT);
    expect(resolveTermsText('Terima kasih! Barang yang tidak diambil >30 hari di luar tanggung jawab kami.')).toBe(
      STANDARD_TERMS_TEXT
    );
  });

  it('builds hierarchical WhatsApp message with QR instruction and Single Source of Truth', () => {
    const msgPaid = buildWhatsAppOrderMessage(sixItemOrder, DEFAULT_SETTINGS);
    expect(msgPaid).toContain('*MARKAZ LAUNDRY*');
    expect(msgPaid).toContain('*INVOICE: ML-261214-002*');
    expect(msgPaid).toContain('Nama: Angga');
    expect(msgPaid).toContain('1. Setrika Saja');
    expect(msgPaid).toContain('6. Bed Cover King');
    expect(msgPaid).toContain('Subtotal: Rp99.000');
    expect(msgPaid).toContain('*TOTAL: Rp99.000*');
    expect(msgPaid).toContain('*Z7SB3*');
    expect(msgPaid).toContain('Scan QR Code pada nota untuk mempermudah proses pengambilan cucian.');
    expect(msgPaid).toContain(STANDARD_TERMS_TEXT);
    expect(msgPaid).not.toContain('disukai');

    const readyMsg = buildWhatsAppReadyMessage(sixItemOrder, DEFAULT_SETTINGS);
    expect(readyMsg).toContain('*LAUNDRY SIAP DIAMBIL*');
    expect(readyMsg).toContain(STANDARD_TERMS_TEXT);
  });

  it('builds A4 and A5 professional Invoice PDF HTML with business logo and embedded QR', async () => {
    const settingsWithLogo: AppSettings = {
      ...DEFAULT_SETTINGS,
      logoDataUrl: SAMPLE_LOGO_DATA_URL,
    };

    const htmlA4 = await buildInvoicePdfHtml(sixItemOrder, settingsWithLogo, 'A4');
    expect(htmlA4).toContain('size: A4 portrait');
    expect(htmlA4).toContain('INVOICE');
    expect(htmlA4).toContain('ML-261214-002');
    expect(htmlA4).toContain(SAMPLE_LOGO_DATA_URL);
    expect(htmlA4).toContain('data:image/png;base64,');
    expect(htmlA4).toContain('Scan QR Code ini saat mengambil cucian Anda.');
    expect(htmlA4).toContain(STANDARD_TERMS_TEXT);

    const htmlA5 = await buildInvoicePdfHtml(sixItemOrder, settingsWithLogo, 'A5');
    expect(htmlA5).toContain('size: A5 portrait');
    expect(htmlA5).toContain('Z7SB3');
  });

  it('converts RGBA pixels to ESC/POS GS v 0 raster bitmap and builds 58mm/80mm thermal payload with QR', async () => {
    // 8x1 black-and-white pattern: 10101010 => 0xAA
    const rgba = new Uint8ClampedArray([
      0, 0, 0, 255,
      255, 255, 255, 255,
      0, 0, 0, 255,
      255, 255, 255, 255,
      0, 0, 0, 255,
      255, 255, 255, 255,
      0, 0, 0, 255,
      255, 255, 255, 255,
    ]);
    const raster = rgbaToEscPosRaster(rgba, 8, 1);
    expect(raster.slice(0, 8)).toEqual([0x1d, 0x76, 0x30, 0x00, 1, 0, 1, 0]);
    expect(raster[8]).toBe(0xaa);

    const b64_58 = await buildEscPosReceiptBase64(sixItemOrder, DEFAULT_SETTINGS);
    const decoded58 = Buffer.from(b64_58, 'base64');
    expect(decoded58[0]).toBe(0x1b);
    expect(decoded58[1]).toBe(0x40);
    const ascii58 = decoded58.toString('ascii');
    expect(ascii58).toContain('Markaz Laundry');
    expect(ascii58).toContain('Z7SB3');
    expect(ascii58).toContain('Scan QR Code ini');

    const b64_80 = await buildEscPosReceiptBase64(sixItemOrder, {
      ...DEFAULT_SETTINGS,
      printerWidth: 80,
    });
    const decoded80 = Buffer.from(b64_80, 'base64');
    expect(decoded80.toString('ascii')).toContain('Angga');
  });
});
