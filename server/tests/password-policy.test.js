import { isStrongPassword } from '../src/utils/passwordPolicy.js';
import { passwordSchema } from '../src/utils/validators.js';

describe('password policy', () => {
  it('requires 12 characters with mixed case, a number, and a symbol', () => {
    expect(isStrongPassword('SecurePass@123')).toBe(true);
    expect(passwordSchema.safeParse('SecurePass@123').success).toBe(true);
    expect(passwordSchema.safeParse('Strong@123').success).toBe(false);
    expect(passwordSchema.safeParse('securepass@123').success).toBe(false);
  });

  it('rejects common passwords despite capitalization and punctuation', () => {
    expect(isStrongPassword('Password123!')).toBe(false);
    expect(passwordSchema.safeParse('Password123!').success).toBe(false);
  });
});
