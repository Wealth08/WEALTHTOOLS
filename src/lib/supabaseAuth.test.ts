import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSupabaseRedirectUrl,
  getSupabaseEnvConfig,
  mapSupabaseAuthError,
  resolvePortalAccess,
  resolveUserDisplayName,
} from './supabaseAuth';

test('getSupabaseEnvConfig reads SUPABASE_URL and SUPABASE_ANON_KEY safely', () => {
  const empty = getSupabaseEnvConfig({});
  assert.equal(empty.configured, false);
  assert.equal(empty.hasServiceRole, false);

  const valid = getSupabaseEnvConfig({
    SUPABASE_URL: 'https://demo.supabase.co/',
    SUPABASE_ANON_KEY: 'eyJ_anon_example',
    SUPABASE_SERVICE_ROLE_KEY: 'eyJ_service_example',
  });
  assert.equal(valid.configured, true);
  assert.equal(valid.hasServiceRole, true);
  assert.equal(valid.url, 'https://demo.supabase.co');
});

test('resolveUserDisplayName prioritizes signup full name then metadata then email prefix', () => {
  assert.equal(
    resolveUserDisplayName('Chidi Okafor', { full_name: 'Ignored' }, 'chidi@example.com'),
    'Chidi Okafor'
  );
  assert.equal(
    resolveUserDisplayName('', { full_name: 'Amaka Bello' }, 'amaka@example.com'),
    'Amaka Bello'
  );
  assert.equal(resolveUserDisplayName('', null, 'tunde@example.com'), 'tunde');
});

test('resolvePortalAccess enforces Admin and Sub-Admin link access rules', () => {
  assert.equal(resolvePortalAccess('user', 'user').ok, true);
  assert.equal(resolvePortalAccess('user', 'admin').ok, false);
  assert.equal(resolvePortalAccess('sub_admin', 'admin').ok, false);
  assert.equal(resolvePortalAccess('super_admin', 'admin').ok, true);
  assert.equal(resolvePortalAccess('sub_admin', 'sub_admin').ok, true);
  assert.equal(resolvePortalAccess('super_admin', 'sub_admin').ok, true);
  assert.equal(resolvePortalAccess('user', 'sub_admin').ok, false);
});

test('buildSupabaseRedirectUrl generates clean /auth/callback links', () => {
  assert.equal(
    buildSupabaseRedirectUrl('https://wealthtool.online/', 'user'),
    'https://wealthtool.online/auth/callback'
  );
  assert.equal(
    buildSupabaseRedirectUrl('https://wealthtool.online', 'admin'),
    'https://wealthtool.online/auth/callback?portal=admin'
  );
  assert.equal(
    buildSupabaseRedirectUrl('https://wealthtool.online', 'sub_admin', 'recovery'),
    'https://wealthtool.online/auth/callback?portal=sub_admin&type=recovery'
  );
});

test('mapSupabaseAuthError maps unconfirmed email and invalid credentials cleanly', () => {
  const unconfirmed = mapSupabaseAuthError('Email not confirmed');
  assert.equal(unconfirmed.status, 403);
  assert.equal(unconfirmed.code, 'EMAIL_NOT_CONFIRMED');

  const creds = mapSupabaseAuthError('Invalid login credentials');
  assert.equal(creds.status, 401);
  assert.equal(creds.code, 'INVALID_CREDENTIALS');
});
