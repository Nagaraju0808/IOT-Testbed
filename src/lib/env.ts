/**
 * Browser-safe configuration. Only the Supabase URL and the PUBLIC
 * (anon / publishable) key may ever be exposed to the browser; data is
 * protected by RLS. A service-role / secret key here would bypass RLS,
 * so the app refuses to start if one is detected.
 */

export interface AppEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export class ConfigError extends Error {}

function jwtRole(key: string): string | null {
  const parts = key.split('.');
  if (parts.length !== 3) return null;
  try {
    const json = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));
    return (JSON.parse(json) as { role?: string }).role ?? null;
  } catch {
    return null;
  }
}

export function checkPublicKey(key: string): void {
  if (key.startsWith('sb_secret_') || jwtRole(key) === 'service_role') {
    throw new ConfigError(
      'VITE_SUPABASE_ANON_KEY contains a SECRET / service-role key. Never put it in the frontend. ' +
        'Use the anon (publishable) key and rotate the exposed secret key in the Supabase dashboard.',
    );
  }
}

export function readEnv(): AppEnv {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new ConfigError(
      'Supabase is not configured. Copy .env.example to .env.local and set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
    );
  }
  if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)/.test(supabaseUrl)) {
    throw new ConfigError('VITE_SUPABASE_URL must be an https:// URL (http is only allowed for localhost).');
  }
  checkPublicKey(supabaseAnonKey);
  return { supabaseUrl, supabaseAnonKey };
}
