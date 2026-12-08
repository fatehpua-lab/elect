import { NextFunction, Request, Response } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/auth-security.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export interface DbUser {
  id: number;
  uid: string;
  username: string | null;
  phone: string;
  email: string;
  displayName: string;
  mustChangePassword: boolean;
  role: string;
  apartmentId: number | null;
  blocReferent: string | null;
  canViewDetailedBalances: boolean;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUser;
}

function toPublicDbUser(row: typeof users.$inferSelect): DbUser {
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

async function getOrCreateGoogleUser(
  uid: string,
  email: string,
  displayName: string
): Promise<DbUser> {
  try {
    const [existing] = await db.select().from(users).where(eq(users.uid, uid));
    if (existing) {
      if (existing.email !== email || (displayName && !existing.displayName)) {
        const [updated] = await db
          .update(users)
          .set({
            email,
            displayName: existing.displayName || displayName,
          })
          .where(eq(users.uid, uid))
          .returning();
        return toPublicDbUser(updated);
      }
      return toPublicDbUser(existing);
    }

    const [inserted] = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
        role: 'occupant',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();

    return toPublicDbUser(inserted);
  } catch (error) {
    console.error('Database query failed in getOrCreateGoogleUser:', error);
    throw new Error('Impossible de charger le profil utilisateur.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentification requise.' });
  }

  const token = authHeader.split('Bearer ')[1];

  // 1) Session personnalisée (téléphone / n° appartement + mot de passe)
  if (token.startsWith('res.')) {
    const payload = verifySessionToken(token);
    if (!payload) {
      return res.status(401).json({ error: 'Session expirée ou invalide. Reconnectez-vous.' });
    }
    try {
      const [row] = await db.select().from(users).where(eq(users.uid, payload.uid));
      if (!row) {
        return res.status(401).json({ error: 'Compte introuvable.' });
      }
      if (!row.isActive) {
        return res.status(403).json({ error: 'Compte désactivé. Contactez un administrateur.' });
      }
      req.dbUser = toPublicDbUser(row);
      return next();
    } catch (error) {
      console.error('Auth lookup error:', error);
      return res.status(500).json({ error: 'Erreur lors de la vérification du compte.' });
    }
  }

  // 2) Session Firebase Auth (Google)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    const email = decoded.email || '';
    const name = decoded.name || email.split('@')[0] || 'Utilisateur';
    const dbUser = await getOrCreateGoogleUser(decoded.uid, email, name);
    if (!dbUser.isActive) {
      return res.status(403).json({ error: 'Compte désactivé. Contactez un administrateur.' });
    }
    req.dbUser = dbUser;
    return next();
  } catch (error) {
    console.error('Auth verification error:', error);
    return res.status(401).json({ error: 'Session expirée ou invalide. Reconnectez-vous.' });
  }
};
