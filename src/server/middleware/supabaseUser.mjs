import { createClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://ockfcebnfclpsfzjyfun.supabase.co';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function decodeJwtRole(key) {
  const parts = key.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return typeof payload?.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

/** Accept only Supabase public client keys; a service/secret key must never be forwarded here. */
export function isSupabasePublishableKey(value) {
  const key = typeof value === 'string' ? value.trim() : '';
  if (!key || key.length > 512 || key.startsWith('sb_secret_')) return false;
  if (key.startsWith('sb_publishable_')) return true;
  // Backward compatibility for legacy Supabase anon JWT API keys; reject service_role keys.
  return decodeJwtRole(key) === 'anon';
}

function resolveSupabaseUrl(env) {
  const value = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL).trim();
  try {
    const url = new URL(value);
    const localHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
    if (url.protocol !== 'https:' && !localHttp) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function bearerToken(req) {
  const header = String(req.headers.authorization || '');
  const match = /^Bearer ([A-Za-z0-9_.-]{32,8192})$/i.exec(header);
  return match?.[1] || null;
}

/**
 * Authenticate requests with the current Supabase access token, then attach a user-scoped
 * Supabase client. All subsequent REST queries retain the caller JWT and therefore remain
 * subject to the project's RLS policies; no service-role key is accepted or used here.
 */
export function createSupabaseUserMiddleware({
  env = process.env,
  createClientImpl = createClient,
  resolveContext,
} = {}) {
  return async function requireSupabaseUser(req, res, next) {
    const token = bearerToken(req);
    const publishableKey = String(req.headers.apikey || '').trim();
    if (!token || !isSupabasePublishableKey(publishableKey)) {
      return res.status(401).json({
        ok: false,
        error: 'Authentification Supabase requise.',
        requestId: req.requestId || 'unknown',
      });
    }

    try {
      let context;
      if (typeof resolveContext === 'function') {
        context = await resolveContext({ req, token, publishableKey });
      } else {
        const supabaseUrl = resolveSupabaseUrl(env);
        if (!supabaseUrl) {
          return res.status(503).json({
            ok: false,
            error: 'Configuration Supabase indisponible.',
            requestId: req.requestId || 'unknown',
          });
        }
        const client = createClientImpl(supabaseUrl, publishableKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
          global: { headers: { Authorization: `Bearer ${token}` } },
        });
        const { data, error } = await client.auth.getUser(token);
        if (error || !data?.user?.id || !UUID_PATTERN.test(data.user.id)) {
          return res.status(401).json({
            ok: false,
            error: 'Session Supabase invalide ou expirée.',
            requestId: req.requestId || 'unknown',
          });
        }
        context = { user: data.user, client };
      }

      if (!context?.user?.id || !UUID_PATTERN.test(context.user.id) || !context.client) {
        return res.status(401).json({
          ok: false,
          error: 'Session Supabase invalide ou expirée.',
          requestId: req.requestId || 'unknown',
        });
      }
      req.user = context.user;
      req.supabase = context.client;
      return next();
    } catch {
      return res.status(503).json({
        ok: false,
        error: 'Service d’authentification temporairement indisponible.',
        requestId: req.requestId || 'unknown',
      });
    }
  };
}

export const SUPABASE_USER_ID_PATTERN = UUID_PATTERN;
