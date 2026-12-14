export function formatRupiah(amount: number): string {
  return Math.round(Number(amount) || 0).toLocaleString('id-ID');
}

export function formatCurrency(amount: number): string {
  return `Rp ${formatRupiah(amount)}`;
}

export function formatPhoneWA(phone: string): string {
  if (!phone) return '';
  const cleaned = phone.replace(/[^\d+]/g, '');
  if (cleaned.startsWith('+')) return cleaned.slice(1);
  if (cleaned.startsWith('0')) return `62${cleaned.slice(1)}`;
  return cleaned;
}

export function padBoth(left: string, right: string, width = 32): string {
  const space = width - (left.length + right.length);
  return `${left}${' '.repeat(space > 0 ? space : 1)}${right}`;
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function generateUniquePickupCode(existingCodes: Set<string>): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    if (!existingCodes.has(code)) return code;
  }
  return `${Date.now().toString(36).slice(-5).toUpperCase()}`;
}

export function generateInvoiceNo(existingCount: number, dateStr: string): string {
  const compact = dateStr.replace(/-/g, '').slice(2, 8); // YYMMDD
  const seq = String(existingCount + 1).padStart(3, '0');
  return `ML-${compact}-${seq}`;
}
