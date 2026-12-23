export type AuthRole = 'owner' | 'barber' | 'staff' | 'client';

export type AdminModuleKey =
  | 'dashboard'
  | 'agenda'
  | 'clients'
  | 'services'
  | 'team'
  | 'hours'
  | 'inventory'
  | 'finance'
  | 'loyalty'
  | 'settings';

export interface UserPermissions {
  dashboard: boolean;
  agenda: boolean;
  clients: boolean;
  services: boolean;
  team: boolean;
  hours: boolean;
  inventory: boolean;
  finance: boolean;
  loyalty: boolean;
  settings: boolean;
  approveAppointments: boolean;
  managePrices: boolean;
  moveInventory: boolean;
  viewInventoryCosts: boolean;
  editInventoryPrices: boolean;
}

export interface AuthUserProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: AuthRole;
  barberId?: string;
  clientProfileId?: string;
  permissions: UserPermissions;
  active: boolean;
  createdAt: string;
  authSource: 'supabase' | 'local-preview';
}

export interface AuthResult {
  ok: boolean;
  user?: AuthUserProfile;
  error?: string;
  message?: string;
  cooldownSeconds?: number;
}

export const ROLE_LABELS: Record<AuthRole, string> = {
  owner: 'Proprietário',
  barber: 'Barbeiro',
  staff: 'Funcionário',
  client: 'Cliente',
};

export const FULL_OWNER_PERMISSIONS: UserPermissions = {
  dashboard: true,
  agenda: true,
  clients: true,
  services: true,
  team: true,
  hours: true,
  inventory: true,
  finance: true,
  loyalty: true,
  settings: true,
  approveAppointments: true,
  managePrices: true,
  moveInventory: true,
  viewInventoryCosts: true,
  editInventoryPrices: true,
};

export const DEFAULT_BARBER_PERMISSIONS: UserPermissions = {
  dashboard: true,
  agenda: true,
  clients: true,
  services: true,
  team: false,
  hours: true,
  inventory: true,
  finance: false,
  loyalty: false,
  settings: false,
  approveAppointments: true,
  managePrices: false,
  moveInventory: true,
  viewInventoryCosts: false,
  editInventoryPrices: false,
};

export const DEFAULT_STAFF_PERMISSIONS: UserPermissions = {
  dashboard: true,
  agenda: true,
  clients: true,
  services: false,
  team: false,
  hours: false,
  inventory: false,
  finance: false,
  loyalty: false,
  settings: false,
  approveAppointments: false,
  managePrices: false,
  moveInventory: false,
  viewInventoryCosts: false,
  editInventoryPrices: false,
};

export const EMPTY_CLIENT_PERMISSIONS: UserPermissions = {
  dashboard: false,
  agenda: false,
  clients: false,
  services: false,
  team: false,
  hours: false,
  inventory: false,
  finance: false,
  loyalty: false,
  settings: false,
  approveAppointments: false,
  managePrices: false,
  moveInventory: false,
  viewInventoryCosts: false,
  editInventoryPrices: false,
};

export function normalizePermissions(
  role: AuthRole,
  raw?: Partial<UserPermissions> | null
): UserPermissions {
  if (role === 'owner') return { ...FULL_OWNER_PERMISSIONS };
  if (role === 'client') return { ...EMPTY_CLIENT_PERMISSIONS };

  const base = role === 'barber' ? DEFAULT_BARBER_PERMISSIONS : DEFAULT_STAFF_PERMISSIONS;
  return {
    dashboard: raw?.dashboard ?? base.dashboard,
    agenda: raw?.agenda ?? base.agenda,
    clients: raw?.clients ?? base.clients,
    services: raw?.services ?? base.services,
    team: raw?.team ?? base.team,
    hours: raw?.hours ?? base.hours,
    inventory: raw?.inventory ?? base.inventory,
    finance: role === 'barber' ? false : (raw?.finance ?? base.finance),
    loyalty: role === 'barber' ? false : (raw?.loyalty ?? base.loyalty),
    settings: role === 'barber' ? false : (raw?.settings ?? base.settings),
    approveAppointments: raw?.approveAppointments ?? base.approveAppointments,
    managePrices: role === 'barber' ? false : (raw?.managePrices ?? base.managePrices),
    moveInventory: raw?.moveInventory ?? (raw?.inventory ?? base.moveInventory),
    viewInventoryCosts: role === 'barber' ? false : (raw?.viewInventoryCosts ?? base.viewInventoryCosts),
    editInventoryPrices: role === 'barber' ? false : (raw?.editInventoryPrices ?? base.editInventoryPrices),
  };
}

export function isAdminRole(role: AuthRole): boolean {
  return role === 'owner' || role === 'barber' || role === 'staff';
}

export function canAccessAdminModule(
  user: AuthUserProfile | null,
  module: AdminModuleKey
): boolean {
  if (!user || !user.active || !isAdminRole(user.role)) return false;
  if (user.role === 'owner') return true;
  if (user.role === 'barber' && (module === 'finance' || module === 'loyalty' || module === 'settings' || module === 'team')) {
    return false;
  }
  return Boolean(user.permissions[module]);
}

export function getFirstAllowedModule(user: AuthUserProfile): AdminModuleKey | null {
  const order: AdminModuleKey[] = [
    'dashboard',
    'agenda',
    'clients',
    'services',
    'inventory',
    'hours',
    'team',
    'finance',
    'loyalty',
    'settings',
  ];
  return order.find((key) => canAccessAdminModule(user, key)) ?? null;
}

export const PERMISSION_LABELS: { key: keyof UserPermissions; label: string; ownerOnly?: boolean }[] = [
  { key: 'dashboard', label: 'Painel e indicadores' },
  { key: 'agenda', label: 'Agenda de atendimentos' },
  { key: 'approveAppointments', label: 'Aprovar / recusar solicitações' },
  { key: 'clients', label: 'Clientes' },
  { key: 'services', label: 'Consultar serviços' },
  { key: 'managePrices', label: 'Alterar preços e descontos', ownerOnly: true },
  { key: 'team', label: 'Gerenciar equipe' },
  { key: 'hours', label: 'Horários e feriados' },
  { key: 'inventory', label: 'Consultar estoque' },
  { key: 'moveInventory', label: 'Movimentar estoque (entrada/saída)' },
  { key: 'viewInventoryCosts', label: 'Ver custos de estoque', ownerOnly: true },
  { key: 'editInventoryPrices', label: 'Editar preços/custos de estoque', ownerOnly: true },
  { key: 'finance', label: 'Financeiro e relatórios', ownerOnly: true },
  { key: 'loyalty', label: 'Clube, cupons e campanhas', ownerOnly: true },
  { key: 'settings', label: 'Configurações e usuários', ownerOnly: true },
];
