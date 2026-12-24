import {
  AuthResult,
  AuthRole,
  AuthUserProfile,
  DEFAULT_BARBER_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  EMPTY_CLIENT_PERMISSIONS,
  FULL_OWNER_PERMISSIONS,
  isAdminRole,
  normalizePermissions,
  UserPermissions,
} from './authTypes';
import { Capacitor } from '@capacitor/core';
import { getPasswordRecoveryRequestClient, getSupabaseClient, getSupabaseConfig } from './supabaseClient';

/**
 * Dual-mode Auth & RBAC Service for Roger's Barber.
 * - When VITE_SUPABASE_URL & VITE_SUPABASE_PUBLISHABLE_KEY are set: uses official Supabase Auth
 *   and reads authoritative role/permissions from `public.profiles` (enforced server-side by RLS).
 * - When env vars are not set in preview: provides an honest local preview store using Web Crypto
 *   salted SHA-256 hashes (zero plaintext passwords, zero hardcoded secrets, zero service_role).
 */

const LOCAL_USERS_KEY = 'rogers_barber_auth_users_v1';
const LOCAL_SESSION_KEY = 'rogers_barber_auth_session_v1';
const LOCAL_RATE_KEY = 'rogers_barber_auth_rate_v1';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_BASE_SECONDS = 30;

interface LocalAuthRecord {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: AuthRole;
  barberId?: string;
  clientProfileId?: string;
  permissions: UserPermissions;
  active: boolean;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

interface RateLimitState {
  failedCount: number;
  lockoutUntil: number;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}::rogers-barber::${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function getPasswordStrength(password: string): {
  score: number;
  label: string;
  valid: boolean;
} {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password)) score += 1;
  if (/[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  const valid = password.length >= 8;
  const label =
    password.length === 0
      ? ''
      : password.length < 8
      ? 'Mínimo de 8 caracteres'
      : score <= 2
      ? 'Fraca'
      : score === 3
      ? 'Razoável'
      : score === 4
      ? 'Forte'
      : 'Excelente';

  return { score, label, valid };
}

function readRateLimit(): RateLimitState {
  try {
    const raw = localStorage.getItem(LOCAL_RATE_KEY);
    if (!raw) return { failedCount: 0, lockoutUntil: 0 };
    return JSON.parse(raw) as RateLimitState;
  } catch {
    return { failedCount: 0, lockoutUntil: 0 };
  }
}

function writeRateLimit(state: RateLimitState) {
  try {
    localStorage.setItem(LOCAL_RATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export function getRemainingCooldownSeconds(): number {
  const rate = readRateLimit();
  const diff = Math.ceil((rate.lockoutUntil - Date.now()) / 1000);
  return diff > 0 ? diff : 0;
}

function registerFailedAttempt(): number {
  const rate = readRateLimit();
  const failedCount = rate.failedCount + 1;
  let lockoutUntil = rate.lockoutUntil;
  if (failedCount >= MAX_FAILED_ATTEMPTS) {
    const extra = failedCount - MAX_FAILED_ATTEMPTS;
    const durationSec = Math.min(LOCKOUT_BASE_SECONDS * Math.pow(2, extra), 300);
    lockoutUntil = Date.now() + durationSec * 1000;
  }
  writeRateLimit({ failedCount, lockoutUntil });
  return getRemainingCooldownSeconds();
}

function resetFailedAttempts() {
  writeRateLimit({ failedCount: 0, lockoutUntil: 0 });
}

function readLocalUsers(): LocalAuthRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LocalAuthRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalUsers(users: LocalAuthRecord[]) {
  localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
}

function toProfile(record: LocalAuthRecord): AuthUserProfile {
  return {
    id: record.id,
    email: record.email,
    fullName: record.fullName,
    phone: record.phone,
    role: record.role,
    barberId: record.barberId,
    clientProfileId: record.clientProfileId,
    permissions: normalizePermissions(record.role, record.permissions),
    active: record.active,
    createdAt: record.createdAt,
    authSource: 'local-preview',
  };
}

function mapSupabaseProfile(row: Record<string, unknown>, fallbackEmail: string): AuthUserProfile {
  const rawRole = String(row.role ?? 'client');
  const role: AuthRole =
    rawRole === 'owner' || rawRole === 'barber' || rawRole === 'staff' || rawRole === 'client'
      ? rawRole
      : 'client';

  return {
    id: String(row.id ?? ''),
    email: String(row.email ?? fallbackEmail),
    fullName: String(row.full_name ?? ''),
    phone: String(row.phone ?? ''),
    role,
    barberId: row.barber_id ? String(row.barber_id) : undefined,
    permissions: normalizePermissions(role, (row.permissions as Partial<UserPermissions>) ?? null),
    active: row.active !== false && row.archived !== true,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    authSource: 'supabase',
  };
}

function translateSupabaseAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials') || m.includes('invalid_credentials')) {
    return 'E-mail ou senha incorretos.';
  }
  if (m.includes('email not confirmed')) {
    return 'Confirme seu e-mail antes de acessar a conta.';
  }
  if (m.includes('already registered') || m.includes('already exists')) {
    return 'Este e-mail já está cadastrado.';
  }
  if (m.includes('password should be at least')) {
    return 'A senha precisa ter pelo menos 8 caracteres.';
  }
  if (m.includes('rate limit') || m.includes('too many requests')) {
    return 'Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.';
  }
  return 'Não foi possível concluir a autenticação. Verifique seus dados e tente novamente.';
}

export function isSupabaseAuthActive(): boolean {
  return getSupabaseConfig().isConfigured;
}

export function hasLocalOwnerConfigured(): boolean {
  if (isSupabaseAuthActive()) return true;
  return readLocalUsers().some((u) => u.role === 'owner' && u.active);
}

export function isPasswordRecoveryUrl(): boolean {
  const hash = window.location.hash.toLowerCase();
  const search = window.location.search.toLowerCase();
  const recoveryPath = window.location.pathname.replace(/\/+$/, '').toLowerCase() === '/auth/recovery';
  return recoveryPath || hash.includes('type=recovery') || search.includes('recovery=1');
}

export async function restoreSession(): Promise<AuthUserProfile | null> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      const sessionUser = data.session?.user;
      if (!sessionUser) return null;
      const { data: profileRow, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', sessionUser.id)
        .maybeSingle();

      if (error || !profileRow) {
        await supabase.auth.signOut();
        return null;
      }

      const profile = mapSupabaseProfile(profileRow, sessionUser.email ?? '');
      if (!profile.active) {
        await supabase.auth.signOut();
        return null;
      }
      return profile;
    } catch {
      return null;
    }
  }

  // Local preview mode session restore
  try {
    const rawId = localStorage.getItem(LOCAL_SESSION_KEY);
    if (!rawId) return null;
    const found = readLocalUsers().find((u) => u.id === rawId && u.active);
    return found ? toProfile(found) : null;
  } catch {
    return null;
  }
}

export function subscribeAuthChanges(
  onChange: (user: AuthUserProfile | null, event?: string) => void
): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' || !session?.user) {
      onChange(null, event);
      return;
    }
    window.setTimeout(async () => {
      const { data: profileRow } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .maybeSingle();
      if (profileRow) {
        const profile = mapSupabaseProfile(profileRow, session.user.email ?? '');
        onChange(profile.active ? profile : null, event);
      }
    }, 0);
  });

  return () => data.subscription.unsubscribe();
}

export async function signInWithEmail(
  emailInput: string,
  password: string,
  portal: 'client' | 'admin'
): Promise<AuthResult> {
  const cooldown = getRemainingCooldownSeconds();
  if (cooldown > 0) {
    return {
      ok: false,
      cooldownSeconds: cooldown,
      error: `Acesso temporariamente pausado por segurança. Tente novamente em ${cooldown}s.`,
    };
  }

  const email = normalizeEmail(emailInput);
  if (!validateEmail(email)) {
    return { ok: false, error: 'Informe um e-mail válido.' };
  }
  if (!password) {
    return { ok: false, error: 'Informe sua senha.' };
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      const cd = registerFailedAttempt();
      return {
        ok: false,
        cooldownSeconds: cd,
        error: translateSupabaseAuthError(error?.message ?? ''),
      };
    }

    // Authoritative role/permission lookup strictly from database profiles (never user_metadata)
    const { data: profileRow, error: profileErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .maybeSingle();

    if (profileErr || !profileRow) {
      await supabase.auth.signOut();
      return { ok: false, error: 'Perfil de acesso não encontrado. Contate a administração.' };
    }

    const profile = mapSupabaseProfile(profileRow, email);
    if (!profile.active) {
      await supabase.auth.signOut();
      return { ok: false, error: 'Esta conta está desativada. Contate o proprietário.' };
    }

    if (portal === 'admin' && !isAdminRole(profile.role)) {
      await supabase.auth.signOut();
      return {
        ok: false,
        error: 'Acesso negado. Contas de cliente não podem acessar o painel administrativo.',
      };
    }

    if (portal === 'client' && isAdminRole(profile.role)) {
      await supabase.auth.signOut();
      return {
        ok: false,
        error: 'Esta conta é administrativa. Utilize o portal Administração.',
      };
    }

    resetFailedAttempts();
    return { ok: true, user: profile };
  }

  // Local preview mode (honest client-side hashed verification)
  const users = readLocalUsers();
  const record = users.find((u) => u.email === email);
  if (!record) {
    const cd = registerFailedAttempt();
    return {
      ok: false,
      cooldownSeconds: cd,
      error: 'E-mail ou senha incorretos.',
    };
  }

  const computedHash = await hashPassword(password, record.salt);
  if (computedHash !== record.passwordHash) {
    const cd = registerFailedAttempt();
    return {
      ok: false,
      cooldownSeconds: cd,
      error: 'E-mail ou senha incorretos.',
    };
  }

  if (!record.active) {
    return { ok: false, error: 'Esta conta está desativada. Contate o proprietário.' };
  }

  if (portal === 'admin' && !isAdminRole(record.role)) {
    return {
      ok: false,
      error: 'Acesso negado. Contas de cliente devem entrar pelo portal Clientes.',
    };
  }

  if (portal === 'client' && isAdminRole(record.role)) {
    return {
      ok: false,
      error: 'Esta conta é da equipe. Utilize o portal Administração.',
    };
  }

  resetFailedAttempts();
  localStorage.setItem(LOCAL_SESSION_KEY, record.id);
  return { ok: true, user: toProfile(record) };
}

/**
 * Public signup strictly creates `client` accounts.
 * Never accepts a role parameter from the UI.
 */
export async function registerClientAccount(params: {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}): Promise<AuthResult> {
  const fullName = params.fullName.trim();
  const email = normalizeEmail(params.email);
  const phone = params.phone.trim();

  if (fullName.length < 3) {
    return { ok: false, error: 'Informe seu nome completo.' };
  }
  if (!validateEmail(email)) {
    return { ok: false, error: 'Informe um e-mail válido.' };
  }
  const strength = getPasswordStrength(params.password);
  if (!strength.valid) {
    return { ok: false, error: 'A senha precisa ter no mínimo 8 caracteres.' };
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password: params.password,
      options: {
        data: {
          full_name: fullName,
          phone,
          // Never send role from the browser; DB trigger enforces role = 'client'
        },
        emailRedirectTo: window.location.origin,
      },
    });

    if (error) {
      return { ok: false, error: translateSupabaseAuthError(error.message) };
    }

    if (!data.session) {
      return {
        ok: true,
        message:
          'Cadastro criado com sucesso. Enviamos um link de confirmação para o seu e-mail.',
      };
    }

    const user = await restoreSession();
    return {
      ok: true,
      user: user ?? undefined,
      message: 'Conta criada e sessão iniciada.',
    };
  }

  // Local preview mode
  const users = readLocalUsers();
  if (users.some((u) => u.email === email)) {
    return { ok: false, error: 'Este e-mail já possui cadastro.' };
  }

  const salt = generateSalt();
  const passwordHash = await hashPassword(params.password, salt);
  const id = `usr-cli-${Date.now()}`;
  const record: LocalAuthRecord = {
    id,
    email,
    fullName,
    phone,
    role: 'client',
    permissions: { ...EMPTY_CLIENT_PERMISSIONS },
    active: true,
    salt,
    passwordHash,
    createdAt: new Date().toISOString().slice(0, 10),
  };

  writeLocalUsers([record, ...users]);
  localStorage.setItem(LOCAL_SESSION_KEY, id);
  return {
    ok: true,
    user: toProfile(record),
    message: 'Conta de cliente criada no modo local de pré-visualização.',
  };
}

/**
 * First-run owner bootstrap ONLY for local preview mode when Supabase is not configured.
 * Locks itself permanently once an owner account exists.
 */
export async function bootstrapLocalPreviewOwner(params: {
  fullName: string;
  email: string;
  password: string;
}): Promise<AuthResult> {
  if (isSupabaseAuthActive()) {
    return {
      ok: false,
      error:
        'Com Supabase ativo, o primeiro proprietário deve ser promovido pelo SQL Editor conforme documentação.',
    };
  }
  if (hasLocalOwnerConfigured()) {
    return {
      ok: false,
      error: 'O primeiro proprietário já foi configurado neste navegador.',
    };
  }

  const email = normalizeEmail(params.email);
  const fullName = params.fullName.trim();
  if (fullName.length < 3) return { ok: false, error: 'Informe o nome do proprietário.' };
  if (!validateEmail(email)) return { ok: false, error: 'Informe um e-mail válido.' };
  if (!getPasswordStrength(params.password).valid) {
    return { ok: false, error: 'A senha precisa ter no mínimo 8 caracteres.' };
  }

  const users = readLocalUsers();
  if (users.some((u) => u.email === email)) {
    return { ok: false, error: 'Este e-mail já está em uso.' };
  }

  const salt = generateSalt();
  const passwordHash = await hashPassword(params.password, salt);
  const id = `usr-owner-${Date.now()}`;
  const record: LocalAuthRecord = {
    id,
    email,
    fullName,
    phone: '',
    role: 'owner',
    permissions: { ...FULL_OWNER_PERMISSIONS },
    active: true,
    salt,
    passwordHash,
    createdAt: new Date().toISOString().slice(0, 10),
  };

  writeLocalUsers([record, ...users]);
  localStorage.setItem(LOCAL_SESSION_KEY, id);
  return {
    ok: true,
    user: toProfile(record),
    message: 'Proprietário configurado no modo local.',
  };
}

export async function requestPasswordRecovery(emailInput: string): Promise<AuthResult> {
  const email = normalizeEmail(emailInput);
  if (!validateEmail(email)) {
    return { ok: false, error: 'Informe um e-mail válido.' };
  }

  // In the Android APK, the request originates inside the WebView while the
  // email link opens in Chrome. Keep the isolated implicit-flow client there
  // so no PKCE verifier is stranded in the WebView.
  //
  // On the website, use the persistent browser client (PKCE). The user requests
  // and opens the email link in the same browser, so the verifier remains
  // available when App.tsx exchanges the returned ?code=... on /auth/recovery.
  const recoveryClient = Capacitor.isNativePlatform()
    ? getPasswordRecoveryRequestClient()
    : getSupabaseClient();

  if (recoveryClient) {
    const { error } = await recoveryClient.auth.resetPasswordForEmail(email, {
      redirectTo: 'https://rogers-barber-web.pages.dev/auth/recovery',
    });
    if (error) {
      return { ok: false, error: translateSupabaseAuthError(error.message) };
    }
    return {
      ok: true,
      message:
        'Se o e-mail estiver cadastrado, você receberá um link seguro para redefinir sua senha.',
    };
  }

  return {
    ok: true,
    message:
      'Modo local: no Supabase real, o link seguro de redefinição será enviado automaticamente para o e-mail informado.',
  };
}

export async function updateRecoveredPassword(newPassword: string): Promise<AuthResult> {
  if (!getPasswordStrength(newPassword).valid) {
    return { ok: false, error: 'A nova senha precisa ter no mínimo 8 caracteres.' };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      error: 'A redefinição por link exige conexão ativa com o Supabase Auth.',
    };
  }
  try {
    // Check the recovery session before attempting the password update. This
    // distinguishes an expired/missing recovery session from a rejected update.
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) {
      return {
        ok: false,
        error: `Não foi possível verificar a sessão de recuperação. Código: ${sessionError.code || sessionError.name || 'AUTH_SESSION_ERROR'}.`,
      };
    }
    if (!sessionData.session) {
      return {
        ok: false,
        error: 'A sessão segura de recuperação não está ativa neste navegador. O link pode ter expirado ou não ter sido validado. Não solicite outro link ainda; informe esta mensagem ao suporte.',
      };
    }

    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      const code = error.code || error.name || 'AUTH_UPDATE_ERROR';
      const status = typeof error.status === 'number' ? `HTTP ${error.status}` : 'HTTP não informado';
      const safeMessage = String(error.message || 'Erro sem descrição')
        .replace(/https?:\/\/\S+/gi, '[URL ocultada]')
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[e-mail ocultado]')
        .replace(/(access_token|refresh_token|token_hash|code)=([^&\s]+)/gi, '$1=[ocultado]')
        .slice(0, 180);
      return {
        ok: false,
        error: `Falha ao salvar a nova senha. Código: ${code}; ${status}. Detalhe: ${safeMessage}`,
      };
    }
    await supabase.auth.signOut();
    window.history.replaceState({}, document.title, window.location.pathname);
    return { ok: true, message: 'Senha redefinida com sucesso.' };
  } catch (cause) {
    const error = cause instanceof Error ? cause : new Error('Erro inesperado');
    return {
      ok: false,
      error: `Falha inesperada ao salvar a senha. Tipo: ${error.name || 'Error'}. Detalhe: ${String(error.message || 'sem descrição').slice(0, 160)}`,
    };
  }
}

export async function signOutAccount(): Promise<void> {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore network issues while clearing client session
    }
  }
  localStorage.removeItem(LOCAL_SESSION_KEY);
}

// =============================================================================
// Gestão de Usuários e Permissões (exclusiva do Proprietário)
// =============================================================================

export async function listManagedUsers(currentUser: AuthUserProfile): Promise<AuthUserProfile[]> {
  if (currentUser.role !== 'owner') return [];

  const supabase = getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });
    if (error || !data) return [];
    return data.map((row) => mapSupabaseProfile(row as Record<string, unknown>, ''));
  }

  return readLocalUsers().map(toProfile);
}

export async function createLocalStaffAccount(
  actor: AuthUserProfile,
  params: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    role: 'barber' | 'staff';
    barberId?: string;
    permissions?: Partial<UserPermissions>;
  }
): Promise<AuthResult> {
  if (actor.role !== 'owner') {
    return { ok: false, error: 'Somente o proprietário pode criar contas da equipe.' };
  }
  if (isSupabaseAuthActive()) {
    return {
      ok: false,
      error:
        'Com Supabase ativo, convide o usuário em Authentication -> Users e promova o cargo na aba Usuários abaixo.',
    };
  }

  const fullName = params.fullName.trim();
  const email = normalizeEmail(params.email);
  if (fullName.length < 3) return { ok: false, error: 'Informe o nome completo.' };
  if (!validateEmail(email)) return { ok: false, error: 'Informe um e-mail válido.' };
  if (!getPasswordStrength(params.password).valid) {
    return { ok: false, error: 'A senha precisa ter no mínimo 8 caracteres.' };
  }

  const users = readLocalUsers();
  if (users.some((u) => u.email === email)) {
    return { ok: false, error: 'Este e-mail já está cadastrado.' };
  }

  const basePerms =
    params.role === 'barber' ? DEFAULT_BARBER_PERMISSIONS : DEFAULT_STAFF_PERMISSIONS;
  const salt = generateSalt();
  const passwordHash = await hashPassword(params.password, salt);
  const record: LocalAuthRecord = {
    id: `usr-${params.role}-${Date.now()}`,
    email,
    fullName,
    phone: params.phone.trim(),
    role: params.role,
    barberId: params.role === 'barber' ? params.barberId : undefined,
    permissions: normalizePermissions(params.role, { ...basePerms, ...params.permissions }),
    active: true,
    salt,
    passwordHash,
    createdAt: new Date().toISOString().slice(0, 10),
  };

  writeLocalUsers([record, ...users]);
  return { ok: true, user: toProfile(record), message: 'Conta da equipe criada com sucesso.' };
}

export async function updateManagedUserAccess(
  actor: AuthUserProfile,
  targetUserId: string,
  patch: {
    role?: AuthRole;
    barberId?: string;
    permissions?: UserPermissions;
    active?: boolean;
  }
): Promise<AuthResult> {
  if (actor.role !== 'owner') {
    return { ok: false, error: 'Apenas o proprietário pode alterar permissões.' };
  }
  if (targetUserId === actor.id && (patch.active === false || (patch.role && patch.role !== 'owner'))) {
    return { ok: false, error: 'Você não pode remover ou rebaixar o próprio acesso de proprietário.' };
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    // Load authoritative target row before applying role/permission updates
    const { data: targetRow, error: targetErr } = await supabase
      .from('profiles')
      .select('id, role, active, archived')
      .eq('id', targetUserId)
      .maybeSingle();

    if (targetErr || !targetRow) {
      return { ok: false, error: 'Usuário alvo não encontrado no Supabase.' };
    }

    const currentRole = String(targetRow.role) as AuthRole;
    const nextRole = patch.role ?? currentRole;
    const demotingOwner =
      currentRole === 'owner' &&
      targetRow.active !== false &&
      targetRow.archived !== true &&
      (nextRole !== 'owner' || patch.active === false);

    if (demotingOwner) {
      const { count } = await supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'owner')
        .eq('active', true)
        .eq('archived', false)
        .neq('id', targetUserId);

      if ((count ?? 0) === 0) {
        return {
          ok: false,
          error: 'Operação bloqueada: não é permitido desativar ou rebaixar o último proprietário ativo.',
        };
      }
    }

    const updatePayload: Record<string, unknown> = {};
    if (patch.role) updatePayload.role = patch.role;
    if (patch.barberId !== undefined) updatePayload.barber_id = nextRole === 'barber' ? (patch.barberId || null) : null;
    if (patch.permissions) {
      updatePayload.permissions = normalizePermissions(nextRole, patch.permissions);
    }
    if (patch.active !== undefined) updatePayload.active = patch.active;

    const { data, error } = await supabase
      .from('profiles')
      .update(updatePayload)
      .eq('id', targetUserId)
      .select('*')
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: error?.message?.includes('último proprietário')
          ? 'Operação bloqueada: não é permitido desativar ou rebaixar o último proprietário ativo.'
          : 'Não foi possível atualizar o perfil no Supabase.',
      };
    }
    return {
      ok: true,
      user: mapSupabaseProfile(data as Record<string, unknown>, ''),
      message: 'Permissões atualizadas com sucesso.',
    };
  }

  const users = readLocalUsers();
  const idx = users.findIndex((u) => u.id === targetUserId);
  if (idx === -1) return { ok: false, error: 'Usuário não encontrado.' };

  const current = users[idx];
  const nextRole = patch.role ?? current.role;
  const nextActive = patch.active ?? current.active;

  // Last active owner protection in local preview mode
  if (current.role === 'owner' && current.active && (nextRole !== 'owner' || !nextActive)) {
    const otherActiveOwners = users.filter(
      (u) => u.id !== current.id && u.role === 'owner' && u.active
    );
    if (otherActiveOwners.length === 0) {
      return {
        ok: false,
        error: 'Operação bloqueada: não é permitido desativar ou rebaixar o último proprietário ativo.',
      };
    }
  }

  const updated: LocalAuthRecord = {
    ...current,
    role: nextRole,
    barberId: nextRole === 'barber' ? (patch.barberId ?? current.barberId) : undefined,
    permissions: normalizePermissions(nextRole, patch.permissions ?? current.permissions),
    active: nextActive,
  };
  users[idx] = updated;
  writeLocalUsers(users);
  return { ok: true, user: toProfile(updated), message: 'Permissões atualizadas com sucesso.' };
}
