import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard, Building2, HardHat, Users, Truck, UserCheck, Wallet,
  Package, CalendarRange, Compass, Layers, Calculator, FileSpreadsheet,
  ShoppingCart, PackageCheck, ArrowDownToLine, Banknote, Clock, ClipboardList,
  TrendingUp, FileCheck2, FileText, AlertTriangle, FolderOpen, ShieldCheck,
  Sparkles, Settings, Search, Menu, X, LogOut, ArrowLeft, Plus, Trash2
} from 'lucide-react';
import type {
  BusinessRecord, CadPlan, Company, Invite, MaterialRef, MetreLine, Project,
  PublicStudySession, RecordKind, UserProfile, WorkItemStudy
} from '../../types/domain';
import {
  DEFAULT_MATERIALS, DEFAULT_WORK_ITEMS, DOC_TYPES, EXPENSE_CATEGORIES,
  LOTS_REFERENCE, PAYMENT_METHODS, WEATHER_OPTIONS, createStarterPublicPlan
} from '../../data/beninCatalog';
import { computeFinancialSummary, formatFcfa, runCoherenceChecks } from '../../engines/calculations';
import { exportTextReportToPdf } from '../../engines/exports';
import { extractMetreFromPlan } from '../../engines/cadGeometry';
import { DashboardAndCharts } from './DashboardAndCharts';
import { GenericCrudModule } from './GenericCrudModule';
import { PlanningGantt } from './PlanningGantt';
import { CadEditor } from '../cad/CadEditor';
import { StudyWorkspace } from '../studies/StudyWorkspace';
import { CivilCalculator } from '../tools/CivilCalculator';
import { AiAssistantPanel } from '../ai/AiAssistantPanel';

interface ProWorkspaceProps {
  profile: UserProfile;
  company: Company;
  invites: Invite[];
  projects: Project[];
  records: BusinessRecord[];
  publicStudy?: PublicStudySession;
  onUpdateCompany: (patch: Partial<Company>) => Promise<void>;
  onCreateProject: (data: Omit<Project, 'id' | 'companyId' | 'createdBy'>) => Promise<string>;
  onUpdateProject: (id: string, patch: Partial<Project>) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
  onInviteChef: (email: string, displayName: string, projectIds: string[]) => Promise<void>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
  onCreateRecord: (input: { kind: RecordKind; projectId: string; code: string; status: string; payload: Record<string, unknown>; isDemo?: boolean }) => Promise<void>;
  onUpdateRecord: (rec: BusinessRecord, patch: { code?: string; status?: string; payload?: Record<string, unknown> }) => Promise<void>;
  onDeleteRecord: (rec: BusinessRecord) => Promise<void>;
  onLoadDemo: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onBackToPublic: () => void;
}

interface NavItem {
  id: string;
  label: string;
  group: string;
  icon: React.ReactNode;
  dgOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Tableau de bord', group: 'Pilotage', icon: <LayoutDashboard className="w-4 h-4" /> },
  { id: 'company', label: 'Entreprise', group: 'Pilotage', icon: <Building2 className="w-4 h-4" />, dgOnly: true },
  { id: 'projects', label: 'Chantiers', group: 'Pilotage', icon: <HardHat className="w-4 h-4" /> },
  { id: 'clients', label: 'Clients', group: 'Pilotage', icon: <Users className="w-4 h-4" />, dgOnly: true },
  { id: 'suppliers', label: 'Fournisseurs', group: 'Pilotage', icon: <Truck className="w-4 h-4" />, dgOnly: true },
  { id: 'personnel', label: 'Personnel', group: 'Pilotage', icon: <UserCheck className="w-4 h-4" /> },

  { id: 'plan', label: 'Chantier360 Plan', group: 'Études & Devis', icon: <Compass className="w-4 h-4" /> },
  { id: 'metres', label: 'Métrés', group: 'Études & Devis', icon: <Layers className="w-4 h-4" /> },
  { id: 'compositions', label: 'Compositions', group: 'Études & Devis', icon: <Layers className="w-4 h-4" />, dgOnly: true },
  { id: 'debourse', label: 'Déboursé sec', group: 'Études & Devis', icon: <Calculator className="w-4 h-4" />, dgOnly: true },
  { id: 'dqe', label: 'DQE / Devis', group: 'Études & Devis', icon: <FileSpreadsheet className="w-4 h-4" />, dgOnly: true },
  { id: 'calc_gc', label: 'Calculs Génie Civil', group: 'Études & Devis', icon: <Calculator className="w-4 h-4" /> },

  { id: 'finances', label: 'Finances & Dépenses', group: 'Achats & Stocks', icon: <Wallet className="w-4 h-4" /> },
  { id: 'revenues', label: 'Recettes', group: 'Achats & Stocks', icon: <Banknote className="w-4 h-4" />, dgOnly: true },
  { id: 'cash', label: 'Caisse', group: 'Achats & Stocks', icon: <Banknote className="w-4 h-4" /> },
  { id: 'materials', label: 'Matériaux & stocks', group: 'Achats & Stocks', icon: <Package className="w-4 h-4" /> },
  { id: 'purchase_orders', label: 'Bons de commande', group: 'Achats & Stocks', icon: <ShoppingCart className="w-4 h-4" />, dgOnly: true },
  { id: 'deliveries', label: 'Approvisionnements', group: 'Achats & Stocks', icon: <PackageCheck className="w-4 h-4" /> },
  { id: 'stock_out', label: 'Sorties de stock', group: 'Achats & Stocks', icon: <ArrowDownToLine className="w-4 h-4" /> },

  { id: 'planning', label: 'Planning & Gantt', group: 'Exécution', icon: <CalendarRange className="w-4 h-4" /> },
  { id: 'timesheets', label: 'Pointages', group: 'Exécution', icon: <Clock className="w-4 h-4" /> },
  { id: 'daily_logs', label: 'Suivi journalier', group: 'Exécution', icon: <ClipboardList className="w-4 h-4" /> },
  { id: 'progress', label: 'Avancement travaux', group: 'Exécution', icon: <TrendingUp className="w-4 h-4" /> },
  { id: 'situations', label: 'Situations', group: 'Exécution', icon: <FileCheck2 className="w-4 h-4" />, dgOnly: true },

  { id: 'reports_daily', label: 'Rapports journaliers', group: 'Rapports & Contrôles', icon: <FileText className="w-4 h-4" /> },
  { id: 'reports_weekly', label: 'Rapports hebdo.', group: 'Rapports & Contrôles', icon: <FileText className="w-4 h-4" /> },
  { id: 'reports_monthly', label: 'Rapports mensuels', group: 'Rapports & Contrôles', icon: <FileText className="w-4 h-4" />, dgOnly: true },
  { id: 'incidents', label: 'Incidents & Actions', group: 'Rapports & Contrôles', icon: <AlertTriangle className="w-4 h-4" /> },
  { id: 'documents', label: 'Documents & Photos', group: 'Rapports & Contrôles', icon: <FolderOpen className="w-4 h-4" /> },
  { id: 'controls', label: 'Contrôles cohérence', group: 'Rapports & Contrôles', icon: <ShieldCheck className="w-4 h-4" /> },
  { id: 'ai', label: 'Assistant IA', group: 'Rapports & Contrôles', icon: <Sparkles className="w-4 h-4" /> },
  { id: 'settings', label: 'Paramètres & Audit', group: 'Rapports & Contrôles', icon: <Settings className="w-4 h-4" />, dgOnly: true },
];

export const ProWorkspace: React.FC<ProWorkspaceProps> = ({
  profile,
  company,
  invites,
  projects,
  records,
  onUpdateCompany,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  onInviteChef,
  onRevokeInvite,
  onCreateRecord,
  onUpdateRecord,
  onDeleteRecord,
  onLoadDemo,
  onSignOut,
  onBackToPublic,
}) => {
  const isDg = profile.role === 'dg';
  const [moduleId, setModuleId] = useState<string>('dashboard');
  const [activeProjectId, setActiveProjectId] = useState<string>(isDg ? 'all' : projects[0]?.id || 'all');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [demoLoading, setDemoLoading] = useState(false);

  // Project creation state
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjLocation, setNewProjLocation] = useState('');
  const [newProjContract, setNewProjContract] = useState(0);
  const [newProjBudget, setNewProjBudget] = useState(0);
  const [newProjChefEmail, setNewProjChefEmail] = useState('');

  // Company edit & Invite chef state
  const [compDraft, setCompDraft] = useState(company);
  const [invEmail, setInvEmail] = useState('');
  const [invName, setInvName] = useState('');
  const [invProjIds, setInvProjIds] = useState<string[]>([]);
  const [compMsg, setCompMsg] = useState('');

  // Report AI state
  const [repLoading, setRepLoading] = useState(false);
  const [repText, setRepText] = useState('');

  // Integrated CAD plan state (synced with active project or in-memory editable before save)
  const [cadPlan, setCadPlan] = useState<CadPlan>(() => createStarterPublicPlan());
  const [studyMetres, setStudyMetres] = useState<MetreLine[]>([]);
  const [studyItems, setStudyItems] = useState<WorkItemStudy[]>(DEFAULT_WORK_ITEMS);
  const [studyMats, setStudyMats] = useState<MaterialRef[]>(DEFAULT_MATERIALS);

  const visibleNav = useMemo(() => NAV_ITEMS.filter((n) => isDg || !n.dgOnly), [isDg]);

  const scopedProjects = useMemo(
    () => (isDg ? projects : projects.filter((p) => profile.assignedProjectIds.includes(p.id) || p.assignedChefEmail === profile.email)),
    [projects, isDg, profile]
  );

  const scopedRecords = useMemo(() => {
    const byProject = activeProjectId === 'all' ? records : records.filter((r) => !r.projectId || r.projectId === activeProjectId);
    if (!globalSearch.trim()) return byProject;
    const q = globalSearch.toLowerCase();
    return byProject.filter((r) => `${r.code} ${r.kind} ${r.status} ${JSON.stringify(r.payload)}`.toLowerCase().includes(q));
  }, [records, activeProjectId, globalSearch]);

  const fin = useMemo(
    () => computeFinancialSummary(scopedRecords, activeProjectId === 'all' ? scopedProjects : scopedProjects.filter((p) => p.id === activeProjectId)),
    [scopedRecords, scopedProjects, activeProjectId]
  );

  const coherenceIssues = useMemo(() => runCoherenceChecks(scopedRecords, scopedProjects), [scopedRecords, scopedProjects]);

  const ofKind = (k: RecordKind) => scopedRecords.filter((r) => r.kind === k);

  const activeProjObj = scopedProjects.find((p) => p.id === activeProjectId);

  const handleLoadDemoClick = async () => {
    setDemoLoading(true);
    try {
      await onLoadDemo();
    } finally {
      setDemoLoading(false);
    }
  };

  const handleCreateProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) return;
    await onCreateProject({
      code: `CH-${String(projects.length + 1).padStart(3, '0')}`,
      name: newProjName.trim(),
      location: newProjLocation.trim(),
      contractAmount: Number(newProjContract || 0),
      initialBudget: Number(newProjBudget || 0),
      assignedChefEmail: newProjChefEmail.trim(),
      status: 'en_cours',
      startDate: new Date().toISOString().slice(0, 10),
    });
    setNewProjName('');
    setNewProjLocation('');
    setNewProjContract(0);
    setNewProjBudget(0);
    setNewProjChefEmail('');
    setShowProjectForm(false);
  };

  const handleGenerateAiReport = async (periodType: 'journalier' | 'hebdomadaire' | 'mensuel') => {
    setRepLoading(true);
    setRepText('');
    try {
      const resp = await fetch('/api/ai/generate-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          periodType,
          projectName: activeProjObj?.name || company.name,
          dateRange: new Date().toLocaleDateString('fr-FR'),
          data: {
            finances: fin,
            dailyLogs: ofKind('daily_log').slice(0, 10),
            timesheets: ofKind('timesheet').slice(0, 15),
            expenses: ofKind('expense').slice(0, 15),
            incidents: ofKind('incident').slice(0, 10),
            tasks: ofKind('task').slice(0, 15),
          },
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Erreur');
      setRepText(json.report);
    } catch (err) {
      setRepText(`Erreur : ${err instanceof Error ? err.message : 'inconnue'}`);
    } finally {
      setRepLoading(false);
    }
  };

  const saveReportRecord = async (periodType: 'journalier' | 'hebdomadaire' | 'mensuel') => {
    if (!repText.trim()) return;
    await onCreateRecord({
      kind: 'report',
      projectId: activeProjectId === 'all' ? scopedProjects[0]?.id || '' : activeProjectId,
      code: `RAP-${periodType.slice(0, 1).toUpperCase()}-${String(ofKind('report').length + 1).padStart(3, '0')}`,
      status: 'brouillon',
      payload: {
        title: `Rapport ${periodType} — ${new Date().toLocaleDateString('fr-FR')}`,
        periodType,
        date: new Date().toISOString().slice(0, 10),
        content: repText,
      },
    });
    setRepText('');
  };

  const renderMainContent = () => {
    switch (moduleId) {
      case 'dashboard':
        return (
          <DashboardAndCharts
            projects={activeProjectId === 'all' ? scopedProjects : scopedProjects.filter((p) => p.id === activeProjectId)}
            records={scopedRecords}
            isDg={isDg}
            onNavigate={setModuleId}
            onLoadDemo={handleLoadDemoClick}
            demoLoading={demoLoading}
          />
        );

      case 'company':
        return (
          <div className="space-y-5">
            <h2 className="text-xl font-bold text-[#0F2137]">Entreprise & Chefs chantier</h2>
            {compMsg && <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded text-xs">{compMsg}</div>}
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="text-sm font-semibold text-[#0F2137]">Identité légale & fiscale</div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <label className="block">
                  <span className="text-slate-600">Raison sociale</span>
                  <input value={compDraft.name} onChange={(e) => setCompDraft({ ...compDraft, name: e.target.value })} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded" />
                </label>
                <label className="block">
                  <span className="text-slate-600">RCCM</span>
                  <input value={compDraft.rccm || ''} onChange={(e) => setCompDraft({ ...compDraft, rccm: e.target.value })} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded font-mono" />
                </label>
                <label className="block">
                  <span className="text-slate-600">IFU</span>
                  <input value={compDraft.ifu || ''} onChange={(e) => setCompDraft({ ...compDraft, ifu: e.target.value })} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded font-mono" />
                </label>
                <label className="block">
                  <span className="text-slate-600">Devise</span>
                  <input value={compDraft.currency} onChange={(e) => setCompDraft({ ...compDraft, currency: e.target.value })} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded font-mono" />
                </label>
                <label className="block">
                  <span className="text-slate-600">TVA par défaut (%)</span>
                  <input type="number" value={compDraft.defaultTvaRate} onChange={(e) => setCompDraft({ ...compDraft, defaultTvaRate: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded font-mono" />
                </label>
                <label className="block">
                  <span className="text-slate-600">Retenue de garantie (%)</span>
                  <input type="number" value={compDraft.defaultRetentionRate} onChange={(e) => setCompDraft({ ...compDraft, defaultRetentionRate: Number(e.target.value) })} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded font-mono" />
                </label>
              </div>
              <button
                onClick={async () => {
                  await onUpdateCompany({
                    name: compDraft.name,
                    rccm: compDraft.rccm,
                    ifu: compDraft.ifu,
                    currency: compDraft.currency,
                    defaultTvaRate: compDraft.defaultTvaRate,
                    defaultRetentionRate: compDraft.defaultRetentionRate,
                  });
                  setCompMsg('Paramètres entreprise enregistrés.');
                }}
                className="px-4 py-2 text-xs font-semibold bg-[#0F2137] text-white rounded hover:bg-[#1E3A5F]"
              >
                Enregistrer l’entreprise
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="text-sm font-semibold text-[#0F2137]">Inviter / Affecter un Chef chantier (connexion Google)</div>
              <p className="text-xs text-slate-600">Chaque chef chantier invité ne verra que les chantiers qui lui sont explicitement attribués. Les ouvriers s’enregistrent dans Personnel sans compte.</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <input value={invName} onChange={(e) => setInvName(e.target.value)} placeholder="Nom complet" className="px-3 py-2 border border-slate-300 rounded" />
                <input value={invEmail} onChange={(e) => setInvEmail(e.target.value)} placeholder="Adresse e-mail Google" type="email" className="px-3 py-2 border border-slate-300 rounded" />
                <button
                  onClick={async () => {
                    if (!invEmail.trim() || invProjIds.length === 0) return;
                    await onInviteChef(invEmail.trim(), invName.trim() || invEmail.trim(), invProjIds);
                    setInvEmail('');
                    setInvName('');
                    setInvProjIds([]);
                    setCompMsg('Invitation créée et affectée.');
                  }}
                  className="px-4 py-2 bg-[#EA580C] text-white font-semibold rounded hover:bg-[#C2410C]"
                >
                  Créer l’invitation
                </button>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                {scopedProjects.map((p) => {
                  const checked = invProjIds.includes(p.id);
                  return (
                    <label key={p.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-slate-200 rounded cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setInvProjIds(e.target.checked ? [...invProjIds, p.id] : invProjIds.filter((id) => id !== p.id))
                        }
                        className="accent-[#EA580C]"
                      />
                      <span>{p.code} — {p.name}</span>
                    </label>
                  );
                })}
              </div>
              {invites.length > 0 && (
                <div className="divide-y divide-slate-100 border-t border-slate-200 pt-2">
                  {invites.map((inv) => (
                    <div key={inv.id} className="py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-semibold text-[#0F2137]">{inv.email}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="text-slate-600">{inv.assignedProjectIds.length} chantier(s)</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className={inv.status === 'accepted' ? 'text-emerald-700' : inv.status === 'revoked' ? 'text-red-700' : 'text-amber-700'}>{inv.status}</span>
                      </div>
                      <button onClick={() => onRevokeInvite(inv.id)} className="text-red-700 hover:underline">Révoquer</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );

      case 'projects':
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-[#0F2137]">Chantiers</h2>
                <p className="text-xs text-slate-600">Chaque chantier regroupe ses ouvrages, finances, stocks, journal et rapports.</p>
              </div>
              {isDg && (
                <button
                  onClick={() => setShowProjectForm(!showProjectForm)}
                  className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#EA580C] hover:bg-[#C2410C] text-white rounded-md"
                >
                  <Plus className="w-3.5 h-3.5" /> Nouveau chantier
                </button>
              )}
            </div>

            {showProjectForm && (
              <form onSubmit={handleCreateProjectSubmit} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <input required value={newProjName} onChange={(e) => setNewProjName(e.target.value)} placeholder="Nom du chantier *" className="px-3 py-2 border border-slate-300 rounded" />
                <input value={newProjLocation} onChange={(e) => setNewProjLocation(e.target.value)} placeholder="Localisation (ex: Cotonou, Calavi)" className="px-3 py-2 border border-slate-300 rounded" />
                <input value={newProjChefEmail} onChange={(e) => setNewProjChefEmail(e.target.value)} placeholder="E-mail chef chantier (optionnel)" className="px-3 py-2 border border-slate-300 rounded" />
                <input type="number" value={newProjContract} onChange={(e) => setNewProjContract(Number(e.target.value))} placeholder="Montant marché (FCFA)" className="px-3 py-2 border border-slate-300 rounded font-mono" />
                <input type="number" value={newProjBudget} onChange={(e) => setNewProjBudget(Number(e.target.value))} placeholder="Budget initial (FCFA)" className="px-3 py-2 border border-slate-300 rounded font-mono" />
                <div className="flex gap-2">
                  <button type="submit" className="flex-1 bg-[#0F2137] text-white font-semibold rounded">Créer</button>
                  <button type="button" onClick={() => setShowProjectForm(false)} className="px-3 border border-slate-300 rounded">Annuler</button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {scopedProjects.length === 0 ? (
                <div className="col-span-full bg-white border border-slate-200 rounded-lg p-10 text-center text-xs text-slate-500">
                  Aucun chantier enregistré. Créez votre premier chantier ou chargez un exemple identifié depuis le tableau de bord.
                </div>
              ) : (
                scopedProjects.map((p) => (
                  <div key={p.id} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {p.code} {p.isDemo ? '· Démo' : ''}
                        </div>
                        <div className="font-bold text-[#0F2137]">{p.name}</div>
                        <div className="text-xs text-slate-500">{p.location || 'Localisation non renseignée'}</div>
                      </div>
                      <span className={`text-xs font-medium capitalize ${p.status === 'en_retard' ? 'text-red-700' : p.status === 'termine' ? 'text-emerald-700' : 'text-[#EA580C]'}`}>
                        {p.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="text-xs grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                      <div>
                        <span className="text-slate-500 block">Marché</span>
                        <span className="font-mono font-semibold text-[#0F2137] tabular-nums">{formatFcfa(p.contractAmount)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Budget initial</span>
                        <span className="font-mono font-semibold text-[#0F2137] tabular-nums">{formatFcfa(p.initialBudget)}</span>
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Chef chantier : {p.assignedChefEmail || 'Non affecté'}
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                      <button
                        onClick={() => {
                          setActiveProjectId(p.id);
                          setModuleId('dashboard');
                        }}
                        className="font-semibold text-[#EA580C] hover:underline"
                      >
                        Ouvrir ce chantier →
                      </button>
                      {isDg && (
                        <div className="flex items-center gap-2">
                          <select
                            value={p.status}
                            onChange={(e) => onUpdateProject(p.id, { status: e.target.value as Project['status'] })}
                            className="text-[11px] border border-slate-200 rounded px-1 py-0.5"
                          >
                            <option value="en_attente">En attente</option>
                            <option value="en_cours">En cours</option>
                            <option value="en_retard">En retard</option>
                            <option value="termine">Terminé</option>
                          </select>
                          <button onClick={() => onDeleteProject(p.id)} className="text-slate-400 hover:text-red-600">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        );

      case 'clients':
        return (
          <GenericCrudModule
            title="Clients"
            subtitle="Maîtres d’ouvrage, contrats, montants des marchés et soldes à percevoir."
            kind="client" codePrefix="CLI" records={ofKind('client')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg}
            fields={[
              { key: 'name', label: 'Nom / Raison sociale', type: 'text', required: true },
              { key: 'phone', label: 'Téléphone', type: 'text' },
              { key: 'email', label: 'E-mail', type: 'text' },
              { key: 'address', label: 'Adresse', type: 'text' },
              { key: 'contractTotal', label: 'Montant marchés (FCFA)', type: 'number' },
            ]}
            columns={[
              { key: 'name', label: 'Client' },
              { key: 'phone', label: 'Téléphone' },
              { key: 'address', label: 'Adresse' },
              { key: 'contractTotal', label: 'Marchés', align: 'right', format: 'fcfa' },
            ]}
            statusOptions={['actif', 'archive']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'suppliers':
        return (
          <GenericCrudModule
            title="Fournisseurs & Sous-traitants"
            subtitle="Répertoire des fournisseurs de matériaux, engins et sous-traitants."
            kind="supplier" codePrefix="FOU" records={ofKind('supplier')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg}
            fields={[
              { key: 'name', label: 'Identité / Raison sociale', type: 'text', required: true },
              { key: 'specialty', label: 'Spécialité / Produits', type: 'text', required: true },
              { key: 'phone', label: 'Contact téléphonique', type: 'text' },
              { key: 'address', label: 'Adresse / Ville', type: 'text' },
              { key: 'conditions', label: 'Conditions de paiement', type: 'text' },
            ]}
            columns={[
              { key: 'name', label: 'Fournisseur' },
              { key: 'specialty', label: 'Spécialité' },
              { key: 'phone', label: 'Téléphone' },
              { key: 'conditions', label: 'Conditions' },
            ]}
            statusOptions={['actif', 'suspendu']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'personnel':
        return (
          <GenericCrudModule
            title="Personnel & Ouvriers"
            subtitle="Gestion des ouvriers, artisans et équipes (sans compte de connexion requis)."
            kind="employee" codePrefix="MO" records={ofKind('employee')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg}
            fields={[
              { key: 'name', label: 'Nom et prénoms', type: 'text', required: true },
              { key: 'trade', label: 'Métier / Qualification', type: 'text', required: true },
              { key: 'phone', label: 'Téléphone', type: 'text' },
              { key: 'payType', label: 'Mode rémunération', type: 'select', options: ['Journalier', 'Mensuel', 'À la tâche'] },
              { key: 'dailyRate', label: 'Tarif (FCFA)', type: 'number', required: true },
            ]}
            columns={[
              { key: 'name', label: 'Nom' },
              { key: 'trade', label: 'Métier' },
              { key: 'payType', label: 'Mode' },
              { key: 'dailyRate', label: 'Tarif', align: 'right', format: 'fcfa' },
            ]}
            statusOptions={['actif', 'conge', 'inactif']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'plan':
        return (
          <CadEditor
            plan={cadPlan}
            onChange={setCadPlan}
            title={activeProjObj?.name || company.name}
            onExtractMetre={(p) => {
              setStudyMetres(extractMetreFromPlan(p));
              setModuleId('metres');
            }}
          />
        );

      case 'metres':
      case 'compositions':
      case 'debourse':
      case 'dqe':
        return (
          <StudyWorkspace
            title={activeProjObj?.name || `Étude ${company.name}`}
            clientLabel={company.name}
            location={activeProjObj?.location || company.country}
            tvaRate={company.defaultTvaRate}
            plan={cadPlan}
            materials={studyMats}
            metreLines={studyMetres}
            workItems={studyItems}
            onChangeMetre={setStudyMetres}
            onChangeWorkItems={setStudyItems}
            onChangeMaterials={setStudyMats}
            initialTab={moduleId === 'metres' ? 'metre' : moduleId === 'compositions' ? 'compositions' : moduleId === 'debourse' ? 'debourse' : 'dqe'}
          />
        );

      case 'calc_gc':
        return <CivilCalculator />;

      case 'finances':
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="bg-white border border-slate-200 rounded-lg p-3.5"><span className="text-slate-500">Engagé (anti-double compt.)</span><div className="font-mono font-bold text-lg text-[#0F2137] tabular-nums">{formatFcfa(fin.engaged)}</div></div>
              <div className="bg-white border border-slate-200 rounded-lg p-3.5"><span className="text-slate-500">Payé</span><div className="font-mono font-bold text-lg text-[#0F2137] tabular-nums">{formatFcfa(fin.paid)}</div></div>
              <div className="bg-white border border-slate-200 rounded-lg p-3.5"><span className="text-slate-500">Constaté</span><div className="font-mono font-bold text-lg text-[#0F2137] tabular-nums">{formatFcfa(fin.constate)}</div></div>
              <div className="bg-white border border-slate-200 rounded-lg p-3.5"><span className="text-slate-500">Reste à engager</span><div className="font-mono font-bold text-lg text-[#EA580C] tabular-nums">{formatFcfa(fin.budgetRemaining)}</div></div>
            </div>
            <GenericCrudModule
              title="Dépenses & Finances"
              subtitle="Rattachez un bon de commande existant pour éviter tout double comptage dans l’engagé."
              kind="expense" codePrefix="DEP" records={ofKind('expense')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
              fields={[
                { key: 'date', label: 'Date', type: 'date', required: true },
                { key: 'category', label: 'Catégorie', type: 'select', options: EXPENSE_CATEGORIES, required: true },
                { key: 'description', label: 'Description', type: 'text', required: true },
                { key: 'beneficiary', label: 'Bénéficiaire', type: 'text' },
                { key: 'paymentMethod', label: 'Mode de paiement', type: 'select', options: PAYMENT_METHODS },
                { key: 'purchaseOrderRef', label: 'BC rattaché (anti-double comptage)', type: 'reference', refKind: 'purchase_order' },
                { key: 'receiptRef', label: 'Réf. facture / reçu', type: 'text' },
                { key: 'amount', label: 'Montant (FCFA)', type: 'number', required: true },
              ]}
              columns={[
                { key: 'date', label: 'Date' },
                { key: 'category', label: 'Catégorie' },
                { key: 'description', label: 'Libellé' },
                { key: 'beneficiary', label: 'Bénéficiaire' },
                { key: 'amount', label: 'Montant', align: 'right', format: 'fcfa' },
              ]}
              statusOptions={['en_attente', 'valide', 'paye', 'refuse']}
              onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
            />
          </div>
        );

      case 'revenues':
        return (
          <GenericCrudModule
            title="Recettes & Encaissements"
            subtitle="Avances de démarrage, décomptes, acomptes et règlements clients."
            kind="revenue" codePrefix="REC" records={ofKind('revenue')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
            fields={[
              { key: 'date', label: 'Date', type: 'date', required: true },
              { key: 'description', label: 'Libellé / Objet', type: 'text', required: true },
              { key: 'client', label: 'Client', type: 'reference', refKind: 'client' },
              { key: 'paymentMethod', label: 'Mode', type: 'select', options: PAYMENT_METHODS },
              { key: 'amount', label: 'Montant (FCFA)', type: 'number', required: true },
            ]}
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'description', label: 'Objet' },
              { key: 'client', label: 'Client' },
              { key: 'amount', label: 'Montant', align: 'right', format: 'fcfa' },
            ]}
            statusOptions={['encaisse', 'en_attente', 'annule']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'cash':
        return (
          <GenericCrudModule
            title="Journal de Caisse"
            subtitle="Suivi des entrées et sorties de caisse terrain rapproché des dépenses."
            kind="cash_entry" codePrefix="CAI" records={ofKind('cash_entry')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg}
            fields={[
              { key: 'date', label: 'Date', type: 'date', required: true },
              { key: 'type', label: 'Type mouvement', type: 'select', options: ['entree', 'sortie'], required: true },
              { key: 'description', label: 'Libellé', type: 'text', required: true },
              { key: 'ref', label: 'Réf. dépense / pièce', type: 'text' },
              { key: 'amount', label: 'Montant (FCFA)', type: 'number', required: true },
            ]}
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'type', label: 'Sens' },
              { key: 'description', label: 'Libellé' },
              { key: 'amount', label: 'Montant', align: 'right', format: 'fcfa' },
            ]}
            statusOptions={['valide', 'en_attente']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'materials':
        return (
          <GenericCrudModule
            title="Matériaux & Stocks"
            subtitle="Référentiel MAT-xxx avec seuils d’alerte, prix de référence et stock initial."
            kind="material" codePrefix="MAT" records={ofKind('material')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg}
            fields={[
              { key: 'name', label: 'Désignation', type: 'text', required: true },
              { key: 'category', label: 'Catégorie', type: 'text' },
              { key: 'unit', label: 'Unité', type: 'select', options: ['sac', 'm3', 'm2', 'ml', 'u', 'kg', 't'] },
              { key: 'unitPrice', label: 'Prix réf. (FCFA)', type: 'number', required: true },
              { key: 'initialStock', label: 'Stock initial', type: 'number' },
              { key: 'minStock', label: 'Seuil d’alerte', type: 'number' },
            ]}
            columns={[
              { key: 'name', label: 'Matériau' },
              { key: 'category', label: 'Catégorie' },
              { key: 'unit', label: 'Unité', align: 'center' },
              { key: 'unitPrice', label: 'PU réf.', align: 'right', format: 'fcfa' },
              { key: 'minStock', label: 'Seuil', align: 'right', format: 'number' },
            ]}
            statusOptions={['actif', 'rupture']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'purchase_orders':
        return (
          <GenericCrudModule
            title="Bons de Commande (BC)"
            subtitle="Commandes validées auprès des fournisseurs (génèrent un engagement financier)."
            kind="purchase_order" codePrefix="BC" records={ofKind('purchase_order')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
            fields={[
              { key: 'date', label: 'Date', type: 'date', required: true },
              { key: 'supplier', label: 'Fournisseur', type: 'reference', refKind: 'supplier', required: true },
              { key: 'materialCode', label: 'Matériau', type: 'reference', refKind: 'material' },
              { key: 'qty', label: 'Quantité commandée', type: 'number', required: true },
              { key: 'totalAmount', label: 'Montant total (FCFA)', type: 'number', required: true },
              { key: 'notes', label: 'Conditions / délai livraison', type: 'text' },
            ]}
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'supplier', label: 'Fournisseur' },
              { key: 'materialCode', label: 'Matériau' },
              { key: 'qty', label: 'Qté', align: 'right', format: 'number' },
              { key: 'totalAmount', label: 'Montant', align: 'right', format: 'fcfa' },
            ]}
            statusOptions={['en_attente', 'valide', 'livree', 'refuse']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'deliveries':
        return (
          <GenericCrudModule
            title="Approvisionnements & Livraisons"
            subtitle="Réceptions partielles ou complètes liées aux bons de commande."
            kind="delivery" codePrefix="LIV" records={ofKind('delivery')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
            fields={[
              { key: 'date', label: 'Date réception', type: 'date', required: true },
              { key: 'purchaseOrderRef', label: 'Bon de commande lié', type: 'reference', refKind: 'purchase_order' },
              { key: 'materialCode', label: 'Matériau', type: 'reference', refKind: 'material', required: true },
              { key: 'qtyReceived', label: 'Quantité reçue', type: 'number', required: true },
              { key: 'blNumber', label: 'N° Bon de livraison', type: 'text' },
              { key: 'receiver', label: 'Réceptionnaire', type: 'text' },
            ]}
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'blNumber', label: 'N° BL' },
              { key: 'materialCode', label: 'Matériau' },
              { key: 'qtyReceived', label: 'Qté reçue', align: 'right', format: 'number' },
              { key: 'receiver', label: 'Réceptionnaire' },
            ]}
            statusOptions={['en_attente', 'valide']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'stock_out':
        return (
          <GenericCrudModule
            title="Mouvements & Sorties de stock"
            subtitle="Entrées, sorties consommées et ajustements d’inventaire valorisés."
            kind="stock_movement" codePrefix="STK" records={ofKind('stock_movement')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
            fields={[
              { key: 'date', label: 'Date', type: 'date', required: true },
              { key: 'type', label: 'Type', type: 'select', options: ['sortie', 'entree', 'ajustement'], required: true },
              { key: 'materialCode', label: 'Matériau', type: 'reference', refKind: 'material', required: true },
              { key: 'lot', label: 'Lot / Ouvrage', type: 'select', options: LOTS_REFERENCE },
              { key: 'qty', label: 'Quantité', type: 'number', required: true },
              { key: 'unitPrice', label: 'PU valorisé (FCFA)', type: 'number' },
            ]}
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'type', label: 'Type' },
              { key: 'materialCode', label: 'Matériau' },
              { key: 'qty', label: 'Qté', align: 'right', format: 'number' },
              { key: 'totalValue', label: 'Valeur', align: 'right', format: 'fcfa' },
            ]}
            statusOptions={['valide', 'en_attente']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'planning':
        return (
          <div className="space-y-4">
            <PlanningGantt tasks={ofKind('task')} />
            <GenericCrudModule
              title="Tâches & Planning"
              subtitle="Organisation des travaux, responsables, échéances et pourcentages d’avancement."
              kind="task" codePrefix="TAC" records={ofKind('task')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
              fields={[
                { key: 'title', label: 'Intitulé de la tâche', type: 'text', required: true },
                { key: 'lot', label: 'Lot', type: 'select', options: LOTS_REFERENCE },
                { key: 'owner', label: 'Responsable', type: 'text' },
                { key: 'startDate', label: 'Début prévu', type: 'date', required: true },
                { key: 'endDate', label: 'Fin prévue', type: 'date', required: true },
                { key: 'progress', label: 'Avancement (%)', type: 'number' },
              ]}
              columns={[
                { key: 'title', label: 'Tâche' },
                { key: 'owner', label: 'Responsable' },
                { key: 'startDate', label: 'Début' },
                { key: 'endDate', label: 'Fin' },
                { key: 'progress', label: 'Avanc. %', align: 'right', format: 'number' },
              ]}
              statusOptions={['en_attente', 'en_cours', 'en_retard', 'termine']}
              onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
            />
          </div>
        );

      case 'timesheets':
        return (
          <GenericCrudModule
            title="Pointages ouvriers"
            subtitle="Présences, absences, retards et coût de main-d’œuvre constaté."
            kind="timesheet" codePrefix="PTG" records={ofKind('timesheet')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
            fields={[
              { key: 'date', label: 'Date', type: 'date', required: true },
              { key: 'employeeCode', label: 'Ouvrier', type: 'reference', refKind: 'employee', required: true },
              { key: 'presence', label: 'Statut présence', type: 'select', options: ['Présent', 'Retard', 'Absent justifié', 'Absent non justifié'] },
              { key: 'days', label: 'Journée(s)', type: 'number', required: true },
              { key: 'dailyRate', label: 'Tarif journalier (FCFA)', type: 'number', required: true },
            ]}
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'employeeCode', label: 'Ouvrier' },
              { key: 'presence', label: 'Présence' },
              { key: 'days', label: 'Jours', align: 'right', format: 'number' },
              { key: 'cost', label: 'Coût MO', align: 'right', format: 'fcfa' },
            ]}
            statusOptions={['valide', 'en_attente']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'daily_logs':
      case 'progress':
        return (
          <GenericCrudModule
            title={moduleId === 'progress' ? 'Avancement des travaux' : 'Suivi journalier (23_SUIVI_JOURNALIER)'}
            subtitle="Saisie terrain quotidienne : météo, effectifs, quantités exécutées, difficultés et prévisions."
            kind="daily_log" codePrefix="JRN" records={ofKind('daily_log')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
            fields={[
              { key: 'date', label: 'Date', type: 'date', required: true },
              { key: 'weather', label: 'Météo', type: 'select', options: WEATHER_OPTIONS },
              { key: 'headcount', label: 'Effectif présent', type: 'number' },
              { key: 'activity', label: 'Travaux exécutés', type: 'text', required: true },
              { key: 'qtyDone', label: 'Quantité réalisée', type: 'number' },
              { key: 'difficulties', label: 'Difficultés / Observations', type: 'textarea' },
            ]}
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'weather', label: 'Météo' },
              { key: 'headcount', label: 'Effectif', align: 'right', format: 'number' },
              { key: 'activity', label: 'Travaux' },
              { key: 'qtyDone', label: 'Qté', align: 'right', format: 'number' },
            ]}
            statusOptions={['brouillon', 'en_attente', 'valide']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'situations':
        return (
          <GenericCrudModule
            title="Situations & Attachements"
            subtitle="Calcul automatique : quantité période, montant, retenue de garantie et net à payer."
            kind="situation" codePrefix="SIT" records={ofKind('situation')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
            fields={[
              { key: 'period', label: 'Période / N° situation', type: 'text', required: true },
              { key: 'designation', label: 'Ouvrage / Lot', type: 'text', required: true },
              { key: 'prevQty', label: 'Qté cumulée précédente', type: 'number' },
              { key: 'cumQty', label: 'Qté cumulée actuelle', type: 'number', required: true },
              { key: 'unitPrice', label: 'Prix unitaire HT (FCFA)', type: 'number', required: true },
              { key: 'retentionPct', label: 'Retenue garantie (%)', type: 'number' },
            ]}
            columns={[
              { key: 'period', label: 'Période' },
              { key: 'designation', label: 'Désignation' },
              { key: 'periodQty', label: 'Qté période', align: 'right', format: 'number' },
              { key: 'periodAmount', label: 'Montant HT', align: 'right', format: 'fcfa' },
              { key: 'netPayable', label: 'Net à payer', align: 'right', format: 'fcfa' },
            ]}
            statusOptions={['brouillon', 'validee']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'reports_daily':
      case 'reports_weekly':
      case 'reports_monthly': {
        const periodType = moduleId === 'reports_daily' ? 'journalier' : moduleId === 'reports_weekly' ? 'hebdomadaire' : 'mensuel';
        return (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#0F2137] capitalize">Rapport {periodType} assisté par IA</h2>
                  <p className="text-xs text-slate-500">Généré à partir des données enregistrées — à relire et valider avant diffusion.</p>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => handleGenerateAiReport(periodType)} disabled={repLoading} className="px-3.5 py-2 text-xs font-semibold bg-[#EA580C] text-white rounded disabled:opacity-50">
                    {repLoading ? 'Rédaction...' : `Générer le rapport ${periodType}`}
                  </button>
                  {repText && (
                    <>
                      <button onClick={() => saveReportRecord(periodType)} className="px-3 py-2 text-xs font-semibold bg-[#0F2137] text-white rounded">Sauvegarder</button>
                      <button onClick={() => exportTextReportToPdf(`Rapport_${periodType}`, activeProjObj?.name || company.name, repText)} className="px-3 py-2 text-xs border border-slate-300 rounded">PDF</button>
                    </>
                  )}
                </div>
              </div>
              {repText && (
                <textarea rows={12} value={repText} onChange={(e) => setRepText(e.target.value)} className="w-full p-3 text-xs border border-slate-300 rounded bg-slate-50 leading-relaxed" />
              )}
            </div>
            <GenericCrudModule
              title={`Archives des rapports ${periodType}s`}
              subtitle="Consultez et validez les rapports enregistrés."
              kind="report" codePrefix="RAP" records={ofKind('report').filter((r) => !r.payload.periodType || r.payload.periodType === periodType)} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg}
              fields={[
                { key: 'title', label: 'Titre', type: 'text', required: true },
                { key: 'date', label: 'Date', type: 'date', required: true },
                { key: 'content', label: 'Contenu', type: 'textarea', required: true },
              ]}
              columns={[
                { key: 'date', label: 'Date' },
                { key: 'title', label: 'Titre' },
              ]}
              statusOptions={['brouillon', 'valide']}
              onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
            />
          </div>
        );
      }

      case 'incidents':
        return (
          <GenericCrudModule
            title="Incidents, Qualité, Sécurité & Instructions"
            subtitle="Registre des imprévus (pluies, pannes, retards), non-conformités, EPI et actions correctives."
            kind="incident" codePrefix="INC" records={ofKind('incident')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
            fields={[
              { key: 'date', label: 'Date', type: 'date', required: true },
              { key: 'type', label: 'Type', type: 'select', options: ['Incident', 'Instruction DG', 'Intempérie / Imprévu', 'Qualité', 'Sécurité / EPI'] },
              { key: 'severity', label: 'Gravité', type: 'select', options: ['faible', 'moyenne', 'critique'] },
              { key: 'title', label: 'Description courte', type: 'text', required: true },
              { key: 'owner', label: 'Responsable action', type: 'text' },
              { key: 'dueDate', label: 'Échéance', type: 'date' },
              { key: 'correctiveAction', label: 'Action corrective / préventive', type: 'textarea' },
            ]}
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'type', label: 'Type' },
              { key: 'severity', label: 'Gravité' },
              { key: 'title', label: 'Objet' },
              { key: 'owner', label: 'Responsable' },
            ]}
            statusOptions={['ouvert', 'en_cours', 'resolu', 'cloture']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'documents':
        return (
          <GenericCrudModule
            title="Documents, Photos & Matériel"
            subtitle="Classement documentaire (contrats, plans, PV, photos) et suivi du matériel/équipements."
            kind="document" codePrefix="DOC" records={ofKind('document')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg}
            fields={[
              { key: 'date', label: 'Date', type: 'date', required: true },
              { key: 'docType', label: 'Type document', type: 'select', options: DOC_TYPES, required: true },
              { key: 'title', label: 'Intitulé / Légende', type: 'text', required: true },
              { key: 'version', label: 'Version', type: 'text' },
              { key: 'notes', label: 'Référence / Observations', type: 'textarea' },
            ]}
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'docType', label: 'Type' },
              { key: 'title', label: 'Intitulé' },
              { key: 'version', label: 'Version' },
            ]}
            statusOptions={['en_attente', 'valide', 'archive']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'controls':
        return (
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-lg font-bold text-[#0F2137]">Contrôles automatiques de cohérence (32_CONTROLES)</h2>
              <p className="text-xs text-slate-600 mt-0.5">{coherenceIssues.length} point(s) détecté(s) sur les données enregistrées.</p>
            </div>
            <div className="divide-y divide-slate-100">
              {coherenceIssues.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">Aucune anomalie détectée dans votre base actuelle.</div>
              ) : (
                coherenceIssues.map((iss) => (
                  <div key={iss.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-[#0F2137]">
                        <span className={`mr-2 ${iss.severity === 'critique' ? 'text-red-700' : iss.severity === 'avertissement' ? 'text-amber-700' : 'text-slate-500'}`}>
                          [{iss.severity.toUpperCase()}]
                        </span>
                        {iss.title}
                      </div>
                      <div className="text-slate-600 mt-0.5">{iss.module} · {iss.detail}</div>
                    </div>
                    <button onClick={() => setModuleId(iss.targetRoute)} className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded hover:bg-slate-50">
                      Corriger →
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        );

      case 'ai':
        return (
          <AiAssistantPanel
            role={profile.role}
            companyName={company.name}
            projectName={activeProjObj?.name}
            contextData={{
              entreprise: company.name,
              devise: company.currency,
              role: profile.role,
              chantiers: scopedProjects.map((p) => ({ code: p.code, name: p.name, status: p.status, budget: p.initialBudget, contract: p.contractAmount })),
              finances: fin,
              alertesCoherence: coherenceIssues.slice(0, 15),
              nbOuvriers: ofKind('employee').length,
              nbMateriaux: ofKind('material').length,
              taches: ofKind('task').slice(0, 20).map((t) => ({ code: t.code, ...t.payload })),
              depenses: ofKind('expense').slice(0, 20).map((e) => ({ code: e.code, status: e.status, ...e.payload })),
            }}
          />
        );

      case 'settings':
        return (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-2 text-xs">
              <h2 className="text-lg font-bold text-[#0F2137]">Paramètres & Journal d’audit</h2>
              <p className="text-slate-600">Aucun système d’abonnement payant n’est intégré à CHANTIER360 AI : toutes les fonctionnalités sont débloquées pour votre entreprise.</p>
              <div className="pt-2 grid grid-cols-2 md:grid-cols-4 gap-3 font-mono text-[11px]">
                <div className="p-3 bg-slate-50 rounded border border-slate-200">Devise : {company.currency}</div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">TVA : {company.defaultTvaRate}%</div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">Retenue : {company.defaultRetentionRate}%</div>
                <div className="p-3 bg-slate-50 rounded border border-slate-200">Enreg. : {records.length}</div>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold text-[#0F2137]">
                Journal d’audit récent ({ofKind('audit_log').length})
              </div>
              <div className="divide-y divide-slate-100 max-h-[360px] overflow-y-auto text-xs">
                {ofKind('audit_log').length === 0 ? (
                  <div className="p-6 text-center text-slate-500">Aucune opération journalisée pour le moment.</div>
                ) : (
                  ofKind('audit_log').slice(0, 40).map((log) => (
                    <div key={log.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-[10px] text-slate-500 mr-2">{log.code}</span>
                        <span className="text-[#0F2137] font-medium">{String(log.payload.action || '')}</span>
                      </div>
                      <span className="text-slate-500 font-mono text-[11px]">{String(log.payload.date || '')}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  const groups = Array.from(new Set(visibleNav.map((n) => n.group)));

  return (
    <div className="min-h-screen flex bg-[#F4F6F9]">
      {/* Mobile overlay */}
      {sidebarOpen && <div className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      {/* Sidebar Navy */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-[256px] bg-[#0F2137] text-slate-200 flex flex-col shrink-0 transition-transform lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 h-16 flex items-center justify-between border-b border-white/10">
          <div className="font-extrabold text-base tracking-tight text-white">
            CHANTIER360 <span className="text-[#EA580C]">AI</span>
          </div>
          <button className="lg:hidden text-white" onClick={() => setSidebarOpen(false)}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
          {groups.map((grp) => (
            <div key={grp}>
              <div className="px-2.5 text-[10px] font-semibold text-slate-400 mb-1.5">{grp}</div>
              <div className="space-y-0.5">
                {visibleNav
                  .filter((n) => n.group === grp)
                  .map((n) => (
                    <button
                      key={n.id}
                      onClick={() => {
                        setModuleId(n.id);
                        setSidebarOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap truncate ${
                        moduleId === n.id
                          ? 'bg-[#EA580C] text-white'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {n.icon}
                      <span className="truncate">{n.label}</span>
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-1.5 text-xs">
          <button
            onClick={onBackToPublic}
            className="w-full flex items-center gap-2 px-2.5 py-2 rounded text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Espace Public
          </button>
          <button
            onClick={onSignOut}
            className="w-full flex items-center gap-2 px-2.5 py-2 rounded text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="w-3.5 h-3.5" /> Déconnexion
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-1.5 rounded hover:bg-slate-100">
              <Menu className="w-5 h-5 text-[#0F2137]" />
            </button>
            <div className="hidden sm:block truncate text-sm font-semibold text-[#0F2137]">
              {company.name}
            </div>
            <select
              value={activeProjectId}
              onChange={(e) => setActiveProjectId(e.target.value)}
              className="text-xs px-2.5 py-1.5 border border-slate-300 rounded bg-slate-50 text-[#0F2137] font-medium max-w-[200px]"
            >
              {isDg && <option value="all">Tous les chantiers</option>}
              {scopedProjects.map((p) => (
                <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Recherche globale..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md w-48 focus:outline-none focus:border-[#EA580C]"
              />
            </div>
            <div className="text-right text-xs hidden sm:block leading-tight">
              <div className="font-semibold text-[#0F2137] truncate max-w-[140px]">{profile.displayName}</div>
              <div className="text-[11px] text-slate-500">{isDg ? 'Directeur Général' : 'Chef chantier'}</div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {renderMainContent()}
        </main>
      </div>
    </div>
  );
};
