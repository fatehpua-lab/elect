import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { requireAuth, AuthRequest } from './src/middleware/auth.ts';
import {
  assignApartmentRole,
  bootstrapSuperAdmin,
  changeOwnPassword,
  claimInitialSuperAdminForGoogleUser,
  createStaffAccount,
  deleteApartmentLot,
  getAllUsersForAdmin,
  getApartmentsForUser,
  getCurrentBlocRanges,
  getEffectivePermissionsForUser,
  getRecentAuditLogs,
  getRolePermissionsMap,
  hasAnySuperAdmin,
  loginWithCredentials,
  reconfigureBlocsDistribution,
  recordApartmentCashPayment,
  resetAllRolePermissions,
  resetUserPassword,
  respondInitialIndexByOccupant,
  setInitialIndex,
  updateApartmentMetadata,
  updateOccupationStatus,
  updateProfilePermissions,
  updateUserAssignment,
  upsertApartmentByNumero,
  validateInitialIndexBySecondAdmin,
} from './src/db/apartments.ts';
import type { BlocConfigInput } from './src/lib/residence.ts';
import { STAFF_CREATABLE_ROLES } from './src/lib/permissions.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '1mb' }));

  // Statut d'installation public (aucune donnée sensible ni nom/solde)
  app.get('/api/auth/status', async (_req, res) => {
    try {
      const [superAdminExists, blocRanges] = await Promise.all([
        hasAnySuperAdmin(),
        getCurrentBlocRanges(),
      ]);
      res.json({
        superAdminExists,
        installCodeRequired: Boolean(process.env.INSTALL_CODE),
        blocRanges,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erreur serveur.';
      res.status(500).json({ error: message });
    }
  });

  // Connexion par téléphone + mot de passe (superadmin / admin) OU n° appartement 29..64 (utilisateur)
  app.post('/api/auth/login', async (req, res) => {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    try {
      const result = await loginWithCredentials(identifier, password);
      res.json(result);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Identifiant ou mot de passe incorrect.';
      res.status(401).json({ error: message });
    }
  });

  // Création initiale unique du profil Super Admin (téléphone + mot de passe)
  app.post('/api/auth/bootstrap-superadmin', async (req, res) => {
    const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const installCode =
      typeof req.body?.installCode === 'string' ? req.body.installCode : undefined;

    try {
      const result = await bootstrapSuperAdmin({
        phone,
        displayName,
        password,
        installCode,
      });
      res.json(result);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Action impossible.';
      const status = message.includes('existe déjà') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [superAdminExists, rolePermissions, myPermissions] = await Promise.all([
        hasAnySuperAdmin(),
        getRolePermissionsMap(),
        getEffectivePermissionsForUser(req.dbUser!),
      ]);
      res.json({
        user: req.dbUser,
        superAdminExists,
        installCodeRequired: Boolean(process.env.INSTALL_CODE),
        rolePermissions,
        myPermissions,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Erreur serveur.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/auth/claim-super-admin', requireAuth, async (req: AuthRequest, res) => {
    const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const installCode =
      typeof req.body?.installCode === 'string' ? req.body.installCode : undefined;
    try {
      const updated = await claimInitialSuperAdminForGoogleUser(
        req.dbUser!,
        phone,
        password,
        installCode
      );
      res.json({ user: updated });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Action impossible.';
      res.status(403).json({ error: message });
    }
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    try {
      await changeOwnPassword(req.dbUser!, currentPassword, newPassword);
      res.json({ ok: true });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Action impossible.';
      res.status(400).json({ error: message });
    }
  });

  app.get('/api/apartments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const list = await getApartmentsForUser(req.dbUser!);
      res.json({ apartments: list });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Erreur chargement appartements.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/apartments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const saved = await upsertApartmentByNumero(req.dbUser!, req.body || {});
      res.json({ apartment: saved });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Enregistrement impossible.';
      const status =
        message.startsWith('Accès refusé') || message.startsWith('Règle anti-fraude')
          ? 403
          : 400;
      res.status(status).json({ error: message });
    }
  });

  app.patch('/api/apartments/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant invalide.' });
    }
    try {
      const updated = await updateApartmentMetadata(req.dbUser!, id, req.body || {});
      res.json({ apartment: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Modification impossible.';
      const status = message.startsWith('Accès refusé') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.delete('/api/apartments/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant invalide.' });
    }
    try {
      await deleteApartmentLot(req.dbUser!, id);
      res.json({ ok: true });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Suppression impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/apartments/:id/occupation', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant invalide.' });
    }
    const { statutOccupation } = req.body || {};
    if (statutOccupation !== 'occupe' && statutOccupation !== 'non_occupe') {
      return res.status(400).json({ error: "Statut d'occupation invalide." });
    }
    try {
      const updated = await updateOccupationStatus(
        req.dbUser!,
        id,
        statutOccupation
      );
      res.json({ apartment: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Mise à jour impossible.';
      const status =
        message.startsWith('Accès') || message.startsWith('Règle anti-fraude')
          ? 403
          : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/apartments/:id/payment', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant invalide.' });
    }
    const compte =
      req.body?.compte === 'appels_fonds'
        ? 'appels_fonds'
        : req.body?.compte === 'electricite'
          ? 'electricite'
          : null;
    if (!compte) {
      return res.status(400).json({ error: 'Compte d’imputation invalide.' });
    }
    const montant = typeof req.body?.montant === 'string' ? req.body.montant : '';
    const referenceRecu =
      typeof req.body?.referenceRecu === 'string' ? req.body.referenceRecu : '';

    try {
      const updated = await recordApartmentCashPayment(req.dbUser!, id, {
        compte,
        montant,
        referenceRecu,
      });
      res.json({ apartment: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Encaissement impossible.';
      const status =
        message.startsWith('Accès') || message.startsWith('Règle anti-fraude')
          ? 403
          : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/apartments/:id/initial-index', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant invalide.' });
    }
    const rawIndex = typeof req.body?.indexDepart === 'string' ? req.body.indexDepart : '';
    try {
      const updated = await setInitialIndex(req.dbUser!, id, rawIndex);
      res.json({ apartment: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Enregistrement impossible.';
      const status = message.startsWith('Seul le super_admin') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post(
    '/api/apartments/:id/validate-initial-index',
    requireAuth,
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      try {
        const updated = await validateInitialIndexBySecondAdmin(req.dbUser!, id);
        res.json({ apartment: updated });
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Validation impossible.';
        res.status(403).json({ error: message });
      }
    }
  );

  app.post(
    '/api/apartments/:id/respond-initial-index',
    requireAuth,
    async (req: AuthRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Identifiant invalide.' });
      }
      const { decision, motif } = req.body || {};
      if (decision !== 'confirme' && decision !== 'conteste') {
        return res.status(400).json({ error: 'Décision invalide.' });
      }
      try {
        const updated = await respondInitialIndexByOccupant(
          req.dbUser!,
          id,
          decision,
          typeof motif === 'string' ? motif : ''
        );
        res.json({ apartment: updated });
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : 'Enregistrement impossible.';
        res.status(403).json({ error: message });
      }
    }
  );

  app.post('/api/apartments/reconfigure-blocs', requireAuth, async (req: AuthRequest, res) => {
    const rawBlocs = Array.isArray(req.body?.blocs) ? req.body.blocs : null;
    if (!rawBlocs) {
      return res.status(400).json({
        error: 'Format attendu : liste des blocs (A, B, C) avec nombre et numéro de départ.',
      });
    }

    const blocs: BlocConfigInput[] = rawBlocs.map((item: Record<string, unknown>) => ({
      bloc: item?.bloc === 'A' || item?.bloc === 'B' || item?.bloc === 'C' ? item.bloc : 'A',
      count: Number(item?.count),
      startNumero: Number(item?.startNumero),
    }));

    try {
      await reconfigureBlocsDistribution(req.dbUser!, blocs);
      const list = await getApartmentsForUser(req.dbUser!);
      res.json({ apartments: list });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Réorganisation impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/users', requireAuth, async (req: AuthRequest, res) => {
    const role = req.dbUser!.role;
    if (role === 'occupant') {
      return res.status(403).json({ error: 'Accès réservé aux responsables.' });
    }
    try {
      const list = await getAllUsersForAdmin();
      res.json({ users: list });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Erreur chargement comptes.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/users/staff', requireAuth, async (req: AuthRequest, res) => {
    const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rawRole = typeof req.body?.role === 'string' ? req.body.role : 'admin';
    const role = STAFF_CREATABLE_ROLES.includes(
      rawRole as (typeof STAFF_CREATABLE_ROLES)[number]
    )
      ? (rawRole as (typeof STAFF_CREATABLE_ROLES)[number])
      : 'admin';
    const blocReferent =
      req.body?.blocReferent === 'A' ||
      req.body?.blocReferent === 'B' ||
      req.body?.blocReferent === 'C'
        ? req.body.blocReferent
        : null;
    const apartmentId =
      typeof req.body?.apartmentId === 'number' ? req.body.apartmentId : null;

    try {
      const created = await createStaffAccount(req.dbUser!, {
        phone,
        displayName,
        password,
        role,
        blocReferent,
        apartmentId,
      });
      res.json({ user: created });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Création impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/users/assign-apartment', requireAuth, async (req: AuthRequest, res) => {
    const apartmentId = Number(req.body?.apartmentId);
    if (!Number.isInteger(apartmentId) || apartmentId <= 0) {
      return res.status(400).json({ error: 'Veuillez sélectionner un appartement.' });
    }
    const role = typeof req.body?.role === 'string' ? req.body.role : '';
    const blocReferent =
      req.body?.blocReferent === 'A' ||
      req.body?.blocReferent === 'B' ||
      req.body?.blocReferent === 'C'
        ? req.body.blocReferent
        : null;

    try {
      const updated = await assignApartmentRole(req.dbUser!, {
        apartmentId,
        role,
        blocReferent,
      });
      res.json({ user: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Attribution impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/users/:id/reset-password', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant utilisateur invalide.' });
    }
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword : undefined;
    try {
      await resetUserPassword(req.dbUser!, id, newPassword);
      res.json({ ok: true });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Réinitialisation impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.patch('/api/users/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identifiant utilisateur invalide.' });
    }
    try {
      const updated = await updateUserAssignment(req.dbUser!, id, req.body || {});
      res.json({ user: updated });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Mise à jour impossible.';
      res.status(403).json({ error: message });
    }
  });

  app.get('/api/role-permissions', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const rolePermissions = await getRolePermissionsMap();
      res.json({ rolePermissions });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Erreur chargement droits des profils.';
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/role-permissions/:role', requireAuth, async (req: AuthRequest, res) => {
    const targetRole = req.params.role;
    try {
      const rolePermissions = await updateProfilePermissions(
        req.dbUser!,
        targetRole,
        req.body || {}
      );
      res.json({ rolePermissions });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Mise à jour des droits impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/role-permissions/reset', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rolePermissions = await resetAllRolePermissions(req.dbUser!);
      res.json({ rolePermissions });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Réinitialisation impossible.';
      const status = message.startsWith('Seul') ? 403 : 400;
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/audit-logs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const effectivePerms = await getEffectivePermissionsForUser(req.dbUser!);
      if (!effectivePerms.canViewJournal) {
        return res.status(403).json({
          error: 'Votre profil n’autorise pas la consultation du journal.',
        });
      }
      const logs = await getRecentAuditLogs();
      res.json({ logs });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Erreur chargement journal.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
