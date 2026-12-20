import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  attachResponseFlushGuard,
  createStateFlushController,
  isVercelEnvironment,
  resolveDataDir,
  shouldFlushAfterRequest,
  shouldHydrateBeforeRequest,
} from './serverlessRuntime';
import {
  hydrateDatabaseFromSupabase,
  syncDatabaseToSupabase,
  type PersistedDatabaseState,
} from './supabaseDb';
import { createDefaultPricingConfig } from './domain';

test('isVercelEnvironment and resolveDataDir switch safely between local and Vercel', () => {
  assert.equal(isVercelEnvironment({}), false);
  assert.equal(isVercelEnvironment({ VERCEL: '0' }), false);
  assert.equal(isVercelEnvironment({ VERCEL: 'false' }), false);
  assert.equal(isVercelEnvironment({ VERCEL: '1' }), true);

  assert.equal(resolveDataDir({}, '/srv/app'), path.resolve('/srv/app', '.data'));
  assert.equal(resolveDataDir({ VERCEL: '1' }, '/var/task'), path.join('/tmp', 'wealthtools-data'));
});

test('shouldHydrateBeforeRequest and shouldFlushAfterRequest filter paths and methods accurately', () => {
  assert.equal(shouldHydrateBeforeRequest('/api/wallet'), true);
  assert.equal(shouldHydrateBeforeRequest('/api/auth/session?t=1'), true);
  assert.equal(shouldHydrateBeforeRequest('/s/WT-TRACK-1'), true);
  assert.equal(shouldHydrateBeforeRequest('/assets/index.js'), false);
  assert.equal(shouldHydrateBeforeRequest('/favicon.svg'), false);

  assert.equal(shouldFlushAfterRequest('GET', '/api/wallet'), false);
  assert.equal(shouldFlushAfterRequest('HEAD', '/api/wallet'), false);
  assert.equal(shouldFlushAfterRequest('POST', '/api/wallet/flutterwave/verify'), true);
  assert.equal(shouldFlushAfterRequest('POST', '/api/webhooks/flutterwave'), true);
  assert.equal(shouldFlushAfterRequest('PATCH', '/api/admin/pricing/services'), true);
  assert.equal(shouldFlushAfterRequest('DELETE', '/api/admin/tutorials/123'), true);
  assert.equal(shouldFlushAfterRequest('POST', '/not-api'), false);
});

test('createStateFlushController coalesces dirty mutations and preserves dirty flag on failure', async () => {
  let calls = 0;
  let balance = 0;
  let failNext = false;
  let persistedBalance = 0;

  const controller = createStateFlushController(async () => {
    calls += 1;
    const snapshot = balance;
    await new Promise((r) => setTimeout(r, 15));
    if (failNext) {
      failNext = false;
      return { ok: false, error: 'temporary outage' };
    }
    persistedBalance = snapshot;
    return { ok: true };
  });

  // Clean flush does nothing
  const cleanResult = await controller.flush();
  assert.equal(cleanResult.ok, true);
  assert.equal(calls, 0);

  // Overlapping mutation while first flush is in-flight forces a second pass
  balance = 5000;
  controller.markDirty();
  const firstFlush = controller.flush();
  balance = 12500;
  controller.markDirty();
  const secondFlush = controller.flush();

  const [r1, r2] = await Promise.all([firstFlush, secondFlush]);
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.equal(persistedBalance, 12500);
  assert.equal(calls, 2);
  assert.equal(controller.isDirty(), false);

  // Failed flush leaves dirty=true so next retry succeeds
  balance = 20000;
  failNext = true;
  controller.markDirty();
  const failed = await controller.flush();
  assert.equal(failed.ok, false);
  assert.equal(controller.isDirty(), true);
  assert.equal(persistedBalance, 12500);

  const recovered = await controller.flush();
  assert.equal(recovered.ok, true);
  assert.equal(persistedBalance, 20000);
  assert.equal(controller.isDirty(), false);
});

test('attachResponseFlushGuard awaits state persistence before sending response and avoids double flush', async () => {
  const events: string[] = [];
  let flushCalls = 0;
  const headers: Record<string, string> = {};

  const res: any = {
    headersSent: false,
    setHeader(k: string, v: string) {
      headers[k] = v;
    },
    json(payload: any) {
      events.push(`json:${JSON.stringify(payload)}`);
      return res.send(JSON.stringify(payload));
    },
    send(body: any) {
      events.push(`send:${body}`);
      return res.end(body);
    },
    end(body: any) {
      events.push(`end:${body}`);
      res.headersSent = true;
      return res;
    },
  };

  attachResponseFlushGuard(res, async () => {
    flushCalls += 1;
    await new Promise((r) => setTimeout(r, 10));
    events.push('flushed');
    return { ok: true };
  });

  res.json({ balance: 15000 });
  // Immediately after calling res.json, response must NOT have been sent yet
  assert.equal(events.length, 0);

  await new Promise((r) => setTimeout(r, 40));
  assert.equal(flushCalls, 1);
  assert.deepEqual(events, [
    'flushed',
    'json:{"balance":15000}',
    'send:{"balance":15000}',
    'end:{"balance":15000}',
  ]);
  assert.equal(headers['x-supabase-sync'], undefined);
});

test('attachResponseFlushGuard tags response header on sync failure without dropping HTTP response', async () => {
  const headers: Record<string, string> = {};
  let errorSeen = '';
  let sentBody = '';

  const res: any = {
    headersSent: false,
    setHeader(k: string, v: string) {
      headers[k] = v;
    },
    json(payload: any) {
      sentBody = JSON.stringify(payload);
      res.headersSent = true;
      return res;
    },
    send: (b: any) => b,
    end: (b: any) => b,
  };

  attachResponseFlushGuard(
    res,
    async () => ({ ok: false, error: 'table missing' }),
    (err) => {
      errorSeen = err;
    }
  );

  res.json({ ok: true });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(errorSeen, 'table missing');
  assert.equal(headers['x-supabase-sync'], 'failed');
  assert.equal(sentBody, '{"ok":true}');
});

test('wallet balance survives simulated Vercel cold start when flushed to Supabase before response', async () => {
  const stored = new Map<string, any[]>();
  const mockSupabase: any = {
    from(table: string) {
      return {
        upsert: async (rows: any[]) => {
          const existing = stored.get(table) || [];
          const byId = new Map(existing.map((r) => [r.id, r]));
          for (const row of rows) byId.set(row.id, row);
          stored.set(table, Array.from(byId.values()));
          return { error: null };
        },
        select: () => ({
          in: async (_col: string, ids: string[]) => ({
            data: (stored.get(table) || []).filter((r) => ids.includes(r.id)),
            error: null,
          }),
        }),
      };
    },
  };

  // Lambda Instance A credits wallet and flushes before responding
  const instanceAState: PersistedDatabaseState = {
    users: [
      {
        id: 'usr-1',
        supabaseUserId: '22222222-2222-4222-8222-222222222222',
        email: 'buyer@example.com',
        fullName: 'Grace Hopper',
        role: 'user',
        permissions: [],
        walletBalance: 0,
        emailVerified: true,
        createdAt: '2026-12-19T00:00:00.000Z',
        passwordHash: '',
      },
    ],
    sessions: { tokA: 'usr-1' },
    fundingRequests: [],
    flutterwavePayments: [],
    transactions: [],
    orders: [],
    receiptTemplates: [],
    cargoShipments: [],
    emailLogs: [],
    pricingConfig: createDefaultPricingConfig(),
  };

  const controller = createStateFlushController(async () => {
    const res = await syncDatabaseToSupabase(mockSupabase, structuredClone(instanceAState));
    return { ok: res.ok, error: res.error };
  });

  // Simulate Flutterwave credit
  instanceAState.users[0].walletBalance = 25000;
  controller.markDirty();
  const flushRes = await controller.flush();
  assert.equal(flushRes.ok, true);

  // Lambda Instance B cold-starts and hydrates from Supabase
  const coldHydrate = await hydrateDatabaseFromSupabase(mockSupabase);
  assert.equal(coldHydrate.found, true);
  assert.equal(coldHydrate.rawState?.users?.[0]?.walletBalance, 25000);
  assert.equal(coldHydrate.rawState?.sessions?.tokA, 'usr-1');
});
