import test from 'node:test';
import assert from 'node:assert/strict';
import { emailLink, waNumber, whatsappLink } from './share.ts';

test('Ghana numbers get the country code', () => {
  assert.equal(waNumber('024 123 4567'), '233241234567');
  assert.equal(waNumber('+233 24 123 4567'), '233241234567');
  assert.equal(waNumber('00233241234567'), '233241234567');
  assert.equal(waNumber('12'), null);
  assert.equal(waNumber(''), null);
});
test('the WhatsApp link carries the message', () => {
  assert.equal(
    whatsappLink('Eggs: 16,151 & 207 broken', '0241234567'),
    'https://wa.me/233241234567?text=Eggs%3A%2016%2C151%20%26%20207%20broken',
  );
  assert.equal(whatsappLink('Hi'), 'https://wa.me/?text=Hi');
});
test('the email link carries subject and body', () => {
  assert.equal(
    emailLink('boss@example.com', 'Day summary', 'Line 1\nLine 2'),
    'mailto:boss%40example.com?subject=Day%20summary&body=Line%201%0ALine%202',
  );
});
