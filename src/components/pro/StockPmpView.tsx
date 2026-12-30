import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, AlertTriangle, Package, X } from 'lucide-react';
import type { BusinessRecord, Project, RecordKind } from '../../types/domain';
import { computeMaterialStockAndPmp, formatFcfa, formatNum } from '../../engines/calculations';
import { GenericCrudModule } from './GenericCrudModule';

interface StockPmpViewProps {
  materials: BusinessRecord[];
  deliveries: BusinessRecord[];
  movements: BusinessRecord[];
  allRecords: BusinessRecord[];
  projects: Project[];
  activeProjectId: string;
  isDg: boolean;
  onCreate: (input: { kind: RecordKind; projectId: string; code: string; status: string; payload: Record<string, unknown> }) => Promise<void>;
  onUpdate: (rec: BusinessRecord, patch: { code?: string; status?: string; payload?: Record<string, unknown> }) => Promise<void>;
  onDelete: (rec: BusinessRecord) => Promise<void>;
}

export const StockPmpView: React.FC<StockPmpViewProps> = ({
  materials,
  deliveries,
  movements,
  allRecords,
  projects,
  activeProjectId,
  isDg,
  onCreate,
  onUpdate,
  onDelete,
}) => {
  const [showTransfer, setShowTransfer] = useState(false);
  const [matCode, setMatCode] = useState('');
  const [sourceProjId, setSourceProjId] = useState(projects[0]?.id || '');
  const [destProjId, setDestProjId] = useState(projects[1]?.id || projects[0]?.id || '');
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const stockRows = useMemo(
    () => computeMaterialStockAndPmp(materials, deliveries, movements),
    [materials, deliveries, movements]
  );

  const totalStockValue = stockRows.reduce((s, r) => s + r.stockValue, 0);
  const alertCount = stockRows.filter((r) => r.status !== 'ok').length;

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matCode || !sourceProjId || !destProjId || sourceProjId === destProjId || qty <= 0) return;
    setBusy(true);
    setMsg('');
    try {
      const mat = stockRows.find((r) => r.code === matCode);
      const pmp = mat?.pmpUnitPrice || 0;
      const transferId = `TRF-${Date.now().toString().slice(-6)}`;
      const today = new Date().toISOString().slice(0, 10);
      const srcName = projects.find((p) => p.id === sourceProjId)?.code || sourceProjId;
      const dstName = projects.find((p) => p.id === destProjId)?.code || destProjId;

      await onCreate({
        kind: 'stock_movement',
        projectId: sourceProjId,
        code: `${transferId}-S`,
        status: 'valide',
        payload: {
          date: today,
          type: 'sortie',
          materialCode: matCode,
          qty: Number(qty),
          unitPrice: pmp,
          totalValue: Math.round(Number(qty) * pmp),
          transferId,
          lot: `Transfert vers ${dstName}`,
        },
      });
      await onCreate({
        kind: 'stock_movement',
        projectId: destProjId,
        code: `${transferId}-E`,
        status: 'valide',
        payload: {
          date: today,
          type: 'entree',
          materialCode: matCode,
          qty: Number(qty),
          unitPrice: pmp,
          totalValue: Math.round(Number(qty) * pmp),
          transferId,
          lot: `Transfert depuis ${srcName}`,
        },
      });
      setMsg(`Transfert ${transferId} enregistré (sortie ${srcName} + entrée ${dstName}).`);
      setShowTransfer(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-slate-500">Références matériaux</div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#0F2137] mt-1">{stockRows.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-slate-500">Valeur totale du stock (PMP)</div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#0F2137] mt-1">{formatFcfa(totalStockValue)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-slate-500">Alertes seuil / ruptures</div>
          <div className={`text-xl font-bold font-mono tabular-nums mt-1 ${alertCount > 0 ? 'text-[#EA580C]' : 'text-emerald-700'}`}>
            {alertCount}
          </div>
        </div>
      </div>

      {msg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded text-xs">{msg}</div>
      )}

      {/* Live PMP & Available Stock Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#0F2137] flex items-center gap-2">
              <Package className="w-4 h-4 text-[#EA580C]" /> État calculé des stocks & Prix Moyen Pondéré (PMP)
            </h3>
            <p className="text-[11px] text-slate-500">
              Disponible = initial + entrées validées − sorties validées ± ajustements d’inventaire.
            </p>
          </div>
          {isDg && projects.length >= 2 && stockRows.length > 0 && (
            <button
              onClick={() => {
                setMatCode(stockRows[0]?.code || '');
                setSourceProjId(projects[0]?.id || '');
                setDestProjId(projects[1]?.id || '');
                setQty(1);
                setShowTransfer(true);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0F2137] hover:bg-[#1E3A5F] text-white rounded-md"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" /> Transfert inter-chantiers
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-3 py-2 text-left font-semibold">Code</th>
                <th className="px-3 py-2 text-left font-semibold">Matériau</th>
                <th className="px-3 py-2 text-right font-semibold">Initial</th>
                <th className="px-3 py-2 text-right font-semibold">Entrées</th>
                <th className="px-3 py-2 text-right font-semibold">Sorties</th>
                <th className="px-3 py-2 text-right font-semibold">Disponible</th>
                <th className="px-3 py-2 text-right font-semibold">PMP unitaire</th>
                <th className="px-3 py-2 text-right font-semibold">Valeur stock</th>
                <th className="px-3 py-2 text-left font-semibold">État</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {stockRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                    Ajoutez vos matériaux dans le référentiel ci-dessous pour activer le calcul automatique du stock et du PMP.
                  </td>
                </tr>
              ) : (
                stockRows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-mono text-[11px] font-medium text-[#0F2137]">{r.code}</td>
                    <td className="px-3 py-2 font-medium text-slate-800">
                      {r.name}
                      {r.abnormalConsumption && (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] text-amber-700" title="Consommation 30j élevée">
                          <AlertTriangle className="w-3 h-3" /> Conso élevée
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{formatNum(r.initialStock, 1)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-700">+{formatNum(r.validatedIn, 1)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">−{formatNum(r.validatedOut, 1)}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-[#0F2137]">
                      {formatNum(r.available, 1)} <span className="font-normal text-slate-500">{r.unit}</span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{formatFcfa(r.pmpUnitPrice)}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-medium">{formatFcfa(r.stockValue)}</td>
                    <td className={`px-3 py-2 font-semibold capitalize ${
                      r.status === 'negatif' || r.status === 'rupture' ? 'text-red-700' : r.status === 'alerte' ? 'text-amber-700' : 'text-emerald-700'
                    }`}>
                      {r.status === 'negatif' ? 'Négatif' : r.status === 'rupture' ? 'Rupture' : r.status === 'alerte' ? 'Seuil bas' : 'Normal'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reference CRUD */}
      <GenericCrudModule
        title="Référentiel Matériaux (MAT)"
        subtitle="Codes uniques, prix de référence, stock initial et seuils d’alerte."
        kind="material"
        codePrefix="MAT"
        records={materials}
        allRecords={allRecords}
        projects={projects}
        activeProjectId={activeProjectId}
        isDg={isDg}
        fields={[
          { key: 'name', label: 'Désignation', type: 'text', required: true },
          { key: 'category', label: 'Catégorie', type: 'text' },
          { key: 'unit', label: 'Unité', type: 'select', options: ['sac', 'm3', 'm2', 'ml', 'u', 'kg', 't', 'l'] },
          { key: 'unitPrice', label: 'Prix réf. (FCFA)', type: 'number', required: true },
          { key: 'initialStock', label: 'Stock initial', type: 'number' },
          { key: 'minStock', label: 'Seuil d’alerte', type: 'number' },
          { key: 'supplier', label: 'Fournisseur habituel', type: 'reference', refKind: 'supplier' },
        ]}
        columns={[
          { key: 'name', label: 'Matériau' },
          { key: 'category', label: 'Catégorie' },
          { key: 'unit', label: 'Unité', align: 'center' },
          { key: 'unitPrice', label: 'PU réf.', align: 'right', format: 'fcfa' },
          { key: 'minStock', label: 'Seuil', align: 'right', format: 'number' },
        ]}
        statusOptions={['actif', 'rupture']}
        onCreate={onCreate}
        onUpdate={onUpdate}
        onDelete={onDelete}
      />

      {/* Inter-site transfer modal */}
      {showTransfer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleTransfer} className="bg-white rounded-lg border border-slate-200 w-full max-w-md overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 bg-[#0F2137] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">Transfert de matériau inter-chantiers</h3>
              <button type="button" onClick={() => setShowTransfer(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600">Crée automatiquement une sortie sur le chantier source et une entrée sur le chantier destinataire liées par un même identifiant <code>TRF-xxx</code>.</p>
              <label className="block">
                <span className="text-slate-600 font-medium">Matériau *</span>
                <select required value={matCode} onChange={(e) => setMatCode(e.target.value)} className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded">
                  {stockRows.map((s) => (
                    <option key={s.code} value={s.code}>{s.code} — {s.name} (disp. {s.available} {s.unit})</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-slate-600 font-medium">Chantier source *</span>
                <select required value={sourceProjId} onChange={(e) => setSourceProjId(e.target.value)} className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded">
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-slate-600 font-medium">Chantier destinataire *</span>
                <select required value={destProjId} onChange={(e) => setDestProjId(e.target.value)} className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded">
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-slate-600 font-medium">Quantité à transférer *</span>
                <input type="number" step="any" min="0.01" required value={qty} onChange={(e) => setQty(Number(e.target.value))} className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded font-mono" />
              </label>
              {sourceProjId === destProjId && (
                <div className="text-red-700 text-[11px]">Le chantier source et le chantier destinataire doivent être différents.</div>
              )}
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setShowTransfer(false)} className="px-3 py-1.5 text-xs text-slate-600">Annuler</button>
              <button type="submit" disabled={busy || sourceProjId === destProjId} className="px-4 py-1.5 text-xs font-semibold bg-[#EA580C] text-white rounded disabled:opacity-50">
                {busy ? 'Transfert...' : 'Valider le transfert'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
