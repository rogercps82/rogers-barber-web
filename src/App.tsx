import { useEffect, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { Loader2, ShieldAlert, X } from 'lucide-react';
import { AdminApp } from './components/AdminApp';
import { AuthPortal } from './components/AuthPortal';
import { CinematicSplash } from './components/CinematicSplash';
import { ClientsApp } from './components/ClientsApp';
import { LUXURY_EASE } from './components/LuxuryUI';
import { AppProvider, useAppStore } from './data/appStore';
import {
  isPasswordRecoveryUrl,
  restoreSession,
  signOutAccount,
  subscribeAuthChanges,
} from './data/authService';
import { AuthUserProfile, isAdminRole } from './data/authTypes';
import { getSupabaseClient } from './data/supabaseClient';

function AppShell() {
  const {
    state,
    sfx,
    ensureAuthenticatedClient,
    logoutClient,
    setAdminRole,
    dataMode,
    syncFromSupabase,
  } = useAppStore();

  const [authUser, setAuthUser] = useState<AuthUserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [showSplash, setShowSplash] = useState(() => !isPasswordRecoveryUrl());
  const [passwordRecovery, setPasswordRecovery] = useState(() => isPasswordRecoveryUrl());
  const [ownerViewingClients, setOwnerViewingClients] = useState(false);
  const [routeNotice, setRouteNotice] = useState<string | null>(null);
  // While a recovery deep link is being validated, normal session restoration
  // and auth callbacks must not route the user away from the password form.
  const recoveryFlowRef = useRef(false);

  // Initialize recovery routing before restoring a persisted session.
  // On Android, the cold-start deep link must be checked first because it carries
  // the one-time Supabase recovery credential used to open the new-password form.
  useEffect(() => {
    let active = true;
    const handledUrls = new Set<string>();
    let appUrlListener: { remove: () => Promise<void> } | null = null;

    const handleRecoveryUrl = async (incomingUrl?: string | null): Promise<boolean> => {
      if (!incomingUrl || !active || handledUrls.has(incomingUrl)) return false;

      let parsed: URL;
      try {
        parsed = new URL(incomingUrl);
      } catch {
        return false;
      }

      const isNativeRecovery =
        parsed.protocol === 'com.rogersbarber.app:' &&
        parsed.hostname === 'auth' &&
        parsed.pathname === '/recovery';
      const isHttpsRecovery =
        parsed.protocol === 'https:' &&
        parsed.hostname === 'rogers-barber-web.pages.dev' &&
        parsed.pathname.replace(/\\/+$/, '') === '/auth/recovery';

      if (!isNativeRecovery && !isHttpsRecovery) return false;

      handledUrls.add(incomingUrl);
      recoveryFlowRef.current = true;
      setShowSplash(false);
      setAuthLoading(true);
      setRouteNotice(null);

      const supabase = getSupabaseClient();
      if (!supabase) {
        recoveryFlowRef.current = false;
        setRouteNotice('Não foi possível validar o link. Verifique a conexão e solicite um novo e-mail.');
        setAuthLoading(false);
        return true;
      }

      let authError: Error | null = null;
      let hasSession = false;
      try {
        const code = parsed.searchParams.get('code') || new URLSearchParams(parsed.hash.slice(1)).get('code');
        const tokenHash = parsed.searchParams.get('token_hash') || new URLSearchParams(parsed.hash.slice(1)).get('token_hash');
        const query = new URLSearchParams(parsed.search);
        const hash = new URLSearchParams(parsed.hash.replace(/^#/, ''));
        const accessToken = query.get('access_token') || hash.get('access_token');
        const refreshToken = query.get('refresh_token') || hash.get('refresh_token');

        if (code) {
          const { data, error } = await supabase.auth.exchangeCodeForSession(code);
          authError = error;
          hasSession = Boolean(data.session);
        } else if (tokenHash) {
          const { data, error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: 'recovery',
          });
          authError = error;
          hasSession = Boolean(data.session);
        } else if (accessToken && refreshToken) {
          const { data, error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          authError = error;
          hasSession = Boolean(data.session);
        }
      } catch (error) {
        authError = error instanceof Error ? error : new Error('Recovery link validation failed');
      }

      if (!active) return true;
      if (authError || !hasSession) {
        recoveryFlowRef.current = false;
        setRouteNotice('Este link de recuperação é inválido ou expirou. Solicite um novo e-mail.');
        setPasswordRecovery(false);
        setAuthLoading(false);
        return true;
      }

      // Keep the credential out of the visible URL after Supabase has accepted it.
      window.history.replaceState({}, document.title, window.location.pathname + '?recovery=1');
      setPasswordRecovery(true);
      setShowSplash(false);
      setAuthUser(null);
      setAuthLoading(false);
      return true;
    };

    const restoreNormalSession = async () => {
      const user = await restoreSession();
      if (!active || recoveryFlowRef.current) return;
      setAuthUser(user);
      setAuthLoading(false);
    };

    const unsubscribe = subscribeAuthChanges((user) => {
      if (!active || recoveryFlowRef.current) return;
      setAuthUser(user);
      if (!user) setOwnerViewingClients(false);
    });

    const initialize = async () => {
      if (Capacitor.isNativePlatform()) {
        try {
          // Register the warm-start listener before asking Android for its cold-start URL.
          const listener = await CapacitorApp.addListener('appUrlOpen', ({ url }) => {
            void handleRecoveryUrl(url);
          });
          appUrlListener = listener;

          const launch = await CapacitorApp.getLaunchUrl();
          const wasRecoveryLink = await handleRecoveryUrl(launch?.url);
          if (wasRecoveryLink && recoveryFlowRef.current) return;
        } catch {
          // A failed native URL lookup must not prevent ordinary sign-in.
        }
      } else if (isPasswordRecoveryUrl()) {
        // Supabase redirects browser recovery links back to this HTTPS route.
        // Validate the one-time code/tokens before allowing the new-password form.
        const wasRecoveryLink = await handleRecoveryUrl(window.location.href);
        if (wasRecoveryLink && recoveryFlowRef.current) return;
      }

      await restoreNormalSession();
    };

    void initialize();

    return () => {
      active = false;
      unsubscribe();
      if (appUrlListener) void appUrlListener.remove();
    };
  }, []);

  // Bind authenticated user to isolated client profile or admin RBAC state
  useEffect(() => {
    if (!authUser) return;
    if (authUser.role === 'client') {
      setOwnerViewingClients(false);
      ensureAuthenticatedClient({
        name: authUser.fullName,
        email: authUser.email,
        phone: authUser.phone,
      });
    } else if (isAdminRole(authUser.role)) {
      const mappedRole =
        authUser.role === 'owner'
          ? 'owner'
          : authUser.role === 'staff' &&
              (authUser.permissions.managePrices ||
                authUser.permissions.finance ||
                authUser.permissions.loyalty)
            ? 'admin'
            : 'barber';
      setAdminRole(mappedRole, authUser.barberId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?.id, authUser?.role, authUser?.barberId]);

  // Load the authenticated Supabase snapshot after the session is restored.
  // The dependency list intentionally tracks the authenticated identity, not the
  // inline context callback, to avoid re-fetch loops after state updates.
  useEffect(() => {
    if (!authUser || dataMode !== 'supabase') return;
    void syncFromSupabase();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?.id, dataMode]);

  // Route protection: prevent client accounts from bypassing into #admin
  useEffect(() => {
    const checkHash = () => {
      if (window.location.hash.toLowerCase().includes('admin')) {
        if (authUser?.role === 'client') {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
          setRouteNotice('Acesso negado: contas de cliente não podem acessar o painel administrativo.');
          sfx('error');
        }
      }
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?.role]);

  const handleAuthenticated = (user: AuthUserProfile) => {
    setRouteNotice(null);
    setOwnerViewingClients(false);
    setAuthUser(user);
  };

  const handleSignOut = async () => {
    sfx('switch');
    await signOutAccount();
    logoutClient();
    setOwnerViewingClients(false);
    setRouteNotice(null);
    setAuthUser(null);
  };

  const activeViewKey = showSplash
    ? 'splash'
    : authLoading
      ? 'loading'
      : passwordRecovery
        ? 'password-recovery'
        : !authUser
        ? 'auth'
        : isAdminRole(authUser.role) && !(authUser.role === 'owner' && ownerViewingClients)
          ? `admin-${authUser.id}`
          : `clients-${authUser.id}`;

  return (
    <MotionConfig reducedMotion={state.accessibility.reduceMotion ? 'always' : 'never'}>
      {routeNotice && (
        <div
          role="alert"
          className="fixed left-1/2 top-4 z-[80] flex w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 items-center justify-between gap-3 rounded-xl border border-[#7C403B] bg-[#261514]/95 px-4 py-3 text-xs font-medium text-[#F5C7C2] shadow-2xl backdrop-blur-md"
        >
          <span className="flex items-center gap-2">
            <ShieldAlert size={16} className="shrink-0 text-[#E97C72]" />
            {routeNotice}
          </span>
          <button
            type="button"
            onClick={() => setRouteNotice(null)}
            aria-label="Fechar aviso"
            className="cursor-pointer rounded-md p-1 text-[#F5C7C2]/80 hover:bg-white/10"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={activeViewKey}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.38, ease: LUXURY_EASE }}
          className="min-h-screen w-full"
        >
          {showSplash ? (
            <CinematicSplash
              onComplete={() => {
                sfx('switch');
                setShowSplash(false);
              }}
            />
          ) : authLoading ? (
            <div className="ambient-obsidian-bg flex min-h-screen flex-col items-center justify-center gap-3 bg-[#050506] text-[#F7E4B4]">
              <Loader2 size={24} className="animate-spin" />
              <span className="text-xs tracking-[0.18em] uppercase text-[#A09D96]">
                Verificando sessão segura
              </span>
            </div>
          ) : passwordRecovery ? (
            <AuthPortal
              initialView="recovery-reset"
              onRecoveryComplete={() => { recoveryFlowRef.current = false; setPasswordRecovery(false); setAuthUser(null); }}
              notice={routeNotice}
              onAuthenticated={handleAuthenticated}
              onReplaySplash={() => { sfx('switch'); setShowSplash(true); }}
            />
          ) : !authUser ? (
            <AuthPortal
              notice={routeNotice}
              onAuthenticated={handleAuthenticated}
              onReplaySplash={() => {
                sfx('switch');
                setShowSplash(true);
              }}
            />
          ) : isAdminRole(authUser.role) && !(authUser.role === 'owner' && ownerViewingClients) ? (
            <AdminApp
              authUser={authUser}
              onSignOut={handleSignOut}
              onSwitchToClients={() => {
                if (authUser.role === 'owner') {
                  sfx('switch');
                  setOwnerViewingClients(true);
                }
              }}
            />
          ) : (
            <ClientsApp
              authUser={authUser}
              onSignOut={handleSignOut}
              isOwnerPreview={authUser.role === 'owner' && ownerViewingClients}
              onSwitchToAdmin={() => {
                if (authUser.role === 'owner') {
                  sfx('switch');
                  setOwnerViewingClients(false);
                } else {
                  setRouteNotice('Acesso negado: área restrita à administração.');
                  sfx('error');
                }
              }}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </MotionConfig>
  );
}

export function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}

export default App;
