import { describe, expect, it } from 'vitest';
import { LEGACY_KEYS, parseLegacyData } from '../../db/migration';
import { computeOrderTotals } from '../orderService';
import { DEFAULT_SETTINGS } from '../../db/database';
import type { Order } from '../../types';
import { toLocalDateString } from '../../utils/date';
import { buildEscPosReceiptBase64 } from '../../utils/escpos';

describe('Date & Accounting Logic', () => {
  it('formats local date without UTC shift', () => {
    const earlyMorning = new Date(2026, 11, 14, 1, 30, 0); // 01:30 local time
    expect(toLocalDateString(earlyMorning)).toBe('2026-12-14');
  });

  it('computes order totals and payment status accurately', () => {
    const items = [
      { name: 'Cuci Setrika', qty: 3.5, unit: 'Kg' as const, price: 8000 },
      { name: 'Bed Cover', qty: 1, unit: 'Pcs' as const, price: 25000 },
    ];
    // subtotal = 28000 + 25000 = 53000; - 3000 discount + 10000 express = 60000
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
    // Only the paid order income + manual expense survive
    expect(legacy.transactions).toHaveLength(2);
    expect(legacy.transactions.map((t) => t.id)).toEqual(['tx_2', 'tx_3']);
  });

  it('builds valid ESC/POS receipt byte payload', () => {
    const order: Order = {
      id: 'ord_1',
      invoiceNo: 'ML-261214-001',
      pickupCode: 'K9P2M',
      customerId: 'c1',
      customerName: 'Siti Aminah',
      customerPhone: '08123456789',
      items: [{ name: 'Cuci Kering Setrika', qty: 2, unit: 'Kg', price: 8000 }],
      subtotal: 16000,
      discount: 0,
      expressFee: 0,
      isExpress: false,
      total: 16000,
      paidAmount: 16000,
      paymentStatus: 'paid',
      paymentMethod: 'cash',
      workStatus: 'queued',
      notes: '',
      createdAt: '2026-12-14T12:00',
      dueAt: '2026-12-16',
      updatedAt: '2026-12-14T12:00',
    };

    const b64 = buildEscPosReceiptBase64(order, DEFAULT_SETTINGS);
    const decoded = Buffer.from(b64, 'base64');
    expect(decoded[0]).toBe(0x1b);
    expect(decoded[1]).toBe(0x40);
    const ascii = decoded.toString('ascii');
    expect(ascii).toContain('Markaz Laundry');
    expect(ascii).toContain('K9P2M');
    expect(ascii).toContain('Siti Aminah');
  });
});
