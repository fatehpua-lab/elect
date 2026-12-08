import { and, asc, count, desc, eq, inArray, ne } from 'drizzle-orm';
import { db } from './index.ts';
import { apartments, auditLogs, rolePermissions, users } from './schema.ts';
import type { DbUser } from '../middleware/auth.ts';
import type { PermissionKey, ProfilePermissions, RolePermissionsMap, UserRole } from '../types.ts';
import {
  ALL_ROLES,
  DEFAULT_ROLE_PERMISSIONS,
  EDITABLE_ROLES,
  STAFF_CREATABLE_ROLES,
  getDefaultPermissionsForRole,
  getDelegateBlocForRole,
  isValidUserRole,
} from '../lib/permissions.ts';
import {
  hashPassword,
  normalizeIdentifier,
  signSessionToken,
  verifyPassword,
} from '../lib/auth-security.ts';
import {
  BlocConfigInput,
  BlocRange,
  deriveBlocRanges,
  detectBlocFromNumero,
  suggestFloorFromNumero,
} from '../lib/residence.ts';

const VALID_BLOCS = ['A', 'B', 'C'] as const;

export const APARTMENT_START_NUM = 29;
export const APARTMENT_END_NUM = 64;

export function isNonNegativeDecimal(valueStr: string): boolean {
  const trimmed = valueStr.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('-')) {
    const unsigned = trimmed.slice(1);
    return /^0+(\.0+)?$/.test(unsigned);
  }
  return true;
}

export function isValidDecimalInput(
  raw: string,
  maxDecimals: number
): boolean {
  const regex = new RegExp(`^\\d+(\\.\\d{1,${maxDecimals}})?$`);
  return regex.test(raw.trim());
}

function actorLabel(actor: {
  email?: string;
  username?: string | null;
  phone?: string;
  uid: string;
}): string {
  return actor.username || actor.phone || actor.email || actor.uid;
}

export async function logAudit(
  actor: {
    uid: string;
    email?: string;
    username?: string | null;
    phone?: string;
  },
  action: string,
  details: string,
  apartmentId: number | null = null
) {
  try {
    await db.insert(auditLogs).values({
      actorUid: actor.uid,
      actorEmail: actorLabel(actor),
      action,
      apartmentId,
      details,
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
    throw new Error("Échec d'enregistrement dans le journal.", { cause: error });
  }
}

function toSafeUser(row: typeof users.$inferSelect): DbUser {
  return {
    id: row.id,
    uid: row.uid,
    username: row.username,
    phone: row.phone,
    email: row.email,
    displayName: row.displayName,
    mustChangePassword: row.mustChangePassword,
    role: row.role,
    apartmentId: row.apartmentId,
    blocReferent: row.blocReferent,
    canViewDetailedBalances: row.canViewDetailedBalances,
    isActive: row.isActive,
  };
}

export async function getCurrentBlocRanges(): Promise<BlocRange[]> {
  try {
    const rows = await db
      .select({ bloc: apartments.bloc, numero: apartments.numero })
      .from(apartments);
    return deriveBlocRanges(rows);
  } catch (error) {
    console.error('Database query failed in getCurrentBlocRanges:', error);
    return [];
  }
}

export async function getRolePermissionsMap(): Promise<RolePermissionsMap> {
  try {
    const existingRows = await db.select().from(rolePermissions);
    const existingRoles = new Set(existingRows.map((r) => r.role));

    const missing = ALL_ROLES.filter((r) => !existingRoles.has(r));
    if (missing.length > 0) {
      await db
        .insert(rolePermissions)
        .values(
          missing.map((r) => ({
            role: r,
            canCollectPayments: DEFAULT_ROLE_PERMISSIONS[r].canCollectPayments,
            canManageExpenses: DEFAULT_ROLE_PERMISSIONS[r].canManageExpenses,
            canEditApartments: DEFAULT_ROLE_PERMISSIONS[r].canEditApartments,
            canManageOccupation: DEFAULT_ROLE_PERMISSIONS[r].canManageOccupation,
            canValidateIndex: DEFAULT_ROLE_PERMISSIONS[r].canValidateIndex,
            canViewDetailedBalances: DEFAULT_ROLE_PERMISSIONS[r].canViewDetailedBalances,
            canManageTreasury:
              DEFAULT_ROLE_PERMISSIONS[r].canCollectPayments ||
              DEFAULT_ROLE_PERMISSIONS[r].canManageExpenses,
            canViewJournal: DEFAULT_ROLE_PERMISSIONS[r].canViewJournal,
          }))
        )
        .onConflictDoNothing();
    }

    const rows =
      missing.length > 0 ? await db.select().from(rolePermissions) : existingRows;

    const map: RolePermissionsMap = {
      super_admin: { ...DEFAULT_ROLE_PERMISSIONS.super_admin },
      tresorier: { ...DEFAULT_ROLE_PERMISSIONS.tresorier },
      delegue_a: { ...DEFAULT_ROLE_PERMISSIONS.delegue_a },
      delegue_b: { ...DEFAULT_ROLE_PERMISSIONS.delegue_b },
      delegue_c: { ...DEFAULT_ROLE_PERMISSIONS.delegue_c },
      controleur: { ...DEFAULT_ROLE_PERMISSIONS.controleur },
      admin: { ...DEFAULT_ROLE_PERMISSIONS.admin },
      occupant: { ...DEFAULT_ROLE_PERMISSIONS.occupant },
    };

    for (const row of rows) {
      if (row.role === 'super_admin') {
        map.super_admin = { ...DEFAULT_ROLE_PERMISSIONS.super_admin };
      } else if (isValidUserRole(row.role)) {
        map[row.role] = {
          role: row.role,
          canCollectPayments: row.canCollectPayments,
          canManageExpenses: row.canManageExpenses,
          canViewDetailedBalances: row.canViewDetailedBalances,
          canEditApartments: row.canEditApartments,
          canManageOccupation: row.canManageOccupation,
          canValidateIndex: row.canValidateIndex,
          canViewJournal: row.canViewJournal,
        };
      }
    }

    return map;
  } catch (error) {
    console.error('Database query failed in getRolePermissionsMap:', error);
    return {
      super_admin: { ...DEFAULT_ROLE_PERMISSIONS.super_admin },
      tresorier: { ...DEFAULT_ROLE_PERMISSIONS.tresorier },
      delegue_a: { ...DEFAULT_ROLE_PERMISSIONS.delegue_a },
      delegue_b: { ...DEFAULT_ROLE_PERMISSIONS.delegue_b },
      delegue_c: { ...DEFAULT_ROLE_PERMISSIONS.delegue_c },
      controleur: { ...DEFAULT_ROLE_PERMISSIONS.controleur },
      admin: { ...DEFAULT_ROLE_PERMISSIONS.admin },
      occupant: { ...DEFAULT_ROLE_PERMISSIONS.occupant },
    };
  }
}

export async function getEffectivePermissionsForUser(
  user: DbUser
): Promise<ProfilePermissions> {
  const map = await getRolePermissionsMap();
  const base = isValidUserRole(user.role)
    ? map[user.role]
    : getDefaultPermissionsForRole(user.role);
  return {
    ...base,
    canViewDetailedBalances:
      base.canViewDetailedBalances || Boolean(user.canViewDetailedBalances),
  };
}

export async function updateProfilePermissions(
  actor: DbUser,
  targetRole: string,
  updates: Partial<Record<PermissionKey, boolean>>
): Promise<RolePermissionsMap> {
  if (actor.role !== 'super_admin') {
    throw new Error('Seul le Super Admin peut définir les droits par profil.');
  }
  if (targetRole === 'super_admin') {
    throw new Error('Les droits du profil Super Admin restent complets et verrouillés.');
  }
  if (!EDITABLE_ROLES.includes(targetRole as (typeof EDITABLE_ROLES)[number])) {
    throw new Error('Profil invalide.');
  }

  const validTargetRole = targetRole as (typeof EDITABLE_ROLES)[number];
  const currentMap = await getRolePermissionsMap();
  const current = currentMap[validTargetRole];
  const next: ProfilePermissions = {
    role: validTargetRole,
    canCollectPayments:
      typeof updates.canCollectPayments === 'boolean'
        ? updates.canCollectPayments
        : current.canCollectPayments,
    canManageExpenses:
      typeof updates.canManageExpenses === 'boolean'
        ? updates.canManageExpenses
        : current.canManageExpenses,
    canViewDetailedBalances:
      typeof updates.canViewDetailedBalances === 'boolean'
        ? updates.canViewDetailedBalances
        : current.canViewDetailedBalances,
    canEditApartments:
      typeof updates.canEditApartments === 'boolean'
        ? updates.canEditApartments
        : current.canEditApartments,
    canManageOccupation:
      typeof updates.canManageOccupation === 'boolean'
        ? updates.canManageOccupation
        : current.canManageOccupation,
    canValidateIndex:
      typeof updates.canValidateIndex === 'boolean'
        ? updates.canValidateIndex
        : current.canValidateIndex,
    canViewJournal:
      typeof updates.canViewJournal === 'boolean'
        ? updates.canViewJournal
        : current.canViewJournal,
  };

  try {
    await db
      .insert(rolePermissions)
      .values({
        role: validTargetRole,
        canCollectPayments: next.canCollectPayments,
        canManageExpenses: next.canManageExpenses,
        canViewDetailedBalances: next.canViewDetailedBalances,
        canEditApartments: next.canEditApartments,
        canManageOccupation: next.canManageOccupation,
        canValidateIndex: next.canValidateIndex,
        canManageTreasury: next.canCollectPayments || next.canManageExpenses,
        canViewJournal: next.canViewJournal,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: rolePermissions.role,
        set: {
          canCollectPayments: next.canCollectPayments,
          canManageExpenses: next.canManageExpenses,
          canViewDetailedBalances: next.canViewDetailedBalances,
          canEditApartments: next.canEditApartments,
          canManageOccupation: next.canManageOccupation,
          canValidateIndex: next.canValidateIndex,
          canManageTreasury: next.canCollectPayments || next.canManageExpenses,
          canViewJournal: next.canViewJournal,
          updatedAt: new Date(),
        },
      });

    await logAudit(
      actor,
      'UPDATE_ROLE_PERMISSIONS',
      `Droits du profil "${validTargetRole}" mis à jour (encaissements=${next.canCollectPayments ? 'oui' : 'non'}, règlements=${next.canManageExpenses ? 'oui' : 'non'}, soldes=${next.canViewDetailedBalances ? 'oui' : 'non'}, fiches=${next.canEditApartments ? 'oui' : 'non'}, occupation=${next.canManageOccupation ? 'oui' : 'non'}, 2e_contrôle=${next.canValidateIndex ? 'oui' : 'non'}, journal=${next.canViewJournal ? 'oui' : 'non'}).`
    );

    return await getRolePermissionsMap();
  } catch (error) {
    console.error('Database query failed in updateProfilePermissions:', error);
    throw new Error("Impossible d'enregistrer les droits du profil.", { cause: error });
  }
}

export async function resetAllRolePermissions(
  actor: DbUser
): Promise<RolePermissionsMap> {
  if (actor.role !== 'super_admin') {
    throw new Error('Seul le Super Admin peut réinitialiser les droits des profils.');
  }

  try {
    for (const r of ALL_ROLES) {
      const def = DEFAULT_ROLE_PERMISSIONS[r];
      await db
        .insert(rolePermissions)
        .values({
          role: r,
          canCollectPayments: def.canCollectPayments,
          canManageExpenses: def.canManageExpenses,
          canViewDetailedBalances: def.canViewDetailedBalances,
          canEditApartments: def.canEditApartments,
          canManageOccupation: def.canManageOccupation,
          canValidateIndex: def.canValidateIndex,
          canManageTreasury: def.canCollectPayments || def.canManageExpenses,
          canViewJournal: def.canViewJournal,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: rolePermissions.role,
          set: {
            canCollectPayments: def.canCollectPayments,
            canManageExpenses: def.canManageExpenses,
            canViewDetailedBalances: def.canViewDetailedBalances,
            canEditApartments: def.canEditApartments,
            canManageOccupation: def.canManageOccupation,
            canValidateIndex: def.canValidateIndex,
            canManageTreasury: def.canCollectPayments || def.canManageExpenses,
            canViewJournal: def.canViewJournal,
            updatedAt: new Date(),
          },
        });
    }

    await logAudit(
      actor,
      'RESET_ROLE_PERMISSIONS',
      'Droits par profil rétablis aux valeurs par défaut.'
    );

    return await getRolePermissionsMap();
  } catch (error) {
    console.error('Database query failed in resetAllRolePermissions:', error);
    throw new Error('Impossible de rétablir les droits par défaut.', { cause: error });
  }
}

/**
 * Initialise les appartements de 29 à 64 si la table est vide
 * (Bloc A : 29..39 [11], Bloc B : 40..51 [12], Bloc C : 52..64 [13]),
 * et garantit que chaque appartement possède un compte utilisateur (identifiant = numéro, mot de passe = numéro).
 */
export async function ensureApartments29To64(actor?: {
  uid: string;
  email?: string;
  username?: string | null;
  phone?: string;
}) {
  try {
    const [{ total }] = await db.select({ total: count() }).from(apartments);

    if (total === 0) {
      const rowsToInsert: Array<typeof apartments.$inferInsert> = [];
      for (let num = APARTMENT_START_NUM; num <= APARTMENT_END_NUM; num++) {
        const idx = num - APARTMENT_START_NUM;
        const lotOrder = idx + 1;
        const bloc: 'A' | 'B' | 'C' = idx < 11 ? 'A' : idx < 23 ? 'B' : 'C';
        const posInBloc = idx < 11 ? idx + 1 : idx < 23 ? idx - 11 + 1 : idx - 23 + 1;
        const floor = Math.min(6, Math.ceil(posInBloc / 2));
        rowsToInsert.push({
          lotOrder,
          bloc,
          numero: String(num),
          etage: String(floor),
          occupantNom: '',
          telephone: '',
          sousCompteurSerie: '',
          coefficient: '1.0000',
          indexDepart: null,
          indexCourant: null,
          departStatut: 'a_saisir',
          statutOccupation: 'occupe',
          poids: 100,
          pvAgRef: '',
          soldeElectricite: '0.00',
          soldeAppelsFonds: '0.00',
          peutSaisirIndex: false,
        });
      }

      await db.insert(apartments).values(rowsToInsert).onConflictDoNothing();

      if (actor) {
        await logAudit(
          actor,
          'INIT_APARTMENTS_29_64',
          `Initialisation des appartements ${APARTMENT_START_NUM} à ${APARTMENT_END_NUM} (soldes à 0.00 DA).`
        );
      }
    }

    const allApartments = await db
      .select()
      .from(apartments)
      .orderBy(asc(apartments.lotOrder));

    const existingUsers = await db.select({ username: users.username }).from(users);
    const existingUsernames = new Set(
      existingUsers.map((u) => u.username).filter(Boolean)
    );

    const missingOccupants: Array<typeof users.$inferInsert> = [];
    for (const apt of allApartments) {
      if (!existingUsernames.has(apt.numero)) {
        missingOccupants.push({
          uid: `apt:${apt.numero}`,
          username: apt.numero,
          phone: '',
          email: '',
          displayName: `Appartement ${apt.numero}`,
          passwordHash: hashPassword(apt.numero),
          mustChangePassword: true,
          role: 'occupant',
          apartmentId: apt.id,
          canViewDetailedBalances: false,
          isActive: true,
        });
      }
    }

    if (missingOccupants.length > 0) {
      await db.insert(users).values(missingOccupants).onConflictDoNothing();
    }
  } catch (error) {
    console.error('Database query failed in ensureApartments29To64:', error);
    throw new Error('Impossible d’initialiser les 35 appartements.', {
      cause: error,
    });
  }
}

export async function loginWithCredentials(
  identifierRaw: string,
  password: string
): Promise<{ token: string; user: DbUser }> {
  const cleanId = normalizeIdentifier(identifierRaw);
  if (!cleanId || !password) {
    throw new Error('Veuillez saisir votre identifiant et votre mot de passe.');
  }

  await ensureApartments29To64();

  try {
    const [found] = await db
      .select()
      .from(users)
      .where(eq(users.username, cleanId));

    if (!found || !found.passwordHash) {
      throw new Error('Identifiant ou mot de passe incorrect.');
    }
    if (!found.isActive) {
      throw new Error('Compte désactivé. Contactez un administrateur.');
    }

    const ok = verifyPassword(password, found.passwordHash);
    if (!ok) {
      throw new Error('Identifiant ou mot de passe incorrect.');
    }

    const token = signSessionToken(found.uid);
    return { token, user: toSafeUser(found) };
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('Database')) {
      throw error;
    }
    console.error('Database query failed in loginWithCredentials:', error);
    throw new Error('Erreur lors de la connexion.', { cause: error });
  }
}

export async function bootstrapSuperAdmin(params: {
  phone: string;
  displayName: string;
  password: string;
  installCode?: string;
}): Promise<{ token: string; user: DbUser }> {
  const cleanPhone = normalizeIdentifier(params.phone);
  const cleanName = params.displayName.trim();
  const password = params.password;

  if (!/^\+?\d{8,15}$/.test(cleanPhone)) {
    throw new Error('Numéro de téléphone invalide (8 à 15 chiffres attendus).');
  }
  if (password.length < 6) {
    throw new Error('Le mot de passe du Super Admin doit contenir au moins 6 caractères.');
  }

  const requiredCode = process.env.INSTALL_CODE;
  if (requiredCode && params.installCode !== requiredCode) {
    throw new Error("Code d'installation incorrect.");
  }

  const alreadyHas = await hasAnySuperAdmin();
  if (alreadyHas) {
    throw new Error('Un Super Admin existe déjà pour cette résidence.');
  }

  await ensureApartments29To64();

  try {
    const uid = `phone:${cleanPhone}`;
    const [existingByUsername] = await db
      .select()
      .from(users)
      .where(eq(users.username, cleanPhone));

    if (existingByUsername) {
      throw new Error('Ce numéro de téléphone est déjà utilisé.');
    }

    const [created] = await db
      .insert(users)
      .values({
        uid,
        username: cleanPhone,
        phone: cleanPhone,
        email: '',
        displayName: cleanName || 'Super Admin',
        passwordHash: hashPassword(password),
        mustChangePassword: false,
        role: 'super_admin',
        canViewDetailedBalances: true,
        isActive: true,
      })
      .returning();

    await logAudit(
      created,
      'BOOTSTRAP_SUPER_ADMIN',
      `Création initiale du profil Super Admin (tél: ${cleanPhone}).`
    );

    const token = signSessionToken(created.uid);
    return { token, user: toSafeUser(created) };
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('Database')) {
      throw error;
    }
    console.error('Database query failed in bootstrapSuperAdmin:', error);
    throw new Error('Impossible de créer le compte Super Admin.', { cause: error });
  }
}

export async function claimInitialSuperAdminForGoogleUser(
  actor: DbUser,
  phoneRaw: string,
  password: string,
  installCode?: string
) {
  const alreadyHas = await hasAnySuperAdmin();
  if (alreadyHas) {
    throw new Error('Un super_admin existe déjà pour cette résidence.');
  }

  const cleanPhone = normalizeIdentifier(phoneRaw);
  if (!/^\+?\d{8,15}$/.test(cleanPhone)) {
    throw new Error('Numéro de téléphone invalide (8 à 15 chiffres attendus).');
  }
  if (password.length < 6) {
    throw new Error('Le mot de passe doit contenir au moins 6 caractères.');
  }

  const requiredCode = process.env.INSTALL_CODE;
  if (requiredCode && installCode !== requiredCode) {
    throw new Error("Code d'installation incorrect.");
  }

  try {
    const [updated] = await db
      .update(users)
      .set({
        role: 'super_admin',
        username: cleanPhone,
        phone: cleanPhone,
        passwordHash: hashPassword(password),
        mustChangePassword: false,
        canViewDetailedBalances: true,
      })
      .where(eq(users.id, actor.id))
      .returning();

    await logAudit(
      updated,
      'CLAIM_SUPER_ADMIN',
      `Activation du compte Super Admin (${cleanPhone}).`
    );

    return toSafeUser(updated);
  } catch (error) {
    console.error('Database query failed in claimInitialSuperAdminForGoogleUser:', error);
    throw new Error("Impossible d'activer le rôle super_admin.", { cause: error });
  }
}

export async function createStaffAccount(
  actor: DbUser,
  params: {
    phone: string;
    displayName: string;
    password: string;
    role: 'admin' | 'tresorier' | 'delegue_a' | 'delegue_b' | 'delegue_c' | 'controleur';
    blocReferent?: 'A' | 'B' | 'C' | null;
    apartmentId?: number | null;
  }
) {
  if (actor.role !== 'super_admin') {
    throw new Error('Seul le Super Admin peut créer un compte responsable.');
  }

  const cleanPhone = normalizeIdentifier(params.phone);
  if (!/^\+?\d{8,15}$/.test(cleanPhone)) {
    throw new Error('Numéro de téléphone invalide (8 à 15 chiffres).');
  }
  if (params.password.length < 6) {
    throw new Error('Le mot de passe doit contenir au moins 6 caractères.');
  }
  if (!STAFF_CREATABLE_ROLES.includes(params.role)) {
    throw new Error('Profil responsable invalide.');
  }

  const forcedBloc = getDelegateBlocForRole(params.role);
  const resolvedBlocReferent = forcedBloc ?? (params.blocReferent ?? null);

  try {
    const [conflict] = await db
      .select()
      .from(users)
      .where(eq(users.username, cleanPhone));

    if (conflict) {
      throw new Error('Ce numéro de téléphone possède déjà un compte.');
    }

    const [created] = await db
      .insert(users)
      .values({
        uid: `phone:${cleanPhone}`,
        username: cleanPhone,
        phone: cleanPhone,
        email: '',
        displayName: params.displayName.trim() || `${params.role} ${cleanPhone}`,
        passwordHash: hashPassword(params.password),
        mustChangePassword: true,
        role: params.role,
        blocReferent: resolvedBlocReferent,
        apartmentId: params.apartmentId ?? null,
        canViewDetailedBalances: true,
        isActive: true,
      })
      .returning();

    await logAudit(
      actor,
      'CREATE_STAFF_ACCOUNT',
      `Création compte ${created.role} (${cleanPhone}) — ${created.displayName}.`,
      created.apartmentId
    );

    return toSafeUser(created);
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('Database')) {
      throw error;
    }
    console.error('Database query failed in createStaffAccount:', error);
    throw new Error('Impossible de créer le compte.', { cause: error });
  }
}

export async function resetUserPassword(
  actor: DbUser,
  targetUserId: number,
  customPassword?: string
) {
  if (actor.role !== 'super_admin') {
    throw new Error('Seul le Super Admin peut réinitialiser un mot de passe.');
  }

  try {
    const [target] = await db
      .select()
      .from(users)
      .where(eq(users.id, targetUserId));

    if (!target) {
      throw new Error('Compte introuvable.');
    }

    let nextPassword = customPassword?.trim() || '';
    if (!nextPassword) {
      if (target.role === 'occupant' && target.username) {
        nextPassword = target.username;
      } else {
        throw new Error('Veuillez saisir le nouveau mot de passe temporaire (6 caractères min).');
      }
    }
    if (target.role !== 'occupant' && nextPassword.length < 6) {
      throw new Error('Le mot de passe d’un admin/contrôleur doit contenir au moins 6 caractères.');
    }

    await db
      .update(users)
      .set({
        passwordHash: hashPassword(nextPassword),
        mustChangePassword: true,
      })
      .where(eq(users.id, targetUserId));

    await logAudit(
      actor,
      'RESET_PASSWORD',
      `Réinitialisation du mot de passe pour ${target.username || target.email}.`,
      target.apartmentId
    );
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('Database')) {
      throw error;
    }
    console.error('Database query failed in resetUserPassword:', error);
    throw new Error('Impossible de réinitialiser le mot de passe.', { cause: error });
  }
}

export async function changeOwnPassword(
  actor: DbUser,
  currentPassword: string,
  newPassword: string
) {
  if (newPassword.length < 4) {
    throw new Error('Le nouveau mot de passe doit contenir au moins 4 caractères.');
  }
  if (actor.role !== 'occupant' && newPassword.length < 6) {
    throw new Error('Pour un compte responsable, choisissez au moins 6 caractères.');
  }

  try {
    const [row] = await db.select().from(users).where(eq(users.id, actor.id));
    if (!row) {
      throw new Error('Compte introuvable.');
    }
    if (row.passwordHash) {
      if (!currentPassword || !verifyPassword(currentPassword, row.passwordHash)) {
        throw new Error('Mot de passe actuel incorrect.');
      }
    }

    await db
      .update(users)
      .set({
        passwordHash: hashPassword(newPassword),
        mustChangePassword: false,
      })
      .where(eq(users.id, actor.id));

    await logAudit(
      actor,
      'CHANGE_OWN_PASSWORD',
      `Changement de mot de passe effectué par ${actorLabel(actor)}.`,
      actor.apartmentId
    );
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('Database')) {
      throw error;
    }
    console.error('Database query failed in changeOwnPassword:', error);
    throw new Error('Impossible de modifier le mot de passe.', { cause: error });
  }
}

export async function getApartmentsForUser(viewer: DbUser) {
  try {
    await ensureApartments29To64(viewer);

    const rows = await db
      .select()
      .from(apartments)
      .orderBy(asc(apartments.bloc), asc(apartments.lotOrder));

    const effectivePerms = await getEffectivePermissionsForUser(viewer);
    const canSeeAllBalances = effectivePerms.canViewDetailedBalances;

    return rows.map((row) => {
      const isOwn = viewer.apartmentId === row.id;
      const showPrivateDetails = canSeeAllBalances || isOwn;
      const couleurListe: 'vert' | 'rouge' = isNonNegativeDecimal(row.soldeElectricite)
        ? 'vert'
        : 'rouge';

      return {
        id: row.id,
        lotOrder: row.lotOrder,
        bloc: row.bloc,
        numero: row.numero,
        etage: row.etage,
        occupantNom: showPrivateDetails ? row.occupantNom : '',
        telephone: showPrivateDetails ? row.telephone : '',
        sousCompteurSerie: row.sousCompteurSerie,
        coefficient: row.coefficient,
        indexDepart: row.indexDepart,
        indexCourant: row.indexCourant,
        departStatut: row.departStatut,
        departSaisiParUid: row.departSaisiParUid,
        departValideParUid: row.departValideParUid,
        departConfirmeParUid: row.departConfirmeParUid,
        departContestationMotif: row.departContestationMotif,
        statutOccupation: row.statutOccupation,
        couleurListe,
        soldeElectricite: showPrivateDetails ? row.soldeElectricite : null,
        soldeAppelsFonds: showPrivateDetails ? row.soldeAppelsFonds : null,
        peutSaisirIndex: row.peutSaisirIndex,
        isOwnApartment: isOwn,
        updatedAt: row.updatedAt,
      };
    });
  } catch (error) {
    console.error('Database query failed in getApartmentsForUser:', error);
    throw new Error('Impossible de charger les appartements.', { cause: error });
  }
}

export async function updateApartmentMetadata(
  actor: DbUser,
  apartmentId: number,
  payload: {
    bloc?: string;
    numero?: string;
    etage?: string;
    occupantNom?: string;
    telephone?: string;
    sousCompteurSerie?: string;
    coefficient?: string;
    peutSaisirIndex?: boolean;
  }
) {
  const effectivePerms = await getEffectivePermissionsForUser(actor);
  if (!effectivePerms.canEditApartments) {
    throw new Error('Accès refusé : votre profil ne permet pas de modifier les fiches.');
  }

  try {
    const [existing] = await db
      .select()
      .from(apartments)
      .where(eq(apartments.id, apartmentId));

    if (!existing) {
      throw new Error('Appartement introuvable.');
    }

    const delegateBloc = getDelegateBlocForRole(actor.role);
    if (delegateBloc && existing.bloc !== delegateBloc) {
      throw new Error(
        `Accès limité : le Délégué Bloc ${delegateBloc} intervient uniquement sur les appartements du Bloc ${delegateBloc}.`
      );
    }

    const nextNumero =
      typeof payload.numero === 'string' && payload.numero.trim()
        ? payload.numero.trim().toUpperCase()
        : existing.numero;

    const liveRanges = await getCurrentBlocRanges();
    const detectedBloc = detectBlocFromNumero(nextNumero, liveRanges);
    const nextBloc =
      payload.bloc && VALID_BLOCS.includes(payload.bloc as 'A' | 'B' | 'C')
        ? payload.bloc
        : detectedBloc ?? existing.bloc;

    const nextEtage =
      typeof payload.etage === 'string' ? payload.etage.trim() : existing.etage;
    if (nextEtage && !['1', '2', '3', '4', '5', '6'].includes(nextEtage)) {
      throw new Error("L'étage doit être compris entre 1 et 6.");
    }

    const nextCoeff =
      typeof payload.coefficient === 'string' && payload.coefficient.trim()
        ? payload.coefficient.trim()
        : existing.coefficient;

    if (!isValidDecimalInput(nextCoeff, 4) || Number(nextCoeff) <= 0) {
      throw new Error('Le coefficient doit être un nombre positif (ex: 1.0000).');
    }

    const nextPeutSaisir =
      typeof payload.peutSaisirIndex === 'boolean'
        ? actor.role === 'super_admin'
          ? payload.peutSaisirIndex
          : existing.peutSaisirIndex
        : existing.peutSaisirIndex;

    const [updated] = await db
      .update(apartments)
      .set({
        bloc: nextBloc,
        numero: nextNumero,
        etage: nextEtage,
        occupantNom:
          typeof payload.occupantNom === 'string'
            ? payload.occupantNom.trim()
            : existing.occupantNom,
        telephone:
          typeof payload.telephone === 'string'
            ? payload.telephone.trim()
            : existing.telephone,
        sousCompteurSerie:
          typeof payload.sousCompteurSerie === 'string'
            ? payload.sousCompteurSerie.trim()
            : existing.sousCompteurSerie,
        coefficient: nextCoeff,
        peutSaisirIndex: nextPeutSaisir,
        updatedAt: new Date(),
      })
      .where(eq(apartments.id, apartmentId))
      .returning();

    // Si le numéro d'appartement change, synchroniser le compte utilisateur associé
    if (nextNumero !== existing.numero) {
      const [linkedUser] = await db
        .select()
        .from(users)
        .where(eq(users.apartmentId, apartmentId));
      if (linkedUser && linkedUser.role === 'occupant') {
        await db
          .update(users)
          .set({
            uid: `apt:${nextNumero}`,
            username: nextNumero,
            displayName: `Appartement ${nextNumero}`,
            ...(linkedUser.mustChangePassword
              ? { passwordHash: hashPassword(nextNumero) }
              : {}),
          })
          .where(eq(users.id, linkedUser.id));
      }
    }

    await logAudit(
      actor,
      'UPDATE_APARTMENT',
      `Appt ${updated.numero} (Bloc ${updated.bloc}, Étage ${updated.etage}) : propriétaire="${updated.occupantNom}", tél="${updated.telephone}", marqueur="${updated.sousCompteurSerie}".`,
      apartmentId
    );

    return updated;
  } catch (error) {
    console.error('Database query failed in updateApartmentMetadata:', error);
    if (error instanceof Error && !error.message.startsWith('Database')) {
      throw error;
    }
    throw new Error("Impossible de mettre à jour l'appartement.", { cause: error });
  }
}

export async function upsertApartmentByNumero(
  actor: DbUser,
  payload: {
    numero?: string;
    bloc?: string;
    etage?: string;
    occupantNom?: string;
    telephone?: string;
    sousCompteurSerie?: string;
    statutOccupation?: 'occupe' | 'non_occupe';
  }
) {
  const effectivePerms = await getEffectivePermissionsForUser(actor);
  if (!effectivePerms.canEditApartments) {
    throw new Error('Accès refusé : votre profil ne permet pas de saisir un appartement.');
  }

  const cleanNumero =
    typeof payload.numero === 'string' ? payload.numero.trim().toUpperCase() : '';
  if (!cleanNumero) {
    throw new Error("Veuillez saisir le numéro d'appartement.");
  }

  const liveRanges = await getCurrentBlocRanges();
  const detectedBloc = detectBlocFromNumero(cleanNumero, liveRanges);
  const explicitBloc =
    payload.bloc && VALID_BLOCS.includes(payload.bloc as 'A' | 'B' | 'C')
      ? (payload.bloc as 'A' | 'B' | 'C')
      : null;
  const finalBloc = detectedBloc ?? explicitBloc;

  if (!finalBloc) {
    throw new Error(
      'Impossible de détecter le bloc pour ce numéro : sélectionnez manuellement le Bloc A, B ou C.'
    );
  }

  const delegateBloc = getDelegateBlocForRole(actor.role);
  if (delegateBloc && (explicitBloc ?? finalBloc) !== delegateBloc) {
    throw new Error(
      `Accès limité : le Délégué Bloc ${delegateBloc} intervient uniquement sur le Bloc ${delegateBloc}.`
    );
  }

  const suggestedFloor = suggestFloorFromNumero(cleanNumero, liveRanges);
  const finalEtage =
    typeof payload.etage === 'string' && payload.etage.trim()
      ? payload.etage.trim()
      : suggestedFloor || '1';
  if (!['1', '2', '3', '4', '5', '6'].includes(finalEtage)) {
    throw new Error("L'étage doit être compris entre 1 et 6.");
  }

  const nextStatut: 'occupe' | 'non_occupe' =
    payload.statutOccupation === 'non_occupe' ? 'non_occupe' : 'occupe';

  try {
    const [existing] = await db
      .select()
      .from(apartments)
      .where(eq(apartments.numero, cleanNumero));

    if (existing) {
      if (
        actor.apartmentId === existing.id &&
        nextStatut !== existing.statutOccupation
      ) {
        throw new Error(
          'Règle anti-fraude : vous ne pouvez pas modifier le statut de votre propre appartement.'
        );
      }

      const [updated] = await db
        .update(apartments)
        .set({
          bloc: explicitBloc ?? finalBloc,
          etage: finalEtage,
          occupantNom:
            typeof payload.occupantNom === 'string'
              ? payload.occupantNom.trim()
              : existing.occupantNom,
          telephone:
            typeof payload.telephone === 'string'
              ? payload.telephone.trim()
              : existing.telephone,
          sousCompteurSerie:
            typeof payload.sousCompteurSerie === 'string'
              ? payload.sousCompteurSerie.trim()
              : existing.sousCompteurSerie,
          statutOccupation: nextStatut,
          updatedAt: new Date(),
        })
        .where(eq(apartments.id, existing.id))
        .returning();

      await logAudit(
        actor,
        'UPDATE_APARTMENT',
        `Appt ${updated.numero} mis à jour (Bloc ${updated.bloc}, Étage ${updated.etage}).`,
        updated.id
      );

      return updated;
    }

    const allRows = await db
      .select({ lotOrder: apartments.lotOrder })
      .from(apartments)
      .orderBy(desc(apartments.lotOrder))
      .limit(1);
    const nextLotOrder = (allRows[0]?.lotOrder ?? 0) + 1;

    const [created] = await db
      .insert(apartments)
      .values({
        lotOrder: nextLotOrder,
        bloc: explicitBloc ?? finalBloc,
        numero: cleanNumero,
        etage: finalEtage,
        occupantNom:
          typeof payload.occupantNom === 'string' ? payload.occupantNom.trim() : '',
        telephone:
          typeof payload.telephone === 'string' ? payload.telephone.trim() : '',
        sousCompteurSerie:
          typeof payload.sousCompteurSerie === 'string'
            ? payload.sousCompteurSerie.trim()
            : '',
        coefficient: '1.0000',
        indexDepart: null,
        indexCourant: null,
        departStatut: 'a_saisir',
        statutOccupation: nextStatut,
        poids: 100,
        pvAgRef: '',
        soldeElectricite: '0.00',
        soldeAppelsFonds: '0.00',
        peutSaisirIndex: false,
      })
      .returning();

    const [existingUser] = await db
      .select()
      .from(users)
      .where(eq(users.username, cleanNumero));

    if (!existingUser) {
      await db
        .insert(users)
        .values({
          uid: `apt:${cleanNumero}`,
          username: cleanNumero,
          phone: '',
          email: '',
          displayName: `Appartement ${cleanNumero}`,
          passwordHash: hashPassword(cleanNumero),
          mustChangePassword: true,
          role: 'occupant',
          apartmentId: created.id,
          canViewDetailedBalances: false,
          isActive: true,
        })
        .onConflictDoNothing();
    } else if (!existingUser.apartmentId) {
      await db
        .update(users)
        .set({ apartmentId: created.id, isActive: true })
        .where(eq(users.id, existingUser.id));
    }

    await logAudit(
      actor,
      'CREATE_APARTMENT',
      `Appt ${created.numero} ajouté (Bloc ${created.bloc} détecté, Étage ${created.etage}).`,
      created.id
    );

    return created;
  } catch (error) {
    console.error('Database query failed in upsertApartmentByNumero:', error);
    if (error instanceof Error && !error.message.startsWith('Database')) {
      throw error;
    }
    throw new Error("Impossible d'enregistrer l'appartement.", { cause: error });
  }
}

export async function deleteApartmentLot(actor: DbUser, apartmentId: number) {
  if (actor.role !== 'super_admin') {
    throw new Error('Seul le Super Admin peut supprimer un lot.');
  }

  try {
    const [apt] = await db
      .select()
      .from(apartments)
      .where(eq(apartments.id, apartmentId));

    if (!apt) {
      throw new Error('Appartement introuvable.');
    }

    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ apartmentId: null })
        .where(and(eq(users.apartmentId, apartmentId), ne(users.role, 'occupant')));
      await tx
        .update(users)
        .set({ apartmentId: null, isActive: false })
        .where(and(eq(users.apartmentId, apartmentId), eq(users.role, 'occupant')));
      await tx.update(auditLogs).set({ apartmentId: null }).where(eq(auditLogs.apartmentId, apartmentId));
      await tx.delete(apartments).where(eq(apartments.id, apartmentId));
    });

    await logAudit(
      actor,
      'DELETE_APARTMENT',
      `Lot n° ${apt.numero} (Bloc ${apt.bloc}) retiré de la liste.`
    );
  } catch (error) {
    if (error instanceof Error && !error.message.startsWith('Database')) {
      throw error;
    }
    console.error('Database query failed in deleteApartmentLot:', error);
    throw new Error('Impossible de retirer ce lot.', { cause: error });
  }
}

export async function updateOccupationStatus(
  actor: DbUser,
  apartmentId: number,
  statutOccupation: 'occupe' | 'non_occupe'
) {
  const effectivePerms = await getEffectivePermissionsForUser(actor);
  if (!effectivePerms.canManageOccupation) {
    throw new Error('Accès refusé : votre profil ne permet pas de valider l’occupation.');
  }
  if (actor.apartmentId === apartmentId) {
    throw new Error(
      'Règle anti-fraude : vous ne pouvez pas modifier le statut de votre propre appartement.'
    );
  }

  try {
    const [existing] = await db
      .select()
      .from(apartments)
      .where(eq(apartments.id, apartmentId));

    if (!existing) {
      throw new Error('Appartement introuvable.');
    }

    const delegateBloc = getDelegateBlocForRole(actor.role);
    if (delegateBloc && existing.bloc !== delegateBloc) {
      throw new Error(
        `Accès limité : le Délégué Bloc ${delegateBloc} intervient uniquement sur le Bloc ${delegateBloc}.`
      );
    }

    const [updated] = await db
      .update(apartments)
      .set({
        statutOccupation,
        updatedAt: new Date(),
      })
      .where(eq(apartments.id, apartmentId))
      .returning();

    await logAudit(
      actor,
      'UPDATE_OCCUPATION_STATUS',
      `Appt ${updated.numero} : statut="${statutOccupation === 'occupe' ? 'Occupé' : 'Vide'}".`,
      apartmentId
    );

    return updated;
  } catch (error) {
    console.error('Database query failed in updateOccupationStatus:', error);
    if (error instanceof Error) throw error;
    throw new Error('Erreur lors de la mise à jour du statut.', { cause: error });
  }
}

export async function setInitialIndex(
  actor: DbUser,
  apartmentId: number,
  indexDepartRaw: string
) {
  if (actor.role !== 'super_admin') {
    throw new Error('Seul le super_admin saisit les index de départ.');
  }
  const clean = indexDepartRaw.trim();
  if (!isValidDecimalInput(clean, 3)) {
    throw new Error("Format d'index invalide (nombre positif, 3 décimales max).");
  }

  try {
    const [updated] = await db
      .update(apartments)
      .set({
        indexDepart: clean,
        indexCourant: clean,
        departStatut: 'attente_admin2',
        departSaisiParUid: actor.uid,
        departValideParUid: null,
        departConfirmeParUid: null,
        departContestationMotif: '',
        updatedAt: new Date(),
      })
      .where(eq(apartments.id, apartmentId))
      .returning();

    if (!updated) {
      throw new Error('Appartement introuvable.');
    }

    await logAudit(
      actor,
      'SET_INITIAL_INDEX',
      `Index de départ saisi pour Appt ${updated.numero} : ${clean} kWh (en attente de validation par un second admin).`,
      apartmentId
    );

    return updated;
  } catch (error) {
    console.error('Database query failed in setInitialIndex:', error);
    if (error instanceof Error) throw error;
    throw new Error("Impossible d'enregistrer l'index de départ.", { cause: error });
  }
}

export async function validateInitialIndexBySecondAdmin(
  actor: DbUser,
  apartmentId: number
) {
  const effectivePerms = await getEffectivePermissionsForUser(actor);
  if (!effectivePerms.canValidateIndex) {
    throw new Error('Accès refusé : votre profil ne permet pas le 2e contrôle.');
  }

  try {
    const [apt] = await db
      .select()
      .from(apartments)
      .where(eq(apartments.id, apartmentId));

    if (!apt) {
      throw new Error('Appartement introuvable.');
    }
    const delegateBloc = getDelegateBlocForRole(actor.role);
    if (delegateBloc && apt.bloc !== delegateBloc) {
      throw new Error(
        `Accès limité : le Délégué Bloc ${delegateBloc} valide uniquement les index du Bloc ${delegateBloc}.`
      );
    }
    if (apt.departStatut !== 'attente_admin2' && apt.departStatut !== 'conteste') {
      throw new Error("Cet index de départ n'est pas en attente de validation.");
    }
    if (apt.departSaisiParUid === actor.uid) {
      throw new Error(
        'Un second administrateur ou le contrôleur (différent de celui qui a saisi) doit valider cet index.'
      );
    }
    if (actor.apartmentId === apartmentId && actor.role !== 'controleur') {
      throw new Error('Vous ne pouvez pas valider votre propre appartement.');
    }

    const [updated] = await db
      .update(apartments)
      .set({
        departStatut: 'attente_occupant',
        departValideParUid: actor.uid,
        departContestationMotif: '',
        updatedAt: new Date(),
      })
      .where(eq(apartments.id, apartmentId))
      .returning();

    await logAudit(
      actor,
      'VALIDATE_INITIAL_INDEX',
      `Index de départ (${updated.indexDepart}) validé en 2e contrôle pour Appt ${updated.numero}.`,
      apartmentId
    );

    return updated;
  } catch (error) {
    console.error('Database query failed in validateInitialIndexBySecondAdmin:', error);
    if (error instanceof Error) throw error;
    throw new Error("Impossible de valider l'index de départ.", { cause: error });
  }
}

export async function respondInitialIndexByOccupant(
  actor: DbUser,
  apartmentId: number,
  decision: 'confirme' | 'conteste',
  motif: string
) {
  if (actor.apartmentId !== apartmentId) {
    throw new Error('Seul l’occupant rattaché à cet appartement peut confirmer ou contester son index de départ.');
  }
  if (decision === 'conteste' && !motif.trim()) {
    throw new Error('Veuillez préciser le motif de la contestation.');
  }

  try {
    const [apt] = await db
      .select()
      .from(apartments)
      .where(eq(apartments.id, apartmentId));

    if (!apt) {
      throw new Error('Appartement introuvable.');
    }
    if (apt.departStatut !== 'attente_occupant') {
      throw new Error("L'index de départ doit d'abord être saisi et validé par un second administrateur.");
    }

    const [updated] = await db
      .update(apartments)
      .set({
        departStatut: decision,
        departConfirmeParUid: actor.uid,
        departContestationMotif: decision === 'conteste' ? motif.trim() : '',
        updatedAt: new Date(),
      })
      .where(eq(apartments.id, apartmentId))
      .returning();

    await logAudit(
      actor,
      decision === 'confirme' ? 'OCCUPANT_CONFIRM_DEPART' : 'OCCUPANT_CONTEST_DEPART',
      decision === 'confirme'
        ? `L'occupant a confirmé l'index de départ (${updated.indexDepart}) pour Appt ${updated.numero}.`
        : `Contestation de l'index de départ (${updated.indexDepart}) pour Appt ${updated.numero} : ${motif.trim()}`,
      apartmentId
    );

    return updated;
  } catch (error) {
    console.error('Database query failed in respondInitialIndexByOccupant:', error);
    if (error instanceof Error) throw error;
    throw new Error("Impossible d'enregistrer votre réponse.", { cause: error });
  }
}

export async function reconfigureBlocsDistribution(
  actor: DbUser,
  blocsInput: BlocConfigInput[]
) {
  if (actor.role !== 'super_admin') {
    throw new Error('Seul le super_admin peut réorganiser les blocs.');
  }

  const byBloc = new Map<'A' | 'B' | 'C', BlocConfigInput>();
  for (const entry of blocsInput) {
    if (!entry || !VALID_BLOCS.includes(entry.bloc)) {
      throw new Error('Configuration de bloc invalide (A, B ou C attendu).');
    }
    if (!Number.isInteger(entry.count) || entry.count < 0 || entry.count > 200) {
      throw new Error(
        `Nombre d'appartements invalide pour le Bloc ${entry.bloc} (0 à 200).`
      );
    }
    if (
      entry.count > 0 &&
      (!Number.isInteger(entry.startNumero) ||
        entry.startNumero < 1 ||
        entry.startNumero > 99999)
    ) {
      throw new Error(
        `Numéro de départ invalide pour le Bloc ${entry.bloc} (entier positif attendu).`
      );
    }
    byBloc.set(entry.bloc, entry);
  }

  const orderedConfigs: BlocConfigInput[] = (['A', 'B', 'C'] as const).map(
    (b) => byBloc.get(b) ?? { bloc: b, count: 0, startNumero: 1 }
  );

  const totalTarget = orderedConfigs.reduce((sum, item) => sum + item.count, 0);
  if (totalTarget < 1 || totalTarget > 500) {
    throw new Error(
      'La résidence doit contenir au moins 1 appartement au total.'
    );
  }

  const targets: Array<{
    bloc: 'A' | 'B' | 'C';
    numero: string;
    lotOrder: number;
    suggestedFloor: string;
  }> = [];
  const seenNumeros = new Set<string>();

  for (const cfg of orderedConfigs) {
    for (let i = 0; i < cfg.count; i++) {
      const numStr = String(cfg.startNumero + i);
      if (seenNumeros.has(numStr)) {
        throw new Error(
          `Chevauchement de numérotation : l'appartement N° ${numStr} apparaît dans plusieurs blocs.`
        );
      }
      seenNumeros.add(numStr);
      targets.push({
        bloc: cfg.bloc,
        numero: numStr,
        lotOrder: targets.length + 1,
        suggestedFloor: String(
          Math.min(6, Math.floor((i * 6) / Math.max(cfg.count, 6)) + 1)
        ),
      });
    }
  }

  try {
    await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(apartments)
        .orderBy(asc(apartments.lotOrder));

      const matchedIds = new Set<number>();
      const plan = targets.map((target) => {
        const exact = existing.find(
          (a) =>
            !matchedIds.has(a.id) &&
            a.numero === target.numero &&
            a.bloc === target.bloc
        );
        const byNum =
          exact ??
          existing.find(
            (a) => !matchedIds.has(a.id) && a.numero === target.numero
          );
        if (byNum) matchedIds.add(byNum.id);
        return { target, existingRow: byNum ?? null };
      });

      const toRemove = existing.filter((a) => !matchedIds.has(a.id));
      if (toRemove.length > 0) {
        const removeIds = toRemove.map((a) => a.id);
        await tx
          .update(auditLogs)
          .set({ apartmentId: null })
          .where(inArray(auditLogs.apartmentId, removeIds));
        await tx
          .update(users)
          .set({ apartmentId: null })
          .where(
            and(
              inArray(users.apartmentId, removeIds),
              ne(users.role, 'occupant')
            )
          );
        await tx
          .update(users)
          .set({ apartmentId: null, isActive: false })
          .where(
            and(
              inArray(users.apartmentId, removeIds),
              eq(users.role, 'occupant')
            )
          );
        await tx.delete(apartments).where(inArray(apartments.id, removeIds));
      }

      // Décaler temporairement lotOrder pour éviter tout conflit d'unicité lors de la réorganisation
      for (const row of existing) {
        if (matchedIds.has(row.id)) {
          await tx
            .update(apartments)
            .set({ lotOrder: 100000 + row.id })
            .where(eq(apartments.id, row.id));
        }
      }

      for (const item of plan) {
        let aptId: number;
        if (item.existingRow) {
          await tx
            .update(apartments)
            .set({
              bloc: item.target.bloc,
              lotOrder: item.target.lotOrder,
              updatedAt: new Date(),
            })
            .where(eq(apartments.id, item.existingRow.id));
          aptId = item.existingRow.id;
        } else {
          const [created] = await tx
            .insert(apartments)
            .values({
              lotOrder: item.target.lotOrder,
              bloc: item.target.bloc,
              numero: item.target.numero,
              etage: item.target.suggestedFloor,
              occupantNom: '',
              telephone: '',
              sousCompteurSerie: '',
              coefficient: '1.0000',
              indexDepart: null,
              indexCourant: null,
              departStatut: 'a_saisir',
              statutOccupation: 'occupe',
              poids: 100,
              pvAgRef: '',
              soldeElectricite: '0.00',
              soldeAppelsFonds: '0.00',
              peutSaisirIndex: false,
            })
            .returning();
          aptId = created.id;
        }

        const [linkedUser] = await tx
          .select()
          .from(users)
          .where(eq(users.username, item.target.numero));

        if (!linkedUser) {
          await tx
            .insert(users)
            .values({
              uid: `apt:${item.target.numero}`,
              username: item.target.numero,
              phone: '',
              email: '',
              displayName: `Appartement ${item.target.numero}`,
              passwordHash: hashPassword(item.target.numero),
              mustChangePassword: true,
              role: 'occupant',
              apartmentId: aptId,
              canViewDetailedBalances: false,
              isActive: true,
            })
            .onConflictDoNothing();
        } else if (linkedUser.role === 'occupant') {
          await tx
            .update(users)
            .set({
              apartmentId: aptId,
              isActive: true,
            })
            .where(eq(users.id, linkedUser.id));
        }
      }
    });

    const summary = orderedConfigs
      .map((c) =>
        c.count > 0
          ? `Bloc ${c.bloc}: ${c.count} (${c.startNumero}→${c.startNumero + c.count - 1})`
          : `Bloc ${c.bloc}: 0`
      )
      .join(', ');

    await logAudit(
      actor,
      'RECONFIGURE_BLOCS',
      `Répartition mise à jour (${totalTarget} lots) — ${summary}.`
    );
  } catch (error) {
    console.error('Database query failed in reconfigureBlocsDistribution:', error);
    if (error instanceof Error) throw error;
    throw new Error('Impossible de réorganiser les blocs.', { cause: error });
  }
}

export async function getRecentAuditLogs() {
  try {
    return await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(60);
  } catch (error) {
    console.error('Database query failed in getRecentAuditLogs:', error);
    throw new Error('Impossible de charger le journal.', { cause: error });
  }
}

export async function getAllUsersForAdmin() {
  try {
    const rows = await db.select().from(users).orderBy(asc(users.id));
    return rows.map(toSafeUser);
  } catch (error) {
    console.error('Database query failed in getAllUsersForAdmin:', error);
    throw new Error('Impossible de charger les comptes utilisateurs.', { cause: error });
  }
}

export async function hasAnySuperAdmin(): Promise<boolean> {
  try {
    const [{ total }] = await db
      .select({ total: count() })
      .from(users)
      .where(eq(users.role, 'super_admin'));
    return total > 0;
  } catch (error) {
    console.error('Database query failed in hasAnySuperAdmin:', error);
    throw new Error('Erreur lors de la vérification du super_admin.', { cause: error });
  }
}

export async function updateUserAssignment(
  actor: DbUser,
  targetUserId: number,
  updates: {
    role?: string;
    apartmentId?: number | null;
    blocReferent?: string | null;
    canViewDetailedBalances?: boolean;
    phone?: string;
    displayName?: string;
    isActive?: boolean;
  }
) {
  if (actor.role !== 'super_admin') {
    throw new Error('Seul le super_admin gère les rôles et attributions.');
  }

  try {
    const [target] = await db
      .select()
      .from(users)
      .where(eq(users.id, targetUserId));

    if (!target) {
      throw new Error('Utilisateur introuvable.');
    }
    if (target.role === 'super_admin' && updates.role && updates.role !== 'super_admin') {
      throw new Error('Le super_admin ne peut être ni rétrogradé ni désactivé.');
    }
    if (target.role === 'super_admin' && updates.isActive === false) {
      throw new Error('Le super_admin ne peut pas être désactivé.');
    }

    const nextRole = updates.role || target.role;
    if (!isValidUserRole(nextRole)) {
      throw new Error('Rôle invalide.');
    }

    const delegateBloc = getDelegateBlocForRole(nextRole);
    const nextBlocReferent =
      delegateBloc !== null
        ? delegateBloc
        : updates.blocReferent !== undefined
          ? updates.blocReferent
          : target.blocReferent;

    const nextPhone =
      typeof updates.phone === 'string'
        ? normalizeIdentifier(updates.phone)
        : target.phone;

    const [updated] = await db
      .update(users)
      .set({
        role: nextRole,
        phone: nextPhone,
        displayName:
          typeof updates.displayName === 'string'
            ? updates.displayName.trim()
            : target.displayName,
        apartmentId:
          updates.apartmentId !== undefined ? updates.apartmentId : target.apartmentId,
        blocReferent: nextBlocReferent,
        canViewDetailedBalances:
          updates.canViewDetailedBalances !== undefined
            ? updates.canViewDetailedBalances
            : target.canViewDetailedBalances,
        isActive:
          updates.isActive !== undefined ? updates.isActive : target.isActive,
      })
      .where(eq(users.id, targetUserId))
      .returning();

    await logAudit(
      actor,
      'UPDATE_USER_ROLE',
      `Compte ${updated.username || updated.email} : rôle=${updated.role}, lot_id=${updated.apartmentId ?? 'aucun'}, bloc_référent=${updated.blocReferent ?? 'aucun'}.`,
      updated.apartmentId
    );

    return toSafeUser(updated);
  } catch (error) {
    console.error('Database query failed in updateUserAssignment:', error);
    if (error instanceof Error) throw error;
    throw new Error("Impossible de mettre à jour l'utilisateur.", { cause: error });
  }
}

export async function assignApartmentRole(
  actor: DbUser,
  params: {
    apartmentId: number;
    role: string;
    blocReferent?: 'A' | 'B' | 'C' | null;
  }
) {
  if (actor.role !== 'super_admin') {
    throw new Error('Seul le Super Admin peut attribuer un profil à un appartement.');
  }
  if (!isValidUserRole(params.role) || params.role === 'super_admin') {
    throw new Error('Profil à attribuer invalide.');
  }

  try {
    const [apt] = await db
      .select()
      .from(apartments)
      .where(eq(apartments.id, params.apartmentId));

    if (!apt) {
      throw new Error('Appartement introuvable.');
    }

    const delegateBloc = getDelegateBlocForRole(params.role);
    const nextBlocReferent =
      params.role === 'occupant'
        ? null
        : delegateBloc !== null
          ? delegateBloc
          : params.blocReferent ?? null;
    const isStaffRole = params.role !== 'occupant';

    const existingRows = await db
      .select()
      .from(users)
      .where(and(eq(users.apartmentId, apt.id), ne(users.role, 'super_admin')));

    let targetUser = existingRows[0];
    if (!targetUser) {
      const [byUsername] = await db
        .select()
        .from(users)
        .where(eq(users.username, apt.numero));
      if (byUsername && byUsername.role !== 'super_admin') {
        targetUser = byUsername;
      }
    }

    let updated: typeof users.$inferSelect;
    if (targetUser) {
      const [row] = await db
        .update(users)
        .set({
          role: params.role,
          apartmentId: apt.id,
          blocReferent: nextBlocReferent,
          canViewDetailedBalances: isStaffRole,
          isActive: true,
        })
        .where(eq(users.id, targetUser.id))
        .returning();
      updated = row;
    } else {
      const [row] = await db
        .insert(users)
        .values({
          uid: `apt:${apt.numero}`,
          username: apt.numero,
          phone: apt.telephone || '',
          email: '',
          displayName: `Appartement ${apt.numero}`,
          passwordHash: hashPassword(apt.numero),
          mustChangePassword: true,
          role: params.role,
          apartmentId: apt.id,
          blocReferent: nextBlocReferent,
          canViewDetailedBalances: isStaffRole,
          isActive: true,
        })
        .returning();
      updated = row;
    }

    await logAudit(
      actor,
      'ASSIGN_APARTMENT_ROLE',
      `Appt ${apt.numero} (${apt.occupantNom || 'sans nom'}) : profil attribué = ${params.role}${nextBlocReferent ? ` (Bloc ${nextBlocReferent})` : ''}.`,
      apt.id
    );

    return toSafeUser(updated);
  } catch (error) {
    console.error('Database query failed in assignApartmentRole:', error);
    if (error instanceof Error && !error.message.startsWith('Database')) {
      throw error;
    }
    throw new Error("Impossible d'attribuer ce profil à l'appartement.", {
      cause: error,
    });
  }
}

export async function recordApartmentCashPayment(
  actor: DbUser,
  apartmentId: number,
  params: {
    compte: 'electricite' | 'appels_fonds';
    montant: string;
    referenceRecu: string;
  }
) {
  const effectivePerms = await getEffectivePermissionsForUser(actor);
  if (!effectivePerms.canCollectPayments) {
    throw new Error(
      'Accès refusé : seul le Trésorier ou un compte habilité peut enregistrer un encaissement.'
    );
  }
  if (actor.role !== 'super_admin' && actor.apartmentId === apartmentId) {
    throw new Error(
      'Règle anti-fraude : vous ne pouvez pas encaisser un paiement sur votre propre appartement.'
    );
  }
  const cleanMontant = params.montant.trim().replace(',', '.');
  if (!isValidDecimalInput(cleanMontant, 2) || Number(cleanMontant) <= 0) {
    throw new Error('Veuillez saisir un montant positif valide (en DA).');
  }
  const amountCents = Math.round(Number(cleanMontant) * 100);
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    throw new Error('Montant invalide.');
  }

  try {
    const [existing] = await db
      .select()
      .from(apartments)
      .where(eq(apartments.id, apartmentId));

    if (!existing) {
      throw new Error('Appartement introuvable.');
    }

    const currentRaw =
      params.compte === 'electricite'
        ? existing.soldeElectricite
        : existing.soldeAppelsFonds;
    const currentCents = Math.round(Number(currentRaw) * 100);
    const nextBalance = ((currentCents + amountCents) / 100).toFixed(2);

    const [updated] = await db
      .update(apartments)
      .set(
        params.compte === 'electricite'
          ? { soldeElectricite: nextBalance, updatedAt: new Date() }
          : { soldeAppelsFonds: nextBalance, updatedAt: new Date() }
      )
      .where(eq(apartments.id, apartmentId))
      .returning();

    const refClean = params.referenceRecu.trim();
    const compteLabel =
      params.compte === 'electricite' ? 'Électricité' : 'Appels de fonds';
    await logAudit(
      actor,
      'ENCAISSEMENT_ESPECES',
      `Encaissement ${compteLabel} Appt ${updated.numero} : +${(amountCents / 100).toFixed(2)} DA${refClean ? ` (Reçu : ${refClean})` : ''} -> nouveau solde ${nextBalance} DA.`,
      apartmentId
    );

    return updated;
  } catch (error) {
    console.error('Database query failed in recordApartmentCashPayment:', error);
    if (error instanceof Error) throw error;
    throw new Error("Impossible d'enregistrer l'encaissement.", { cause: error });
  }
}
