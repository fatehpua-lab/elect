import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const apartments = pgTable(
  'apartments',
  {
    id: serial('id').primaryKey(),
    lotOrder: integer('lot_order').notNull().unique(),
    bloc: text('bloc').notNull(), // 'A' | 'B' | 'C'
    numero: text('numero').notNull(), // ex: '29' .. '64'
    etage: text('etage').notNull().default(''),
    occupantNom: text('occupant_nom').notNull().default(''),
    telephone: text('telephone').notNull().default(''),
    sousCompteurSerie: text('sous_compteur_serie').notNull().default(''),
    coefficient: numeric('coefficient', { precision: 10, scale: 4 })
      .notNull()
      .default('1.0000'),
    indexDepart: numeric('index_depart', { precision: 14, scale: 3 }),
    indexCourant: numeric('index_courant', { precision: 14, scale: 3 }),
    departStatut: text('depart_statut').notNull().default('a_saisir'), // 'a_saisir' | 'attente_admin2' | 'attente_occupant' | 'confirme' | 'conteste'
    departSaisiParUid: text('depart_saisi_par_uid'),
    departValideParUid: text('depart_valide_par_uid'),
    departConfirmeParUid: text('depart_confirme_par_uid'),
    departContestationMotif: text('depart_contestation_motif').notNull().default(''),
    statutOccupation: text('statut_occupation').notNull().default('occupe'), // 'occupe' | 'non_occupe'
    poids: integer('poids').notNull().default(100), // 100 | 50 | 25 | 0
    pvAgRef: text('pv_ag_ref').notNull().default(''),
    soldeElectricite: numeric('solde_electricite', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    soldeAppelsFonds: numeric('solde_appels_fonds', { precision: 14, scale: 2 })
      .notNull()
      .default('0.00'),
    peutSaisirIndex: boolean('peut_saisir_index').notNull().default(false),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('apartments_bloc_numero_idx').on(table.bloc, table.numero)]
);

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    username: text('username'), // téléphone (admin/superadmin) ou n° apprt 29..64 (occupant)
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    displayName: text('display_name').notNull().default(''),
    passwordHash: text('password_hash'),
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    role: text('role').notNull().default('occupant'), // 'super_admin' | 'admin' | 'controleur' | 'occupant'
    apartmentId: integer('apartment_id').references(() => apartments.id),
    blocReferent: text('bloc_referent'), // 'A' | 'B' | 'C' | null
    canViewDetailedBalances: boolean('can_view_detailed_balances').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('users_username_idx').on(table.username)]
);

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUid: text('actor_uid').notNull(),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  apartmentId: integer('apartment_id').references(() => apartments.id),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rolePermissions = pgTable('role_permissions', {
  role: text('role').primaryKey(), // 'super_admin' | 'admin' | 'tresorier' | 'delegue_a' | 'delegue_b' | 'delegue_c' | 'controleur' | 'occupant'
  canCollectPayments: boolean('can_collect_payments').notNull().default(false),
  canManageExpenses: boolean('can_manage_expenses').notNull().default(false),
  canEditApartments: boolean('can_edit_apartments').notNull().default(false),
  canManageOccupation: boolean('can_manage_occupation').notNull().default(false),
  canValidateIndex: boolean('can_validate_index').notNull().default(false),
  canViewDetailedBalances: boolean('can_view_detailed_balances').notNull().default(false),
  canManageTreasury: boolean('can_manage_treasury').notNull().default(false),
  canViewJournal: boolean('can_view_journal').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const apartmentsRelations = relations(apartments, ({ many }) => ({
  users: many(users),
  auditLogs: many(auditLogs),
}));

export const usersRelations = relations(users, ({ one }) => ({
  apartment: one(apartments, {
    fields: [users.apartmentId],
    references: [apartments.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  apartment: one(apartments, {
    fields: [auditLogs.apartmentId],
    references: [apartments.id],
  }),
}));
