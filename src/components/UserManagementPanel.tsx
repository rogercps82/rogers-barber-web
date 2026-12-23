import React, { useEffect, useState } from 'react';
import { Check, Loader2, Shield, UserPlus } from 'lucide-react';
import {
  createLocalStaffAccount,
  isSupabaseAuthActive,
  listManagedUsers,
  updateManagedUserAccess,
} from '../data/authService';
import {
  AuthRole,
  AuthUserProfile,
  DEFAULT_BARBER_PERMISSIONS,
  DEFAULT_STAFF_PERMISSIONS,
  PERMISSION_LABELS,
  ROLE_LABELS,
  UserPermissions,
} from '../data/authTypes';
import { useAppStore } from '../data/appStore';

interface UserManagementPanelProps {
  currentUser: AuthUserProfile;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

export function UserManagementPanel({ currentUser, onNotify }: UserManagementPanelProps) {
  const { state } = useAppStore();
  const [users, setUsers] = useState<AuthUserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'barber' | 'staff'>('barber');
  const [barberId, setBarberId] = useState(state.barbers[0]?.id ?? '');

  const supabaseActive = isSupabaseAuthActive();

  const refresh = async () => {
    setLoading(true);
    const list = await listManagedUsers(currentUser);
    setUsers(list);
    setLoading(false);
  };

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser.id]);

  if (currentUser.role !== 'owner') {
    return (
      <div className="surface-obsidian rounded-2xl p-6 text-sm text-[#A09D96]">
        Apenas o proprietário pode gerenciar usuários e permissões de acesso.
      </div>
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    const res = await createLocalStaffAccount(currentUser, {
      fullName,
      email,
      phone,
      password,
      role,
      barberId: role === 'barber' ? barberId : undefined,
      permissions: role === 'barber' ? DEFAULT_BARBER_PERMISSIONS : DEFAULT_STAFF_PERMISSIONS,
    });
    setCreating(false);
    if (!res.ok) {
      onNotify('err', res.error ?? 'Erro ao criar conta.');
      return;
    }
    setFullName('');
    setEmail('');
    setPhone('');
    setPassword('');
    onNotify('ok', res.message ?? 'Conta criada.');
    await refresh();
  };

  const handleTogglePermission = async (
    target: AuthUserProfile,
    key: keyof UserPermissions
  ) => {
    const nextPerms: UserPermissions = {
      ...target.permissions,
      [key]: !target.permissions[key],
    };
    const res = await updateManagedUserAccess(currentUser, target.id, {
      role: target.role,
      permissions: nextPerms,
    });
    if (!res.ok) {
      onNotify('err', res.error ?? 'Falha ao atualizar permissão.');
      return;
    }
    onNotify('ok', 'Permissão atualizada.');
    await refresh();
  };

  const handleChangeRole = async (target: AuthUserProfile, nextRole: AuthRole) => {
    const res = await updateManagedUserAccess(currentUser, target.id, {
      role: nextRole,
      barberId: nextRole === 'barber' ? (target.barberId ?? state.barbers[0]?.id) : undefined,
    });
    if (!res.ok) {
      onNotify('err', res.error ?? 'Não foi possível alterar o cargo.');
      return;
    }
    onNotify('ok', `Cargo atualizado para ${ROLE_LABELS[nextRole]}.`);
    await refresh();
  };

  const handleToggleActive = async (target: AuthUserProfile) => {
    const res = await updateManagedUserAccess(currentUser, target.id, {
      active: !target.active,
    });
    if (!res.ok) {
      onNotify('err', res.error ?? 'Erro ao alterar status.');
      return;
    }
    onNotify('ok', target.active ? 'Usuário desativado.' : 'Usuário reativado.');
    await refresh();
  };

  return (
    <div className="surface-obsidian space-y-6 rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[#F7E4B4]">
            <Shield size={18} className="text-[#E2C480]" />
            Usuários, cargos e permissões
          </h2>
          <p className="mt-1 text-xs text-[#A09D96]">
            {supabaseActive
              ? 'Gerenciamento sincronizado com public.profiles e protegido por RLS no Supabase.'
              : 'Crie contas de Barbeiro e Funcionário para testar o bloqueio de módulos e permissões neste ambiente.'}
          </p>
        </div>
      </div>

      {/* Create Barber / Staff account in local preview mode */}
      {!supabaseActive ? (
        <form
          onSubmit={handleCreate}
          className="grid gap-3 rounded-xl border border-white/[0.08] bg-[#0B0B0E] p-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-[#F7E4B4] sm:col-span-2 lg:col-span-3">
            <UserPlus size={15} />
            Cadastrar barbeiro ou funcionário
          </div>
          <input
            type="text"
            required
            placeholder="Nome completo"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="h-11 rounded-xl border border-white/[0.1] bg-[#121216] px-3 text-xs text-[#F7F4EE]"
          />
          <input
            type="email"
            required
            placeholder="E-mail de acesso"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-11 rounded-xl border border-white/[0.1] bg-[#121216] px-3 text-xs text-[#F7F4EE]"
          />
          <input
            type="tel"
            placeholder="Telefone (opcional)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="h-11 rounded-xl border border-white/[0.1] bg-[#121216] px-3 text-xs text-[#F7F4EE]"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="Senha inicial (mín. 8)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="h-11 rounded-xl border border-white/[0.1] bg-[#121216] px-3 text-xs text-[#F7F4EE]"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as 'barber' | 'staff')}
            className="h-11 rounded-xl border border-white/[0.1] bg-[#121216] px-3 text-xs text-[#F7F4EE]"
          >
            <option value="barber">Barbeiro (agenda própria)</option>
            <option value="staff">Funcionário (permissões manuais)</option>
          </select>
          {role === 'barber' && (
            <select
              value={barberId}
              onChange={(e) => setBarberId(e.target.value)}
              className="h-11 rounded-xl border border-white/[0.1] bg-[#121216] px-3 text-xs text-[#F7F4EE]"
            >
              {state.barbers.map((b) => (
                <option key={b.id} value={b.id}>
                  Vincular: {b.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="submit"
            disabled={creating}
            className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#E2C480] px-4 text-xs font-bold text-[#050506] sm:col-span-2 lg:col-span-1"
          >
            {creating ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            Criar usuário
          </button>
        </form>
      ) : (
        <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0E] p-4 text-xs leading-relaxed text-[#A09D96]">
          Para adicionar novos barbeiros ou funcionários no Supabase, convide o usuário em{' '}
          <strong className="text-[#F7E4B4]">Authentication → Users</strong> e em seguida ajuste o
          cargo e as permissões na lista abaixo.
        </div>
      )}

      {/* User List */}
      {loading ? (
        <div className="flex items-center gap-2 py-4 text-xs text-[#A09D96]">
          <Loader2 size={14} className="animate-spin" /> Carregando usuários...
        </div>
      ) : users.length === 0 ? (
        <p className="text-xs text-[#A09D96]">Nenhum usuário encontrado.</p>
      ) : (
        <div className="space-y-4">
          {users.map((u) => {
            const isSelf = u.id === currentUser.id;
            return (
              <div
                key={u.id}
                className="space-y-3 rounded-xl border border-white/[0.08] bg-[#0B0B0E] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#F7F4EE]">
                      {u.fullName}{' '}
                      {isSelf && (
                        <span className="text-[11px] font-normal text-[#E2C480]">(Você)</span>
                      )}
                    </div>
                    <div className="text-xs text-[#A09D96]">
                      {u.email} · {ROLE_LABELS[u.role]} · {u.active ? 'Ativo' : 'Desativado'}
                    </div>
                  </div>
                  {!isSelf && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={u.role}
                        onChange={(e) => handleChangeRole(u, e.target.value as AuthRole)}
                        className="h-9 rounded-lg border border-white/[0.1] bg-[#121216] px-2.5 text-xs text-[#F7F4EE]"
                      >
                        <option value="client">Cliente</option>
                        <option value="barber">Barbeiro</option>
                        <option value="staff">Funcionário</option>
                        <option value="owner">Proprietário</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(u)}
                        className={`min-h-[36px] cursor-pointer rounded-lg border px-3 text-xs font-semibold ${
                          u.active
                            ? 'border-[#6E3934] text-[#E97C72]'
                            : 'border-[#3E6D50] text-[#79CFA0]'
                        }`}
                      >
                        {u.active ? 'Desativar' : 'Reativar'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Granular permissions matrix for barber & staff */}
                {(u.role === 'barber' || u.role === 'staff') && (
                  <div className="grid gap-2 border-t border-white/[0.06] pt-3 sm:grid-cols-2 lg:grid-cols-3">
                    {PERMISSION_LABELS.map((perm) => {
                      const blocked = u.role === 'barber' && perm.ownerOnly;
                      const enabled = Boolean(u.permissions[perm.key]);
                      return (
                        <button
                          key={perm.key}
                          type="button"
                          disabled={blocked}
                          onClick={() => handleTogglePermission(u, perm.key)}
                          className={`flex min-h-[38px] cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                            enabled
                              ? 'border-[#E2C480]/45 bg-[#19160F] text-[#F7E4B4]'
                              : 'border-white/[0.08] bg-[#121216] text-[#A09D96]'
                          }`}
                        >
                          <span className="truncate">{perm.label}</span>
                          <span className="shrink-0 font-bold">{enabled ? 'Sim' : 'Não'}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
