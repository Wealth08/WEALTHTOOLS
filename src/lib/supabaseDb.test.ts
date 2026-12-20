import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appIdToUuid,
  mergeSupabasePayloads,
  splitStateForSupabase,
  type PersistedDatabaseState,
} from './supabaseDb';
import { createDefaultPricingConfig } from './domain';

test('appIdToUuid converts app IDs deterministically and preserves valid UUIDs', () => {
  const existingUuid = '550e8400-e29b-41d4-a716-446655440000';
  assert.equal(appIdToUuid(existingUuid.toUpperCase()), existingUuid);

  const mapped1 = appIdToUuid('ord-seed-001');
  const mapped2 = appIdToUuid('ord-seed-001');
  const mappedOther = appIdToUuid('ord-seed-002');
  assert.match(mapped1, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(mapped1, mapped2);
  assert.notEqual(mapped1, mappedOther);
});

test('splitStateForSupabase and mergeSupabasePayloads separate and rehydrate Acctwave catalog cleanly', () => {
  const sampleState: PersistedDatabaseState = {
    users: [],
    sessions: { tok1: 'usr-1' },
    fundingRequests: [],
    flutterwavePayments: [],
    transactions: [],
    orders: [],
    receiptTemplates: [],
    cargoShipments: [],
    emailLogs: [],
    pricingConfig: createDefaultPricingConfig(),
    integrations: {
      acctwaveApiKey: 'dummy_test_key_placeholder',
      acctwaveLastSyncedAt: '2026-12-18T00:00:00.000Z',
      acctwaveCachedServices: [
        {
          service: '101',
          name: 'Instagram Likes',
          type: 'Default',
          rate: 500,
          min: 10,
          max: 1000,
          dripfeed: false,
          refill: true,
          cancel: true,
          category: 'Instagram',
        },
      ],
    },
  };

  const split = splitStateForSupabase(sampleState);
  assert.equal(split.primaryState.integrations?.acctwaveApiKey, 'dummy_test_key_placeholder');
  assert.equal((split.primaryState.integrations as any)?.acctwaveCachedServices, undefined);
  assert.ok(split.acctwaveCatalog);
  assert.equal(split.acctwaveCatalog?.services.length, 1);
  assert.equal(split.acctwaveCatalog?.hash.length, 16);

  const rehydrated = mergeSupabasePayloads(split.primaryState, {
    services: split.acctwaveCatalog!.services,
    lastSyncedAt: split.acctwaveCatalog!.lastSyncedAt,
  });
  assert.ok(rehydrated);
  assert.equal(rehydrated?.integrations?.acctwaveCachedServices?.length, 1);
  assert.equal(rehydrated?.integrations?.acctwaveCachedServices?.[0]?.name, 'Instagram Likes');
  assert.equal(rehydrated?.sessions?.tok1, 'usr-1');
});

test('syncDatabaseToSupabase and hydrateDatabaseFromSupabase round-trip state and skip unchanged catalog uploads', async () => {
  const { hydrateDatabaseFromSupabase, syncDatabaseToSupabase } = await import('./supabaseDb');
  const storedTables = new Map<string, any[]>();
  const upsertCalls: Array<{ table: string; count: number }> = [];

  const mockClient: any = {
    from(table: string) {
      return {
        upsert: async (rows: any[]) => {
          const list = Array.isArray(rows) ? rows : [rows];
          upsertCalls.push({ table, count: list.length });
          const existing = storedTables.get(table) || [];
          const byId = new Map<string, any>();
          for (const item of existing) byId.set(item.id, item);
          for (const item of list) byId.set(item.id, item);
          storedTables.set(table, Array.from(byId.values()));
          return { error: null };
        },
        select: () => ({
          in: async (_col: string, ids: string[]) => {
            const rows = (storedTables.get(table) || []).filter((r) => ids.includes(r.id));
            return { data: rows, error: null };
          },
        }),
      };
    },
  };

  const sampleState: PersistedDatabaseState = {
    users: [
      {
        id: 'usr-sb-1',
        supabaseUserId: '11111111-1111-4111-8111-111111111111',
        email: 'member@example.com',
        fullName: 'Ada Lovelace',
        role: 'user',
        permissions: [],
        walletBalance: 12500,
        emailVerified: true,
        createdAt: '2026-12-18T00:00:00.000Z',
        passwordHash: '',
      },
    ],
    sessions: { 'sess-1': 'usr-sb-1' },
    fundingRequests: [],
    flutterwavePayments: [
      {
        id: 'flw-1',
        txRef: 'WT-FLW-1',
        userId: 'usr-sb-1',
        userEmail: 'member@example.com',
        userName: 'Ada Lovelace',
        amount: 12500,
        currency: 'NGN',
        status: 'successful',
        creditedAt: '2026-12-18T00:00:00.000Z',
        createdAt: '2026-12-18T00:00:00.000Z',
      },
    ],
    transactions: [],
    orders: [],
    receiptTemplates: [],
    cargoShipments: [],
    emailLogs: [],
    pricingConfig: createDefaultPricingConfig(),
    integrations: {
      acctwaveCachedServices: [
        {
          service: '1',
          name: 'Test Service',
          type: 'Default',
          rate: 100,
          min: 10,
          max: 100,
          dripfeed: false,
          refill: false,
          cancel: false,
          category: 'Test',
        },
      ],
    },
  };

  const first = await syncDatabaseToSupabase(mockClient, sampleState);
  assert.equal(first.ok, true);
  assert.ok(first.catalogHash);

  // First sync writes both primary and acctwave_catalog (2 rows in wealthtools_state)
  const firstStateWrite = upsertCalls.find((c) => c.table === 'wealthtools_state');
  assert.equal(firstStateWrite?.count, 2);

  // Second sync with same catalogHash writes only primary (1 row in wealthtools_state)
  upsertCalls.length = 0;
  const second = await syncDatabaseToSupabase(mockClient, sampleState, first.catalogHash);
  assert.equal(second.ok, true);
  const secondStateWrite = upsertCalls.find((c) => c.table === 'wealthtools_state');
  assert.equal(secondStateWrite?.count, 1);

  const hydrated = await hydrateDatabaseFromSupabase(mockClient);
  assert.equal(hydrated.found, true);
  assert.equal(hydrated.rawState?.users?.[0]?.fullName, 'Ada Lovelace');
  assert.equal(hydrated.rawState?.users?.[0]?.walletBalance, 12500);
  assert.equal(hydrated.rawState?.flutterwavePayments?.[0]?.txRef, 'WT-FLW-1');
  assert.equal(hydrated.rawState?.integrations?.acctwaveCachedServices?.length, 1);
});

