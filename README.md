# Markaz Laundry — Web PWA & Android APK

Versi Android APK & Web PWA dari [disiliti/Laundry](https://github.com/disiliti/Laundry), lengkap dengan build otomatis melalui **GitHub Actions**.

## Download & Install APK

1. Buka tab **Releases** atau **Actions** di repository GitHub ini.
2. Pilih workflow **Build Android APK** terbaru (atau rilis `latest`).
3. Download **`MarkazLaundry-release.apk`** atau **`MarkazLaundry-debug.apk`**, lalu install di perangkat Android Anda.

## Build APK Otomatis (GitHub Actions)

Workflow berada di `.github/workflows/build-apk.yml` dan otomatis berjalan pada setiap:
- `push` ke branch `main` atau tag `v*`
- `pull_request` ke branch `main`
- Trigger manual via **Actions → Build Android APK → Run workflow**

Output build:
- Artifact `MarkazLaundry-APK` berisi `MarkazLaundry-debug.apk` & `MarkazLaundry-release.apk`
- GitHub Release otomatis pada branch `main` / tag `v*`

### (Opsional) Signing Keystore Sendiri untuk Release APK
Tambahkan GitHub Repository Secrets berikut jika ingin menandatangani release APK dengan keystore produksi Anda sendiri:
- `KEYSTORE_BASE64`: isi file `.jks`/`.keystore` dalam format base64
- `KEYSTORE_PASSWORD`: password keystore
- `KEY_ALIAS`: alias key
- `KEY_PASSWORD`: password key

Jika secrets tidak diatur, workflow tetap menghasilkan APK yang sudah ditandatangani (debug signing) sehingga langsung bisa di-install.

## Build Lokal

Prasyarat: JDK 17 dan Android SDK.

```bash
cd android
./gradlew assembleDebug assembleRelease
```

Hasil APK berada di:
- `android/app/build/outputs/apk/debug/app-debug.apk`
- `android/app/build/outputs/apk/release/app-release.apk`

## Struktur Project

```
/
├─ index.html              # Aplikasi Web / PWA
├─ manifest.json
├─ sw.js
├─ icons/
├─ android/                # Wrapper Android APK (WebViewAssetLoader + Bridge)
└─ .github/workflows/
   └─ build-apk.yml        # Workflow GitHub Actions build APK
```
