# Markaz Laundry v3.0 — POS Laundry Modern (Offline-First Web & Android APK)

Aplikasi POS & Manajemen Laundry modern hasil perombakan total dari [disiliti/Laundry](https://github.com/disiliti/Laundry), dibangun dengan arsitektur **100% offline-first** (Vite + React + TypeScript + Tailwind CSS + IndexedDB) dan dibungkus menjadi **Android APK** dengan integrasi native cetak thermal Bluetooth, share struk PNG + QR Code, serta build otomatis melalui **GitHub Actions**.

## Fitur Utama v3.0

- **100% Offline-First & Tanpa Lisensi Pihak Ketiga**: Seluruh aset CSS, ikon, QR generator, dan database lokal (`IndexedDB`) berjalan tanpa internet dan tanpa kunci aktivasi eksternal. Otomatis memigrasikan data lama (`localStorage` v2).
- **Dashboard Operasional**: Ringkasan kas masuk hari ini, jumlah antrean per tahap, piutang aktif, serta pengingat order jatuh tempo/terlambat.
- **Kasir POS Cepat (Mobile-First)**: Auto-complete pelanggan lama, kartu layanan *tap-to-add*, stepper jumlah, diskon `Rp` atau `%`, layanan Express dengan estimasi selesai otomatis, serta kalkulator pembayaran (Lunas / DP / Bayar Nanti, Tunai / QRIS / Transfer, & Kembalian).
- **Antrean Order & QR Pengambilan**: Filter status lengkap (*Antrean*, *Cuci*, *Setrika*, *Siap Ambil*, *Belum Lunas*, *Selesai*), 1-tap naikkan tahap pengerjaan, pelunasan cepat, serta QR Code + kode pengambilan unik.
- **Keuangan Akurat**: Kas masuk hanya mencatat uang yang benar-benar diterima (DP/Pelunasan) dan selalu tersinkronisasi saat order diedit atau dihapus; piutang dipisahkan jelas; grafik arus kas 7 hari & export CSV.
- **Integrasi Native Android**:
  - Kirim nota & tiket siap diambil via WhatsApp.
  - **Share Struk Visual (PNG + QR Code)** langsung ke WhatsApp / Share Sheet Android.
  - **Cetak Struk Thermal Bluetooth (58mm / 80mm ESC/POS)** & cetak PDF/Printer sistem Android.
  - **Backup & Restore JSON** via Android Storage Access Framework (mendukung format v2 & v3), plus opsi **PIN Kasir 4-digit** & **Mode Gelap/Terang**.

## Download APK

1. Buka tab **Releases** (`latest`) atau **Actions** di repository GitHub ini.
2. Download **`MarkazLaundry-release.apk`** atau **`MarkazLaundry-debug.apk`**, lalu install di perangkat Android Anda.

## Build Lokal

Prasyarat: Node.js 20+, JDK 17, dan Android SDK.

```bash
npm ci
npm run test
npm run build
cd android
./gradlew assembleDebug assembleRelease
```

Hasil APK berada di:
- `android/app/build/outputs/apk/debug/app-debug.apk`
- `android/app/build/outputs/apk/release/app-release.apk`
