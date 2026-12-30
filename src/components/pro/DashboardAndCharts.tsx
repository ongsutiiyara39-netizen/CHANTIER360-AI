import React, { useMemo } from 'react';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend
} from 'recharts';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import type { BusinessRecord, Project } from '../../types/domain';
import {
  computeFinancialSummary, computeMaterialStockAndPmp,
  computeWeightedProjectProgress, formatFcfa, runCoherenceChecks
} from '../../engines/calculations';

interface DashboardProps {
  projects: Project[];
  records: BusinessRecord[];
  isDg: boolean;
  onNavigate: (moduleId: string) => void;
  onLoadDemo?: () => void;
  demoLoading?: boolean;
}

export const DashboardAndCharts: React.FC<DashboardProps> = ({
  projects,
  records,
  isDg,
  onNavigate,
  onLoadDemo,
  demoLoading,
}) => {
  const fin = useMemo(() => computeFinancialSummary(records, projects), [records, projects]);
  const issues = useMemo(() => runCoherenceChecks(records, projects), [records, projects]);

  const stockRows = useMemo(
    () =>
      computeMaterialStockAndPmp(
        records.filter((r) => r.kind === 'material'),
        records.filter((r) => r.kind === 'delivery'),
        records.filter((r) => r.kind === 'stock_movement')
      ),
    [records]
  );

  const counts = useMemo(
    () => ({
      total: projects.length,
      enCours: projects.filter((p) => p.status === 'en_cours').length,
      enRetard: projects.filter((p) => p.status === 'en_retard').length,
      termines: projects.filter((p) => p.status === 'termine').length,
      enAttente: projects.filter((p) => p.status === 'en_attente').length,
      ouvriers: records.filter((r) => r.kind === 'employee').length,
      tachesRetard: records.filter((r) => {
        if (r.kind !== 'task') return false;
        const end = String(r.payload.endDate || '');
        return end && end < new Date().toISOString().slice(0, 10) && Number(r.payload.progress || 0) < 100;
      }).length,
      stocksAlerte: stockRows.filter((s) => s.status !== 'ok').length,
      daAttente: records.filter((r) => r.kind === 'purchase_request' && r.status === 'en_attente').length,
    }),
    [projects, records, stockRows]
  );

  const financialChart = useMemo(
    () => [
      { label: 'Budget', montant: fin.totalBudget },
      { label: 'Engagé', montant: fin.engaged },
      { label: 'Payé', montant: fin.paid },
      { label: 'Constaté', montant: fin.constate },
      { label: 'Recettes', montant: fin.collected },
    ],
    [fin]
  );

  const monthlySeries = useMemo(() => {
    const map = new Map<string, { month: string; depenses: number; recettes: number }>();
    for (const e of records.filter((r) => r.kind === 'expense' && r.status !== 'refuse')) {
      const m = String(e.payload.date || '').slice(0, 7);
      if (!m) continue;
      const cur = map.get(m) || { month: m, depenses: 0, recettes: 0 };
      cur.depenses += Number(e.payload.amount || 0);
      map.set(m, cur);
    }
    for (const rev of records.filter((r) => r.kind === 'revenue' && r.status !== 'annule')) {
      const m = String(rev.payload.date || '').slice(0, 7);
      if (!m) continue;
      const cur = map.get(m) || { month: m, depenses: 0, recettes: 0 };
      cur.recettes += Number(rev.payload.amount || 0);
      map.set(m, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month)).slice(-8);
  }, [records]);

  const categoryChart = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of records.filter((x) => x.kind === 'expense' && x.status !== 'refuse')) {
      const cat = String(r.payload.category || 'Divers');
      map.set(cat, (map.get(cat) || 0) + Number(r.payload.amount || 0));
    }
    return Array.from(map.entries())
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [records]);

  const projectProgress = useMemo(() => {
    return projects.slice(0, 6).map((p) => {
      const weighted = computeWeightedProjectProgress(p.id, records);
      const paid = records
        .filter((r) => r.kind === 'expense' && r.projectId === p.id && (r.status === 'paye' || r.status === 'valide'))
        .reduce((s, e) => s + Number(e.payload.amount || 0), 0);
      return {
        name: p.name.slice(0, 20),
        physique: weighted.progressPct,
        financier: p.initialBudget > 0 ? Math.min(100, Math.round((paid / p.initialBudget) * 100)) : 0,
      };
    });
  }, [projects, records]);

  const materialChart = useMemo(() => {
    return stockRows
      .slice()
      .sort((a, b) => b.validatedOut - a.validatedOut)
      .slice(0, 6)
      .map((s) => ({ name: s.name.slice(0, 18), dispo: s.available, sorties: s.validatedOut }));
  }, [stockRows]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2137]">Tableau de bord</h1>
          <p className="text-xs text-slate-600 mt-0.5">
            {isDg ? 'Vue globale consolidée de votre entreprise et de tous ses chantiers.' : 'Suivi opérationnel de votre chantier affecté.'}
          </p>
        </div>
        {isDg && projects.length === 0 && onLoadDemo && (
          <button
            onClick={onLoadDemo}
            disabled={demoLoading}
            className="px-4 py-2 text-xs font-semibold bg-[#0F2137] hover:bg-[#1E3A5F] text-white rounded-md disabled:opacity-50"
          >
            {demoLoading ? 'Chargement...' : 'Charger un chantier de démonstration (identifié)'}
          </button>
        )}
      </div>

      {/* KPI Cards Row 1 (§3.1) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Chantiers actifs" value={`${counts.enCours} / ${counts.total}`} sub={`${counts.enRetard} en retard · ${counts.termines} terminé(s) · ${counts.enAttente} en attente`} />
        <KpiCard label="Budget prévisionnel" value={formatFcfa(fin.totalBudget)} sub={`Marchés : ${formatFcfa(fin.totalContract)}`} />
        <KpiCard label="Engagé / Payé" value={formatFcfa(fin.engaged)} sub={`Payé : ${formatFcfa(fin.paid)} · Constaté : ${formatFcfa(fin.constate)}`} />
        <KpiCard
          label="Solde de trésorerie"
          value={formatFcfa(fin.treasuryBalance)}
          sub={`Recettes : ${formatFcfa(fin.collected)}`}
          accent={fin.treasuryBalance < 0 ? 'red' : 'orange'}
        />
      </div>

      {/* KPI Strip Row 2 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiCard label="Ouvriers enregistrés" value={String(counts.ouvriers)} sub="Sans compte requis (§2.3)" />
        <KpiCard label="Tâches en retard" value={String(counts.tachesRetard)} sub="Échéance dépassée < 100%" accent={counts.tachesRetard > 0 ? 'red' : undefined} />
        <KpiCard label="Alertes stock" value={String(counts.stocksAlerte)} sub={`${stockRows.length} matériau(x) suivis au PMP`} accent={counts.stocksAlerte > 0 ? 'orange' : undefined} />
        <KpiCard label="Demandes d’achat (DA)" value={String(counts.daAttente)} sub="En attente de validation DG" />
      </div>

      {/* Charts (§3.2) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-sm font-semibold text-[#0F2137] mb-3">Budget vs Engagé, Payé, Constaté & Recettes</div>
          <div className="h-[230px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={financialChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(val) => formatFcfa(Number(val))} />
                <Bar dataKey="montant" fill="#0F2137" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-sm font-semibold text-[#0F2137] mb-3">
            {monthlySeries.length > 0 ? 'Évolution mensuelle : dépenses vs recettes' : 'Avancement physique pondéré vs financier (%)'}
          </div>
          <div className="h-[230px]">
            {monthlySeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(val) => formatFcfa(Number(val))} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="recettes" name="Recettes" stroke="#0F2137" strokeWidth={2} />
                  <Line type="monotone" dataKey="depenses" name="Dépenses" stroke="#EA580C" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={projectProgress}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: '#64748B' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="physique" name="Physique %" fill="#0F2137" />
                  <Bar dataKey="financier" name="Financier %" fill="#EA580C" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-sm font-semibold text-[#0F2137] mb-3">Répartition des dépenses par catégorie</div>
          <div className="h-[220px]">
            {categoryChart.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChart} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" tick={{ fontSize: 10, fill: '#64748B' }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: '#334155' }} />
                  <Tooltip formatter={(val) => formatFcfa(Number(val))} />
                  <Bar dataKey="total" fill="#EA580C" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Aucune dépense enregistrée.</div>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-sm font-semibold text-[#0F2137] mb-3">
            {materialChart.length > 0 ? 'Stock disponible & consommations matériaux' : 'Avancement physique vs financier'}
          </div>
          <div className="h-[220px]">
            {materialChart.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={materialChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748B' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="dispo" name="Disponible" fill="#0F2137" />
                  <Bar dataKey="sorties" name="Sorties" fill="#EA580C" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">Aucun matériau enregistré.</div>
            )}
          </div>
        </div>
      </div>

      {/* Coherence Alerts (§3.3) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div className="text-sm font-semibold text-[#0F2137] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#EA580C]" /> Alertes & contrôles automatiques ({issues.length})
          </div>
          <button onClick={() => onNavigate('controls')} className="text-xs font-medium text-[#EA580C] hover:underline flex items-center gap-1">
            Tout voir <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="divide-y divide-slate-100">
          {issues.length === 0 ? (
            <div className="px-4 py-6 text-xs text-slate-500 text-center">
              Aucune anomalie détectée dans les données enregistrées actuellement.
            </div>
          ) : (
            issues.slice(0, 6).map((iss) => (
              <div key={iss.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-[#0F2137]">
                    <span className={iss.severity === 'critique' ? 'text-red-700 mr-2' : iss.severity === 'avertissement' ? 'text-amber-700 mr-2' : 'text-slate-500 mr-2'}>
                      {iss.severity.toUpperCase()}
                    </span>
                    {iss.title}
                  </div>
                  <div className="text-slate-500 truncate">{iss.detail}</div>
                  <div className="text-[11px] text-[#0F2137]/80 mt-0.5 truncate">Action recommandée : {iss.recommendedAction}</div>
                </div>
                <button
                  onClick={() => onNavigate(iss.targetRoute)}
                  className="text-xs font-medium text-[#0F2137] hover:text-[#EA580C] whitespace-nowrap shrink-0"
                >
                  Ouvrir →
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

const KpiCard: React.FC<{ label: string; value: string; sub: string; accent?: 'orange' | 'red' }> = ({ label, value, sub, accent }) => (
  <div className="bg-white border border-slate-200 rounded-lg p-4">
    <div className="text-xs text-slate-500">{label}</div>
    <div className={`text-xl font-bold font-mono tabular-nums mt-1 ${accent === 'red' ? 'text-red-700' : accent === 'orange' ? 'text-[#EA580C]' : 'text-[#0F2137]'}`}>
      {value}
    </div>
    <div className="text-[11px] text-slate-500 mt-1 truncate">{sub}</div>
  </div>
);

