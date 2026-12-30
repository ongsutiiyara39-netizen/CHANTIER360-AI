import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, limit,
  onSnapshot, query, serverTimestamp, setDoc, updateDoc, where
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import type {
  BusinessRecord, Company, Invite, Project, PublicStudySession, RecordKind, UserProfile
} from './types/domain';
import {
  createStarterPublicPlan, DEFAULT_MATERIALS, DEFAULT_WORK_ITEMS
} from './data/beninCatalog';
import { extractMetreFromPlan } from './engines/cadGeometry';
import { syncMetreToWorkItems } from './engines/calculations';
import { PublicWorkspace } from './components/public/PublicWorkspace';
import { ProWorkspace } from './components/pro/ProWorkspace';

const PUBLIC_STORAGE_KEY = 'chantier360_public_study_v1';

function createDefaultPublicStudy(): PublicStudySession {
  const plan = createStarterPublicPlan();
  const metreLines = extractMetreFromPlan(plan);
  const workItems = syncMetreToWorkItems(metreLines, DEFAULT_WORK_ITEMS);
  return {
    id: `pub-${Date.now()}`,
    title: 'Étude Villa F3 (Exemple modifiable)',
    clientLabel: 'Visiteur public',
    location: 'Cotonou, Bénin',
    tvaRate: 18,
    plan,
    materials: DEFAULT_MATERIALS,
    metreLines,
    workItems,
    updatedAt: new Date().toISOString(),
  };
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9] p-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-lg space-y-3 text-sm">
            <h2 className="font-bold text-[#0F2137]">Une erreur est survenue</h2>
            <p className="text-xs text-slate-600 font-mono break-all">{this.state.error.message}</p>
            <button onClick={() => window.location.reload()} className="px-4 py-2 bg-[#EA580C] text-white text-xs font-semibold rounded">
              Recharger l’application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [mode, setMode] = useState<'public' | 'pro'>('public');

  // Public temporary session state (localStorage only, never auto-synced to private space)
  const [publicStudy, setPublicStudy] = useState<PublicStudySession>(() => {
    try {
      const saved = localStorage.getItem(PUBLIC_STORAGE_KEY);
      if (saved) return JSON.parse(saved) as PublicStudySession;
    } catch {
      // ignore corrupted storage
    }
    return createDefaultPublicStudy();
  });

  useEffect(() => {
    try {
      localStorage.setItem(PUBLIC_STORAGE_KEY, JSON.stringify(publicStudy));
    } catch {
      // quota full fallback
    }
  }, [publicStudy]);

  // Firebase Auth & Pro Workspace state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [records, setRecords] = useState<BusinessRecord[]>([]);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [newCompanyName, setNewCompanyName] = useState('');
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  // Subscribe to Auth State
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthError(null);
      if (!fbUser) {
        setProfile(null);
        setCompany(null);
        setProjects([]);
        setRecords([]);
        setInvites([]);
        setNeedsOnboarding(false);
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', fbUser.uid);
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const prof = snap.data() as UserProfile;
          setProfile(prof);
          setNeedsOnboarding(false);
        } else {
          // Check if user has a pending Chef Chantier invite by verified email
          const invQ = query(
            collectionGroup(db, 'invites'),
            where('email', '==', fbUser.email || ''),
            limit(5)
          );
          let foundInvite: (Invite & { refPath: string }) | null = null;
          try {
            const invSnap = await getDocs(invQ);
            for (const d of invSnap.docs) {
              const iv = d.data() as Invite;
              if (iv.status === 'pending') {
                foundInvite = { ...iv, id: d.id, refPath: d.ref.path };
                break;
              }
            }
          } catch {
            // Index or no invite yet -> fallback to DG onboarding
          }

          if (foundInvite) {
            const newProf: UserProfile = {
              uid: fbUser.uid,
              email: fbUser.email || '',
              displayName: fbUser.displayName || fbUser.email || 'Chef chantier',
              role: 'chef_chantier',
              companyId: foundInvite.companyId,
              inviteId: foundInvite.id,
              assignedProjectIds: foundInvite.assignedProjectIds,
            };
            await setDoc(userRef, {
              ...newProf,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            await updateDoc(doc(db, foundInvite.refPath), {
              status: 'accepted',
              updatedAt: serverTimestamp(),
            });
            setProfile(newProf);
            setNeedsOnboarding(false);
          } else {
            setNeedsOnboarding(true);
          }
        }
      } catch (err) {
        console.error(err);
        setAuthError(err instanceof Error ? err.message : 'Erreur de chargement du profil.');
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Load Company, Projects, Records & Invites once authenticated profile is ready
  useEffect(() => {
    if (!authReady || !user || !profile) return;
    const cid = profile.companyId;
    const isDg = profile.role === 'dg';

    const compUnsub = onSnapshot(
      doc(db, 'companies', cid),
      (snap) => {
        if (snap.exists()) {
          setCompany({ id: snap.id, ...(snap.data() as Omit<Company, 'id'>) });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `companies/${cid}`)
    );

    const projQuery = isDg
      ? query(collection(db, 'companies', cid, 'projects'), limit(50))
      : query(collection(db, 'companies', cid, 'projects'), where('assignedChefEmail', '==', profile.email), limit(50));
    const projUnsub = onSnapshot(
      projQuery,
      (snap) => {
        setProjects(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Project, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `companies/${cid}/projects`)
    );

    const recQuery = isDg
      ? query(collection(db, 'companies', cid, 'records'), limit(300))
      : query(
          collection(db, 'companies', cid, 'records'),
          where('projectId', 'in', profile.assignedProjectIds.length > 0 ? profile.assignedProjectIds.slice(0, 10) : ['__none__']),
          limit(200)
        );
    const recUnsub = onSnapshot(
      recQuery,
      (snap) => {
        setRecords(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BusinessRecord, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `companies/${cid}/records`)
    );

    let invUnsub = () => {};
    if (isDg) {
      invUnsub = onSnapshot(
        query(collection(db, 'companies', cid, 'invites'), limit(50)),
        (snap) => {
          setInvites(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invite, 'id'>) })));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `companies/${cid}/invites`)
      );
    }

    return () => {
      compUnsub();
      projUnsub();
      recUnsub();
      invUnsub();
    };
  }, [authReady, user, profile]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setMode('pro');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Connexion annulée.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCreateCompanyOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newCompanyName.trim()) return;
    setAuthBusy(true);
    setAuthError(null);
    const cid = `comp-${user.uid.slice(0, 12)}-${Date.now().toString(36)}`;
    try {
      await setDoc(doc(db, 'companies', cid), {
        ownerId: user.uid,
        name: newCompanyName.trim(),
        country: 'Bénin',
        currency: 'FCFA',
        defaultTvaRate: 18,
        defaultRetentionRate: 5,
        email: user.email || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const prof: UserProfile = {
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || 'Directeur Général',
        role: 'dg',
        companyId: cid,
        assignedProjectIds: [],
      };
      await setDoc(doc(db, 'users', user.uid), {
        ...prof,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setProfile(prof);
      setNeedsOnboarding(false);
      setMode('pro');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur lors de la création de l’entreprise.');
    } finally {
      setAuthBusy(false);
    }
  };

  const writeAudit = async (action: string, code = 'AUD') => {
    if (!user || !profile) return;
    const aid = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'companies', profile.companyId, 'records', aid), {
        companyId: profile.companyId,
        projectId: '',
        kind: 'audit_log',
        code,
        status: 'valide',
        payload: { action, date: new Date().toLocaleString('fr-FR'), actor: profile.email },
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking audit attempt for chef_chantier role
    }
  };

  const handleUpdateCompany = async (patch: Partial<Company>) => {
    if (!profile) return;
    const p = `companies/${profile.companyId}`;
    try {
      await updateDoc(doc(db, 'companies', profile.companyId), { ...patch, updatedAt: serverTimestamp() });
      await writeAudit('Mise à jour paramètres entreprise', 'AUD-COMP');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, p);
    }
  };

  const handleCreateProject = async (data: Omit<Project, 'id' | 'companyId' | 'createdBy'>) => {
    if (!user || !profile) return '';
    const pid = `proj-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const path = `companies/${profile.companyId}/projects/${pid}`;
    try {
      await setDoc(doc(db, path), {
        companyId: profile.companyId,
        code: data.code,
        name: data.name,
        location: data.location || '',
        contractAmount: Number(data.contractAmount || 0),
        initialBudget: Number(data.initialBudget || 0),
        startDate: data.startDate || '',
        endDate: data.endDate || '',
        status: data.status,
        assignedChefEmail: data.assignedChefEmail || '',
        isDemo: Boolean(data.isDemo),
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAudit(`Création chantier : ${data.name}`, data.code);
      return pid;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleUpdateProject = async (id: string, patch: Partial<Project>) => {
    if (!profile) return;
    const path = `companies/${profile.companyId}/projects/${id}`;
    try {
      await updateDoc(doc(db, path), { ...patch, updatedAt: serverTimestamp() });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeleteProject = async (id: string) => {
    if (!profile) return;
    const path = `companies/${profile.companyId}/projects/${id}`;
    try {
      await deleteDoc(doc(db, path));
      await writeAudit(`Suppression chantier ${id}`, 'AUD-DEL');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const handleInviteChef = async (email: string, displayName: string, assignedProjectIds: string[]) => {
    if (!user || !profile) return;
    const invId = `inv-${Date.now()}`;
    const path = `companies/${profile.companyId}/invites/${invId}`;
    try {
      await setDoc(doc(db, path), {
        companyId: profile.companyId,
        email,
        displayName,
        role: 'chef_chantier',
        assignedProjectIds,
        status: 'pending',
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAudit(`Invitation chef chantier : ${email}`, 'AUD-INV');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    if (!profile) return;
    const path = `companies/${profile.companyId}/invites/${inviteId}`;
    try {
      await updateDoc(doc(db, path), { status: 'revoked', updatedAt: serverTimestamp() });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleCreateRecord = async (input: { kind: RecordKind; projectId: string; code: string; status: string; payload: Record<string, unknown>; isDemo?: boolean }) => {
    if (!user || !profile) return;
    const rid = `${input.kind.slice(0, 6)}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const path = `companies/${profile.companyId}/records/${rid}`;
    try {
      await setDoc(doc(db, path), {
        companyId: profile.companyId,
        projectId: input.projectId || '',
        kind: input.kind,
        code: input.code,
        status: input.status,
        isDemo: Boolean(input.isDemo),
        payload: input.payload,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleUpdateRecord = async (rec: BusinessRecord, patch: { code?: string; status?: string; payload?: Record<string, unknown> }) => {
    if (!profile) return;
    const path = `companies/${profile.companyId}/records/${rec.id}`;
    try {
      await updateDoc(doc(db, path), { ...patch, updatedAt: serverTimestamp() });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleDeleteRecord = async (rec: BusinessRecord) => {
    if (!profile) return;
    const path = `companies/${profile.companyId}/records/${rec.id}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  // Explicit user-triggered demo loader (never called automatically on mount!)
  const handleLoadDemo = async () => {
    const pid = await handleCreateProject({
      code: 'CH-DEMO',
      name: 'Villa R+1 Calavi (Données démo)',
      location: 'Abomey-Calavi, Bénin',
      contractAmount: 65000000,
      initialBudget: 52000000,
      status: 'en_cours',
      startDate: '2026-10-01',
      endDate: '2027-04-30',
      isDemo: true,
    });
    if (!pid) return;
    await handleCreateRecord({ kind: 'material', projectId: pid, code: 'MAT-001', status: 'actif', isDemo: true, payload: { name: 'Ciment CPJ 45 (50kg)', category: 'Liants', unit: 'sac', unitPrice: 4600, initialStock: 120, minStock: 50 } });
    await handleCreateRecord({ kind: 'employee', projectId: pid, code: 'MO-001', status: 'actif', isDemo: true, payload: { name: 'Kouassi Yao (Démo)', trade: 'Chef maçon', payType: 'Journalier', dailyRate: 6000 } });
    await handleCreateRecord({ kind: 'expense', projectId: pid, code: 'DEP-001', status: 'paye', isDemo: true, payload: { date: '2026-11-12', category: 'Ciment', description: 'Achat initial 100 sacs ciment', beneficiary: 'Dépôt Calavi', paymentMethod: 'Virement bancaire', receiptRef: 'FAC-DEMO-01', amount: 460000 } });
    await handleCreateRecord({ kind: 'revenue', projectId: pid, code: 'REC-001', status: 'encaisse', isDemo: true, payload: { date: '2026-10-05', description: 'Avance de démarrage 30%', client: 'Client Démo', paymentMethod: 'Virement bancaire', amount: 19500000 } });
    await handleCreateRecord({ kind: 'task', projectId: pid, code: 'TAC-001', status: 'termine', isDemo: true, payload: { title: 'Terrassement & Fouilles', owner: 'Équipe A', startDate: '2026-10-02', endDate: '2026-10-20', progress: 100 } });
    await handleCreateRecord({ kind: 'task', projectId: pid, code: 'TAC-002', status: 'en_cours', isDemo: true, payload: { title: 'Élévation murs RDC', owner: 'Kouassi Yao', startDate: '2026-10-21', endDate: '2026-12-20', progress: 65 } });
  };

  const handleTransferPublicToPro = async () => {
    if (!profile) return;
    await handleCreateRecord({
      kind: 'plan',
      projectId: projects[0]?.id || '',
      code: `PLN-${Date.now().toString().slice(-4)}`,
      status: 'brouillon',
      payload: {
        name: publicStudy.title,
        location: publicStudy.location,
        entitiesCount: publicStudy.plan.entities.length,
        metreCount: publicStudy.metreLines.length,
      },
    });
    setMode('pro');
  };

  return (
    <ErrorBoundary>
      {mode === 'public' ? (
        <PublicWorkspace
          study={publicStudy}
          onUpdateStudy={setPublicStudy}
          onResetStudy={() => setPublicStudy(createDefaultPublicStudy())}
          onEnterPro={() => setMode('pro')}
          isAuthenticated={Boolean(user && profile && company)}
          onTransferToPro={profile ? handleTransferPublicToPro : undefined}
        />
      ) : !authReady ? (
        <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9] text-sm text-slate-600">
          Chargement de l’espace professionnel...
        </div>
      ) : !user ? (
        <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9] p-4">
          <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-md w-full space-y-5 text-center shadow-sm">
            <div>
              <div className="text-2xl font-extrabold text-[#0F2137]">
                CHANTIER360 <span className="text-[#EA580C]">AI</span>
              </div>
              <p className="text-xs text-slate-500 mt-1">Espace professionnel · Gestion d’entreprise et chantiers</p>
            </div>
            {authError && <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded text-xs">{authError}</div>}
            <p className="text-xs text-slate-600 leading-relaxed">
              Connectez-vous avec votre compte Google pour créer votre espace entreprise (Directeur Général) ou rejoindre le chantier auquel vous êtes affecté (Chef chantier). Aucun abonnement payant.
            </p>
            <button
              onClick={handleGoogleSignIn}
              disabled={authBusy}
              className="w-full py-2.5 px-4 bg-[#0F2137] hover:bg-[#1E3A5F] text-white text-sm font-semibold rounded-md disabled:opacity-50"
            >
              {authBusy ? 'Connexion...' : 'Continuer avec Google'}
            </button>
            <button onClick={() => setMode('public')} className="text-xs text-[#EA580C] font-medium hover:underline">
              ← Retourner à l’espace public (devis & plan 2D sans compte)
            </button>
          </div>
        </div>
      ) : needsOnboarding || !profile ? (
        <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9] p-4">
          <form onSubmit={handleCreateCompanyOnboarding} className="bg-white border border-slate-200 rounded-lg p-8 max-w-md w-full space-y-4">
            <h2 className="text-xl font-bold text-[#0F2137]">Créer votre espace entreprise</h2>
            <p className="text-xs text-slate-600">
              Connecté en tant que <strong>{user.email}</strong>. Vous deviendrez le Directeur Général (DG) de votre espace isolé.
            </p>
            {authError && <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded text-xs">{authError}</div>}
            <label className="block text-xs">
              <span className="font-medium text-slate-700">Nom de votre entreprise BTP *</span>
              <input
                required
                value={newCompanyName}
                onChange={(e) => setNewCompanyName(e.target.value)}
                placeholder="ex : Bâtir Plus Bénin SARL"
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded"
              />
            </label>
            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-2.5 bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold rounded disabled:opacity-50"
            >
              {authBusy ? 'Création...' : 'Créer mon espace DG'}
            </button>
            <div className="flex items-center justify-between text-xs pt-2">
              <button type="button" onClick={() => setMode('public')} className="text-slate-600 hover:underline">Espace public</button>
              <button type="button" onClick={() => signOut(auth)} className="text-red-700 hover:underline">Déconnexion</button>
            </div>
          </form>
        </div>
      ) : !company ? (
        <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9] text-sm text-slate-600">
          Chargement des données de l’entreprise...
        </div>
      ) : (
        <ProWorkspace
          profile={profile}
          company={company}
          invites={invites}
          projects={projects}
          records={records}
          publicStudy={publicStudy}
          onUpdateCompany={handleUpdateCompany}
          onCreateProject={handleCreateProject}
          onUpdateProject={handleUpdateProject}
          onDeleteProject={handleDeleteProject}
          onInviteChef={handleInviteChef}
          onRevokeInvite={handleRevokeInvite}
          onCreateRecord={handleCreateRecord}
          onUpdateRecord={handleUpdateRecord}
          onDeleteRecord={handleDeleteRecord}
          onLoadDemo={handleLoadDemo}
          onSignOut={async () => {
            await signOut(auth);
            setMode('public');
          }}
          onBackToPublic={() => setMode('public')}
        />
      )}
    </ErrorBoundary>
  );
}
