export interface BluetoothPrinterDevice {
  name: string;
  address: string;
}

export interface NativeBridgeInterface {
  saveBackupFile?: (filename: string, content: string) => void;
  shareReceiptImage?: (base64Png: string, filename: string, caption: string) => void;
  printHtml?: (htmlContent: string, jobName: string) => void;
  getPairedBluetoothPrinters?: () => string;
  printEscPosAsync?: (requestId: string, macAddress: string, base64Bytes: string) => void;
  setSystemBarTheme?: (isDark: boolean) => void;
}

declare global {
  interface Window {
    AndroidBridge?: NativeBridgeInterface;
    __onBluetoothPrintResult?: (requestId: string, ok: boolean, message: string) => void;
    __onModalBackRequest?: () => boolean;
  }
}

const pendingBtRequests = new Map<string, { resolve: (res: { ok: boolean; message: string }) => void }>();

if (typeof window !== 'undefined') {
  window.__onBluetoothPrintResult = (requestId: string, ok: boolean, message: string) => {
    const entry = pendingBtRequests.get(requestId);
    if (entry) {
      pendingBtRequests.delete(requestId);
      entry.resolve({ ok, message });
    }
  };
}

export const androidBridge = {
  isAvailable(): boolean {
    return typeof window !== 'undefined' && typeof window.AndroidBridge !== 'undefined';
  },

  canBluetoothPrint(): boolean {
    return (
      this.isAvailable() &&
      typeof window.AndroidBridge?.getPairedBluetoothPrinters === 'function' &&
      typeof window.AndroidBridge?.printEscPosAsync === 'function'
    );
  },

  getPairedPrinters(): { devices: BluetoothPrinterDevice[]; error?: string } {
    if (!this.canBluetoothPrint()) {
      return { devices: [], error: 'Cetak Bluetooth hanya tersedia di aplikasi Android APK.' };
    }
    try {
      const raw = window.AndroidBridge!.getPairedBluetoothPrinters!();
      const parsed = JSON.parse(raw) as { devices?: BluetoothPrinterDevice[]; error?: string };
      return {
        devices: Array.isArray(parsed.devices) ? parsed.devices : [],
        error: parsed.error,
      };
    } catch (e) {
      return { devices: [], error: e instanceof Error ? e.message : 'Gagal membaca daftar printer Bluetooth.' };
    }
  },

  printEscPos(macAddress: string, base64Bytes: string): Promise<{ ok: boolean; message: string }> {
    if (!this.canBluetoothPrint()) {
      return Promise.resolve({ ok: false, message: 'Cetak Bluetooth hanya tersedia di Android APK.' });
    }
    const requestId = `bt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingBtRequests.delete(requestId);
        resolve({ ok: false, message: 'Waktu koneksi printer habis (timeout).' });
      }, 15000);

      pendingBtRequests.set(requestId, {
        resolve: (res) => {
          clearTimeout(timer);
          resolve(res);
        },
      });
      window.AndroidBridge!.printEscPosAsync!(requestId, macAddress, base64Bytes);
    });
  },

  shareImage(base64Png: string, filename: string, caption: string): boolean {
    if (this.isAvailable() && typeof window.AndroidBridge?.shareReceiptImage === 'function') {
      window.AndroidBridge.shareReceiptImage(base64Png, filename, caption);
      return true;
    }
    return false;
  },

  printHtml(htmlContent: string, jobName: string): boolean {
    if (this.isAvailable() && typeof window.AndroidBridge?.printHtml === 'function') {
      window.AndroidBridge.printHtml(htmlContent, jobName);
      return true;
    }
    return false;
  },

  setSystemBarTheme(isDark: boolean): void {
    if (this.isAvailable() && typeof window.AndroidBridge?.setSystemBarTheme === 'function') {
      window.AndroidBridge.setSystemBarTheme(isDark);
    }
  },
};
