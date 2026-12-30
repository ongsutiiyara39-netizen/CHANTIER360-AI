import React, { useMemo, useState } from 'react';
import { ArrowLeft, CalendarRange, ClipboardList, MessageSquare, Package, ShieldCheck, Wallet, UserCheck } from 'lucide-react';
import type { BusinessRecord, Project } from '../../types/domain';
import { computeFinancialSummary, computeWeightedProjectProgress, formatFcfa } from '../../engines/calculations';

interface ProjectDetailViewProps {
  project: Project;
  records: BusinessRecord[];
  isDg: boolean;
  onBack: () => void;
  onNavigate: (moduleId: string) => void;
  onReassignChef: (projectId: string, newEmail: string, oldEmail: string) => Promise<void>;
  onUpdateStatus: (projectId: string, status: Project['status']) => Promise<void>;
}

export const ProjectDetailView: React.FC<ProjectDetailViewProps> = ({
  project,
  records,
  isDg,
  onBack,
  onNavigate,
  onReassignChef,
  onUpdateStatus,
}) => {
  const [chefEmail, setChefEmail] = useState(project.assignedChefEmail || '');
  const [savingChef, setSavingChef] = useState(false);

  const projRecords = useMemo(
    () => records.filter((r) => r.projectId === project.id),
    [records, project.id]
  );

  const fin = useMemo(
    () => computeFinancialSummary(projRecords, [project]),
    [projRecords, project]
  );

  const progress = useMemo(
    () => computeWeightedProjectProgress(project.id, records),
    [project.id, records]
  );

  const financialPct = project.initialBudget > 0 ? Math.min(100, Math.round((fin.paid / project.initialBudget) * 100)) : 0;

  const logs = projRecords.filter((r) => r.kind === 'daily_log').slice(0, 5);
  const incidents = projRecords.filter((r) => (r.kind === 'incident' || r.kind === 'inspection') && r.status !== 'cloture' && r.status !== 'resolu');
  const chefHistory = records.filter(
    (r) => r.kind === 'audit_log' && String(r.payload.projectId || '') === project.id && String(r.payload.action || '').includes('Réaffectation')
  );

  const handleSaveChef = async (e: React.FormEvent) => {
    e.preventDefault();
    if (chefEmail.trim() === (project.assignedChefEmail || '')) return;
    setSavingChef(true);
    try {
      await onReassignChef(project.id, chefEmail.trim(), project.assignedChefEmail || '');
    } finally {
      setSavingChef(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <button onClick={onBack} className="text-xs font-medium text-slate-600 hover:text-[#0F2137] inline-flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" /> Retour aux chantiers
          </button>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="font-mono text-xs text-slate-500">{project.code}</span>
            <h1 className="text-2xl font-bold text-[#0F2137]">{project.name}</h1>
            {project.isDemo && <span className="text-xs text-amber-700 font-medium">(Démo)</span>}
          </div>
          <p className="text-xs text-slate-600">
            {project.location || 'Localisation non précisée'}
            {project.startDate ? ` · Démarrage : ${project.startDate}` : ''}
            {project.endDate ? ` · Fin contractuelle : ${project.endDate}` : ''}
          </p>
        </div>

        {isDg && (
          <select
            value={project.status}
            onChange={(e) => onUpdateStatus(project.id, e.target.value as Project['status'])}
            className="text-xs px-3 py-2 border border-slate-300 rounded-md bg-white font-semibold text-[#0F2137]"
          >
            <option value="en_attente">En attente</option>
            <option value="en_cours">En cours</option>
            <option value="en_retard">En retard</option>
            <option value="termine">Terminé</option>
            <option value="archive">Archivé</option>
          </select>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-slate-500">Marché / Budget initial</div>
          <div className="text-lg font-bold font-mono tabular-nums text-[#0F2137] mt-1">{formatFcfa(project.contractAmount)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Budget : {formatFcfa(project.initialBudget)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-slate-500">Engagé / Reste à engager</div>
          <div className="text-lg font-bold font-mono tabular-nums text-[#0F2137] mt-1">{formatFcfa(fin.engaged)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Reste : {formatFcfa(fin.budgetRemaining)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-slate-500">Payé / Constaté</div>
          <div className="text-lg font-bold font-mono tabular-nums text-[#0F2137] mt-1">{formatFcfa(fin.paid)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Constaté : {formatFcfa(fin.constate)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-slate-500">Avancement physique vs financier</div>
          <div className="text-lg font-bold font-mono tabular-nums text-[#EA580C] mt-1">
            {progress.progressPct}% <span className="text-slate-400 font-normal">/</span> <span className="text-[#0F2137]">{financialPct}%</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {progress.method === 'pondere_ds' ? 'Pondéré par déboursé sec' : progress.method === 'taches' ? 'Basé sur les tâches' : 'Aucune donnée d’avancement'}
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="flex flex-wrap gap-2 text-xs">
        <QuickBtn icon={<Wallet className="w-3.5 h-3.5" />} label="Dépenses & Finances" onClick={() => onNavigate('finances')} />
        <QuickBtn icon={<Package className="w-3.5 h-3.5" />} label="Stocks & PMP" onClick={() => onNavigate('materials')} />
        <QuickBtn icon={<ClipboardList className="w-3.5 h-3.5" />} label="Suivi journalier" onClick={() => onNavigate('daily_logs')} />
        <QuickBtn icon={<CalendarRange className="w-3.5 h-3.5" />} label="Planning Gantt" onClick={() => onNavigate('planning')} />
        <QuickBtn icon={<ShieldCheck className="w-3.5 h-3.5" />} label="Qualité & Incidents" onClick={() => onNavigate('incidents')} />
        <QuickBtn icon={<MessageSquare className="w-3.5 h-3.5" />} label="Messagerie chantier" onClick={() => onNavigate('messaging')} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chef chantier assignment + history */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="font-bold text-[#0F2137] flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#EA580C]" /> Affectation du Chef chantier & historique
          </div>
          {isDg ? (
            <form onSubmit={handleSaveChef} className="flex gap-2">
              <input
                type="email"
                value={chefEmail}
                onChange={(e) => setChefEmail(e.target.value)}
                placeholder="e-mail Google du chef chantier"
                className="flex-1 px-3 py-2 border border-slate-300 rounded"
              />
              <button
                type="submit"
                disabled={savingChef}
                className="px-4 py-2 bg-[#0F2137] hover:bg-[#1E3A5F] text-white font-semibold rounded disabled:opacity-50"
              >
                {savingChef ? '...' : 'Affecter'}
              </button>
            </form>
          ) : (
            <div className="text-slate-700">Chef chantier actuel : <strong>{project.assignedChefEmail || 'Non affecté'}</strong></div>
          )}
          {chefHistory.length > 0 && (
            <div className="border-t border-slate-100 pt-2 space-y-1">
              <div className="text-[11px] font-semibold text-slate-500">Historique des réaffectations</div>
              {chefHistory.map((h) => (
                <div key={h.id} className="text-[11px] text-slate-600 flex justify-between gap-2">
                  <span>{String(h.payload.action || '')}</span>
                  <span className="font-mono text-slate-400 shrink-0">{String(h.payload.date || '')}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Open alerts / incidents */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5 text-xs">
          <div className="font-bold text-[#0F2137]">Incidents & actions ouvertes ({incidents.length})</div>
          {incidents.length === 0 ? (
            <div className="text-slate-500 py-4 text-center">Aucun incident ou non-conformité ouverte sur ce chantier.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {incidents.slice(0, 5).map((inc) => (
                <div key={inc.id} className="py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-800 truncate">{String(inc.payload.title || inc.code)}</span>
                  <span className={`font-medium shrink-0 ${String(inc.payload.severity) === 'critique' ? 'text-red-700' : 'text-amber-700'}`}>
                    {String(inc.payload.severity || inc.status)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent daily logs */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between text-xs">
          <span className="font-bold text-[#0F2137]">Derniers journaux de chantier ({logs.length})</span>
          <button onClick={() => onNavigate('daily_logs')} className="text-[#EA580C] font-medium hover:underline">Voir tout →</button>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          {logs.length === 0 ? (
            <div className="p-6 text-center text-slate-500">Aucun rapport journalier saisi pour ce chantier.</div>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-[11px] text-slate-500 mr-2">{String(l.payload.date || '')}</span>
                  <span className="font-medium text-[#0F2137]">{String(l.payload.activity || l.code)}</span>
                  {l.payload.weather ? <span className="text-slate-500"> · {String(l.payload.weather)}</span> : null}
                </div>
                <div className="text-slate-600 font-mono text-[11px]">
                  Effectif : {String(l.payload.headcount || 0)} · Qté : {String(l.payload.qtyDone || 0)}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

const QuickBtn: React.FC<{ icon: React.ReactNode; label: string; onClick: () => void }> = ({ icon, label, onClick }) => (
  <button
    onClick={onClick}
    className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:border-[#EA580C] hover:text-[#EA580C] text-[#0F2137] rounded-md font-medium transition-colors"
  >
    {icon} {label}
  </button>
);
