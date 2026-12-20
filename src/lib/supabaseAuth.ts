import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { UserRole } from '../types/wealthtools';

export type AuthPortalScope = 'user' | 'admin' | 'sub_admin';

export interface SupabaseEnvConfig {
  configured: boolean;
  hasServiceRole: boolean;
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

export function getSupabaseEnvConfig(env: Record<string, string | undefined> = process.env): SupabaseEnvConfig {
  const rawUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const validUrl = /^https?:\/\/[^/\s]+/i.test(rawUrl);

  return {
    configured: Boolean(validUrl && anonKey),
    hasServiceRole: Boolean(validUrl && serviceRoleKey),
    url: validUrl ? rawUrl : '',
    anonKey,
    serviceRoleKey,
  };
}

export function createSupabaseAnonClient(url: string, anonKey: string): SupabaseClient {
  return createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

export function createSupabaseServiceClient(url: string, serviceRoleKey: string): SupabaseClient {
  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

export function resolveUserDisplayName(
  explicitName?: string,
  metadata?: Record<string, unknown> | null,
  email?: string
): string {
  const fromExplicit = (explicitName || '').trim();
  if (fromExplicit) return fromExplicit;

  const metaFull =
    typeof metadata?.full_name === 'string'
      ? metadata.full_name.trim()
      : typeof metadata?.name === 'string'
        ? metadata.name.trim()
        : '';
  if (metaFull) return metaFull;

  const cleanEmail = (email || '').trim();
  if (cleanEmail.includes('@')) {
    return cleanEmail.split('@')[0] || 'Wealthtools User';
  }
  return 'Wealthtools User';
}

export function resolvePortalAccess(
  role: UserRole,
  portal: AuthPortalScope = 'user'
): { ok: true } | { ok: false; error: string } {
  if (portal === 'admin') {
    if (role !== 'super_admin') {
      return {
        ok: false,
        error: 'Access denied: Only Super Admin accounts can sign in via the Admin Portal link.',
      };
    }
    return { ok: true };
  }
  if (portal === 'sub_admin') {
    if (role !== 'sub_admin' && role !== 'super_admin') {
      return {
        ok: false,
        error: 'Access denied: Only authorized Sub-Admin or Admin accounts can sign in here.',
      };
    }
    return { ok: true };
  }
  return { ok: true };
}

export function buildSupabaseRedirectUrl(
  origin: string,
  portal: AuthPortalScope = 'user',
  flowType?: string
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const params = new URLSearchParams();
  if (portal !== 'user') {
    params.set('portal', portal);
  }
  if (flowType) {
    params.set('type', flowType);
  }
  const qs = params.toString();
  return `${cleanOrigin}/auth/callback${qs ? `?${qs}` : ''}`;
}

export function mapSupabaseAuthError(message?: string): {
  status: number;
  code?: string;
  message: string;
} {
  const raw = (message || '').trim();
  const lower = raw.toLowerCase();

  if (lower.includes('email not confirmed')) {
    return {
      status: 403,
      code: 'EMAIL_NOT_CONFIRMED',
      message:
        'Please verify your email address before signing in. Open the verification link in your inbox or resend it below.',
    };
  }
  if (lower.includes('invalid login credentials') || lower.includes('invalid_credentials')) {
    return {
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password.',
    };
  }
  if (lower.includes('already registered') || lower.includes('already been registered')) {
    return {
      status: 409,
      code: 'EMAIL_EXISTS',
      message: 'An account with this email already exists.',
    };
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      message: 'Too many authentication attempts. Please wait a moment and try again.',
    };
  }
  if (lower.includes('expired') || lower.includes('invalid token') || lower.includes('otp_expired')) {
    return {
      status: 401,
      code: 'EXPIRED_LINK',
      message: 'This verification or magic link has expired or already been used. Please request a new one.',
    };
  }
  return {
    status: 400,
    message: raw || 'Authentication request failed.',
  };
}
