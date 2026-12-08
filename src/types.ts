export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'tresorier'
  | 'delegue_a'
  | 'delegue_b'
  | 'delegue_c'
  | 'controleur'
  | 'occupant';

export type DepartStatut =
  | 'a_saisir'
  | 'attente_admin2'
  | 'attente_occupant'
  | 'confirme'
  | 'conteste';

export type OccupationStatut = 'occupe' | 'non_occupe';

export interface AppUser {
  id: number;
  uid: string;
  username: string | null;
  phone: string;
  email: string;
  displayName: string;
  mustChangePassword: boolean;
  role: UserRole;
  apartmentId: number | null;
  blocReferent: 'A' | 'B' | 'C' | null;
  canViewDetailedBalances: boolean;
  isActive: boolean;
}

export type PermissionKey =
  | 'canCollectPayments'
  | 'canManageExpenses'
  | 'canViewDetailedBalances'
  | 'canEditApartments'
  | 'canManageOccupation'
  | 'canValidateIndex'
  | 'canViewJournal';

export interface ProfilePermissions {
  role: UserRole;
  canCollectPayments: boolean;
  canManageExpenses: boolean;
  canViewDetailedBalances: boolean;
  canEditApartments: boolean;
  canManageOccupation: boolean;
  canValidateIndex: boolean;
  canViewJournal: boolean;
}

export type RolePermissionsMap = Record<UserRole, ProfilePermissions>;

export interface Apartment {
  id: number;
  lotOrder: number;
  bloc: 'A' | 'B' | 'C';
  numero: string;
  etage: string;
  occupantNom: string;
  telephone: string;
  sousCompteurSerie: string;
  coefficient: string;
  indexDepart: string | null;
  indexCourant: string | null;
  departStatut: DepartStatut;
  departSaisiParUid: string | null;
  departValideParUid: string | null;
  departConfirmeParUid: string | null;
  departContestationMotif: string;
  statutOccupation: OccupationStatut;
  couleurListe: 'vert' | 'rouge';
  soldeElectricite: string | null;
  soldeAppelsFonds: string | null;
  peutSaisirIndex: boolean;
  isOwnApartment: boolean;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: number;
  actorUid: string;
  actorEmail: string;
  action: string;
  apartmentId: number | null;
  details: string;
  createdAt: string;
}
