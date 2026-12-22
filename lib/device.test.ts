import test from 'node:test';
import assert from 'node:assert/strict';
import { deviceName } from './device.ts';
import { hashCode, makeBackupCodes, tidyCode } from './backup-codes.ts';

test('names the devices the farm uses', () => {
  assert.equal(
    deviceName(
      'Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
    ),
    'Chrome on Android tablet',
  );
  assert.equal(
    deviceName('Mozilla/5.0 (Linux; Android 14; TECNO KJ5) AppleWebKit/537.36 Chrome/121.0 Mobile Safari/537.36'),
    'Chrome on Android phone',
  );
  assert.equal(
    deviceName(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 Version/17.2 Mobile/15E148 Safari/604.1',
    ),
    'Safari on iPhone',
  );
  assert.equal(
    deviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0 Safari/537.36 Edg/120.0'),
    'Edge on Windows',
  );
  assert.equal(deviceName(null), 'Unknown device');
});

test('backup codes are easy to copy and each is different', () => {
  const codes = makeBackupCodes();
  assert.equal(codes.length, 8);
  assert.equal(new Set(codes).size, 8);
  for (const c of codes) assert.match(c, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
});

test('a backup code matches however it is typed', () => {
  assert.equal(tidyCode(' 4kq7 82md '), '4KQ782MD');
  assert.equal(hashCode('4KQ7-82MD'), hashCode('4kq782md'));
  assert.notEqual(hashCode('4KQ7-82MD'), hashCode('4KQ7-82ME'));
});
