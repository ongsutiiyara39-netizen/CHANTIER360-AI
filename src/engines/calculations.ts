import type { BusinessRecord, DqeSummary, MetreLine, Project, UnitType, WorkItemStudy } from '../types/domain';
import { roundNum } from './cadGeometry';

export function formatFcfa(amount: number): string {
  if (!isFinite(amount)) return '0 FCFA';
  return `${Math.round(amount).toLocaleString('fr-FR')} FCFA`;
}

export function formatNum(val: number, decimals = 2): string {
  if (!isFinite(val)) return '0';
  return val.toLocaleString('fr-FR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/**
 * Formules déterministes du module 11_METRE
 */
export function calculateMetreLine(input: {
  unit: UnitType;
  length?: number;
  width?: number;
  height?: number;
  thickness?: number;
  count: number;
  deductionArea?: number;
  coefficient: number;
  directQty?: number;
}): { computedQty: number; netQty: number; formula: string; warnings: string[] } {
  const warnings: string[] = [];
  const L = input.length ?? 0;
  const l = input.width ?? 0;
  const H = input.height ?? input.thickness ?? 0;
  const n = Math.max(0, input.count || 0);
  const c = Math.max(0, input.coefficient || 1);
  const ded = Math.max(0, input.deductionArea || 0);

  if (L < 0 || l < 0 || H < 0 || (input.directQty ?? 0) < 0) {
    warnings.push('Valeur négative détectée.');
  }

  let computed = 0;
  let formula = '';

  if (typeof input.directQty === 'number' && input.directQty > 0 && L === 0 && l === 0) {
    computed = input.directQty * c;
    formula = `${roundNum(input.directQty, 2)} × ${c}`;
  } else if (input.unit === 'm3') {
    computed = L * (l || 1) * (H || 1) * n * c;
    formula = `${roundNum(L, 2)} × ${roundNum(l || 1, 2)} × ${roundNum(H || 1, 2)} × ${n} × ${c}`;
    if (L === 0 || (l === 0 && H === 0)) warnings.push('Dimensions incomplètes pour un volume m³.');
  } else if (input.unit === 'm2') {
    const second = l || H;
    computed = L * (second || 1) * n * c;
    formula = `${roundNum(L, 2)} × ${roundNum(second || 1, 2)} × ${n} × ${c}`;
    if (L === 0 || second === 0) warnings.push('Dimensions incomplètes pour une surface m².');
  } else if (input.unit === 'ml') {
    computed = L * n * c;
    formula = `${roundNum(L, 2)} × ${n} × ${c}`;
    if (L === 0) warnings.push('Longueur manquante pour un métré en ml.');
  } else {
    computed = n * c;
    formula = `${n} × ${c}`;
  }

  const net = Math.max(0, computed - ded);
  if (ded > 0) formula += ` − ${roundNum(ded, 2)}`;

  if (typeof input.directQty === 'number' && input.directQty > 0 && computed > 0 && Math.abs(input.directQty - computed) > 0.05) {
    warnings.push(`Écart détecté entre quantité calculée (${roundNum(computed, 2)}) et directe (${roundNum(input.directQty, 2)}).`);
  }

  return {
    computedQty: roundNum(computed, 3),
    netQty: roundNum(net, 3),
    formula,
    warnings,
  };
}

/**
 * Synchronise les quantités validées/extraites du métré vers les ouvrages DQE
 */
export function syncMetreToWorkItems(metreLines: MetreLine[], workItems: WorkItemStudy[]): WorkItemStudy[] {
  const totalsByCode = new Map<string, number>();
  for (const line of metreLines) {
    if (!line.workItemCode) continue;
    totalsByCode.set(line.workItemCode, (totalsByCode.get(line.workItemCode) || 0) + (line.netQty || 0));
  }
  return workItems.map((wi) => ({
    ...wi,
    qty: roundNum(totalsByCode.get(wi.code) ?? wi.qty, 3),
  }));
}

/**
 * Calcule le Déboursé Sec unitaire, Sous-détail de prix, PU HT, TVA & TTC
 */
export function calculateDqe(workItems: WorkItemStudy[], tvaRate = 18): DqeSummary {
  const lines = workItems.map((wi) => {
    const materialCostUnit = wi.materials.reduce((s, m) => {
      const effQty = m.qtyPerUnit * (1 + (m.wastePct || 0) / 100);
      return s + effQty * m.unitPrice;
    }, 0);

    const debourseSecUnit =
      materialCostUnit +
      (wi.laborCostPerUnit || 0) +
      (wi.equipmentCostPerUnit || 0) +
      (wi.subcontractCostPerUnit || 0) +
      (wi.transportCostPerUnit || 0) +
      (wi.otherDirectPerUnit || 0);

    // Chaîne : DS -> (+Frais chantier) -> (+Frais généraux) -> (+Marge)
    const afterSite = debourseSecUnit * (1 + (wi.siteOverheadPct || 0) / 100);
    const afterGen = afterSite * (1 + (wi.generalOverheadPct || 0) / 100);
    const calcSellingUnit = afterGen * (1 + (wi.marginPct || 0) / 100);
    const sellingUnitPrice = wi.useManualPrice && typeof wi.manualUnitPrice === 'number' ? wi.manualUnitPrice : calcSellingUnit;
    const coefficient = debourseSecUnit > 0 ? sellingUnitPrice / debourseSecUnit : 1;

    return {
      workItemCode: wi.code,
      lot: wi.lot,
      designation: wi.designation,
      unit: wi.unit,
      qty: wi.qty,
      materialCostUnit: roundNum(materialCostUnit, 0),
      laborCostUnit: roundNum(wi.laborCostPerUnit || 0, 0),
      equipmentCostUnit: roundNum(wi.equipmentCostPerUnit || 0, 0),
      subcontractCostUnit: roundNum(wi.subcontractCostPerUnit || 0, 0),
      transportCostUnit: roundNum(wi.transportCostPerUnit || 0, 0),
      otherDirectUnit: roundNum(wi.otherDirectPerUnit || 0, 0),
      debourseSecUnit: roundNum(debourseSecUnit, 0),
      debourseSecTotal: roundNum(debourseSecUnit * wi.qty, 0),
      sellingUnitPrice: roundNum(sellingUnitPrice, 0),
      amountHt: roundNum(sellingUnitPrice * wi.qty, 0),
      coefficient: roundNum(coefficient, 3),
    };
  });

  const lotMap = new Map<string, { debourseSec: number; amountHt: number }>();
  let totalDebourseSec = 0;
  let totalHt = 0;
  for (const l of lines) {
    totalDebourseSec += l.debourseSecTotal;
    totalHt += l.amountHt;
    const cur = lotMap.get(l.lot) || { debourseSec: 0, amountHt: 0 };
    cur.debourseSec += l.debourseSecTotal;
    cur.amountHt += l.amountHt;
    lotMap.set(l.lot, cur);
  }

  const lots = Array.from(lotMap.entries()).map(([lot, vals]) => ({
    lot,
    debourseSec: roundNum(vals.debourseSec, 0),
    amountHt: roundNum(vals.amountHt, 0),
    sharePct: totalHt > 0 ? roundNum((vals.amountHt / totalHt) * 100, 1) : 0,
  }));

  const tvaAmount = roundNum((totalHt * tvaRate) / 100, 0);
  return {
    lines,
    lots,
    totalDebourseSec: roundNum(totalDebourseSec, 0),
    totalHt: roundNum(totalHt, 0),
    tvaRate,
    tvaAmount,
    totalTtc: roundNum(totalHt + tvaAmount, 0),
  };
}

/**
 * Calculs de génie civil déterministes (Section 12)
 */
export function calcConcrete(volumeM3: number, dosageKgM3: number) {
  const cementKg = volumeM3 * dosageKgM3;
  const cementBags50 = Math.ceil(cementKg / 50);
  const sandM3 = roundNum(volumeM3 * 0.45, 2);
  const gravelM3 = roundNum(volumeM3 * 0.85, 2);
  const waterL = roundNum(volumeM3 * (dosageKgM3 * 0.5), 0);
  return {
    cementKg: roundNum(cementKg, 0),
    cementBags50,
    sandM3,
    gravelM3,
    waterL,
    formula: `Ciment=${dosageKgM3} kg/m³ × ${volumeM3} m³ ; Sable=0,45 m³/m³ ; Gravier=0,85 m³/m³ ; Eau≈0,5×C`,
  };
}

export function calcEarthwork(length: number, width: number, depth: number, bulkingPct: number, truckCapacityM3: number) {
  const rawVol = length * width * depth;
  const bulkedVol = rawVol * (1 + bulkingPct / 100);
  const rotations = truckCapacityM3 > 0 ? Math.ceil(bulkedVol / truckCapacityM3) : 0;
  return {
    rawVol: roundNum(rawVol, 2),
    bulkedVol: roundNum(bulkedVol, 2),
    rotations,
    formula: `V = ${length} × ${width} × ${depth} = ${roundNum(rawVol, 2)} m³ ; Vf = V × (1 + ${bulkingPct}%)`,
  };
}

export function calcMasonry(wallAreaM2: number, openingsM2: number, blockType: 'agglo15' | 'agglo20' | 'btc') {
  const netArea = Math.max(0, wallAreaM2 - openingsM2);
  const perM2 = blockType === 'btc' ? 36 : 12.5;
  const blocks = Math.ceil(netArea * perM2 * 1.05); // +5% casse
  const mortarM3 = roundNum(netArea * (blockType === 'agglo20' ? 0.035 : 0.028), 2);
  const cementBags = Math.ceil((mortarM3 * 300) / 50);
  return {
    netArea: roundNum(netArea, 2),
    blocks,
    mortarM3,
    cementBags,
    formula: `S nette = ${wallAreaM2} − ${openingsM2} = ${roundNum(netArea, 2)} m² ; ${perM2} unités/m² × 1,05 (pertes)`,
  };
}

export function calcRebar(diameterMm: number, unitLengthM: number, barCount: number, barCommercialLenM = 12) {
  const totalLen = unitLengthM * barCount;
  const weightPerM = (diameterMm * diameterMm) / 162; // Acier HA formule standard
  const totalWeightKg = totalLen * weightPerM;
  const commercialBars = Math.ceil((totalLen * 1.05) / barCommercialLenM);
  return {
    totalLen: roundNum(totalLen, 2),
    weightPerM: roundNum(weightPerM, 3),
    totalWeightKg: roundNum(totalWeightKg, 1),
    commercialBars,
    formula: `p = d²/162 = ${diameterMm}²/162 = ${roundNum(weightPerM, 3)} kg/ml ; +5% chutes`,
  };
}

export function calcRoof(spanM: number, lengthM: number, slopePct: number, sheetCoverageM2 = 1.0) {
  const halfSpan = spanM / 2;
  const rise = (halfSpan * slopePct) / 100;
  const rafterLen = Math.hypot(halfSpan, rise);
  const roofArea = 2 * rafterLen * lengthM;
  const sheets = Math.ceil((roofArea * 1.08) / Math.max(0.1, sheetCoverageM2));
  const purlinsPerSlope = Math.ceil(rafterLen / 1.2) + 1;
  return {
    rise: roundNum(rise, 2),
    rafterLen: roundNum(rafterLen, 2),
    roofArea: roundNum(roofArea, 2),
    sheets,
    totalPurlins: purlinsPerSlope * 2,
    formula: `Rampant = √((${halfSpan})² + (${roundNum(rise, 2)})²) = ${roundNum(rafterLen, 2)} m ; +8% recouvrement`,
  };
}

/**
 * Pilotage financier anti-double comptage (Section 38)
 */
export function computeFinancialSummary(records: BusinessRecord[], projects: Project[]) {
  const totalContract = projects.reduce((s, p) => s + (p.contractAmount || 0), 0);
  const totalBudget = projects.reduce((s, p) => s + (p.initialBudget || 0), 0);

  const expenses = records.filter((r) => r.kind === 'expense');
  const revenues = records.filter((r) => r.kind === 'revenue');
  const purchaseOrders = records.filter((r) => r.kind === 'purchase_order');
  const stockOut = records.filter((r) => r.kind === 'stock_movement' && String(r.payload.type) === 'sortie');
  const timesheets = records.filter((r) => r.kind === 'timesheet');

  const poTotal = purchaseOrders
    .filter((p) => p.status !== 'refuse' && p.status !== 'annule')
    .reduce((s, p) => s + Number(p.payload.totalAmount || 0), 0);

  // Règle anti-double comptage : une dépense liée à un BC (purchaseOrderRef) ne s'ajoute PAS une 2e fois à l'engagé
  const standaloneExpenses = expenses
    .filter((e) => !e.payload.purchaseOrderRef && e.status !== 'refuse')
    .reduce((s, e) => s + Number(e.payload.amount || 0), 0);

  const engaged = poTotal + standaloneExpenses;

  const paid = expenses
    .filter((e) => e.status === 'paye' || e.status === 'valide')
    .reduce((s, e) => s + Number(e.payload.amount || 0), 0);

  const collected = revenues
    .filter((r) => r.status !== 'annule')
    .reduce((s, r) => s + Number(r.payload.amount || 0), 0);

  const stockConsumedValue = stockOut.reduce((s, m) => s + Number(m.payload.totalValue || 0), 0);
  const laborCost = timesheets.reduce((s, t) => s + Number(t.payload.cost || 0), 0);
  const constate = stockConsumedValue + laborCost + standaloneExpenses;

  return {
    totalContract,
    totalBudget,
    engaged,
    paid,
    collected,
    treasuryBalance: collected - paid,
    constate,
    budgetRemaining: totalBudget - engaged,
    budgetVariance: totalBudget - paid,
  };
}

/**
 * Contrôles automatiques de cohérence (32_CONTROLES)
 */
export interface CoherenceIssue {
  id: string;
  severity: 'critique' | 'avertissement' | 'info';
  module: string;
  title: string;
  detail: string;
  targetRoute: string;
}

export function runCoherenceChecks(records: BusinessRecord[], projects: Project[]): CoherenceIssue[] {
  const issues: CoherenceIssue[] = [];

  // 1. Codes en doublon
  const codeMap = new Map<string, string[]>();
  for (const r of records) {
    if (!r.code) continue;
    const key = `${r.kind}:${r.code}`;
    codeMap.set(key, [...(codeMap.get(key) || []), r.id]);
  }
  for (const [k, ids] of codeMap.entries()) {
    if (ids.length > 1) {
      const [kind, code] = k.split(':');
      issues.push({
        id: `dup-${k}`,
        severity: 'critique',
        module: kind,
        title: `Code en doublon : ${code}`,
        detail: `${ids.length} enregistrements partagent ce code unique.`,
        targetRoute: kind === 'material' ? 'materials' : kind === 'work_item' ? 'work_items' : 'settings',
      });
    }
  }

  // 2. Stock négatif / sous seuil
  const materials = records.filter((r) => r.kind === 'material');
  const movements = records.filter((r) => r.kind === 'stock_movement');
  for (const m of materials) {
    const matMoves = movements.filter((mv) => mv.payload.materialCode === m.code);
    const qtyIn = matMoves.filter((mv) => mv.payload.type === 'entree').reduce((s, mv) => s + Number(mv.payload.qty || 0), 0);
    const qtyOut = matMoves.filter((mv) => mv.payload.type === 'sortie').reduce((s, mv) => s + Number(mv.payload.qty || 0), 0);
    const adj = matMoves.filter((mv) => mv.payload.type === 'ajustement').reduce((s, mv) => s + Number(mv.payload.qty || 0), 0);
    const available = Number(m.payload.initialStock || 0) + qtyIn - qtyOut + adj;
    const min = Number(m.payload.minStock || 0);
    if (available < 0) {
      issues.push({
        id: `neg-${m.id}`,
        severity: 'critique',
        module: 'Stocks',
        title: `Stock négatif : ${m.code} (${String(m.payload.name || '')})`,
        detail: `Solde théorique = ${available} ${String(m.payload.unit || '')}. Vérifiez les entrées et sorties.`,
        targetRoute: 'materials',
      });
    } else if (min > 0 && available <= min) {
      issues.push({
        id: `low-${m.id}`,
        severity: 'avertissement',
        module: 'Stocks',
        title: `Seuil minimum atteint : ${String(m.payload.name || m.code)}`,
        detail: `Disponible : ${available} ${String(m.payload.unit || '')} (seuil : ${min}).`,
        targetRoute: 'materials',
      });
    }
  }

  // 3. Dépenses sans justificatif ou en attente
  for (const e of records.filter((r) => r.kind === 'expense')) {
    if (!e.payload.receiptRef && Number(e.payload.amount || 0) >= 50000) {
      issues.push({
        id: `exp-doc-${e.id}`,
        severity: 'avertissement',
        module: 'Finances',
        title: `Dépense sans justificatif (${formatFcfa(Number(e.payload.amount || 0))})`,
        detail: `${String(e.payload.description || e.code)} n'a aucune référence de reçu ou facture.`,
        targetRoute: 'finances',
      });
    }
  }

  // 4. Tâches en retard
  const today = new Date().toISOString().slice(0, 10);
  for (const t of records.filter((r) => r.kind === 'task')) {
    const end = String(t.payload.endDate || '');
    const progress = Number(t.payload.progress || 0);
    if (end && end < today && progress < 100) {
      issues.push({
        id: `late-${t.id}`,
        severity: 'critique',
        module: 'Planning',
        title: `Tâche en retard : ${String(t.payload.title || t.code)}`,
        detail: `Échéance prévue ${end} · avancement actuel ${progress}%.`,
        targetRoute: 'planning',
      });
    }
  }

  // 5. Chantiers sans chef chantier
  for (const p of projects) {
    if (p.status === 'en_cours' && !p.assignedChefEmail) {
      issues.push({
        id: `nochef-${p.id}`,
        severity: 'info',
        module: 'Chantiers',
        title: `Chantier actif sans chef affecté : ${p.name}`,
        detail: 'Affectez un chef chantier pour déléguer la saisie terrain.',
        targetRoute: 'projects',
      });
    }
  }

  // 6. Incidents ouverts
  for (const inc of records.filter((r) => r.kind === 'incident' && r.status !== 'resolu' && r.status !== 'cloture')) {
    issues.push({
      id: `inc-${inc.id}`,
      severity: String(inc.payload.severity) === 'critique' ? 'critique' : 'avertissement',
      module: 'Incidents',
      title: `Action ouverte : ${String(inc.payload.title || inc.code)}`,
      detail: `Responsable : ${String(inc.payload.owner || 'À désigner')} · Échéance : ${String(inc.payload.dueDate || 'Non fixée')}.`,
      targetRoute: 'incidents',
    });
  }

  return issues;
}
