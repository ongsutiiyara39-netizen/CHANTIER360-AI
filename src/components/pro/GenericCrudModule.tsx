import React, { useMemo, useState } from 'react';
import { Plus, Search, FileSpreadsheet, Trash2, CheckCircle2, Edit3, X } from 'lucide-react';
import type { BusinessRecord, Project, RecordKind } from '../../types/domain';
import { formatFcfa } from '../../engines/calculations';
import { exportTableToExcel } from '../../engines/exports';

export interface FieldDef {
  key: string;
  label: string;
  type: 'text' | 'number' | 'date' | 'select' | 'textarea' | 'project' | 'reference';
  options?: string[];
  refKind?: RecordKind;
  required?: boolean;
  placeholder?: string;
}

export interface ColumnDef {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  format?: 'fcfa' | 'number' | 'text' | 'date';
}

interface GenericCrudModuleProps {
  title: string;
  subtitle: string;
  kind: RecordKind;
  codePrefix: string;
  records: BusinessRecord[];
  allRecords: BusinessRecord[];
  projects: Project[];
  activeProjectId: string;
  isDg: boolean;
  fields: FieldDef[];
  columns: ColumnDef[];
  statusOptions?: string[];
  requireProject?: boolean;
  onCreate: (input: { kind: RecordKind; projectId: string; code: string; status: string; payload: Record<string, unknown> }) => Promise<void>;
  onUpdate: (rec: BusinessRecord, patch: { code?: string; status?: string; payload?: Record<string, unknown> }) => Promise<void>;
  onDelete?: (rec: BusinessRecord) => Promise<void>;
  onValidateRecord?: (rec: BusinessRecord) => Promise<void>;
  extraHeaderAction?: React.ReactNode;
}

export const GenericCrudModule: React.FC<GenericCrudModuleProps> = ({
  title,
  subtitle,
  kind,
  codePrefix,
  records,
  allRecords,
  projects,
  activeProjectId,
  isDg,
  fields,
  columns,
  statusOptions = ['brouillon', 'en_attente', 'valide'],
  requireProject = false,
  onCreate,
  onUpdate,
  onDelete,
  onValidateRecord,
  extraHeaderAction,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('tous');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<BusinessRecord | null>(null);
  const [formProjectId, setFormProjectId] = useState(activeProjectId !== 'all' ? activeProjectId : projects[0]?.id || '');
  const [formCode, setFormCode] = useState('');
  const [formStatus, setFormStatus] = useState(statusOptions[0]);
  const [formValues, setFormValues] = useState<Record<string, unknown>>({});
  const [saving, setSaving] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter !== 'tous' && r.status !== statusFilter) return false;
      if (!q) return true;
      const hay = `${r.code} ${r.status} ${JSON.stringify(r.payload)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [records, search, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    const nextNum = records.length + 1;
    setFormCode(`${codePrefix}-${String(nextNum).padStart(3, '0')}`);
    setFormStatus(statusOptions[0]);
    setFormProjectId(activeProjectId !== 'all' ? activeProjectId : projects[0]?.id || '');
    const init: Record<string, unknown> = {};
    for (const f of fields) {
      init[f.key] = f.type === 'number' ? 0 : f.type === 'date' ? new Date().toISOString().slice(0, 10) : '';
    }
    setFormValues(init);
    setErrMsg(null);
    setShowModal(true);
  };

  const openEdit = (rec: BusinessRecord) => {
    setEditing(rec);
    setFormCode(rec.code);
    setFormStatus(rec.status);
    setFormProjectId(rec.projectId);
    setFormValues({ ...rec.payload });
    setErrMsg(null);
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    if (requireProject && !formProjectId) {
      setErrMsg('Veuillez sélectionner un chantier.');
      return;
    }
    setSaving(true);
    try {
      const cleaned: Record<string, unknown> = {};
      for (const f of fields) {
        const raw = formValues[f.key];
        cleaned[f.key] = f.type === 'number' ? Number(raw || 0) : String(raw ?? '');
      }
      if (kind === 'stock_movement') {
        const qty = Number(cleaned.qty || 0);
        const unitPrice = Number(cleaned.unitPrice || 0);
        cleaned.totalValue = qty * unitPrice;
      }
      if (kind === 'timesheet') {
        const days = Number(cleaned.days || 1);
        const rate = Number(cleaned.dailyRate || 0);
        cleaned.cost = days * rate;
      }
      if (kind === 'situation') {
        const prevQty = Number(cleaned.prevQty || 0);
        const cumQty = Number(cleaned.cumQty || 0);
        const pu = Number(cleaned.unitPrice || 0);
        const retPct = Number(cleaned.retentionPct || 5);
        const periodQty = Math.max(0, cumQty - prevQty);
        const periodAmount = periodQty * pu;
        cleaned.periodQty = periodQty;
        cleaned.periodAmount = periodAmount;
        cleaned.retentionAmount = Math.round((periodAmount * retPct) / 100);
        cleaned.netPayable = periodAmount - Number(cleaned.retentionAmount);
      }
      if (kind === 'subcontractor') {
        const contractAmt = Number(cleaned.contractAmount || 0);
        const retPct = Number(cleaned.retentionPct || 5);
        const paidAmt = Number(cleaned.paidAmount || 0);
        const retention = Math.round((contractAmt * retPct) / 100);
        cleaned.retentionAmount = retention;
        cleaned.balanceDue = Math.max(0, contractAmt - retention - paidAmt);
      }

      if (editing) {
        await onUpdate(editing, { code: formCode, status: formStatus, payload: cleaned });
      } else {
        await onCreate({ kind, projectId: formProjectId, code: formCode, status: formStatus, payload: cleaned });
      }
      setShowModal(false);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    exportTableToExcel(
      kind,
      title,
      ['Code', 'Chantier', 'Statut', ...columns.map((c) => c.label)],
      filtered.map((r) => [
        r.code,
        projectMap.get(r.projectId)?.name || 'Entreprise',
        r.status,
        ...columns.map((c) => {
          const val = r.payload[c.key];
          return typeof val === 'number' ? val : String(val ?? '');
        }),
      ])
    );
  };

  const formatCell = (val: unknown, fmt?: ColumnDef['format']) => {
    if (val === undefined || val === null || val === '') return '—';
    if (fmt === 'fcfa') return formatFcfa(Number(val));
    if (fmt === 'number') return Number(val).toLocaleString('fr-FR');
    return String(val);
  };

  const statusTextColor = (st: string) => {
    if (['valide', 'validee', 'paye', 'termine', 'cloture', 'resolu', 'livree', 'encaisse'].includes(st)) return 'text-emerald-700';
    if (['refuse', 'critique', 'en_retard', 'annule'].includes(st)) return 'text-red-700';
    return 'text-amber-700';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#0F2137]">{title}</h2>
          <p className="text-xs text-slate-600 mt-0.5">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {extraHeaderAction}
          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 text-[#0F2137] rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel
          </button>
          <button
            onClick={openCreate}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#EA580C] hover:bg-[#C2410C] text-white rounded-md whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" /> Nouveau
          </button>
        </div>
      </div>

      {/* Filters bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par code, libellé, référence..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-[#EA580C]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md text-xs">
          <button
            onClick={() => setStatusFilter('tous')}
            className={`px-2.5 py-1 rounded ${statusFilter === 'tous' ? 'bg-white shadow-sm font-medium text-[#0F2137]' : 'text-slate-600'}`}
          >
            Tous ({records.length})
          </button>
          {statusOptions.map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 rounded capitalize ${statusFilter === st ? 'bg-white shadow-sm font-medium text-[#0F2137]' : 'text-slate-600'}`}
            >
              {st.replace(/_/g, ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Data table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-3 py-2.5 text-left font-semibold">Code</th>
                {activeProjectId === 'all' && <th className="px-3 py-2.5 text-left font-semibold">Chantier</th>}
                {columns.map((c) => (
                  <th
                    key={c.key}
                    className={`px-3 py-2.5 font-semibold ${c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'}`}
                  >
                    {c.label}
                  </th>
                ))}
                <th className="px-3 py-2.5 text-left font-semibold">Statut</th>
                <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={columns.length + 4} className="px-4 py-10 text-center text-slate-500">
                    Aucun enregistrement pour ce module. Cliquez sur « Nouveau » pour commencer.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80">
                    <td className="px-3 py-2.5 font-mono text-[11px] font-medium text-[#0F2137] whitespace-nowrap">
                      {r.code}
                      {r.isDemo && <span className="ml-1.5 text-[10px] text-amber-700 font-sans">(Démo)</span>}
                    </td>
                    {activeProjectId === 'all' && (
                      <td className="px-3 py-2.5 text-slate-600 max-w-[160px] truncate">
                        {projectMap.get(r.projectId)?.name || 'Entreprise'}
                      </td>
                    )}
                    {columns.map((c) => (
                      <td
                        key={c.key}
                        className={`px-3 py-2.5 ${
                          c.align === 'right' ? 'text-right font-mono tabular-nums' : c.align === 'center' ? 'text-center' : 'text-left'
                        } text-slate-800 max-w-[240px] truncate`}
                      >
                        {formatCell(r.payload[c.key], c.format)}
                      </td>
                    ))}
                    <td className={`px-3 py-2.5 font-medium capitalize whitespace-nowrap ${statusTextColor(r.status)}`}>
                      {r.status.replace(/_/g, ' ')}
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {isDg && r.status !== 'valide' && r.status !== 'validee' && r.status !== 'paye' && statusOptions.includes('valide') && (
                          <button
                            onClick={async () => {
                              await onUpdate(r, { status: 'valide' });
                              if (onValidateRecord) await onValidateRecord(r);
                            }}
                            title="Valider"
                            className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        )}
                        <button onClick={() => openEdit(r)} title="Modifier" className="p-1 text-slate-500 hover:text-[#0F2137] rounded">
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {isDg && onDelete && kind !== 'audit_log' && (
                          <button onClick={() => onDelete(r)} title="Supprimer" className="p-1 text-slate-400 hover:text-red-600 rounded">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="bg-white rounded-lg border border-slate-200 w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 bg-[#0F2137] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">{editing ? `Modifier ${editing.code}` : `Nouveau — ${title}`}</h3>
              <button type="button" onClick={() => setShowModal(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              {errMsg && <div className="p-2.5 bg-red-50 border border-red-200 text-red-800 rounded">{errMsg}</div>}
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-slate-600 font-medium">Code unique</span>
                  <input value={formCode} onChange={(e) => setFormCode(e.target.value)} required className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded font-mono" />
                </label>
                <label className="block">
                  <span className="text-slate-600 font-medium">Statut</span>
                  <select value={formStatus} onChange={(e) => setFormStatus(e.target.value)} className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded capitalize">
                    {statusOptions.map((st) => <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>)}
                  </select>
                </label>
              </div>
              {projects.length > 0 && (
                <label className="block">
                  <span className="text-slate-600 font-medium">Chantier {requireProject ? '*' : '(optionnel)'}</span>
                  <select value={formProjectId} onChange={(e) => setFormProjectId(e.target.value)} required={requireProject} className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded">
                    {!requireProject && <option value="">Niveau entreprise (global)</option>}
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
                  </select>
                </label>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {fields.map((f) => (
                  <label key={f.key} className={`block ${f.type === 'textarea' ? 'sm:col-span-2' : ''}`}>
                    <span className="text-slate-600 font-medium">{f.label}{f.required ? ' *' : ''}</span>
                    {f.type === 'select' ? (
                      <select
                        required={f.required}
                        value={String(formValues[f.key] ?? '')}
                        onChange={(e) => setFormValues({ ...formValues, [f.key]: e.target.value })}
                        className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded"
                      >
                        <option value="">Sélectionner...</option>
                        {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : f.type === 'reference' ? (
                      <select
                        required={f.required}
                        value={String(formValues[f.key] ?? '')}
                        onChange={(e) => setFormValues({ ...formValues, [f.key]: e.target.value })}
                        className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded"
                      >
                        <option value="">Aucun / Sélectionner...</option>
                        {allRecords
                          .filter((ar) => ar.kind === f.refKind)
                          .map((ar) => (
                            <option key={ar.id} value={ar.code}>
                              {ar.code} — {String(ar.payload.name || ar.payload.title || ar.payload.designation || ar.payload.supplier || '')}
                            </option>
                          ))}
                      </select>
                    ) : f.type === 'textarea' ? (
                      <textarea
                        rows={3}
                        required={f.required}
                        value={String(formValues[f.key] ?? '')}
                        placeholder={f.placeholder}
                        onChange={(e) => setFormValues({ ...formValues, [f.key]: e.target.value })}
                        className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded"
                      />
                    ) : (
                      <input
                        type={f.type}
                        step={f.type === 'number' ? 'any' : undefined}
                        required={f.required}
                        value={f.type === 'number' ? String(formValues[f.key] ?? 0) : String(formValues[f.key] ?? '')}
                        placeholder={f.placeholder}
                        onChange={(e) => setFormValues({ ...formValues, [f.key]: f.type === 'number' ? Number(e.target.value) : e.target.value })}
                        className={`mt-1 w-full px-2.5 py-2 border border-slate-300 rounded ${f.type === 'number' ? 'font-mono tabular-nums' : ''}`}
                      />
                    )}
                  </label>
                ))}
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-[#0F2137]">
                Annuler
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold bg-[#EA580C] hover:bg-[#C2410C] text-white rounded disabled:opacity-50">
                {saving ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
