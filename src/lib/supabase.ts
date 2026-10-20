import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ConfigError, readEnv } from './env';

/**
 * "Keep me signed in" decides where the session lives:
 *   ticked   -> localStorage (survives browser restarts)
 *   unticked -> sessionStorage (cleared when the tab/browser closes)
 */
const REMEMBER_KEY = 'tb.remember';

export function setRememberMe(remember: boolean) {
  try {
    localStorage.setItem(REMEMBER_KEY, remember ? '1' : '0');
  } catch {
    /* storage unavailable: fall back to defaults */
  }
}

function rememberMe(): boolean {
  try {
    return localStorage.getItem(REMEMBER_KEY) !== '0';
  } catch {
    return false;
  }
}

const sessionStore = {
  getItem: (key: string) => {
    try {
      return (rememberMe() ? localStorage : sessionStorage).getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string) => {
    try {
      const target = rememberMe() ? localStorage : sessionStorage;
      const other = rememberMe() ? sessionStorage : localStorage;
      target.setItem(key, value);
      other.removeItem(key);
    } catch {
      /* ignore */
    }
  },
  removeItem: (key: string) => {
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

let client: SupabaseClient | null = null;
let configError: ConfigError | null = null;

try {
  const env = readEnv();
  client = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: sessionStore },
  });
} catch (e) {
  configError = e instanceof ConfigError ? e : new ConfigError(String(e));
}

export function getConfigError(): ConfigError | null {
  return configError;
}

export function supabase(): SupabaseClient {
  if (!client) throw configError ?? new ConfigError('Supabase is not configured');
  return client;
}
