export function isAdminVerificationCode(value: string) {
  return /^\d{6}$/.test(value);
}
