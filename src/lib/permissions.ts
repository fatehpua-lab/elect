import type {
  PermissionKey,
  ProfilePermissions,
  RolePermissionsMap,
  UserRole,
} from '../types.ts';

export const ALL_ROLES: UserRole[] = [
  'super_admin',
  'tresorier',
  'delegue_a',
  'delegue_b',
  'delegue_c',
  'controleur',
  'admin',
  'occupant',
];

export const EDITABLE_ROLES: Exclude<UserRole, 'super_admin'>[] = [
  'tresorier',
  'delegue_a',
  'delegue_b',
  'delegue_c',
  'controleur',
  'admin',
  'occupant',
];

export const STAFF_CREATABLE_ROLES: Array<
  'tresorier' | 'delegue_a' | 'delegue_b' | 'delegue_c' | 'controleur' | 'admin'
> = [
  'tresorier',
  'delegue_a',
  'delegue_b',
  'delegue_c',
  'controleur',
  'admin',
];

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  tresorier: 'Trésorier',
  delegue_a: 'Délégué Bloc A',
  delegue_b: 'Délégué Bloc B',
  delegue_c: 'Délégué Bloc C',
  controleur: 'Contrôleur',
  admin: 'Admin Général',
  occupant: 'Utilisateur',
};

export const ROLE_SHORT_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  tresorier: 'Trésorier',
  delegue_a: 'Délégué A',
  delegue_b: 'Délégué B',
  delegue_c: 'Délégué C',
  controleur: 'Contrôleur',
  admin: 'Admin',
  occupant: 'Utilisateur',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  super_admin: 'Gouvernance complète de la résidence, comptes et configuration.',
  tresorier: 'Gère exclusivement l’argent : encaissements, règlements et soldes.',
  delegue_a: 'Gestion technique et terrain limitée aux lots du Bloc A.',
  delegue_b: 'Gestion technique et terrain limitée aux lots du Bloc B.',
  delegue_c: 'Gestion technique et terrain limitée aux lots du Bloc C.',
  controleur: 'Contrôle indépendant : 2e validation, occupation et audit sans caisse.',
  admin: 'Gestion administrative des fiches et relevés (sans caisse par défaut).',
  occupant: 'Consulte son appartement et confirme son index de départ.',
};

export function getDelegateBlocForRole(role: string): 'A' | 'B' | 'C' | null {
  if (role === 'delegue_a') return 'A';
  if (role === 'delegue_b') return 'B';
  if (role === 'delegue_c') return 'C';
  return null;
}

export const DEFAULT_ROLE_PERMISSIONS: RolePermissionsMap = {
  super_admin: {
    role: 'super_admin',
    canCollectPayments: true,
    canManageExpenses: true,
    canViewDetailedBalances: true,
    canEditApartments: true,
    canManageOccupation: true,
    canValidateIndex: true,
    canViewJournal: true,
  },
  // Trésorier : gère l'argent, les encaissements, les règlements et les soldes (aucun contrôle technique)
  tresorier: {
    role: 'tresorier',
    canCollectPayments: true,
    canManageExpenses: true,
    canViewDetailedBalances: true,
    canEditApartments: false,
    canManageOccupation: false,
    canValidateIndex: false,
    canViewJournal: true,
  },
  // Délégués Bloc A / B / C : gestion terrain de leur bloc uniquement (pas de caisse)
  delegue_a: {
    role: 'delegue_a',
    canCollectPayments: false,
    canManageExpenses: false,
    canViewDetailedBalances: true,
    canEditApartments: true,
    canManageOccupation: true,
    canValidateIndex: true,
    canViewJournal: true,
  },
  delegue_b: {
    role: 'delegue_b',
    canCollectPayments: false,
    canManageExpenses: false,
    canViewDetailedBalances: true,
    canEditApartments: true,
    canManageOccupation: true,
    canValidateIndex: true,
    canViewJournal: true,
  },
  delegue_c: {
    role: 'delegue_c',
    canCollectPayments: false,
    canManageExpenses: false,
    canViewDetailedBalances: true,
    canEditApartments: true,
    canManageOccupation: true,
    canValidateIndex: true,
    canViewJournal: true,
  },
  // Contrôleur : vérification et 2e contrôle indépendant (ne touche ni aux fiches ni à l'argent)
  controleur: {
    role: 'controleur',
    canCollectPayments: false,
    canManageExpenses: false,
    canViewDetailedBalances: true,
    canEditApartments: false,
    canManageOccupation: true,
    canValidateIndex: true,
    canViewJournal: true,
  },
  // Admin Général : gestion des fiches et relevés (séparé de la caisse)
  admin: {
    role: 'admin',
    canCollectPayments: false,
    canManageExpenses: false,
    canViewDetailedBalances: true,
    canEditApartments: true,
    canManageOccupation: true,
    canValidateIndex: true,
    canViewJournal: true,
  },
  occupant: {
    role: 'occupant',
    canCollectPayments: false,
    canManageExpenses: false,
    canViewDetailedBalances: false,
    canEditApartments: false,
    canManageOccupation: false,
    canValidateIndex: false,
    canViewJournal: false,
  },
};

export type PermissionDomain = 'finance' | 'technique' | 'audit';

export const PERMISSION_DEFINITIONS: Array<{
  key: PermissionKey;
  domain: PermissionDomain;
  label: string;
  description: string;
}> = [
  {
    key: 'canCollectPayments',
    domain: 'finance',
    label: 'Encaissements des lots',
    description:
      'Enregistrer les paiements en espèces reçus des appartements (électricité et appels de fonds).',
  },
  {
    key: 'canManageExpenses',
    domain: 'finance',
    label: 'Règlements & caisse',
    description:
      'Gérer les règlements de factures (Sonelgaz, entretien) et mouvements de caisse.',
  },
  {
    key: 'canViewDetailedBalances',
    domain: 'finance',
    label: 'Soldes détaillés',
    description:
      'Consulter les montants exacts dus/avancés et les noms de tous les propriétaires.',
  },
  {
    key: 'canEditApartments',
    domain: 'technique',
    label: 'Fiches appartements',
    description:
      'Saisir un lot et modifier propriétaire, téléphone, étage ou marqueur (limité au bloc pour un Délégué).',
  },
  {
    key: 'canManageOccupation',
    domain: 'technique',
    label: 'Statut Occupé / Vide',
    description:
      'Déclarer ou contrôler si un appartement est Occupé ou Vide (hors propre appartement).',
  },
  {
    key: 'canValidateIndex',
    domain: 'technique',
    label: '2e contrôle des index',
    description:
      'Contre-valider l’index de départ d’un marqueur après saisie initiale.',
  },
  {
    key: 'canViewJournal',
    domain: 'audit',
    label: 'Journal des opérations',
    description:
      'Consulter l’historique d’audit des encaissements, règlements et validations.',
  },
];

export const DOMAIN_LABELS: Record<PermissionDomain, string> = {
  finance: 'Finances, Encaissements & Règlements',
  technique: 'Gestion Technique & Blocs',
  audit: 'Contrôle & Traçabilité',
};

export function isValidUserRole(role: string): role is UserRole {
  return ALL_ROLES.includes(role as UserRole);
}

export function getDefaultPermissionsForRole(role: string): ProfilePermissions {
  if (isValidUserRole(role)) {
    return DEFAULT_ROLE_PERMISSIONS[role];
  }
  return DEFAULT_ROLE_PERMISSIONS.occupant;
}
