import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';

/**
 * Supabase browser client adapter for Roger's Barber.
 * Uses only public browser-safe variables (never service_role or private secrets).
 * When credentials are absent, the client remains null and the app operates strictly
 * in local preview mode with clear status labeling.
 */

export interface SupabaseConfigInfo {
  url: string;
  publishableKey: string;
  isConfigured: boolean;
}

export function getSupabaseConfig(): SupabaseConfigInfo {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
  const publishableKey = (
    (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
    ''
  ).trim();

  return {
    url,
    publishableKey,
    isConfigured: url.length > 0 && publishableKey.length > 0,
  };
}

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function getSupabaseClient(): SupabaseClient | null {
  const config = getSupabaseConfig();
  if (!config.isConfigured) return null;

  const signature = `${config.url}::${config.publishableKey}`;
  if (cachedClient && cachedKey === signature) {
    return cachedClient;
  }

  cachedClient = createClient(config.url, config.publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // Native deep links are parsed explicitly by App.tsx; avoid a second, competing
      // browser URL callback processor on Capacitor Android.
      // Recovery URLs are validated explicitly by App.tsx so code exchange cannot race
      // Supabase's automatic URL callback processing on the password-reset screen.
      detectSessionInUrl:
        !Capacitor.isNativePlatform() &&
        window.location.pathname.replace(/\/+$/, '').toLowerCase() !== '/auth/recovery',
      storageKey: 'rogers-barber-sb-auth',
    },
  });
  cachedKey = signature;
  return cachedClient;
}

/**
 * Isolated client used only to request password-recovery emails.
 *
 * The APK opens email links in Chrome, which is a different browser storage
 * context from the Android WebView. PKCE would require the verifier created
 * in the WebView to exchange the code in Chrome. Implicit recovery avoids
 * that cross-browser verifier dependency; the HTTPS recovery page then
 * validates the returned one-time tokens with the regular app client.
 *
 * This client never persists a session and does not change normal sign-in.
 */
export function getPasswordRecoveryRequestClient(): SupabaseClient | null {
  const config = getSupabaseConfig();
  if (!config.isConfigured) return null;

  return createClient(config.url, config.publishableKey, {
    auth: {
      flowType: 'implicit',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'rogers-barber-recovery-request',
    },
  });
}

export async function testSupabaseConnection(): Promise<{
  ok: boolean;
  message: string;
}> {
  const config = getSupabaseConfig();
  if (!config.isConfigured) {
    return {
      ok: false,
      message:
        'Variáveis VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY não configuradas neste ambiente. Autenticação real requer conexão com seu projeto Supabase.',
    };
  }

  try {
    const endpoint = `${config.url.replace(/\/$/, '')}/auth/v1/settings`;
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        apikey: config.publishableKey,
      },
    });
    if (response.ok) {
      return { ok: true, message: 'Supabase Auth acessível com chave pública.' };
    }
    return {
      ok: false,
      message: `Servidor retornou HTTP ${response.status}. Verifique URL, chave pública e configurações do projeto.`,
    };
  } catch {
    return {
      ok: false,
      message: 'Não foi possível conectar ao endpoint Supabase a partir deste navegador.',
    };
  }
}
