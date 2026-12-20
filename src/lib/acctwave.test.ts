import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AcctwaveApiError,
  buildAcctwaveOrderPayload,
  createAcctwaveClient,
  mapAcctwaveStatusToOrderStatus,
  maskApiKey,
  normalizeAcctwaveServices,
} from './acctwave.ts';

describe('Acctwave API v2 client & normalization helpers', () => {
  it('masks secret API keys without exposing middle characters', () => {
    const sampleLivePrefix = ['sk', 'live', ''].join('_');
    const sampleLiveKey = `${sampleLivePrefix}example00000000000000000000000000000000fe50`;
    assert.equal(maskApiKey(sampleLiveKey), `${sampleLivePrefix}••••••fe50`);
    assert.equal(maskApiKey(''), '');
    assert.equal(maskApiKey('shortkey'), '******ey');
  });

  it('normalizes live Acctwave /services catalog with tiered +50%/+30% selling markup', () => {
    const normalized = normalizeAcctwaveServices([
      {
        service: 'svc_R8L4Kq2uAzxjM3N7wP9cV1bT',
        name: 'SEO Starter &amp; Growth Package',
        type: 'Package',
        rate: '148750',
        min: 100,
        max: 1,
        category: 'SEO &amp; Traffic',
        refill: false,
        cancel: false,
        currency: 'NGN',
      },
      {
        service: 'svc_IGLikesLow',
        name: 'Instagram Likes',
        type: 'Default',
        rate: '1000',
        min: 50,
        max: 10000,
        category: 'Instagram Likes',
        refill: true,
        cancel: true,
        currency: 'NGN',
      },
    ]);

    assert.equal(normalized.length, 2);
    assert.equal(normalized[0].service, 'svc_R8L4Kq2uAzxjM3N7wP9cV1bT');
    assert.equal(normalized[0].name, 'SEO Starter & Growth Package');
    assert.equal(normalized[0].category, 'SEO & Traffic');
    assert.equal(normalized[0].supplierRate, 148750);
    assert.equal(normalized[0].rate, 193375); // >5000 gets +30%
    assert.equal(normalized[1].supplierRate, 1000);
    assert.equal(normalized[1].rate, 1500); // <=5000 gets +50%
  });

  it('maps upstream Acctwave order statuses cleanly', () => {
    assert.equal(mapAcctwaveStatusToOrderStatus('Completed'), 'completed');
    assert.equal(mapAcctwaveStatusToOrderStatus('In progress'), 'in_progress');
    assert.equal(mapAcctwaveStatusToOrderStatus('Partial'), 'in_progress');
    assert.equal(mapAcctwaveStatusToOrderStatus('Canceled'), 'cancelled');
    assert.equal(mapAcctwaveStatusToOrderStatus('Cancelled'), 'cancelled');
    assert.equal(mapAcctwaveStatusToOrderStatus('Refunded'), 'cancelled');
    assert.equal(mapAcctwaveStatusToOrderStatus('Pending'), 'pending');
  });

  it('builds /order payloads and attaches Bearer & Idempotency-Key headers cleanly', async () => {
    const calls: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      calls.push({
        url: String(input),
        method: init?.method || 'GET',
        headers: (init?.headers as Record<string, string>) || {},
        body: init?.body ? String(init.body) : undefined,
      });
      if (String(input).endsWith('/balance')) {
        return new Response(JSON.stringify({ balance: 85125, currency: 'NGN' }), { status: 200 });
      }
      if (String(input).endsWith('/order')) {
        return new Response(
          JSON.stringify({ status: 'success', order: 123456, charge: 14875, balance: 70250 }),
          { status: 201 }
        );
      }
      return new Response(
        JSON.stringify({ status: 'error', code: 'INSUFFICIENT_BALANCE', error: 'Account balance too low' }),
        { status: 402 }
      );
    };

    const sampleKey = ['sk', 'test', '1234567890abcd'].join('_');
    const client = createAcctwaveClient(sampleKey, mockFetch);
    const bal = await client.getBalance();
    assert.equal(bal.balance, 85125);
    assert.equal(calls[0].headers.Authorization, `Bearer ${sampleKey}`);

    const payload = buildAcctwaveOrderPayload(
      { service: 'svc_abc', min: 10, max: 1000, type: 'Default' },
      'https://instagram.com/example',
      250
    );
    const order = await client.placeOrder({ ...payload, idempotencyKey: 'ord-999' });
    assert.equal(order.order, 123456);
    assert.equal(calls[1].headers['Idempotency-Key'], 'ord-999');
    assert.deepEqual(JSON.parse(calls[1].body || '{}'), {
      service: 'svc_abc',
      link: 'https://instagram.com/example',
      quantity: 250,
    });

    await assert.rejects(
      () => client.getOrderStatus('999'),
      (err: unknown) =>
        err instanceof AcctwaveApiError && err.status === 402 && err.code === 'INSUFFICIENT_BALANCE'
    );
  });
});
