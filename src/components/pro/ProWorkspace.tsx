import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard, Building2, HardHat, Users, Truck, UserCheck, Wallet,
  Package, CalendarRange, Layers, Calculator, FileSpreadsheet,
  ShoppingCart, PackageCheck, ArrowDownToLine, Banknote, Clock, ClipboardList,
  TrendingUp, FileCheck2, FileText, AlertTriangle, FolderOpen, ShieldCheck,
  Sparkles, Settings, Search, Menu, X, LogOut, ArrowLeft, Plus, Trash2,
  Wrench, MessageSquare, Bell, Upload, Briefcase, ClipboardCheck
} from 'lucide-react';
import type {
  BusinessRecord, CadPlan, Company, Invite, MaterialRef, MetreLine, Project,
  RecordKind, UnitType, UserProfile, WorkItemStudy
} from '../../types/domain';
import {
  DEFAULT_MATERIALS, DEFAULT_WORK_ITEMS, DOC_TYPES, EXPENSE_CATEGORIES,
  LOTS_REFERENCE, PAYMENT_METHODS, WEATHER_OPTIONS, createStarterPublicPlan
} from '../../data/beninCatalog';
import {
  computeFinancialSummary, computeMaterialStockAndPmp, computePurchaseOrderBalances,
  computeWorkerRemuneration, formatFcfa, formatNum, runCoherenceChecks
} from '../../engines/calculations';
import { exportSituationsToPdf, exportTextReportToPdf } from '../../engines/exports';
import { DashboardAndCharts } from './DashboardAndCharts';
import { GenericCrudModule } from './GenericCrudModule';
import { PlanningGantt } from './PlanningGantt';
import { StockPmpView } from './StockPmpView';
import { ExcelImportWizard } from './ExcelImportWizard';
import { MessagingPanel } from './MessagingPanel';
import { ProjectDetailView } from './ProjectDetailView';
import { StudyWorkspace } from '../studies/StudyWorkspace';
import { CivilCalculator } from '../tools/CivilCalculator';
import { AiAssistantPanel } from '../ai/AiAssistantPanel';

interface ProWorkspaceProps {
  profile: UserProfile;
  company: Company;
  invites: Invite[];
  projects: Project[];
  records: BusinessRecord[];
  onUpdateCompany: (patch: Partial<Company>) => Promise<void>;
  onCreateProject: (data: Omit<Project, 'id' | 'companyId' | 'createdBy'>) => Promise<string>;
  onUpdateProject: (id: string, patch: Partial<Project>) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
  onInviteChef: (email: string, displayName: string, projectIds: string[]) => Promise<void>;
  onRevokeInvite: (inviteId: string) => Promise<void>;
  onCreateRecord: (input: { kind: RecordKind; projectId: string; code: string; status: string; payload: Record<string, unknown>; isDemo?: boolean }) => Promise<void>;
  onUpdateRecord: (rec: BusinessRecord, patch: { code?: string; status?: string; payload?: Record<string, unknown> }) => Promise<void>;
  onDeleteRecord: (rec: BusinessRecord) => Promise<void>;
  onWriteAudit: (action: string, code?: string, projectId?: string) => Promise<void>;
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
  { id: 'subcontractors', label: 'Sous-traitants (ST)', group: 'Pilotage', icon: <Briefcase className="w-4 h-4" />, dgOnly: true },
  { id: 'personnel', label: 'Personnel & Paie', group: 'Pilotage', icon: <UserCheck className="w-4 h-4" /> },
  { id: 'equipment', label: 'Matériel & Engins', group: 'Pilotage', icon: <Wrench className="w-4 h-4" /> },

  { id: 'metres', label: 'Métrés (11_METRE)', group: 'Études & Devis', icon: <Layers className="w-4 h-4" /> },
  { id: 'compositions', label: 'Compositions', group: 'Études & Devis', icon: <Layers className="w-4 h-4" />, dgOnly: true },
  { id: 'debourse', label: 'Déboursé sec', group: 'Études & Devis', icon: <Calculator className="w-4 h-4" />, dgOnly: true },
  { id: 'dqe', label: 'DQE / Devis', group: 'Études & Devis', icon: <FileSpreadsheet className="w-4 h-4" />, dgOnly: true },
  { id: 'calc_gc', label: 'Calculs Génie Civil', group: 'Études & Devis', icon: <Calculator className="w-4 h-4" /> },

  { id: 'finances', label: 'Finances & Dépenses', group: 'Achats & Stocks', icon: <Wallet className="w-4 h-4" /> },
  { id: 'revenues', label: 'Recettes', group: 'Achats & Stocks', icon: <Banknote className="w-4 h-4" />, dgOnly: true },
  { id: 'cash', label: 'Caisse', group: 'Achats & Stocks', icon: <Banknote className="w-4 h-4" /> },
  { id: 'materials', label: 'Matériaux & Stock PMP', group: 'Achats & Stocks', icon: <Package className="w-4 h-4" /> },
  { id: 'purchase_requests', label: 'Demandes d’achat (DA)', group: 'Achats & Stocks', icon: <ClipboardCheck className="w-4 h-4" /> },
  { id: 'purchase_orders', label: 'Bons de commande (BC)', group: 'Achats & Stocks', icon: <ShoppingCart className="w-4 h-4" />, dgOnly: true },
  { id: 'deliveries', label: 'Livraisons (LIV)', group: 'Achats & Stocks', icon: <PackageCheck className="w-4 h-4" /> },
  { id: 'stock_out', label: 'Mouvements de stock', group: 'Achats & Stocks', icon: <ArrowDownToLine className="w-4 h-4" /> },

  { id: 'planning', label: 'Planning & Gantt', group: 'Exécution', icon: <CalendarRange className="w-4 h-4" /> },
  { id: 'timesheets', label: 'Pointages', group: 'Exécution', icon: <Clock className="w-4 h-4" /> },
  { id: 'daily_logs', label: 'Suivi journalier', group: 'Exécution', icon: <ClipboardList className="w-4 h-4" /> },
  { id: 'progress', label: 'Avancement travaux', group: 'Exécution', icon: <TrendingUp className="w-4 h-4" /> },
  { id: 'situations', label: 'Situations & Attachements', group: 'Exécution', icon: <FileCheck2 className="w-4 h-4" />, dgOnly: true },

  { id: 'quality', label: 'Qualité & Sécurité', group: 'QHSE & Pilotage', icon: <ShieldCheck className="w-4 h-4" /> },
  { id: 'incidents', label: 'Événements & Incidents', group: 'QHSE & Pilotage', icon: <AlertTriangle className="w-4 h-4" /> },
  { id: 'reports_daily', label: 'Rapports journaliers', group: 'QHSE & Pilotage', icon: <FileText className="w-4 h-4" /> },
  { id: 'reports_weekly', label: 'Rapports hebdo.', group: 'QHSE & Pilotage', icon: <FileText className="w-4 h-4" /> },
  { id: 'reports_monthly', label: 'Rapports mensuels', group: 'QHSE & Pilotage', icon: <FileText className="w-4 h-4" />, dgOnly: true },
  { id: 'documents', label: 'Documents & Photos', group: 'QHSE & Pilotage', icon: <FolderOpen className="w-4 h-4" /> },
  { id: 'messaging', label: 'Messagerie chantier', group: 'QHSE & Pilotage', icon: <MessageSquare className="w-4 h-4" /> },
  { id: 'controls', label: 'Contrôles (32_CONTROLES)', group: 'QHSE & Pilotage', icon: <ShieldCheck className="w-4 h-4" /> },
  { id: 'ai', label: 'Assistant IA', group: 'QHSE & Pilotage', icon: <Sparkles className="w-4 h-4" /> },
  { id: 'excel_import', label: 'Import Excel (.xlsx)', group: 'QHSE & Pilotage', icon: <Upload className="w-4 h-4" />, dgOnly: true },
  { id: 'settings', label: 'Paramètres & Audit', group: 'QHSE & Pilotage', icon: <Settings className="w-4 h-4" />, dgOnly: true },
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
  onWriteAudit,
  onLoadDemo,
  onSignOut,
  onBackToPublic,
}) => {
  const isDg = profile.role === 'dg';
  const [moduleId, setModuleId] = useState<string>('dashboard');
  const [detailProjectId, setDetailProjectId] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string>(isDg ? 'all' : projects[0]?.id || 'all');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [showNotifs, setShowNotifs] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  // Project creation state
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjLocation, setNewProjLocation] = useState('');
  const [newProjContract, setNewProjContract] = useState(0);
  const [newProjBudget, setNewProjBudget] = useState(0);
  const [newProjChefEmail, setNewProjChefEmail] = useState('');
  const [newProjEndDate, setNewProjEndDate] = useState('');

  // Company edit & Invite chef state
  const [compDraft, setCompDraft] = useState(company);
  const [invEmail, setInvEmail] = useState('');
  const [invName, setInvName] = useState('');
  const [invProjIds, setInvProjIds] = useState<string[]>([]);
  const [compMsg, setCompMsg] = useState('');

  // Report AI state
  const [repLoading, setRepLoading] = useState(false);
  const [repText, setRepText] = useState('');

  // Studies persisted in Firestore (kind: 'work_item' | 'metre' | 'material')
  const [dummyPlan] = useState<CadPlan>(() => createStarterPublicPlan());
  const [studyMetres, setStudyMetres] = useState<MetreLine[]>([]);
  const [studyItems, setStudyItems] = useState<WorkItemStudy[]>(DEFAULT_WORK_ITEMS);
  const [studyMats, setStudyMats] = useState<MaterialRef[]>(DEFAULT_MATERIALS);
  const [studySaving, setStudySaving] = useState(false);
  const [studySavedMsg, setStudySavedMsg] = useState('');

  // Hydrate study editor from Firestore when switching activeProjectId
  useEffect(() => {
    const pid = activeProjectId === 'all' ? '' : activeProjectId;
    const dbMats = records.filter((r) => r.kind === 'material');
    if (dbMats.length > 0) {
      setStudyMats(
        dbMats.map((m) => ({
          id: m.id,
          code: m.code,
          name: String(m.payload.name || m.code),
          category: String(m.payload.category || 'Général'),
          unit: String(m.payload.unit || 'u'),
          unitPrice: Number(m.payload.unitPrice || 0),
          wastePct: Number(m.payload.wastePct || 5),
          minStock: Number(m.payload.minStock || 0),
          initialStock: Number(m.payload.initialStock || 0),
          priceDate: String(m.payload.priceDate || new Date().toISOString().slice(0, 10)),
        }))
      );
    }
    const dbWorkItems = records.filter((r) => r.kind === 'work_item' && (!pid || r.projectId === pid));
    if (dbWorkItems.length > 0) {
      setStudyItems(
        dbWorkItems.map((w) => ({
          id: w.id,
          code: w.code,
          lot: String(w.payload.lot || LOTS_REFERENCE[0]),
          designation: String(w.payload.designation || w.code),
          unit: (String(w.payload.unit || 'u') as UnitType),
          qty: Number(w.payload.qty || 0),
          materials: Array.isArray(w.payload.materials) ? (w.payload.materials as WorkItemStudy['materials']) : [],
          laborCostPerUnit: Number(w.payload.laborCostPerUnit || 0),
          equipmentCostPerUnit: Number(w.payload.equipmentCostPerUnit || 0),
          subcontractCostPerUnit: Number(w.payload.subcontractCostPerUnit || 0),
          transportCostPerUnit: Number(w.payload.transportCostPerUnit || 0),
          otherDirectPerUnit: Number(w.payload.otherDirectPerUnit || 0),
          siteOverheadPct: Number(w.payload.siteOverheadPct ?? 8),
          generalOverheadPct: Number(w.payload.generalOverheadPct ?? 6),
          marginPct: Number(w.payload.marginPct ?? 12),
          useManualPrice: Boolean(w.payload.useManualPrice),
          manualUnitPrice: w.payload.manualUnitPrice !== undefined ? Number(w.payload.manualUnitPrice) : undefined,
        }))
      );
    }
    const dbMetres = records.filter((r) => r.kind === 'metre' && (!pid || r.projectId === pid));
    if (dbMetres.length > 0) {
      setStudyMetres(dbMetres.map((m) => ({ id: m.id, ...(m.payload as unknown as Omit<MetreLine, 'id'>) })));
    }
  }, [activeProjectId, records]);

  const handleSaveStudyToFirestore = async () => {
    const pid = activeProjectId === 'all' ? projects[0]?.id || '' : activeProjectId;
    if (!pid) {
      setStudySavedMsg('Créez ou sélectionnez d’abord un chantier.');
      return;
    }
    setStudySaving(true);
    setStudySavedMsg('');
    try {
      const existingWi = new Map(
        records.filter((r) => r.kind === 'work_item' && r.projectId === pid).map((r) => [r.code, r])
      );
      for (const wi of studyItems) {
        const materialCostUnit = wi.materials.reduce(
          (s, m) => s + m.qtyPerUnit * (1 + (m.wastePct || 0) / 100) * m.unitPrice,
          0
        );
        const debourseSecUnit = Math.round(
          materialCostUnit + wi.laborCostPerUnit + wi.equipmentCostPerUnit +
          wi.subcontractCostPerUnit + wi.transportCostPerUnit + wi.otherDirectPerUnit
        );
        const payload = { ...wi, debourseSecUnit };
        const found = existingWi.get(wi.code);
        if (found) {
          await onUpdateRecord(found, { code: wi.code, payload });
        } else {
          await onCreateRecord({ kind: 'work_item', projectId: pid, code: wi.code, status: 'brouillon', payload });
        }
      }
      const existingMetre = new Map(
        records.filter((r) => r.kind === 'metre' && r.projectId === pid).map((r) => [r.code, r])
      );
      for (let i = 0; i < studyMetres.length; i++) {
        const m = studyMetres[i];
        const code = `MTR-${String(i + 1).padStart(3, '0')}`;
        const found = existingMetre.get(code);
        if (found) {
          await onUpdateRecord(found, { code, payload: m as unknown as Record<string, unknown> });
        } else {
          await onCreateRecord({ kind: 'metre', projectId: pid, code, status: m.status, payload: m as unknown as Record<string, unknown> });
        }
      }
      await onWriteAudit(`Sauvegarde étude technique (${studyItems.length} ouvrages, ${studyMetres.length} métrés)`, 'AUD-ETU', pid);
      setStudySavedMsg('Étude sauvegardée dans Firestore.');
    } finally {
      setStudySaving(false);
    }
  };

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

  const ofKind = (k: RecordKind) => scopedRecords.filter((r) => r.kind === k);

  const fin = useMemo(
    () => computeFinancialSummary(scopedRecords, activeProjectId === 'all' ? scopedProjects : scopedProjects.filter((p) => p.id === activeProjectId)),
    [scopedRecords, scopedProjects, activeProjectId]
  );

  const coherenceIssues = useMemo(() => runCoherenceChecks(scopedRecords, scopedProjects), [scopedRecords, scopedProjects]);

  const poBalances = useMemo(
    () => computePurchaseOrderBalances(ofKind('purchase_order'), ofKind('delivery')),
    [scopedRecords]
  );

  const remunerationRows = useMemo(
    () => computeWorkerRemuneration(ofKind('employee'), ofKind('timesheet'), ofKind('expense')),
    [scopedRecords]
  );

  const stockPmpSummary = useMemo(
    () => computeMaterialStockAndPmp(ofKind('material'), ofKind('delivery'), ofKind('stock_movement')),
    [scopedRecords]
  );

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
      endDate: newProjEndDate,
    });
    setNewProjName('');
    setNewProjLocation('');
    setNewProjContract(0);
    setNewProjBudget(0);
    setNewProjChefEmail('');
    setNewProjEndDate('');
    setShowProjectForm(false);
  };

  const handleReassignChef = async (projectId: string, newEmail: string, oldEmail: string) => {
    await onUpdateProject(projectId, { assignedChefEmail: newEmail });
    await onWriteAudit(
      `Réaffectation chef chantier : ${oldEmail || 'Aucun'} → ${newEmail || 'Aucun'}`,
      'AUD-CHEF',
      projectId
    );
  };

  // Automatic validated stock entry generation when a delivery (LIV) is validated (§39)
  const handleDeliveryValidated = async (delivery: BusinessRecord) => {
    if (delivery.payload.stockEntryGenerated) return;
    const matCode = String(delivery.payload.materialCode || '');
    const qty = Number(delivery.payload.qtyReceived || 0);
    if (!matCode || qty <= 0) return;
    const matRef = records.find((r) => r.kind === 'material' && r.code === matCode);
    const unitPrice = Number(delivery.payload.unitPrice || matRef?.payload.unitPrice || 0);
    await onCreateRecord({
      kind: 'stock_movement',
      projectId: delivery.projectId,
      code: `STK-${delivery.code}`,
      status: 'valide',
      payload: {
        date: String(delivery.payload.date || new Date().toISOString().slice(0, 10)),
        type: 'entree',
        materialCode: matCode,
        qty,
        unitPrice,
        totalValue: Math.round(qty * unitPrice),
        deliveryRef: delivery.code,
        lot: `Réception ${delivery.payload.blNumber || delivery.code}`,
      },
    });
    await onUpdateRecord(delivery, {
      payload: { ...delivery.payload, stockEntryGenerated: true },
    });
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
            stocksPmp: stockPmpSummary.slice(0, 20),
            dailyLogs: ofKind('daily_log').slice(0, 10),
            timesheets: ofKind('timesheet').slice(0, 15),
            expenses: ofKind('expense').slice(0, 15),
            incidents: ofKind('incident').slice(0, 10),
            quality: ofKind('inspection').slice(0, 10),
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
    if (detailProjectId && moduleId === 'projects') {
      const pObj = scopedProjects.find((p) => p.id === detailProjectId);
      if (pObj) {
        return (
          <ProjectDetailView
            project={pObj}
            records={records}
            isDg={isDg}
            onBack={() => setDetailProjectId(null)}
            onNavigate={(mod) => {
              setActiveProjectId(pObj.id);
              setDetailProjectId(null);
              setModuleId(mod);
            }}
            onReassignChef={handleReassignChef}
            onUpdateStatus={(pid, status) => onUpdateProject(pid, { status })}
          />
        );
      }
    }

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
              <p className="text-xs text-slate-600">Chaque chef chantier invité ne verra que les chantiers qui lui sont attribués. Les ouvriers s’enregistrent dans Personnel sans compte.</p>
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
                <p className="text-xs text-slate-600">Ouvrez la fiche détaillée d’un chantier pour suivre budget, avancement pondéré et historique chef chantier.</p>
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
                <input type="date" value={newProjEndDate} onChange={(e) => setNewProjEndDate(e.target.value)} className="px-3 py-2 border border-slate-300 rounded" title="Fin contractuelle" />
                <div className="flex gap-2 md:col-span-3 justify-end">
                  <button type="button" onClick={() => setShowProjectForm(false)} className="px-4 py-2 border border-slate-300 rounded">Annuler</button>
                  <button type="submit" className="px-5 py-2 bg-[#0F2137] text-white font-semibold rounded">Créer le chantier</button>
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
                          setDetailProjectId(p.id);
                        }}
                        className="font-semibold text-[#EA580C] hover:underline"
                      >
                        Ouvrir la fiche →
                      </button>
                      {isDg && (
                        <button onClick={() => onDeleteProject(p.id)} className="text-slate-400 hover:text-red-600">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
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
            title="Clients (CLI)"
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
            title="Fournisseurs (FOU)"
            subtitle="Répertoire des fournisseurs de matériaux, engins et conditions commerciales."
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

      case 'subcontractors':
        return (
          <GenericCrudModule
            title="Sous-traitants (ST)"
            subtitle="Contrats par lot, retenue de garantie automatique, paiements et solde restant dû."
            kind="subcontractor" codePrefix="ST" records={ofKind('subcontractor')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg}
            fields={[
              { key: 'company', label: 'Entreprise sous-traitante', type: 'text', required: true },
              { key: 'lot', label: 'Lot concerné', type: 'select', options: LOTS_REFERENCE, required: true },
              { key: 'phone', label: 'Téléphone', type: 'text' },
              { key: 'contractAmount', label: 'Montant contrat (FCFA)', type: 'number', required: true },
              { key: 'retentionPct', label: 'Retenue de garantie (%)', type: 'number' },
              { key: 'paidAmount', label: 'Déjà payé (FCFA)', type: 'number' },
            ]}
            columns={[
              { key: 'company', label: 'Entreprise' },
              { key: 'lot', label: 'Lot' },
              { key: 'contractAmount', label: 'Contrat', align: 'right', format: 'fcfa' },
              { key: 'retentionAmount', label: 'Retenue', align: 'right', format: 'fcfa' },
              { key: 'balanceDue', label: 'Reste dû', align: 'right', format: 'fcfa' },
            ]}
            statusOptions={['actif', 'termine', 'suspendu']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'personnel':
        return (
          <div className="space-y-5">
            <GenericCrudModule
              title="Personnel & Ouvriers (MO)"
              subtitle="Ouvriers, artisans et équipes enregistrés sans compte de connexion requis."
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

            {remunerationRows.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 text-sm font-bold text-[#0F2137]">
                  État des rémunérations calculées (§6.3)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 text-left">Matricule</th>
                        <th className="px-3 py-2 text-left">Ouvrier</th>
                        <th className="px-3 py-2 text-right">Jours pointés</th>
                        <th className="px-3 py-2 text-right">Salaire dû</th>
                        <th className="px-3 py-2 text-right">Avances / Payé</th>
                        <th className="px-3 py-2 text-right">Reste à payer</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {remunerationRows.map((r) => (
                        <tr key={r.code}>
                          <td className="px-3 py-2 font-mono text-[11px]">{r.code}</td>
                          <td className="px-3 py-2 font-medium text-[#0F2137]">{r.name} · <span className="text-slate-500 font-normal">{r.trade}</span></td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{formatNum(r.daysWorked, 1)}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{formatFcfa(r.expectedAmount)}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums">{formatFcfa(r.advancesPaid)}</td>
                          <td className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${r.balanceDue > 0 ? 'text-[#EA580C]' : 'text-emerald-700'}`}>{formatFcfa(r.balanceDue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        );

      case 'equipment':
        return (
          <GenericCrudModule
            title="Matériel, Engins & Maintenance (ENG — §18)"
            subtitle="Suivi des bétonnières, vibrateurs, groupes électrogènes, véhicules, carburant et entretiens."
            kind="equipment" codePrefix="ENG" records={ofKind('equipment')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg}
            fields={[
              { key: 'name', label: 'Équipement / Engin', type: 'text', required: true },
              { key: 'category', label: 'Type / Catégorie', type: 'select', options: ['Bétonnière', 'Vibreur / Aiguille', 'Groupe électrogène', 'Véhicule', 'Engin terrassement', 'Échafaudage', 'Topographie', 'Petit matériel'] },
              { key: 'ownership', label: 'Propriété', type: 'select', options: ['Propriété', 'Location'] },
              { key: 'dailyCost', label: 'Coût journalier (FCFA)', type: 'number' },
              { key: 'fuelOrMaintCost', label: 'Coût carburant / entretien (FCFA)', type: 'number' },
              { key: 'lastMaintenance', label: 'Dernière maintenance', type: 'date' },
              { key: 'notes', label: 'Localisation / Observation', type: 'text' },
            ]}
            columns={[
              { key: 'name', label: 'Équipement' },
              { key: 'category', label: 'Catégorie' },
              { key: 'ownership', label: 'Statut' },
              { key: 'dailyCost', label: 'Coût / jour', align: 'right', format: 'fcfa' },
              { key: 'fuelOrMaintCost', label: 'Entretien / Carb.', align: 'right', format: 'fcfa' },
            ]}
            statusOptions={['disponible', 'en_service', 'en_panne', 'maintenance']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'metres':
      case 'compositions':
      case 'debourse':
      case 'dqe':
        return (
          <div className="space-y-3">
            <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <span className="font-semibold text-[#0F2137]">Étude technique persistée dans Firestore</span>
                <span className="text-slate-500 ml-2">
                  {activeProjObj ? `Chantier actif : ${activeProjObj.code} — ${activeProjObj.name}` : 'Sélectionnez un chantier pour rattacher les ouvrages.'}
                </span>
                {studySavedMsg && <span className="ml-3 text-emerald-700 font-medium">{studySavedMsg}</span>}
              </div>
              {isDg && (
                <button
                  onClick={handleSaveStudyToFirestore}
                  disabled={studySaving}
                  className="px-4 py-1.5 bg-[#0F2137] hover:bg-[#1E3A5F] text-white font-semibold rounded disabled:opacity-50"
                >
                  {studySaving ? 'Sauvegarde...' : 'Enregistrer l’étude dans Firestore'}
                </button>
              )}
            </div>
            <StudyWorkspace
              title={activeProjObj?.name || `Étude ${company.name}`}
              clientLabel={company.name}
              location={activeProjObj?.location || company.country}
              tvaRate={company.defaultTvaRate}
              plan={dummyPlan}
              materials={studyMats}
              metreLines={studyMetres}
              workItems={studyItems}
              onChangeMetre={setStudyMetres}
              onChangeWorkItems={setStudyItems}
              onChangeMaterials={setStudyMats}
              initialTab={moduleId === 'metres' ? 'metre' : moduleId === 'compositions' ? 'compositions' : moduleId === 'debourse' ? 'debourse' : 'dqe'}
            />
          </div>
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
            subtitle="Suivi des entrées et sorties de caisse terrain rapproché automatiquement des dépenses espèces."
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
          <StockPmpView
            materials={ofKind('material')}
            deliveries={ofKind('delivery')}
            movements={ofKind('stock_movement')}
            allRecords={records}
            projects={scopedProjects}
            activeProjectId={activeProjectId}
            isDg={isDg}
            onCreate={onCreateRecord}
            onUpdate={onUpdateRecord}
            onDelete={onDeleteRecord}
          />
        );

      case 'purchase_requests':
        return (
          <GenericCrudModule
            title="Demandes d’achat (DA — §19)"
            subtitle="Exprimées par le terrain et validées par le DG avant toute commande ou engagement financier."
            kind="purchase_request" codePrefix="DA" records={ofKind('purchase_request')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
            fields={[
              { key: 'date', label: 'Date', type: 'date', required: true },
              { key: 'materialCode', label: 'Matériau / Désignation', type: 'reference', refKind: 'material', required: true },
              { key: 'qty', label: 'Quantité demandée', type: 'number', required: true },
              { key: 'urgency', label: 'Urgence', type: 'select', options: ['Normale', 'Urgente', 'Critique'] },
              { key: 'justification', label: 'Justification chantier', type: 'textarea', required: true },
            ]}
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'materialCode', label: 'Matériau' },
              { key: 'qty', label: 'Qté', align: 'right', format: 'number' },
              { key: 'urgency', label: 'Urgence' },
              { key: 'justification', label: 'Justification' },
            ]}
            statusOptions={['en_attente', 'valide', 'refuse']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'purchase_orders':
        return (
          <GenericCrudModule
            title="Bons de Commande (BC)"
            subtitle="Commandes validées auprès des fournisseurs (génèrent un engagement financier unique)."
            kind="purchase_order" codePrefix="BC" records={ofKind('purchase_order')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
            fields={[
              { key: 'date', label: 'Date', type: 'date', required: true },
              { key: 'supplier', label: 'Fournisseur', type: 'reference', refKind: 'supplier', required: true },
              { key: 'materialCode', label: 'Matériau', type: 'reference', refKind: 'material', required: true },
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
          <div className="space-y-5">
            {poBalances.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 text-sm font-bold text-[#0F2137]">
                  Solde des bons de commande & livraisons partielles (§39)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 text-left">BC</th>
                        <th className="px-3 py-2 text-left">Fournisseur</th>
                        <th className="px-3 py-2 text-left">Matériau</th>
                        <th className="px-3 py-2 text-right">Commandé</th>
                        <th className="px-3 py-2 text-right">Livré</th>
                        <th className="px-3 py-2 text-right">Reste</th>
                        <th className="px-3 py-2 text-left">Contrôle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {poBalances.map((b) => (
                        <tr key={b.id}>
                          <td className="px-3 py-2 font-mono">{b.code}</td>
                          <td className="px-3 py-2">{b.supplier}</td>
                          <td className="px-3 py-2 font-mono">{b.materialCode}</td>
                          <td className="px-3 py-2 text-right font-mono">{b.orderedQty}</td>
                          <td className="px-3 py-2 text-right font-mono">{b.deliveredQty}</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold">{b.remainingQty}</td>
                          <td className={`px-3 py-2 font-medium ${b.overDelivered ? 'text-red-700' : b.remainingQty <= 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                            {b.overDelivered ? 'Excédentaire' : b.remainingQty <= 0 ? 'Soldé' : 'Partiel'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <GenericCrudModule
              title="Livraisons & Réceptions (LIV)"
              subtitle="Valider une livraison crée automatiquement une entrée en stock valorisée au PMP."
              kind="delivery" codePrefix="LIV" records={ofKind('delivery')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
              fields={[
                { key: 'date', label: 'Date réception', type: 'date', required: true },
                { key: 'purchaseOrderRef', label: 'Bon de commande lié', type: 'reference', refKind: 'purchase_order' },
                { key: 'materialCode', label: 'Matériau', type: 'reference', refKind: 'material', required: true },
                { key: 'qtyReceived', label: 'Quantité reçue', type: 'number', required: true },
                { key: 'unitPrice', label: 'Prix livré unitaire (FCFA)', type: 'number' },
                { key: 'blNumber', label: 'N° Bon de livraison', type: 'text' },
                { key: 'receiver', label: 'Réceptionnaire', type: 'text' },
              ]}
              columns={[
                { key: 'date', label: 'Date' },
                { key: 'blNumber', label: 'N° BL' },
                { key: 'purchaseOrderRef', label: 'BC' },
                { key: 'materialCode', label: 'Matériau' },
                { key: 'qtyReceived', label: 'Qté reçue', align: 'right', format: 'number' },
              ]}
              statusOptions={['en_attente', 'valide']}
              onCreate={onCreateRecord}
              onUpdate={onUpdateRecord}
              onDelete={onDeleteRecord}
              onValidateRecord={handleDeliveryValidated}
            />
          </div>
        );

      case 'stock_out':
        return (
          <GenericCrudModule
            title="Mouvements & Sorties de stock (STK)"
            subtitle="Entrées, sorties consommées liées à un lot/ouvrage et ajustements d’inventaire."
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
              { key: 'lot', label: 'Lot / Transfert' },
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
              subtitle="Organisation des travaux, dépendances, échéances et pourcentages d’avancement."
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
            title={moduleId === 'progress' ? 'Avancement des travaux par ouvrage' : 'Suivi journalier (23_SUIVI_JOURNALIER)'}
            subtitle="Météo, effectif, code ouvrage OUV, quantités exécutées, engins, difficultés et prévisions du lendemain."
            kind="daily_log" codePrefix="JRN" records={ofKind('daily_log')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
            fields={[
              { key: 'date', label: 'Date', type: 'date', required: true },
              { key: 'dayNumber', label: 'N° jour', type: 'number' },
              { key: 'weather', label: 'Météo', type: 'select', options: WEATHER_OPTIONS },
              { key: 'headcount', label: 'Effectif présent', type: 'number' },
              { key: 'workItemCode', label: 'Code ouvrage (OUV)', type: 'reference', refKind: 'work_item' },
              { key: 'activity', label: 'Travaux exécutés', type: 'text', required: true },
              { key: 'qtyDone', label: 'Quantité réalisée', type: 'number' },
              { key: 'equipmentHours', label: 'Heures engins / matériel', type: 'text' },
              { key: 'difficulties', label: 'Difficultés / Décisions / Prévisions lendemain', type: 'textarea' },
            ]}
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'weather', label: 'Météo' },
              { key: 'workItemCode', label: 'OUV' },
              { key: 'activity', label: 'Travaux' },
              { key: 'qtyDone', label: 'Qté', align: 'right', format: 'number' },
            ]}
            statusOptions={['brouillon', 'en_attente', 'valide']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'situations': {
        const sitRecords = ofKind('situation');
        return (
          <GenericCrudModule
            title="Situations & Attachements (§40.3)"
            subtitle="Quantité période, montant HT, retenue de garantie et net à payer (figé après validation)."
            kind="situation" codePrefix="SIT" records={sitRecords} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
            extraHeaderAction={
              sitRecords.length > 0 ? (
                <button
                  onClick={() =>
                    exportSituationsToPdf({
                      companyName: company.name,
                      projectName: activeProjObj?.name || 'Multi-chantiers',
                      tvaRate: company.defaultTvaRate,
                      rows: sitRecords.map((s) => ({
                        code: s.code,
                        period: String(s.payload.period || ''),
                        designation: String(s.payload.designation || ''),
                        prevQty: Number(s.payload.prevQty || 0),
                        cumQty: Number(s.payload.cumQty || 0),
                        periodQty: Number(s.payload.periodQty || 0),
                        unitPrice: Number(s.payload.unitPrice || 0),
                        periodAmount: Number(s.payload.periodAmount || 0),
                        retentionPct: Number(s.payload.retentionPct || 5),
                        retentionAmount: Number(s.payload.retentionAmount || 0),
                        netPayable: Number(s.payload.netPayable || 0),
                        status: s.status,
                      })),
                    })
                  }
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#0F2137] text-white rounded-md hover:bg-[#1E3A5F] whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" /> PDF Officiel
                </button>
              ) : undefined
            }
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
      }

      case 'quality':
        return (
          <GenericCrudModule
            title="Contrôle Qualité & Sécurité (QHSE — §14)"
            subtitle="Fiches de contrôle matériaux/ouvrages, non-conformités, sécurité, EPI et actions préventives."
            kind="inspection" codePrefix="QUA" records={ofKind('inspection')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
            fields={[
              { key: 'date', label: 'Date', type: 'date', required: true },
              { key: 'category', label: 'Domaine', type: 'select', options: ['Contrôle matériaux', 'Contrôle ouvrage', 'Non-conformité', 'Sécurité / EPI', 'Accident / Incident HSE'] },
              { key: 'severity', label: 'Gravité', type: 'select', options: ['faible', 'moyenne', 'critique'] },
              { key: 'title', label: 'Objet du contrôle', type: 'text', required: true },
              { key: 'owner', label: 'Responsable', type: 'text' },
              { key: 'dueDate', label: 'Échéance action', type: 'date' },
              { key: 'correctiveAction', label: 'Observation & action corrective', type: 'textarea' },
            ]}
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'category', label: 'Domaine' },
              { key: 'severity', label: 'Gravité' },
              { key: 'title', label: 'Objet' },
              { key: 'owner', label: 'Responsable' },
            ]}
            statusOptions={['ouvert', 'en_cours', 'resolu', 'cloture']}
            onCreate={onCreateRecord} onUpdate={onUpdateRecord} onDelete={onDeleteRecord}
          />
        );

      case 'incidents':
        return (
          <GenericCrudModule
            title="Événements, Imprévus & Instructions (§20)"
            subtitle="Pluies, inondations, pannes, retards de livraison, jours de marché, impact délai et actions."
            kind="incident" codePrefix="EVT" records={ofKind('incident')} allRecords={records} projects={scopedProjects} activeProjectId={activeProjectId} isDg={isDg} requireProject
            fields={[
              { key: 'date', label: 'Date', type: 'date', required: true },
              { key: 'type', label: 'Type d’événement', type: 'select', options: ['Pluie / Intempérie', 'Panne matériel', 'Retard livraison', 'Difficulté d’accès', 'Arrêt de travaux', 'Instruction DG', 'Autre imprévu'] },
              { key: 'severity', label: 'Gravité', type: 'select', options: ['faible', 'moyenne', 'critique'] },
              { key: 'title', label: 'Description courte', type: 'text', required: true },
              { key: 'delayDays', label: 'Impact délai (jours)', type: 'number' },
              { key: 'owner', label: 'Responsable', type: 'text' },
              { key: 'dueDate', label: 'Échéance', type: 'date' },
              { key: 'correctiveAction', label: 'Décision / Action corrective', type: 'textarea' },
            ]}
            columns={[
              { key: 'date', label: 'Date' },
              { key: 'type', label: 'Type' },
              { key: 'title', label: 'Description' },
              { key: 'delayDays', label: 'Retard (j)', align: 'right', format: 'number' },
              { key: 'owner', label: 'Responsable' },
            ]}
            statusOptions={['ouvert', 'en_cours', 'resolu', 'cloture']}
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

      case 'documents':
        return (
          <GenericCrudModule
            title="Documents administratifs & techniques (DOC)"
            subtitle="Classement documentaire : contrats, devis, factures, plans, attachements, PV et fiches techniques."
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

      case 'messaging':
        return (
          <MessagingPanel
            profile={profile}
            projects={scopedProjects}
            activeProjectId={activeProjectId}
            messages={ofKind('message')}
            onCreate={onCreateRecord}
          />
        );

      case 'controls':
        return (
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-lg font-bold text-[#0F2137]">Contrôles automatiques de cohérence (32_CONTROLES)</h2>
              <p className="text-xs text-slate-600 mt-0.5">{coherenceIssues.length} anomalie(s) ou point(s) d’attention détecté(s) sur les données enregistrées.</p>
            </div>
            <div className="divide-y divide-slate-100">
              {coherenceIssues.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">Aucune anomalie détectée dans votre base actuelle.</div>
              ) : (
                coherenceIssues.map((iss) => (
                  <div key={iss.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="max-w-2xl">
                      <div className="font-semibold text-[#0F2137]">
                        <span className={`mr-2 ${iss.severity === 'critique' ? 'text-red-700' : iss.severity === 'avertissement' ? 'text-amber-700' : 'text-slate-500'}`}>
                          [{iss.severity.toUpperCase()}]
                        </span>
                        {iss.title}
                      </div>
                      <div className="text-slate-600 mt-0.5">{iss.module} · {iss.detail}</div>
                      <div className="text-[11px] text-[#0F2137]/80 mt-0.5">Action recommandée : {iss.recommendedAction}</div>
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
              stocksPmp: stockPmpSummary.slice(0, 20),
              soldesBc: poBalances.slice(0, 15),
              alertesCoherence: coherenceIssues.slice(0, 15),
              nbOuvriers: ofKind('employee').length,
              sousTraitants: ofKind('subcontractor').slice(0, 10).map((s) => ({ code: s.code, ...s.payload })),
              equipements: ofKind('equipment').slice(0, 10).map((eq) => ({ code: eq.code, status: eq.status, ...eq.payload })),
              taches: ofKind('task').slice(0, 20).map((t) => ({ code: t.code, ...t.payload })),
              depenses: ofKind('expense').slice(0, 20).map((e) => ({ code: e.code, status: e.status, ...e.payload })),
              journalRecent: ofKind('daily_log').slice(0, 10).map((l) => ({ code: l.code, ...l.payload })),
            }}
          />
        );

      case 'excel_import':
        return (
          <ExcelImportWizard
            projects={scopedProjects}
            existingRecords={records}
            onCreateRecord={onCreateRecord}
            onWriteAudit={onWriteAudit}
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
                  ofKind('audit_log').slice(0, 50).map((log) => (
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
      {sidebarOpen && <div className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-[258px] bg-[#0F2137] text-slate-200 flex flex-col shrink-0 transition-transform lg:translate-x-0 ${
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
                        setDetailProjectId(null);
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
            <ArrowLeft className="w-3.5 h-3.5" /> Page d’accueil
          </button>
          <button
            onClick={onSignOut}
            className="w-full flex items-center gap-2 px-2.5 py-2 rounded text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="w-3.5 h-3.5" /> Déconnexion
          </button>
        </div>
      </aside>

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
              onChange={(e) => {
                setActiveProjectId(e.target.value);
                setDetailProjectId(null);
              }}
              className="text-xs px-2.5 py-1.5 border border-slate-300 rounded bg-slate-50 text-[#0F2137] font-medium max-w-[210px]"
            >
              {isDg && <option value="all">Tous les chantiers</option>}
              {scopedProjects.map((p) => (
                <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3 shrink-0 relative">
            <div className="hidden md:flex relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Recherche globale..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md w-44 focus:outline-none focus:border-[#EA580C]"
              />
            </div>

            <button
              onClick={() => setShowNotifs(!showNotifs)}
              className="relative p-2 rounded-md hover:bg-slate-100 text-[#0F2137]"
              title="Notifications intelligentes"
            >
              <Bell className="w-4 h-4" />
              {coherenceIssues.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#EA580C] text-white text-[10px] font-bold flex items-center justify-center">
                  {coherenceIssues.length > 9 ? '9+' : coherenceIssues.length}
                </span>
              )}
            </button>

            {showNotifs && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 bg-white border border-slate-200 rounded-lg shadow-xl z-50 overflow-hidden">
                <div className="px-4 py-2.5 bg-[#0F2137] text-white flex items-center justify-between text-xs font-semibold">
                  <span>Notifications intelligentes ({coherenceIssues.length})</span>
                  <button onClick={() => setShowNotifs(false)}><X className="w-3.5 h-3.5" /></button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
                  {coherenceIssues.length === 0 ? (
                    <div className="p-4 text-center text-slate-500">Aucune alerte active.</div>
                  ) : (
                    coherenceIssues.slice(0, 8).map((iss) => (
                      <button
                        key={iss.id}
                        onClick={() => {
                          setShowNotifs(false);
                          setModuleId(iss.targetRoute);
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-slate-50 block"
                      >
                        <div className="font-semibold text-[#0F2137]">
                          <span className={iss.severity === 'critique' ? 'text-red-700 mr-1' : 'text-amber-700 mr-1'}>
                            {iss.severity === 'critique' ? '●' : '▲'}
                          </span>
                          {iss.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{iss.detail}</div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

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
