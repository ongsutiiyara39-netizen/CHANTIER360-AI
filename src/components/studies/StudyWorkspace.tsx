import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Check, FileSpreadsheet, FileText, RefreshCw, AlertTriangle } from 'lucide-react';
import type { CadPlan, MaterialRef, MetreLine, UnitType, WorkItemStudy } from '../../types/domain';
import { calculateDqe, calculateMetreLine, formatFcfa, formatNum, syncMetreToWorkItems } from '../../engines/calculations';
import { exportDqeToPdf, exportStudyToExcel } from '../../engines/exports';
import { LOTS_REFERENCE, UNIT_OPTIONS } from '../../data/beninCatalog';

interface StudyWorkspaceProps {
  title: string;
  clientLabel: string;
  location: string;
  tvaRate: number;
  plan?: CadPlan;
  materials: MaterialRef[];
  metreLines: MetreLine[];
  workItems: WorkItemStudy[];
  onChangeMetre: (lines: MetreLine[]) => void;
  onChangeWorkItems: (items: WorkItemStudy[]) => void;
  onChangeMaterials: (mats: MaterialRef[]) => void;
  onChangeMeta?: (patch: { title?: string; clientLabel?: string; location?: string; tvaRate?: number }) => void;
  initialTab?: 'metre' | 'compositions' | 'debourse' | 'dqe' | 'materiaux';
}

export const StudyWorkspace: React.FC<StudyWorkspaceProps> = ({
  title,
  clientLabel,
  location,
  tvaRate,
  plan,
  materials,
  metreLines,
  workItems,
  onChangeMetre,
  onChangeWorkItems,
  onChangeMaterials,
  onChangeMeta,
  initialTab = 'metre',
}) => {
  const [tab, setTab] = useState<'metre' | 'compositions' | 'debourse' | 'dqe' | 'materiaux'>(initialTab);
  const [selectedWiId, setSelectedWiId] = useState<string>(workItems[0]?.id || '');

  const dqe = useMemo(() => calculateDqe(workItems, tvaRate), [workItems, tvaRate]);

  const warnings = useMemo(() => {
    const out: string[] = [];
    for (const m of metreLines) {
      if (m.netQty <= 0) out.push(`${m.workItemCode} (${m.designation}) : quantité nette nulle.`);
      if (m.status === 'estime') out.push(`${m.workItemCode} (${m.designation}) : estimation à vérifier sur plan.`);
    }
    for (const l of dqe.lines) {
      if (l.qty > 0 && l.debourseSecUnit <= 0) out.push(`${l.workItemCode} : déboursé sec nul.`);
    }
    return out;
  }, [metreLines, dqe.lines]);

  const handleSyncToDqe = () => {
    onChangeWorkItems(syncMetreToWorkItems(metreLines, workItems));
  };

  const handleAddMetreLine = () => {
    const firstWi = workItems[0];
    const line: MetreLine = {
      id: `m-${Date.now()}`,
      workItemCode: firstWi?.code || 'OUV-001',
      lot: firstWi?.lot || LOTS_REFERENCE[3],
      designation: firstWi?.designation || 'Nouvel ouvrage',
      location: 'À préciser',
      unit: (firstWi?.unit || 'm2') as UnitType,
      length: 0,
      width: 0,
      height: 0,
      count: 1,
      coefficient: 1,
      deductionArea: 0,
      computedQty: 0,
      netQty: 0,
      formula: 'Dimensions à renseigner',
      mode: 'manuel',
      status: 'a_verifier',
      sourceNote: 'Saisie manuelle',
    };
    onChangeMetre([...metreLines, line]);
  };

  const updateMetre = (id: string, patch: Partial<MetreLine>) => {
    onChangeMetre(
      metreLines.map((line) => {
        if (line.id !== id) return line;
        const merged = { ...line, ...patch };
        const calc = calculateMetreLine({
          unit: merged.unit,
          length: merged.length,
          width: merged.width,
          height: merged.height,
          thickness: merged.thickness,
          count: merged.count,
          deductionArea: merged.deductionArea,
          coefficient: merged.coefficient,
          directQty: merged.directQty,
        });
        return {
          ...merged,
          computedQty: calc.computedQty,
          netQty: calc.netQty,
          formula: calc.formula,
        };
      })
    );
  };

  const handleAddWorkItem = () => {
    const idx = workItems.length + 1;
    const wi: WorkItemStudy = {
      id: `wi-${Date.now()}`,
      code: `OUV-${String(idx).padStart(3, '0')}`,
      lot: LOTS_REFERENCE[3],
      designation: 'Nouvel ouvrage personnalisé',
      unit: 'm2',
      qty: 1,
      materials: [],
      laborCostPerUnit: 1500,
      equipmentCostPerUnit: 200,
      subcontractCostPerUnit: 0,
      transportCostPerUnit: 300,
      otherDirectPerUnit: 0,
      siteOverheadPct: 8,
      generalOverheadPct: 6,
      marginPct: 12,
      source: 'Saisie utilisateur',
    };
    onChangeWorkItems([...workItems, wi]);
    setSelectedWiId(wi.id);
  };

  const selectedWi = workItems.find((w) => w.id === selectedWiId) || workItems[0] || null;

  const updateMaterialPrice = (matId: string, price: number) => {
    const mat = materials.find((m) => m.id === matId);
    if (!mat) return;
    onChangeMaterials(
      materials.map((m) =>
        m.id === matId
          ? {
              ...m,
              unitPrice: price,
              priceDate: new Date().toISOString().slice(0, 10),
              priceHistory: [...(m.priceHistory || []), { date: m.priceDate, price: m.unitPrice }],
            }
          : m
      )
    );
    // Propagate updated reference price into open work items
    onChangeWorkItems(
      workItems.map((wi) => ({
        ...wi,
        materials: wi.materials.map((c) => (c.materialCode === mat.code ? { ...c, unitPrice: price } : c)),
      }))
    );
  };

  return (
    <div className="space-y-4">
      {/* Study Header & Export Actions */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          {onChangeMeta ? (
            <>
              <input
                value={title}
                onChange={(e) => onChangeMeta({ title: e.target.value })}
                className="font-semibold text-base text-[#0F2137] border-b border-transparent hover:border-slate-300 focus:border-[#EA580C] focus:outline-none px-1 min-w-[200px]"
              />
              <span className="text-slate-300">·</span>
              <input
                value={location}
                onChange={(e) => onChangeMeta({ location: e.target.value })}
                placeholder="Ville / localisation"
                className="text-sm text-slate-600 border-b border-transparent hover:border-slate-300 focus:border-[#EA580C] focus:outline-none px-1 w-40"
              />
              <label className="flex items-center gap-1.5 text-xs text-slate-600 ml-2">
                TVA (%)
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={tvaRate}
                  onChange={(e) => onChangeMeta({ tvaRate: Number(e.target.value) || 0 })}
                  className="w-14 px-1.5 py-0.5 border border-slate-300 rounded font-mono tabular-nums"
                />
              </label>
            </>
          ) : (
            <div>
              <h3 className="font-semibold text-[#0F2137]">{title}</h3>
              <p className="text-xs text-slate-500">{clientLabel} · {location} · TVA {tvaRate}%</p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={handleSyncToDqe}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-[#0F2137] rounded-md whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Synchroniser Métré → DQE
          </button>
          <button
            onClick={() => exportStudyToExcel({ title, clientLabel, location, plan, metreLines, workItems, dqe })}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#0F2137] hover:bg-[#1E3A5F] text-white rounded-md whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel (.xlsx)
          </button>
          <button
            onClick={() => exportDqeToPdf({ title, clientLabel, location }, metreLines, dqe)}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#EA580C] hover:bg-[#C2410C] text-white rounded-md whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" /> PDF Devis
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Postes métrés</div>
          <div className="text-xl font-bold text-[#0F2137] font-mono tabular-nums mt-0.5">{metreLines.length}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Total Déboursé Sec</div>
          <div className="text-xl font-bold text-[#0F2137] font-mono tabular-nums mt-0.5">{formatFcfa(dqe.totalDebourseSec)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Montant Total HT</div>
          <div className="text-xl font-bold text-[#0F2137] font-mono tabular-nums mt-0.5">{formatFcfa(dqe.totalHt)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-xs text-slate-500">Total TTC (TVA {tvaRate}%)</div>
          <div className="text-xl font-bold text-[#EA580C] font-mono tabular-nums mt-0.5">{formatFcfa(dqe.totalTtc)}</div>
        </div>
      </div>

      {warnings.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-semibold">Contrôles de cohérence avant export ({warnings.length})</div>
            <div>{warnings.slice(0, 3).join(' · ')}{warnings.length > 3 ? ` · +${warnings.length - 3} autre(s)` : ''}</div>
          </div>
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {[
          { id: 'metre', label: 'Métré détaillé' },
          { id: 'compositions', label: 'Compositions' },
          { id: 'debourse', label: 'Déboursé sec' },
          { id: 'dqe', label: 'DQE / Devis' },
          { id: 'materiaux', label: 'Prix matériaux' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === t.id ? 'bg-white text-[#0F2137] shadow-sm' : 'text-slate-600 hover:text-[#0F2137]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB: MÉTRÉ */}
      {tab === 'metre' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
            <div className="text-sm font-semibold text-[#0F2137]">Métré détaillé & formules vérifiables</div>
            <button
              onClick={handleAddMetreLine}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#0F2137] text-white rounded hover:bg-[#1E3A5F]"
            >
              <Plus className="w-3.5 h-3.5" /> Ajouter une ligne
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 text-left font-semibold">Ouvrage</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Désignation / Formule</th>
                  <th className="px-2 py-2.5 text-left font-semibold">Unité</th>
                  <th className="px-2 py-2.5 text-right font-semibold">L (m)</th>
                  <th className="px-2 py-2.5 text-right font-semibold">l / H</th>
                  <th className="px-2 py-2.5 text-right font-semibold">Nb</th>
                  <th className="px-2 py-2.5 text-right font-semibold">Déduct.</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Qté nette</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Statut</th>
                  <th className="px-2 py-2.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {metreLines.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                      Aucune ligne de métré. Cliquez sur « Extraire vers Métré » depuis le plan 2D ou ajoutez une ligne manuellement.
                    </td>
                  </tr>
                ) : (
                  metreLines.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2">
                        <select
                          value={m.workItemCode}
                          onChange={(e) => {
                            const wi = workItems.find((w) => w.code === e.target.value);
                            updateMetre(m.id, {
                              workItemCode: e.target.value,
                              designation: wi?.designation || m.designation,
                              unit: (wi?.unit || m.unit) as UnitType,
                              lot: wi?.lot || m.lot,
                            });
                          }}
                          className="font-mono text-[11px] bg-white border border-slate-200 rounded px-1.5 py-1"
                        >
                          {workItems.map((wi) => (
                            <option key={wi.id} value={wi.code}>{wi.code}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2 max-w-[280px]">
                        <input
                          value={m.designation}
                          onChange={(e) => updateMetre(m.id, { designation: e.target.value })}
                          className="w-full font-medium text-[#0F2137] bg-transparent border-b border-transparent focus:border-[#EA580C] focus:outline-none"
                        />
                        <div className="text-[11px] text-slate-500 font-mono truncate">{m.formula}</div>
                      </td>
                      <td className="px-2 py-2">
                        <select
                          value={m.unit}
                          onChange={(e) => updateMetre(m.id, { unit: e.target.value as UnitType })}
                          className="bg-white border border-slate-200 rounded px-1 py-1"
                        >
                          {UNIT_OPTIONS.map((u) => <option key={u} value={u}>{u}</option>)}
                        </select>
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          step="0.01"
                          value={m.length ?? ''}
                          onChange={(e) => updateMetre(m.id, { length: e.target.value === '' ? undefined : Number(e.target.value) })}
                          className="w-16 text-right font-mono border border-slate-200 rounded px-1 py-0.5 tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          step="0.01"
                          value={m.height ?? m.width ?? m.thickness ?? ''}
                          onChange={(e) => updateMetre(m.id, { height: e.target.value === '' ? undefined : Number(e.target.value) })}
                          className="w-16 text-right font-mono border border-slate-200 rounded px-1 py-0.5 tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          step="1"
                          value={m.count}
                          onChange={(e) => updateMetre(m.id, { count: Number(e.target.value) || 0 })}
                          className="w-12 text-right font-mono border border-slate-200 rounded px-1 py-0.5 tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          step="0.1"
                          value={m.deductionArea ?? 0}
                          onChange={(e) => updateMetre(m.id, { deductionArea: Number(e.target.value) || 0 })}
                          className="w-14 text-right font-mono border border-slate-200 rounded px-1 py-0.5 tabular-nums"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[#0F2137] tabular-nums">
                        {formatNum(m.netQty, 2)}
                      </td>
                      <td className="px-3 py-2 text-[11px]">
                        <button
                          onClick={() => updateMetre(m.id, { status: m.status === 'valide' ? 'a_verifier' : 'valide' })}
                          className={`inline-flex items-center gap-1 font-medium ${
                            m.status === 'valide' ? 'text-emerald-700' : m.status === 'estime' ? 'text-amber-700' : 'text-slate-600'
                          }`}
                        >
                          {m.status === 'valide' && <Check className="w-3 h-3" />}
                          {m.status === 'valide' ? 'Validé' : m.status === 'estime' ? 'Estimation' : 'À vérifier'}
                        </button>
                      </td>
                      <td className="px-2 py-2 text-right">
                        <button onClick={() => onChangeMetre(metreLines.filter((x) => x.id !== m.id))} className="text-slate-400 hover:text-red-600">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: COMPOSITIONS */}
      {tab === 'compositions' && (
        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-semibold text-[#0F2137]">Ouvrages</span>
              <button onClick={handleAddWorkItem} className="text-xs font-medium text-[#EA580C] hover:underline flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" /> Ajouter
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
              {workItems.map((wi) => (
                <button
                  key={wi.id}
                  onClick={() => setSelectedWiId(wi.id)}
                  className={`w-full text-left px-3.5 py-2.5 text-xs hover:bg-slate-50 ${
                    selectedWi?.id === wi.id ? 'bg-[#FFF7ED] font-semibold text-[#0F2137]' : 'text-slate-700'
                  }`}
                >
                  <div className="font-mono text-[11px] text-slate-500">{wi.code} · {wi.unit}</div>
                  <div className="truncate">{wi.designation}</div>
                </button>
              ))}
            </div>
          </div>

          {selectedWi && (
            <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="md:col-span-2">
                  <label className="block text-slate-500 mb-1">Désignation de l’ouvrage ({selectedWi.code})</label>
                  <input
                    value={selectedWi.designation}
                    onChange={(e) =>
                      onChangeWorkItems(workItems.map((w) => (w.id === selectedWi.id ? { ...w, designation: e.target.value } : w)))
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Unité</label>
                  <select
                    value={selectedWi.unit}
                    onChange={(e) =>
                      onChangeWorkItems(workItems.map((w) => (w.id === selectedWi.id ? { ...w, unit: e.target.value as UnitType } : w)))
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  >
                    {UNIT_OPTIONS.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              </div>

              <div className="text-xs font-semibold text-[#0F2137] pt-2 border-t border-slate-200">
                Composition en matériaux par unité ({selectedWi.unit})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-2 py-2 text-left">Matériau</th>
                      <th className="px-2 py-2 text-right">Qté / {selectedWi.unit}</th>
                      <th className="px-2 py-2 text-right">Pertes %</th>
                      <th className="px-2 py-2 text-right">PU FCFA</th>
                      <th className="px-2 py-2 text-right">Coût / u</th>
                      <th className="px-2 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedWi.materials.map((m, idx) => (
                      <tr key={idx}>
                        <td className="px-2 py-1.5">
                          <span className="font-mono text-[10px] text-slate-500 mr-1">{m.materialCode}</span>
                          {m.materialName}
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            type="number"
                            step="0.01"
                            value={m.qtyPerUnit}
                            onChange={(e) => {
                              const mats = [...selectedWi.materials];
                              mats[idx] = { ...m, qtyPerUnit: Number(e.target.value) || 0 };
                              onChangeWorkItems(workItems.map((w) => (w.id === selectedWi.id ? { ...w, materials: mats } : w)));
                            }}
                            className="w-16 text-right font-mono border border-slate-200 rounded px-1 py-0.5 tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            type="number"
                            step="1"
                            value={m.wastePct}
                            onChange={(e) => {
                              const mats = [...selectedWi.materials];
                              mats[idx] = { ...m, wastePct: Number(e.target.value) || 0 };
                              onChangeWorkItems(workItems.map((w) => (w.id === selectedWi.id ? { ...w, materials: mats } : w)));
                            }}
                            className="w-12 text-right font-mono border border-slate-200 rounded px-1 py-0.5 tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-right font-mono tabular-nums">{formatNum(m.unitPrice, 0)}</td>
                        <td className="px-2 py-1.5 text-right font-mono font-semibold tabular-nums">
                          {formatFcfa(m.qtyPerUnit * (1 + m.wastePct / 100) * m.unitPrice)}
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <button
                            onClick={() =>
                              onChangeWorkItems(
                                workItems.map((w) =>
                                  w.id === selectedWi.id ? { ...w, materials: w.materials.filter((_, i) => i !== idx) } : w
                                )
                              )
                            }
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center gap-2">
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const mat = materials.find((m) => m.code === e.target.value);
                    if (!mat) return;
                    onChangeWorkItems(
                      workItems.map((w) =>
                        w.id === selectedWi.id
                          ? {
                              ...w,
                              materials: [
                                ...w.materials,
                                {
                                  materialCode: mat.code,
                                  materialName: mat.name,
                                  unit: mat.unit,
                                  qtyPerUnit: 1,
                                  unitPrice: mat.unitPrice,
                                  wastePct: mat.wastePct,
                                },
                              ],
                            }
                          : w
                      )
                    );
                    e.target.value = '';
                  }}
                  className="text-xs px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="">+ Ajouter un matériau à la composition...</option>
                  {materials.map((m) => (
                    <option key={m.id} value={m.code}>
                      {m.code} — {m.name} ({formatFcfa(m.unitPrice)}/{m.unit})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: DÉBOURSÉ SEC */}
      {tab === 'debourse' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold text-[#0F2137]">
            Sous-détail des prix & Déboursé Sec unitaire (FCFA)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 text-left">Ouvrage</th>
                  <th className="px-2 py-2.5 text-right">Matériaux</th>
                  <th className="px-2 py-2.5 text-right">Main-d’œuvre</th>
                  <th className="px-2 py-2.5 text-right">Matériel</th>
                  <th className="px-2 py-2.5 text-right">Transport</th>
                  <th className="px-2 py-2.5 text-right">DS unitaire</th>
                  <th className="px-2 py-2.5 text-right">Marge %</th>
                  <th className="px-3 py-2.5 text-right">PU HT vente</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dqe.lines.map((l) => {
                  const wi = workItems.find((w) => w.code === l.workItemCode)!;
                  return (
                    <tr key={l.workItemCode} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2">
                        <div className="font-mono text-[10px] text-slate-500">{l.workItemCode} · {l.unit}</div>
                        <div className="font-medium text-[#0F2137] truncate max-w-[260px]">{l.designation}</div>
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">{formatNum(l.materialCostUnit, 0)}</td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          value={wi.laborCostPerUnit}
                          onChange={(e) =>
                            onChangeWorkItems(workItems.map((w) => (w.id === wi.id ? { ...w, laborCostPerUnit: Number(e.target.value) || 0 } : w)))
                          }
                          className="w-20 text-right font-mono border border-slate-200 rounded px-1 py-0.5 tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          value={wi.equipmentCostPerUnit}
                          onChange={(e) =>
                            onChangeWorkItems(workItems.map((w) => (w.id === wi.id ? { ...w, equipmentCostPerUnit: Number(e.target.value) || 0 } : w)))
                          }
                          className="w-16 text-right font-mono border border-slate-200 rounded px-1 py-0.5 tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          value={wi.transportCostPerUnit}
                          onChange={(e) =>
                            onChangeWorkItems(workItems.map((w) => (w.id === wi.id ? { ...w, transportCostPerUnit: Number(e.target.value) || 0 } : w)))
                          }
                          className="w-16 text-right font-mono border border-slate-200 rounded px-1 py-0.5 tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2 text-right font-mono font-semibold text-[#0F2137] tabular-nums">{formatNum(l.debourseSecUnit, 0)}</td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          value={wi.marginPct}
                          onChange={(e) =>
                            onChangeWorkItems(workItems.map((w) => (w.id === wi.id ? { ...w, marginPct: Number(e.target.value) || 0 } : w)))
                          }
                          className="w-12 text-right font-mono border border-slate-200 rounded px-1 py-0.5 tabular-nums"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[#EA580C] tabular-nums">{formatFcfa(l.sellingUnitPrice)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: DQE */}
      {tab === 'dqe' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold text-[#0F2137]">
              Devis Quantitatif et Estimatif (DQE)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#0F2137] text-white">
                  <tr>
                    <th className="px-3 py-2.5 text-left">Code</th>
                    <th className="px-3 py-2.5 text-left">Lot & Désignation</th>
                    <th className="px-2 py-2.5 text-center">Unité</th>
                    <th className="px-2 py-2.5 text-right">Qté</th>
                    <th className="px-3 py-2.5 text-right">PU HT</th>
                    <th className="px-3 py-2.5 text-right">Montant HT</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dqe.lines.map((l) => (
                    <tr key={l.workItemCode} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-mono text-[11px]">{l.workItemCode}</td>
                      <td className="px-3 py-2">
                        <div className="text-[10px] text-slate-500">{l.lot}</div>
                        <div className="font-medium text-[#0F2137]">{l.designation}</div>
                      </td>
                      <td className="px-2 py-2 text-center">{l.unit}</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">{formatNum(l.qty, 2)}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">{formatFcfa(l.sellingUnitPrice)}</td>
                      <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">{formatFcfa(l.amountHt)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold text-xs">
                  <tr>
                    <td colSpan={5} className="px-3 py-2 text-right">Total Déboursé Sec</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{formatFcfa(dqe.totalDebourseSec)}</td>
                  </tr>
                  <tr>
                    <td colSpan={5} className="px-3 py-2 text-right">Total HT</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{formatFcfa(dqe.totalHt)}</td>
                  </tr>
                  <tr>
                    <td colSpan={5} className="px-3 py-2 text-right">TVA ({dqe.tvaRate}%)</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{formatFcfa(dqe.tvaAmount)}</td>
                  </tr>
                  <tr className="text-sm text-[#EA580C]">
                    <td colSpan={5} className="px-3 py-2.5 text-right">TOTAL TTC</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatFcfa(dqe.totalTtc)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-sm font-semibold text-[#0F2137] mb-3">Récapitulatif par lot</div>
            <div className="space-y-2.5">
              {dqe.lots.map((lot) => (
                <div key={lot.lot} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{lot.lot}</span>
                    <span className="font-mono tabular-nums text-[#0F2137]">
                      {formatFcfa(lot.amountHt)} ({lot.sharePct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded overflow-hidden">
                    <div className="h-full bg-[#EA580C]" style={{ width: `${Math.min(100, lot.sharePct)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: PRIX MATÉRIAUX */}
      {tab === 'materiaux' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <div className="text-sm font-semibold text-[#0F2137]">Bibliothèque des prix unitaires matériaux (FCFA)</div>
            <div className="text-[11px] text-slate-500">Prix indicatifs de référence — toute modification met à jour immédiatement les déboursés secs ouverts et conserve l’historique.</div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 text-left">Code</th>
                  <th className="px-3 py-2 text-left">Désignation</th>
                  <th className="px-2 py-2 text-left">Catégorie</th>
                  <th className="px-2 py-2 text-center">Unité</th>
                  <th className="px-3 py-2 text-right">PU FCFA</th>
                  <th className="px-3 py-2 text-right">Date prix</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {materials.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3 py-2 font-mono text-[11px]">{m.code}</td>
                    <td className="px-3 py-2 font-medium text-[#0F2137]">{m.name}</td>
                    <td className="px-2 py-2 text-slate-600">{m.category}</td>
                    <td className="px-2 py-2 text-center">{m.unit}</td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="number"
                        value={m.unitPrice}
                        onChange={(e) => updateMaterialPrice(m.id, Number(e.target.value) || 0)}
                        className="w-24 text-right font-mono border border-slate-300 rounded px-2 py-1 tabular-nums"
                      />
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-500">{m.priceDate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
