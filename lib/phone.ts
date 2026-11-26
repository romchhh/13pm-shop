/** Єдиний формат для UA: 380XXXXXXXXX (12 цифр) або null. */
export function normalizeUaPhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 12 && digits.startsWith("380")) return digits;
  if (digits.length === 11 && digits.startsWith("80")) return `3${digits}`;
  if (digits.length === 10 && digits.startsWith("0")) return `38${digits}`;
  if (digits.length === 9) return `380${digits}`;
  if (digits.length > 12) return `380${digits.slice(-9)}`;
  if (digits.length >= 9) return `380${digits.slice(-9)}`;
  return null;
}

export function phonesMatch(a: string, b: string): boolean {
  const na = normalizeUaPhone(a);
  const nb = normalizeUaPhone(b);
  if (!na || !nb) return false;
  return na === nb;
}