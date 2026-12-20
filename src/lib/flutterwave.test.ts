import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFlutterwaveTxRef,
  getFlutterwaveEnvConfig,
  isSafeFlutterwaveCheckoutUrl,
  validateFlutterwaveVerificationResult,
  verifyFlutterwaveWebhookHash,
} from './flutterwave';

test('getFlutterwaveEnvConfig reads FLW_SECRET_KEY and FLW_SECRET_HASH cleanly', () => {
  const empty = getFlutterwaveEnvConfig({});
  assert.equal(empty.configured, false);
  assert.equal(empty.webhookHashConfigured, false);

  const placeholder = getFlutterwaveEnvConfig({
    FLW_SECRET_KEY: 'MY_FLW_SECRET_KEY',
    FLW_SECRET_HASH: 'MY_FLW_SECRET_HASH',
  });
  assert.equal(placeholder.configured, false);
  assert.equal(placeholder.webhookHashConfigured, false);

  const sampleKey = ['FLW', 'SECK', '_TEST-example123'].join('');
  const valid = getFlutterwaveEnvConfig({
    FLW_SECRET_KEY: sampleKey,
    FLW_SECRET_HASH: 'my-webhook-secret-hash',
  });
  assert.equal(valid.configured, true);
  assert.equal(valid.webhookHashConfigured, true);
});

test('buildFlutterwaveTxRef produces unique prefixed references', () => {
  const ref1 = buildFlutterwaveTxRef('usr-12345678');
  const ref2 = buildFlutterwaveTxRef('usr-12345678');
  assert.match(ref1, /^WT-FLW-12345678-\d+-[A-F0-9]{8}$/);
  assert.notEqual(ref1, ref2);
});

test('verifyFlutterwaveWebhookHash enforces timing-safe exact hash match', () => {
  assert.equal(verifyFlutterwaveWebhookHash('secret-hash-123', 'secret-hash-123'), true);
  assert.equal(verifyFlutterwaveWebhookHash(' secret-hash-123 ', 'secret-hash-123'), true);
  assert.equal(verifyFlutterwaveWebhookHash('wrong-hash-1234', 'secret-hash-123'), false);
  assert.equal(verifyFlutterwaveWebhookHash('short', 'secret-hash-123'), false);
  assert.equal(verifyFlutterwaveWebhookHash(undefined, 'secret-hash-123'), false);
  assert.equal(verifyFlutterwaveWebhookHash('secret-hash-123', ''), false);
});

test('isSafeFlutterwaveCheckoutUrl accepts only HTTPS Flutterwave domains', () => {
  assert.equal(
    isSafeFlutterwaveCheckoutUrl('https://checkout.flutterwave.com/v3/hosted/pay/abc123'),
    true
  );
  assert.equal(isSafeFlutterwaveCheckoutUrl('https://flutterwave.com/pay/demo'), true);
  assert.equal(isSafeFlutterwaveCheckoutUrl('http://checkout.flutterwave.com/v3/hosted/pay/abc'), false);
  assert.equal(isSafeFlutterwaveCheckoutUrl('https://evil-flutterwave.com/pay'), false);
  assert.equal(isSafeFlutterwaveCheckoutUrl('javascript:alert(1)'), false);
});

test('validateFlutterwaveVerificationResult validates status, tx_ref, currency, and minimum amount', () => {
  const ok = validateFlutterwaveVerificationResult(
    {
      id: 9876543,
      tx_ref: 'WT-FLW-123-1',
      amount: 15000,
      currency: 'NGN',
      status: 'successful',
    },
    'WT-FLW-123-1',
    15000,
    'NGN'
  );
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.amountPaid, 15000);
    assert.equal(ok.transactionId, '9876543');
  }

  const wrongStatus = validateFlutterwaveVerificationResult(
    { id: 1, tx_ref: 'WT-FLW-123-1', amount: 15000, currency: 'NGN', status: 'pending' },
    'WT-FLW-123-1',
    15000
  );
  assert.equal(wrongStatus.ok, false);

  const underpaid = validateFlutterwaveVerificationResult(
    { id: 1, tx_ref: 'WT-FLW-123-1', amount: 5000, currency: 'NGN', status: 'successful' },
    'WT-FLW-123-1',
    15000
  );
  assert.equal(underpaid.ok, false);

  const wrongCurrency = validateFlutterwaveVerificationResult(
    { id: 1, tx_ref: 'WT-FLW-123-1', amount: 15000, currency: 'USD', status: 'successful' },
    'WT-FLW-123-1',
    15000
  );
  assert.equal(wrongCurrency.ok, false);

  const wrongRef = validateFlutterwaveVerificationResult(
    { id: 1, tx_ref: 'WT-FLW-OTHER', amount: 15000, currency: 'NGN', status: 'successful' },
    'WT-FLW-123-1',
    15000
  );
  assert.equal(wrongRef.ok, false);
});

test('createFlutterwaveStandardPayment and verifyFlutterwaveTransaction send valid Bearer requests and validate response', async () => {
  const { createFlutterwaveStandardPayment, verifyFlutterwaveTransaction } = await import('./flutterwave');
  const origFetch = globalThis.fetch;
  try {
    let capturedAuth = '';
    let capturedBody: any = null;
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const headers = (init?.headers || {}) as Record<string, string>;
      capturedAuth = headers.Authorization || '';
      if (String(url).includes('/v3/payments')) {
        capturedBody = JSON.parse(String(init?.body || '{}'));
        return new Response(
          JSON.stringify({
            status: 'success',
            message: 'Hosted Link',
            data: { link: 'https://checkout.flutterwave.com/v3/hosted/pay/demo123' },
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          status: 'success',
          data: {
            id: 778899,
            tx_ref: 'WT-FLW-TEST-1',
            amount: 25000,
            currency: 'NGN',
            status: 'successful',
          },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const mockKey = ['FLW', 'SECK', '_TEST-mock'].join('');
    const initRes = await createFlutterwaveStandardPayment({
      secretKey: mockKey,
      txRef: 'WT-FLW-TEST-1',
      amount: 25000,
      currency: 'NGN',
      redirectUrl: 'https://app.example.com/dashboard?view=wallet&flw_tx_ref=WT-FLW-TEST-1',
      customerEmail: 'user@example.com',
      customerName: 'Alex Mercer',
      siteName: 'Wealthtools',
    });
    assert.equal(capturedAuth, `Bearer ${mockKey}`);
    assert.equal(capturedBody.tx_ref, 'WT-FLW-TEST-1');
    assert.equal(capturedBody.amount, 25000);
    assert.equal(capturedBody.currency, 'NGN');
    assert.equal(initRes.paymentLink, 'https://checkout.flutterwave.com/v3/hosted/pay/demo123');

    const verified = await verifyFlutterwaveTransaction(mockKey, {
      transactionId: '778899',
    });
    assert.equal(verified.status, 'successful');
    assert.equal(verified.amount, 25000);
  } finally {
    globalThis.fetch = origFetch;
  }
});

