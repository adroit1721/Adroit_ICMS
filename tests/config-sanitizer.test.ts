import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeMfsConfigForScope,
  sanitizeSmsConfigForScope,
} from '../lib/server/config-sanitizer.ts';

const sampleMfs = {
  defaultMonthlyFee: 1200,
  onlineCheckoutMode: 'manual-trx' as const,
  bkash: { enabled: true, merchantNumber: '01700000000', appKey: 'secret-app-key', mode: 'Live' as const },
  nagad: { enabled: true, merchantNumber: '01800000000', merchantId: 'secret-merchant-id', mode: 'Sandbox' as const },
  rocket: { enabled: false, merchantNumber: '01900000000', billerId: 'secret-biller-id', mode: 'Sandbox' as const },
};

const sampleSms = {
  provider: 'BulkSMSBD' as const,
  senderId: '8809612000000',
  endpointUrl: 'https://sms.internal.example/send',
  apiKeyConfigured: true,
  autoResultSms: true,
  autoFeeReceiptSms: false,
};

test('sanitizeMfsConfigForScope strips internal identifiers for non-admins', () => {
  const pub = sanitizeMfsConfigForScope(sampleMfs, false);
  assert.equal(pub.defaultMonthlyFee, 1200);
  assert.equal(pub.bkash.merchantNumber, '01700000000');
  assert.equal(pub.bkash.appKey, '');
  assert.equal(pub.nagad.merchantId, '');
  assert.equal(pub.rocket.billerId, '');

  const adm = sanitizeMfsConfigForScope(sampleMfs, true);
  assert.equal(adm.bkash.appKey, 'secret-app-key');
  assert.equal(adm.nagad.merchantId, 'secret-merchant-id');
});

test('sanitizeSmsConfigForScope hides endpoint and senderId from non-admins', () => {
  const pub = sanitizeSmsConfigForScope(sampleSms, false);
  assert.equal(pub.provider, 'BulkSMSBD');
  assert.equal(pub.senderId, '');
  assert.equal(pub.endpointUrl, '');
  assert.equal(pub.apiKeyConfigured, true);

  const adm = sanitizeSmsConfigForScope(sampleSms, true);
  assert.equal(adm.endpointUrl, 'https://sms.internal.example/send');
  assert.equal(adm.senderId, '8809612000000');
});
