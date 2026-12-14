import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  Image as ImageIcon,
  Keyboard,
  PackageCheck,
  QrCode,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import {
  confirmOrderPickup,
  findOrderByPickupCode,
} from '../services/orderService';
import type { AppSettings, Order, PaymentMethod } from '../types';
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_META, WORK_STATUS_META } from '../types';
import { formatDateID, formatDateTimeID } from '../utils/date';
import { formatCurrency } from '../utils/format';

export function isValidPickupQrPayload(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned || cleaned.length < 3 || cleaned.length > 20) return null;
  if (!/^[A-Z0-9-]+$/.test(cleaned)) return null;
  return cleaned;
}

export function QrScannerModal({
  settings,
  onClose,
  onConfirmed,
  onToast,
}: {
  settings: AppSettings;
  onClose: () => void;
  onConfirmed: () => Promise<void>;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const lastInvalidRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const processingScanRef = useRef(false);

  const [cameraError, setCameraError] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [scanStatus, setScanStatus] = useState<{
    type: 'idle' | 'error' | 'success';
    message: string;
  }>({ type: 'idle', message: 'Arahkan kamera ke QR Code pada nota pelanggan.' });

  const [manualCode, setManualCode] = useState('');
  const [foundOrder, setFoundOrder] = useState<Order | null>(null);
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('cash');
  const [confirming, setConfirming] = useState(false);
  const [pickupDoneOrder, setPickupDoneOrder] = useState<Order | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const handleDetectedPayload = useCallback(
    async (rawText: string) => {
      if (processingScanRef.current) return;
      const now = Date.now();
      const candidate = isValidPickupQrPayload(rawText);

      if (!candidate) {
        if (lastInvalidRef.current.code !== rawText || now - lastInvalidRef.current.at > 2500) {
          lastInvalidRef.current = { code: rawText, at: now };
          setScanStatus({
            type: 'error',
            message: 'QR Code tidak valid atau bukan kode pengambilan Markaz Laundry.',
          });
        }
        return;
      }

      if (
        lastInvalidRef.current.code === candidate &&
        now - lastInvalidRef.current.at < 2500
      ) {
        return;
      }

      processingScanRef.current = true;
      try {
        const order = await findOrderByPickupCode(candidate);
        if (!order) {
          lastInvalidRef.current = { code: candidate, at: now };
          setScanStatus({
            type: 'error',
            message: `Kode pengambilan "${candidate}" tidak ditemukan di database.`,
          });
          return;
        }

        stopCamera();
        setFoundOrder(order);
        setSettleMethod(order.paymentMethod || 'cash');
        setScanStatus({
          type: 'success',
          message: `Transaksi ${order.invoiceNo} ditemukan!`,
        });
      } finally {
        processingScanRef.current = false;
      }
    },
    [stopCamera]
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError('');
    setScanStatus({
      type: 'idle',
      message: 'Arahkan kamera ke QR Code pada nota pelanggan.',
    });

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Kamera tidak didukung di browser/perangkat ini. Gunakan upload gambar atau input kode.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;

      const track = stream.getVideoTracks()[0];
      const caps = track?.getCapabilities ? (track.getCapabilities() as { torch?: boolean }) : {};
      setTorchSupported(Boolean(caps?.torch));

      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();

      // Use native BarcodeDetector if available for instant hardware decoding, with jsQR fallback
      type BarcodeDetectorCtor = new (opts: { formats: string[] }) => {
        detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
      };
      const NativeDetector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
      const detector = NativeDetector ? new NativeDetector({ formats: ['qr_code'] }) : null;

      let lastTick = 0;
      const scanFrame = async (ts: number) => {
        if (!streamRef.current || !videoRef.current) return;
        if (ts - lastTick >= 180 && videoRef.current.readyState >= 2) {
          lastTick = ts;
          try {
            if (detector) {
              const results = await detector.detect(videoRef.current);
              if (results[0]?.rawValue) {
                await handleDetectedPayload(results[0].rawValue);
              }
            }
            if (streamRef.current && videoRef.current && canvasRef.current) {
              const v = videoRef.current;
              const c = canvasRef.current;
              const w = v.videoWidth;
              const h = v.videoHeight;
              if (w > 0 && h > 0) {
                c.width = w;
                c.height = h;
                const ctx = c.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(v, 0, 0, w, h);
                  const imgData = ctx.getImageData(0, 0, w, h);
                  const decoded = jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
                  if (decoded?.data) {
                    await handleDetectedPayload(decoded.data);
                  }
                }
              }
            }
          } catch {
            // Keep scanning smoothly on transient frame errors
          }
        }
        if (streamRef.current) {
          rafRef.current = requestAnimationFrame(scanFrame);
        }
      };

      rafRef.current = requestAnimationFrame(scanFrame);
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraError(
          'Izin kamera ditolak. Izinkan akses kamera di Pengaturan Android atau gunakan upload gambar / input kode.'
        );
      } else {
        setCameraError(
          'Kamera tidak tersedia atau sedang dipakai aplikasi lain. Gunakan upload gambar / input kode.'
        );
      }
    }
  }, [handleDetectedPayload, stopCamera]);

  useEffect(() => {
    if (!foundOrder && !pickupDoneOrder) {
      void startCamera();
    }
    return () => {
      stopCamera();
    };
  }, [foundOrder, pickupDoneOrder, startCamera, stopCamera]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      onToast('Lampu flash tidak dapat diaktifkan di perangkat ini.', 'info');
    }
  };

  const handleScanImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Gambar gagal dimuat'));
        el.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas error');
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const result = jsQR(data.data, canvas.width, canvas.height);
      if (result?.data) {
        await handleDetectedPayload(result.data);
      } else {
        setScanStatus({
          type: 'error',
          message: 'Tidak ada QR Code terbaca pada gambar tersebut.',
        });
      }
    } catch {
      onToast('Gagal membaca gambar QR.', 'error');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const handleManualLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    await handleDetectedPayload(manualCode);
  };

  const handleConfirmPickup = async (settlePayment: boolean) => {
    if (!foundOrder || confirming) return;
    setConfirming(true);
    try {
      const res = await confirmOrderPickup({
        orderId: foundOrder.id,
        cashierName: settings.cashierName || 'Kasir',
        settleRemainingMethod: settlePayment ? settleMethod : undefined,
      });

      if (!res.ok) {
        if (res.reason === 'ALREADY_PICKED_UP' && res.order) {
          setFoundOrder(res.order);
          onToast('Pesanan ini sudah pernah dikonfirmasi diambil sebelumnya!', 'error');
        } else {
          onToast('Pesanan tidak ditemukan di database.', 'error');
        }
        return;
      }

      if (res.order) {
        await onConfirmed();
        setPickupDoneOrder(res.order);
        setFoundOrder(null);
        onToast('Pengambilan cucian berhasil dikonfirmasi!', 'success');
      }
    } finally {
      setConfirming(false);
    }
  };

  const resetToScanner = () => {
    setFoundOrder(null);
    setPickupDoneOrder(null);
    setManualCode('');
  };

  const remaining = foundOrder ? Math.max(0, foundOrder.total - foundOrder.paidAmount) : 0;

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-950/85 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-lg max-h-[94vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
        {/* Header */}
        <div className="shrink-0 px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                Scan QR Pengambilan
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Kasir: {settings.cashierName || 'Kasir Utama'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
            aria-label="Tutup scanner"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {pickupDoneOrder ? (
            /* 3. PICKUP SUCCESS CONFIRMATION */
            <div className="py-6 text-center space-y-4">
              <div className="mx-auto w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <PackageCheck className="w-9 h-9" />
              </div>
              <div>
                <h4 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  Pengambilan Dikonfirmasi!
                </h4>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                  {pickupDoneOrder.invoiceNo} • <strong>{pickupDoneOrder.customerName}</strong>
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 p-4 text-xs space-y-1.5 text-left border border-slate-200 dark:border-slate-700">
                <div className="flex justify-between">
                  <span className="text-slate-500">Kode Pengambilan</span>
                  <span className="font-mono font-bold text-indigo-600">{pickupDoneOrder.pickupCode}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Waktu Pengambilan</span>
                  <span className="font-semibold">{formatDateTimeID(pickupDoneOrder.pickedUpAt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Dikonfirmasi Oleh</span>
                  <span className="font-semibold">{pickupDoneOrder.pickedUpBy || '-'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status Pembayaran</span>
                  <span className="font-bold text-emerald-600">
                    {PAYMENT_STATUS_META[pickupDoneOrder.paymentStatus].label}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={resetToScanner}
                  className="py-3 px-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-4 h-4" /> Scan Lagi
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="py-3 px-4 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                >
                  Selesai
                </button>
              </div>
            </div>
          ) : foundOrder ? (
            /* 2. VERIFY ORDER DETAILS BEFORE PICKUP CONFIRMATION */
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 p-3.5 border border-indigo-200 dark:border-indigo-900">
                <div>
                  <p className="text-[11px] font-bold uppercase text-indigo-700 dark:text-indigo-300">
                    Pesanan Ditemukan
                  </p>
                  <p className="font-extrabold text-base text-slate-900 dark:text-white">
                    {foundOrder.invoiceNo} •{' '}
                    <span className="font-mono text-indigo-600 dark:text-indigo-400">
                      {foundOrder.pickupCode}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetToScanner}
                  className="text-xs font-bold px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-slate-700"
                >
                  Scan Ulang
                </button>
              </div>

              {/* Warnings for edge cases */}
              {foundOrder.workStatus === 'picked_up' && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 p-3.5 flex items-start gap-2.5 text-rose-800 dark:text-rose-200">
                  <XCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600" />
                  <div className="text-xs">
                    <p className="font-bold">Pesanan Sudah Diambil!</p>
                    <p className="mt-0.5">
                      Diambil pada {formatDateTimeID(foundOrder.pickedUpAt)}
                      {foundOrder.pickedUpBy ? ` oleh ${foundOrder.pickedUpBy}` : ''}. Pengambilan ganda dicegah.
                    </p>
                  </div>
                </div>
              )}

              {foundOrder.workStatus !== 'picked_up' && foundOrder.workStatus !== 'ready' && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 p-3.5 flex items-start gap-2.5 text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
                  <div className="text-xs">
                    <p className="font-bold">Cucian Belum Berstatus "Siap Diambil"</p>
                    <p className="mt-0.5">
                      Status saat ini: <strong>{WORK_STATUS_META[foundOrder.workStatus].label}</strong>. Pastikan barang benar-benar sudah selesai sebelum konfirmasi.
                    </p>
                  </div>
                </div>
              )}

              {/* Customer & Order Info */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Pelanggan</span>
                  <span className="font-bold text-slate-900 dark:text-white">{foundOrder.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">No. WhatsApp</span>
                  <span className="font-semibold">{foundOrder.customerPhone || '-'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Tanggal Masuk</span>
                  <span className="font-semibold">{formatDateTimeID(foundOrder.createdAt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Estimasi Selesai</span>
                  <span className="font-semibold">{formatDateID(foundOrder.dueAt)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Status Cucian</span>
                  <span className={`px-2 py-0.5 rounded-full font-bold text-[11px] ${WORK_STATUS_META[foundOrder.workStatus].badgeClass}`}>
                    {WORK_STATUS_META[foundOrder.workStatus].label}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Status Pembayaran</span>
                  <span className={`px-2 py-0.5 rounded-full font-bold text-[11px] ${PAYMENT_STATUS_META[foundOrder.paymentStatus].badgeClass}`}>
                    {PAYMENT_STATUS_META[foundOrder.paymentStatus].label} ({PAYMENT_METHOD_LABELS[foundOrder.paymentMethod]})
                  </span>
                </div>
              </div>

              {/* Service List */}
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 text-xs">
                <p className="font-bold text-slate-500 uppercase text-[10px]">Rincian Layanan</p>
                {foundOrder.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between gap-2">
                    <span>
                      {item.name} ({item.qty} {item.unit})
                    </span>
                    <span className="font-bold shrink-0">{formatCurrency(item.qty * item.price)}</span>
                  </div>
                ))}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex justify-between text-sm font-extrabold">
                  <span>Total Pembayaran</span>
                  <span>{formatCurrency(foundOrder.total)}</span>
                </div>
                {remaining > 0 && (
                  <div className="flex justify-between text-rose-600 font-bold">
                    <span>Sisa Tagihan Belum Lunas</span>
                    <span>{formatCurrency(remaining)}</span>
                  </div>
                )}
              </div>

              {/* Action Area */}
              {foundOrder.workStatus !== 'picked_up' && (
                <div className="space-y-3 pt-1">
                  {remaining > 0 ? (
                    <div className="rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3.5 space-y-2.5">
                      <p className="text-xs font-bold text-rose-700 dark:text-rose-300">
                        Tagihan belum lunas ({formatCurrency(remaining)}). Pilih metode pelunasan:
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {(['cash', 'qris', 'transfer'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setSettleMethod(m)}
                            className={`py-2 rounded-xl text-xs font-bold border ${
                              settleMethod === m
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {PAYMENT_METHOD_LABELS[m]}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={confirming}
                        onClick={() => void handleConfirmPickup(true)}
                        className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-md"
                      >
                        {confirming ? 'Memproses...' : `Lunasi & Konfirmasi Pengambilan`}
                      </button>
                      <button
                        type="button"
                        disabled={confirming}
                        onClick={() => void handleConfirmPickup(false)}
                        className="w-full py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200"
                      >
                        Konfirmasi Diambil (Catat Tetap Belum Lunas)
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={confirming}
                      onClick={() => void handleConfirmPickup(false)}
                      className="w-full py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-sm shadow-lg flex items-center justify-center gap-2"
                    >
                      <CheckCircle2 className="w-5 h-5" />
                      {confirming ? 'Menyimpan...' : 'KONFIRMASI PENGAMBILAN'}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* 1. LIVE CAMERA VIEWPORT + FALLBACKS */
            <div className="space-y-4">
              <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-[4/3] flex items-center justify-center border border-slate-800">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="w-full h-full object-cover"
                />
                <canvas ref={canvasRef} className="hidden" />

                {cameraError ? (
                  <div className="absolute inset-0 p-5 flex flex-col items-center justify-center text-center bg-slate-900/95 text-slate-200 gap-2">
                    <Camera className="w-10 h-10 text-slate-400" />
                    <p className="text-xs leading-relaxed max-w-xs">{cameraError}</p>
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="mt-1 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold"
                    >
                      Coba Buka Kamera Lagi
                    </button>
                  </div>
                ) : (
                  /* Scan Frame Overlay */
                  <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                    <div className="relative w-56 h-56 rounded-2xl shadow-[0_0_0_9999px_rgba(2,6,23,0.52)] border-2 border-white/30 overflow-hidden">
                      <span className="absolute top-0 left-0 w-7 h-7 border-t-4 border-l-4 border-indigo-400 rounded-tl-xl" />
                      <span className="absolute top-0 right-0 w-7 h-7 border-t-4 border-r-4 border-indigo-400 rounded-tr-xl" />
                      <span className="absolute bottom-0 left-0 w-7 h-7 border-b-4 border-l-4 border-indigo-400 rounded-bl-xl" />
                      <span className="absolute bottom-0 right-0 w-7 h-7 border-b-4 border-r-4 border-indigo-400 rounded-br-xl" />
                      <div className="absolute left-3 right-3 top-2 h-0.5 bg-indigo-400 shadow-[0_0_10px_#818cf8] animate-scan-line" />
                    </div>
                  </div>
                )}

                {torchSupported && !cameraError && (
                  <button
                    type="button"
                    onClick={() => void handleToggleTorch()}
                    className="absolute bottom-3 right-3 p-3 rounded-full bg-slate-900/80 text-white border border-white/20 shadow-lg"
                    aria-label="Toggle flash"
                  >
                    {torchOn ? (
                      <FlashlightOff className="w-5 h-5 text-amber-300" />
                    ) : (
                      <Flashlight className="w-5 h-5" />
                    )}
                  </button>
                )}
              </div>

              {/* Status Banner */}
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
                  scanStatus.type === 'error'
                    ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                    : scanStatus.type === 'success'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {scanStatus.type === 'error' ? (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                ) : (
                  <QrCode className="w-4 h-4 shrink-0 text-indigo-500" />
                )}
                <span>{scanStatus.message}</span>
              </div>

              {/* Fallback Actions: Upload QR Image & Manual Input */}
              <div className="grid grid-cols-1 gap-2.5">
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="w-full py-2.5 px-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center justify-center gap-2"
                >
                  <ImageIcon className="w-4 h-4" /> Scan QR dari Gambar Galeri
                </button>
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleScanImageFile}
                  className="hidden"
                />

                <form onSubmit={handleManualLookup} className="flex gap-2">
                  <div className="relative flex-1">
                    <Keyboard className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={manualCode}
                      onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                      placeholder="Atau ketik kode (mis. Z7SB3)"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-3 py-2 text-xs font-mono font-bold uppercase"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white text-xs font-bold"
                  >
                    Cari
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
