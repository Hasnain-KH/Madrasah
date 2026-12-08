const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  'password1234',
  'qwerty123',
  'qwertyuiop',
  'letmein123',
  'welcome123',
  'admin123456',
  'changeme123',
  'iloveyou123',
]);

export function isStrongPassword(value) {
  if (
    typeof value !== 'string' ||
    value.length < 12 ||
    !/[a-z]/.test(value) ||
    !/[A-Z]/.test(value) ||
    !/\d/.test(value) ||
    !/[^A-Za-z0-9]/.test(value)
  ) {
    return false;
  }

  const normalized = value.toLowerCase().replace(/[^a-z0-9]/g, '');
  return !COMMON_PASSWORDS.has(normalized);
}
