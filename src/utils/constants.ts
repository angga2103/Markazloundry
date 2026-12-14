export const STANDARD_TERMS_TEXT =
  'Barang yang tidak diambil dalam waktu lebih dari 30 hari berada di luar tanggung jawab kami.';

export const THANK_YOU_TEXT =
  'Terima kasih telah mempercayakan kebutuhan laundry Anda kepada Markaz Laundry.';

export function resolveTermsText(customFooterNote?: string): string {
  const trimmed = (customFooterNote || '').trim();
  if (!trimmed || trimmed.includes('disukai') || trimmed.includes('>30 hari')) {
    return STANDARD_TERMS_TEXT;
  }
  return trimmed;
}
