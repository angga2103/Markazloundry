import { useEffect, useState } from 'react';
import {
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import type { AppSettings, Order } from '../types';
import {
  downloadPngDataUrl,
  generateReceiptPngForPreview,
  printInvoicePdf,
  sharePreRenderedPng,
} from '../services/receiptService';
import { buildInvoicePdfHtml, type PdfPaperSize } from '../utils/invoicePdfHtml';
import type { RenderedReceiptPng } from '../utils/receiptCanvas';

export type DocumentPreviewMode = 'png' | 'pdf';

export function DocumentPreviewModal({
  order,
  settings,
  initialMode,
  onClose,
  onToast,
}: {
  order: Order;
  settings: AppSettings;
  initialMode: DocumentPreviewMode;
  onClose: () => void;
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const [mode, setMode] = useState<DocumentPreviewMode>(initialMode);
  const [paperSize, setPaperSize] = useState<PdfPaperSize>('A4');

  const [pngResult, setPngResult] = useState<RenderedReceiptPng | null>(null);
  const [pngLoading, setPngLoading] = useState(false);

  const [pdfHtml, setPdfHtml] = useState<string>('');
  const [pdfLoading, setPdfLoading] = useState(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    let active = true;
    if (mode === 'png') {
      setPngLoading(true);
      generateReceiptPngForPreview(order, settings)
        .then((res) => {
          if (active) setPngResult(res);
        })
        .catch(() => {
          if (active) onToast('Gagal merender gambar struk PNG.', 'error');
        })
        .finally(() => {
          if (active) setPngLoading(false);
        });
    } else {
      setPdfLoading(true);
      buildInvoicePdfHtml(order, settings, paperSize)
        .then((html) => {
          if (active) setPdfHtml(html);
        })
        .catch(() => {
          if (active) onToast('Gagal menyiapkan preview invoice PDF.', 'error');
        })
        .finally(() => {
          if (active) setPdfLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [mode, paperSize, order, settings, onToast]);

  const handleSharePng = async () => {
    if (!pngResult) return;
    try {
      const via = await sharePreRenderedPng(order, settings, pngResult.dataUrl);
      if (via === 'android' || via === 'webshare') {
        onToast('Membuka aplikasi berbagi / WhatsApp — silakan tekan Kirim untuk mengirim nota.', 'info');
      } else {
        onToast('Struk PNG diunduh (kirim manual ke WhatsApp jika di browser).', 'info');
      }
    } catch {
      onToast('Gagal membagikan gambar struk.', 'error');
    }
  };

  const handleDownloadPng = () => {
    if (!pngResult) return;
    const filename = `nota_${order.invoiceNo}_${order.pickupCode}.png`;
    downloadPngDataUrl(pngResult.dataUrl, filename);
    onToast(`Struk ${filename} diunduh.`, 'success');
  };

  const handlePrintPdf = async () => {
    try {
      await printInvoicePdf(order, settings, paperSize);
    } catch {
      onToast('Gagal mencetak / menyimpan PDF.', 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl h-[92vh] sm:h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
        {/* Modal Header */}
        <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate">
              Preview Dokumen • {order.invoiceNo}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {order.customerName} • Kode #{order.pickupCode}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
            aria-label="Tutup preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="shrink-0 px-4 py-2.5 bg-slate-50 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => setMode('png')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                mode === 'png'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" /> Struk PNG
            </button>
            <button
              type="button"
              onClick={() => setMode('pdf')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                mode === 'pdf'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <FileText className="w-3.5 h-3.5" /> Invoice PDF
            </button>
          </div>

          {mode === 'png' && pngResult && (
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {pngResult.width} × {pngResult.height} px
            </span>
          )}

          {mode === 'pdf' && (
            <div className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-xs font-bold">
              {(['A4', 'A5'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setPaperSize(sz)}
                  className={`px-3 py-1 rounded-lg transition ${
                    paperSize === sz
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Preview Canvas / Iframe */}
        <div className="flex-1 overflow-y-auto bg-slate-200/80 dark:bg-slate-950 p-3 sm:p-5">
          {mode === 'png' ? (
            pngLoading || !pngResult ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-500 gap-2">
                <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
                <span className="text-xs font-semibold">Merender struk PNG resolusi tinggi...</span>
              </div>
            ) : (
              <div className="max-w-md mx-auto bg-white rounded-2xl shadow-lg overflow-hidden border border-slate-200">
                <img
                  src={pngResult.dataUrl}
                  alt={`Struk ${order.invoiceNo}`}
                  className="w-full h-auto block"
                />
              </div>
            )
          ) : pdfLoading || !pdfHtml ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-500 gap-2">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
              <span className="text-xs font-semibold">Menyiapkan Invoice {paperSize}...</span>
            </div>
          ) : (
            <div
              className={`mx-auto bg-white shadow-xl rounded-lg overflow-hidden border border-slate-300 ${
                paperSize === 'A5' ? 'max-w-[540px]' : 'max-w-[780px]'
              }`}
            >
              <iframe
                title={`Preview Invoice ${paperSize}`}
                srcDoc={pdfHtml}
                className="w-full min-h-[560px] sm:min-h-[680px] border-0 bg-white"
              />
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="shrink-0 px-4 py-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
          {mode === 'png' ? (
            <>
              <button
                type="button"
                disabled={!pngResult}
                onClick={handleDownloadPng}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white text-xs font-bold disabled:opacity-50"
              >
                <Download className="w-4 h-4" /> Simpan PNG
              </button>
              <button
                type="button"
                disabled={!pngResult}
                onClick={handleSharePng}
                className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-md disabled:opacity-50"
              >
                <Share2 className="w-4 h-4" /> Bagikan PNG ke WhatsApp
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!pdfHtml}
              onClick={handlePrintPdf}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-md disabled:opacity-50"
            >
              <Printer className="w-4 h-4" /> Cetak / Simpan Invoice PDF ({paperSize})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
