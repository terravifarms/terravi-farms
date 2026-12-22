import { createHash, randomInt } from 'node:crypto';

// Backup codes for a lost phone (FR-USR-12). Shown once when the code is set up; only their
// fingerprints are kept. Letters that look alike (0 and O, 1 and I) are left out so they are easy to copy.
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** n codes like "4KQ7-82MD": 8 characters, about 40 bits each. */
export function makeBackupCodes(n = 8): string[] {
  return Array.from({ length: n }, () => {
    const c = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    return `${c.slice(0, 4)}-${c.slice(4)}`;
  });
}

/** What the person typed, as the code itself: capitals, without spaces or the dash. */
export const tidyCode = (typed: string) => typed.toUpperCase().replace(/[^A-Z0-9]/g, '');

export const hashCode = (typed: string) => createHash('sha256').update(tidyCode(typed)).digest('hex');
