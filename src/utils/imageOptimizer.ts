const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB input limit
const MAX_LOGO_DIMENSION = 420; // Optimal crisp size without bloating IndexedDB

export interface OptimizedLogoResult {
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  mimeType: 'image/png' | 'image/jpeg';
}

export function validateLogoFile(file: File): string | null {
  const validMime = ['image/png', 'image/jpeg', 'image/jpg'];
  const lowerName = file.name.toLowerCase();
  const validExt = lowerName.endsWith('.png') || lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg');
  if (!validMime.includes(file.type) && !validExt) {
    return 'Format file tidak didukung. Gunakan file PNG atau JPG/JPEG.';
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return 'Ukuran file terlalu besar (maksimal 5 MB).';
  }
  return null;
}

export function computeScaledDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxDimension = MAX_LOGO_DIMENSION
): { width: number; height: number } {
  if (naturalWidth <= 0 || naturalHeight <= 0) {
    return { width: maxDimension, height: maxDimension };
  }
  if (naturalWidth <= maxDimension && naturalHeight <= maxDimension) {
    return { width: naturalWidth, height: naturalHeight };
  }
  const ratio = Math.min(maxDimension / naturalWidth, maxDimension / naturalHeight);
  return {
    width: Math.max(1, Math.round(naturalWidth * ratio)),
    height: Math.max(1, Math.round(naturalHeight * ratio)),
  };
}

export async function optimizeLogoFile(file: File): Promise<OptimizedLogoResult> {
  const error = validateLogoFile(file);
  if (error) {
    throw new Error(error);
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('File gambar tidak valid atau rusak.'));
    el.src = rawDataUrl;
  });

  const { width, height } = computeScaledDimensions(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia untuk mengoptimalkan logo.');

  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  // Preserve transparency for PNG; use compact JPEG for non-PNG
  const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
  const mimeType: 'image/png' | 'image/jpeg' = isPng ? 'image/png' : 'image/jpeg';
  const optimizedDataUrl = isPng
    ? canvas.toDataURL('image/png')
    : canvas.toDataURL('image/jpeg', 0.88);

  const approxBytes = Math.round(((optimizedDataUrl.split(',')[1] || '').length * 3) / 4);

  return {
    dataUrl: optimizedDataUrl,
    width,
    height,
    sizeBytes: approxBytes,
    mimeType,
  };
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar.'));
    img.src = src;
  });
}
