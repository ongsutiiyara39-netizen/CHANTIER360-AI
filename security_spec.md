# Spécification de Sécurité Firestore — CHANTIER360 AI

## 1. Invariants de données
1. Un utilisateur ne peut lire ou modifier que le profil correspondant à son `request.auth.uid` (ou un DG peut lire les membres de son entreprise via son `companyId`).
2. Une entreprise (`companies/{companyId}`) n'est accessible qu'aux membres de cette entreprise (`user.companyId == companyId`).
3. Un `chef_chantier` ne peut accéder qu'aux chantiers figurant dans `user.assignedProjectIds`. Il ne peut pas créer/supprimer de chantiers ni gérer les paramètres entreprise ou les invitations.
4. Aucun utilisateur ne peut s'auto-attribuer le rôle `dg` sur une entreprise existante appartenant à un autre `ownerId`.
5. Les identifiants (`companyId`, `projectId`, `recordId`, `userId`) sont validés par regex strict (`^[a-zA-Z0-9_\-]+$`) et limités à 128 caractères.
6. Les champs immuables (`createdAt`, `createdBy`, `ownerId`, `companyId`) ne peuvent pas être altérés lors d'un `update`.
7. Tous les timestamps (`createdAt`, `updatedAt`) sont vérifiés côté serveur via `request.time`.
8. Les suppressions sont réservées au DG de l'entreprise (et jamais sur les journaux d'audit).
9. Aucun champ fantôme ("shadow field") n'est accepté sur `create` (`hasOnly`) ni sur `update` (`affectedKeys().hasOnly(...)`).
10. Toutes les requêtes `allow list` vérifient `resource.data` (jamais de délégation client).

## 2. Les 12 charges utiles malveillantes ("Dirty Dozen")
1. **Usurpation d'identité**: créer un `UserProfile` avec `uid != request.auth.uid`.
2. **Escalade de privilège**: un `chef_chantier` modifie son propre champ `role` en `'dg'`.
3. **Accès inter-entreprises**: un utilisateur de `company_A` lit `companies/company_B/projects`.
4. **Accès inter-chantiers**: un `chef_chantier` affecté à `proj_1` crée une dépense sur `proj_2`.
5. **Injection de champ fantôme**: créer un `record` avec `isAdmin: true` ou `validatedBySystem: true`.
6. **Falsification de timestamp**: créer un `project` avec `createdAt` dans le passé (différent de `request.time`).
7. **Altération d'audit**: modifier ou supprimer un document dans `auditLogs`.
8. **Poisoning d'ID**: créer un document avec un ID de 1500 caractères ou contenant des espaces/slashs.
9. **Spoofing email non vérifié**: tenter un accès sensible avec `email_verified: false`.
10. **Altération de `companyId`**: déplacer un chantier vers une autre entreprise via `update`.
11. **Auto-invitation DG**: un `chef_chantier` crée une invitation dans `invites`.
12. **Écrasement d'une situation validée**: modifier un `record` dont le `status` est `'validee'` (hors DG).
