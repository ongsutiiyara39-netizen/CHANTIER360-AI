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

export interface MaterialStockSummary {
  id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  initialStock: number;
  validatedIn: number;
  validatedOut: number;
  adjustments: number;
  available: number;
  referenceUnitPrice: number;
  pmpUnitPrice: number;
  stockValue: number;
  minStock: number;
  status: 'ok' | 'alerte' | 'rupture' | 'negatif';
  consumedLast30Days: number;
  abnormalConsumption: boolean;
}

/**
 * Calcule le stock disponible et le Prix Moyen Pondéré (PMP) par matériau (Sections 7 & 39)
 * Formule : stock disponible = stock initial + entrées validées − sorties validées ± ajustements autorisés
 */
export function computeMaterialStockAndPmp(
  materials: BusinessRecord[],
  deliveries: BusinessRecord[],
  stockMovements: BusinessRecord[]
): MaterialStockSummary[] {
  const cutoff30 = new Date(Date.now() - 30 * 86400 * 1000).toISOString().slice(0, 10);

  return materials.map((m) => {
    const code = m.code;
    const initialStock = Number(m.payload.initialStock || 0);
    const refPrice = Number(m.payload.unitPrice || 0);
    const minStock = Number(m.payload.minStock || 0);

    const matMoves = stockMovements.filter((mv) => String(mv.payload.materialCode || '') === code);
    const validatedMoves = matMoves.filter((mv) => mv.status === 'valide' || mv.status === 'validee');

    const validatedIn = validatedMoves
      .filter((mv) => String(mv.payload.type) === 'entree')
      .reduce((s, mv) => s + Number(mv.payload.qty || 0), 0);

    const validatedOut = validatedMoves
      .filter((mv) => String(mv.payload.type) === 'sortie')
      .reduce((s, mv) => s + Number(mv.payload.qty || 0), 0);

    const adjustments = validatedMoves
      .filter((mv) => String(mv.payload.type) === 'ajustement')
      .reduce((s, mv) => s + Number(mv.payload.qty || 0), 0);

    // PMP basé sur le stock initial valorisé au prix réf + entrées validées valorisées
    let pmpNumerator = Math.max(0, initialStock) * refPrice;
    let pmpDenominator = Math.max(0, initialStock);

    for (const mv of validatedMoves) {
      if (String(mv.payload.type) === 'entree') {
        const q = Math.max(0, Number(mv.payload.qty || 0));
        const pu = Number(mv.payload.unitPrice || refPrice);
        pmpNumerator += q * pu;
        pmpDenominator += q;
      }
    }

    // Ajouter les prix livrés si des livraisons validées n'ont pas encore généré de mouvement (sans double comptage)
    const linkedDeliveryCodes = new Set(
      validatedMoves.map((mv) => String(mv.payload.deliveryRef || '')).filter(Boolean)
    );
    let extraIn = 0;
    for (const d of deliveries) {
      if (String(d.payload.materialCode || '') !== code) continue;
      if (d.status !== 'valide' && d.status !== 'validee') continue;
      if (linkedDeliveryCodes.has(d.code) || d.payload.stockEntryGenerated) continue;
      const q = Math.max(0, Number(d.payload.qtyReceived || 0));
      const pu = Number(d.payload.unitPrice || refPrice);
      extraIn += q;
      pmpNumerator += q * pu;
      pmpDenominator += q;
    }

    const totalIn = validatedIn + extraIn;
    const available = roundNum(initialStock + totalIn - validatedOut + adjustments, 3);
    const pmpUnitPrice = pmpDenominator > 0 ? Math.round(pmpNumerator / pmpDenominator) : refPrice;
    const stockValue = Math.round(Math.max(0, available) * pmpUnitPrice);

    const consumedLast30Days = validatedMoves
      .filter((mv) => String(mv.payload.type) === 'sortie' && String(mv.payload.date || '') >= cutoff30)
      .reduce((s, mv) => s + Number(mv.payload.qty || 0), 0);

    const abnormalConsumption = minStock > 0 && consumedLast30Days > minStock * 3;
    const status: MaterialStockSummary['status'] =
      available < 0 ? 'negatif' : available === 0 ? 'rupture' : minStock > 0 && available <= minStock ? 'alerte' : 'ok';

    return {
      id: m.id,
      code,
      name: String(m.payload.name || code),
      category: String(m.payload.category || 'Général'),
      unit: String(m.payload.unit || 'u'),
      initialStock,
      validatedIn: roundNum(totalIn, 3),
      validatedOut: roundNum(validatedOut, 3),
      adjustments: roundNum(adjustments, 3),
      available,
      referenceUnitPrice: refPrice,
      pmpUnitPrice,
      stockValue,
      minStock,
      status,
      consumedLast30Days: roundNum(consumedLast30Days, 3),
      abnormalConsumption,
    };
  });
}

export interface PurchaseOrderBalance {
  id: string;
  code: string;
  supplier: string;
  materialCode: string;
  orderedQty: number;
  deliveredQty: number;
  remainingQty: number;
  totalAmount: number;
  overDelivered: boolean;
  deliveryCount: number;
}

export function computePurchaseOrderBalances(
  purchaseOrders: BusinessRecord[],
  deliveries: BusinessRecord[]
): PurchaseOrderBalance[] {
  return purchaseOrders.map((po) => {
    const orderedQty = Number(po.payload.qty || 0);
    const linked = deliveries.filter((d) => String(d.payload.purchaseOrderRef || '') === po.code);
    const deliveredQty = linked.reduce((s, d) => s + Number(d.payload.qtyReceived || 0), 0);
    const remainingQty = roundNum(orderedQty - deliveredQty, 3);
    return {
      id: po.id,
      code: po.code,
      supplier: String(po.payload.supplier || ''),
      materialCode: String(po.payload.materialCode || ''),
      orderedQty,
      deliveredQty: roundNum(deliveredQty, 3),
      remainingQty,
      totalAmount: Number(po.payload.totalAmount || 0),
      overDelivered: orderedQty > 0 && deliveredQty > orderedQty + 0.001,
      deliveryCount: linked.length,
    };
  });
}

/**
 * Avancement physique pondéré par le déboursé sec budgété des ouvrages (Section 4.4 & 40.2)
 * Ne fait jamais une simple moyenne lorsque les pondérations financières existent.
 */
export function computeWeightedProjectProgress(
  projectId: string,
  records: BusinessRecord[]
): { progressPct: number; method: 'pondere_ds' | 'taches' | 'aucune'; executedValue: number; budgetedValue: number } {
  const workItems = records.filter((r) => r.kind === 'work_item' && (!projectId || r.projectId === projectId));
  const dailyLogs = records.filter((r) => r.kind === 'daily_log' && (!projectId || r.projectId === projectId) && r.status !== 'refuse');

  const weighted = workItems.filter((w) => Number(w.payload.qty || 0) > 0 && Number(w.payload.debourseSecUnit || w.payload.unitPrice || 0) > 0);
  if (weighted.length > 0) {
    let budgetedValue = 0;
    let executedValue = 0;
    for (const w of weighted) {
      const plannedQty = Number(w.payload.qty || 0);
      const weight = Number(w.payload.debourseSecUnit || w.payload.unitPrice || 0);
      const loggedQty = dailyLogs
        .filter((l) => String(l.payload.workItemCode || '') === w.code)
        .reduce((s, l) => s + Number(l.payload.qtyDone || 0), 0);
      const execQty = Math.min(plannedQty, Math.max(Number(w.payload.executedQty || 0), loggedQty));
      budgetedValue += plannedQty * weight;
      executedValue += execQty * weight;
    }
    return {
      progressPct: budgetedValue > 0 ? roundNum((executedValue / budgetedValue) * 100, 1) : 0,
      method: 'pondere_ds',
      executedValue: Math.round(executedValue),
      budgetedValue: Math.round(budgetedValue),
    };
  }

  const tasks = records.filter((r) => r.kind === 'task' && (!projectId || r.projectId === projectId));
  if (tasks.length > 0) {
    const avg = tasks.reduce((s, t) => s + Math.min(100, Math.max(0, Number(t.payload.progress || 0))), 0) / tasks.length;
    return { progressPct: roundNum(avg, 1), method: 'taches', executedValue: 0, budgetedValue: 0 };
  }

  return { progressPct: 0, method: 'aucune', executedValue: 0, budgetedValue: 0 };
}

export interface WorkerRemunerationRow {
  code: string;
  name: string;
  trade: string;
  payType: string;
  dailyRate: number;
  daysWorked: number;
  expectedAmount: number;
  advancesPaid: number;
  balanceDue: number;
}

export function computeWorkerRemuneration(
  employees: BusinessRecord[],
  timesheets: BusinessRecord[],
  expenses: BusinessRecord[]
): WorkerRemunerationRow[] {
  return employees.map((emp) => {
    const empTs = timesheets.filter((t) => String(t.payload.employeeCode || '') === emp.code && t.status !== 'refuse');
    const daysWorked = empTs.reduce((s, t) => {
      const pres = String(t.payload.presence || 'Présent');
      if (pres.toLowerCase().includes('absent')) return s;
      return s + Number(t.payload.days || 0);
    }, 0);
    const rate = Number(emp.payload.dailyRate || 0);
    const expectedAmount = empTs.reduce((s, t) => s + Number(t.payload.cost || Number(t.payload.days || 0) * rate), 0);

    const empName = String(emp.payload.name || '').toLowerCase();
    const advancesPaid = expenses
      .filter(
        (e) =>
          (e.status === 'paye' || e.status === 'valide') &&
          (String(e.payload.beneficiary || '').toLowerCase().includes(emp.code.toLowerCase()) ||
            (empName && String(e.payload.beneficiary || '').toLowerCase().includes(empName)))
      )
      .reduce((s, e) => s + Number(e.payload.amount || 0), 0);

    return {
      code: emp.code,
      name: String(emp.payload.name || emp.code),
      trade: String(emp.payload.trade || 'Ouvrier'),
      payType: String(emp.payload.payType || 'Journalier'),
      dailyRate: rate,
      daysWorked: roundNum(daysWorked, 1),
      expectedAmount: Math.round(expectedAmount),
      advancesPaid: Math.round(advancesPaid),
      balanceDue: Math.round(expectedAmount - advancesPaid),
    };
  });
}

/**
 * Contrôles automatiques de cohérence (32_CONTROLES — Section 42)
 */
export interface CoherenceIssue {
  id: string;
  severity: 'critique' | 'avertissement' | 'info';
  module: string;
  title: string;
  detail: string;
  recommendedAction: string;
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
        recommendedAction: 'Renommez ou fusionnez les doublons pour fiabiliser les liaisons.',
        targetRoute: kind === 'material' ? 'materials' : kind === 'work_item' ? 'metres' : kind === 'supplier' ? 'suppliers' : kind === 'employee' ? 'personnel' : 'settings',
      });
    }
  }

  // 2. Ouvrages incomplets ou quantité exécutée > quantité contractuelle
  const workItems = records.filter((r) => r.kind === 'work_item');
  const dailyLogs = records.filter((r) => r.kind === 'daily_log');
  const materials = records.filter((r) => r.kind === 'material');
  const matCodes = new Set(materials.map((m) => m.code));
  for (const wi of workItems) {
    if (!wi.payload.lot || !wi.payload.unit || Number(wi.payload.qty || 0) <= 0) {
      issues.push({
        id: `wi-inc-${wi.id}`,
        severity: 'avertissement',
        module: 'Études',
        title: `Ouvrage incomplet : ${wi.code}`,
        detail: `${String(wi.payload.designation || 'Sans désignation')} manque de lot, unité ou quantité positive.`,
        recommendedAction: 'Complétez le lot, l’unité et la quantité dans Métrés / DQE.',
        targetRoute: 'metres',
      });
    }
    const execSum = dailyLogs
      .filter((l) => String(l.payload.workItemCode || '') === wi.code)
      .reduce((s, l) => s + Number(l.payload.qtyDone || 0), 0);
    const planned = Number(wi.payload.qty || 0);
    if (planned > 0 && execSum > planned + 0.001) {
      issues.push({
        id: `wi-over-${wi.id}`,
        severity: 'critique',
        module: 'Avancement',
        title: `Quantité exécutée > contractuelle : ${wi.code}`,
        detail: `Cumul journalier ${roundNum(execSum, 2)} > prévu ${roundNum(planned, 2)} ${String(wi.payload.unit || '')}.`,
        recommendedAction: 'Vérifiez les saisies journalières ou émettez un avenant validé.',
        targetRoute: 'daily_logs',
      });
    }
  }

  // 3. Compositions avec matériau inconnu ou prix manquant
  for (const comp of records.filter((r) => r.kind === 'composition')) {
    const mc = String(comp.payload.materialCode || '');
    if (mc && matCodes.size > 0 && !matCodes.has(mc)) {
      issues.push({
        id: `comp-mat-${comp.id}`,
        severity: 'critique',
        module: 'Compositions',
        title: `Matériau inconnu dans composition ${comp.code}`,
        detail: `La référence ${mc} n’existe pas dans le référentiel Matériaux.`,
        recommendedAction: 'Créez le matériau manquant ou corrigez la composition.',
        targetRoute: 'compositions',
      });
    }
  }

  // 4. Stock négatif / sous seuil / consommation anormale (calcul PMP réel)
  const deliveries = records.filter((r) => r.kind === 'delivery');
  const movements = records.filter((r) => r.kind === 'stock_movement');
  const stockSummary = computeMaterialStockAndPmp(materials, deliveries, movements);
  for (const s of stockSummary) {
    if (s.status === 'negatif') {
      issues.push({
        id: `neg-${s.id}`,
        severity: 'critique',
        module: 'Stocks',
        title: `Stock négatif : ${s.code} (${s.name})`,
        detail: `Solde théorique = ${s.available} ${s.unit} (Initial ${s.initialStock} + Entrées ${s.validatedIn} − Sorties ${s.validatedOut}).`,
        recommendedAction: 'Enregistrez la livraison manquante ou justifiez un ajustement d’inventaire.',
        targetRoute: 'materials',
      });
    } else if (s.status === 'rupture' || s.status === 'alerte') {
      issues.push({
        id: `low-${s.id}`,
        severity: s.status === 'rupture' ? 'critique' : 'avertissement',
        module: 'Stocks',
        title: s.status === 'rupture' ? `Rupture de stock : ${s.name}` : `Seuil minimum atteint : ${s.name}`,
        detail: `Disponible : ${s.available} ${s.unit} (seuil d’alerte : ${s.minStock}). PMP : ${formatFcfa(s.pmpUnitPrice)}.`,
        recommendedAction: 'Créez une demande d’achat ou un bon de commande.',
        targetRoute: 'purchase_requests',
      });
    }
    if (s.abnormalConsumption) {
      issues.push({
        id: `abn-${s.id}`,
        severity: 'avertissement',
        module: 'Stocks',
        title: `Consommation élevée sur 30 j : ${s.name}`,
        detail: `${s.consumedLast30Days} ${s.unit} sortis (> 3× le seuil minimum ${s.minStock}).`,
        recommendedAction: 'Comparez aux quantités exécutées dans le journal quotidien.',
        targetRoute: 'stock_out',
      });
    }
  }

  // 5. Bons de commande : livraisons excédentaires ou BC sans fournisseur
  const purchaseOrders = records.filter((r) => r.kind === 'purchase_order');
  for (const po of purchaseOrders) {
    if (!po.payload.supplier || !po.payload.materialCode) {
      issues.push({
        id: `po-inc-${po.id}`,
        severity: 'avertissement',
        module: 'Achats',
        title: `Bon de commande incomplet : ${po.code}`,
        detail: 'Fournisseur ou matériau manquant.',
        recommendedAction: 'Complétez la fiche BC avant validation.',
        targetRoute: 'purchase_orders',
      });
    }
  }
  for (const bal of computePurchaseOrderBalances(purchaseOrders, deliveries)) {
    if (bal.overDelivered) {
      issues.push({
        id: `po-over-${bal.id}`,
        severity: 'critique',
        module: 'Livraisons',
        title: `Livraison excédentaire sur ${bal.code}`,
        detail: `Reçu ${bal.deliveredQty} > commandé ${bal.orderedQty} (${bal.materialCode}).`,
        recommendedAction: 'Contrôlez le bon de livraison fournisseur et ajustez le BC si autorisé.',
        targetRoute: 'deliveries',
      });
    }
  }

  // 6. Dépenses : sans justificatif, doublons potentiels, montants inhabituels
  const expenses = records.filter((r) => r.kind === 'expense');
  const expSigMap = new Map<string, number>();
  const expAmounts = expenses.map((e) => Number(e.payload.amount || 0)).filter((n) => n > 0);
  const avgExp = expAmounts.length >= 3 ? expAmounts.reduce((a, b) => a + b, 0) / expAmounts.length : 0;

  for (const e of expenses) {
    const amt = Number(e.payload.amount || 0);
    if (!e.payload.receiptRef && amt >= 50000) {
      issues.push({
        id: `exp-doc-${e.id}`,
        severity: 'avertissement',
        module: 'Finances',
        title: `Dépense sans justificatif (${formatFcfa(amt)})`,
        detail: `${String(e.payload.description || e.code)} n’a aucune référence de reçu ou facture.`,
        recommendedAction: 'Ajoutez le numéro de facture ou reçu avant paiement.',
        targetRoute: 'finances',
      });
    }
    const sig = `${String(e.payload.date || '')}|${amt}|${String(e.payload.beneficiary || '').toLowerCase()}`;
    if (amt > 0 && String(e.payload.date || '')) {
      expSigMap.set(sig, (expSigMap.get(sig) || 0) + 1);
    }
    if (avgExp > 0 && amt > avgExp * 3.5 && amt > 250000) {
      issues.push({
        id: `exp-high-${e.id}`,
        severity: 'avertissement',
        module: 'Finances',
        title: `Montant inhabituel : ${e.code} (${formatFcfa(amt)})`,
        detail: `Supérieur à 3,5× la dépense moyenne enregistrée (${formatFcfa(avgExp)}).`,
        recommendedAction: 'Confirmez la validation DG et la pièce justificative.',
        targetRoute: 'finances',
      });
    }
  }
  for (const [sig, count] of expSigMap.entries()) {
    if (count > 1) {
      const [dt, amtStr, ben] = sig.split('|');
      issues.push({
        id: `exp-dup-${sig}`,
        severity: 'critique',
        module: 'Finances',
        title: `Doublon potentiel de dépense (${formatFcfa(Number(amtStr))})`,
        detail: `${count} écritures identiques le ${dt} pour « ${ben || 'bénéficiaire non précisé'} ».`,
        recommendedAction: 'Vérifiez et supprimez ou annulez le doublon si nécessaire.',
        targetRoute: 'finances',
      });
    }
  }

  // 7. Écart entre dépenses payées en espèces et sorties de caisse
  const cashOutTotal = records
    .filter((r) => r.kind === 'cash_entry' && String(r.payload.type) === 'sortie' && r.status === 'valide')
    .reduce((s, r) => s + Number(r.payload.amount || 0), 0);
  const cashPaidExpTotal = expenses
    .filter((e) => (e.status === 'paye' || e.status === 'valide') && String(e.payload.paymentMethod || '').toLowerCase().includes('esp'))
    .reduce((s, e) => s + Number(e.payload.amount || 0), 0);
  if ((cashOutTotal > 0 || cashPaidExpTotal > 0) && Math.abs(cashOutTotal - cashPaidExpTotal) > 1000) {
    issues.push({
      id: 'cash-variance',
      severity: 'avertissement',
      module: 'Caisse',
      title: 'Écart entre dépenses espèces et journal de caisse',
      detail: `Dépenses espèces payées : ${formatFcfa(cashPaidExpTotal)} · Sorties de caisse validées : ${formatFcfa(cashOutTotal)}.`,
      recommendedAction: 'Rapprochez les pièces de caisse avec le journal des dépenses.',
      targetRoute: 'cash',
    });
  }

  // 8. Pointages sans ouvrier ou sans chantier
  for (const ts of records.filter((r) => r.kind === 'timesheet')) {
    if (!ts.payload.employeeCode || !ts.projectId) {
      issues.push({
        id: `ts-inc-${ts.id}`,
        severity: 'avertissement',
        module: 'Pointages',
        title: `Pointage incomplet : ${ts.code}`,
        detail: 'Ouvrier ou chantier non renseigné.',
        recommendedAction: 'Rattachez le matricule ouvrier et le chantier concerné.',
        targetRoute: 'timesheets',
      });
    }
  }

  // 9. Tâches en retard ou sans date
  const today = new Date().toISOString().slice(0, 10);
  for (const t of records.filter((r) => r.kind === 'task')) {
    const end = String(t.payload.endDate || '');
    const start = String(t.payload.startDate || '');
    const progress = Number(t.payload.progress || 0);
    if (!start || !end) {
      issues.push({
        id: `nodate-${t.id}`,
        severity: 'info',
        module: 'Planning',
        title: `Tâche sans date : ${String(t.payload.title || t.code)}`,
        detail: 'Les dates début/fin sont requises pour le Gantt et le chemin critique.',
        recommendedAction: 'Renseignez les dates prévues.',
        targetRoute: 'planning',
      });
    } else if (end < today && progress < 100) {
      issues.push({
        id: `late-${t.id}`,
        severity: 'critique',
        module: 'Planning',
        title: `Tâche en retard : ${String(t.payload.title || t.code)}`,
        detail: `Échéance prévue ${end} · avancement actuel ${progress}%.`,
        recommendedAction: 'Réorganisez l’équipe ou mettez à jour la date de fin avec justification.',
        targetRoute: 'planning',
      });
    }
  }

  // 10. Chantiers sans chef chantier & dépassement budgétaire
  for (const p of projects) {
    if (p.status === 'en_cours' && !p.assignedChefEmail) {
      issues.push({
        id: `nochef-${p.id}`,
        severity: 'info',
        module: 'Chantiers',
        title: `Chantier actif sans chef affecté : ${p.name}`,
        detail: 'Affectez un chef chantier pour déléguer la saisie terrain.',
        recommendedAction: 'Ouvrez Entreprise ou la fiche chantier pour affecter un chef.',
        targetRoute: 'projects',
      });
    }
    const pFin = computeFinancialSummary(records.filter((r) => r.projectId === p.id), [p]);
    if (p.initialBudget > 0 && pFin.engaged > p.initialBudget) {
      issues.push({
        id: `overbud-${p.id}`,
        severity: 'critique',
        module: 'Finances',
        title: `Dépassement budgétaire engagé : ${p.name}`,
        detail: `Engagé ${formatFcfa(pFin.engaged)} > Budget initial ${formatFcfa(p.initialBudget)}.`,
        recommendedAction: 'Analysez les postes coûteux et préparez une révision budgétaire.',
        targetRoute: 'finances',
      });
    }
  }

  // 11. Incidents ouverts & actions correctives échues
  for (const inc of records.filter((r) => (r.kind === 'incident' || r.kind === 'inspection') && r.status !== 'resolu' && r.status !== 'cloture')) {
    const due = String(inc.payload.dueDate || '');
    const isOverdue = Boolean(due && due < today);
    issues.push({
      id: `inc-${inc.id}`,
      severity: String(inc.payload.severity) === 'critique' || isOverdue ? 'critique' : 'avertissement',
      module: inc.kind === 'inspection' ? 'Qualité & Sécurité' : 'Événements',
      title: `${isOverdue ? 'Action échue : ' : 'Action ouverte : '}${String(inc.payload.title || inc.code)}`,
      detail: `Responsable : ${String(inc.payload.owner || 'À désigner')} · Échéance : ${due || 'Non fixée'}.`,
      recommendedAction: 'Suivez la résolution et clôturez avec preuve.',
      targetRoute: inc.kind === 'inspection' ? 'quality' : 'incidents',
    });
  }

  // 12. Demandes d'achat en attente
  const pendingPr = records.filter((r) => r.kind === 'purchase_request' && r.status === 'en_attente');
  if (pendingPr.length > 0) {
    issues.push({
      id: 'pending-pr',
      severity: 'info',
      module: 'Achats',
      title: `${pendingPr.length} demande(s) d’achat en attente de validation DG`,
      detail: 'Aucun engagement financier n’est créé avant validation explicite.',
      recommendedAction: 'Validez ou refusez les demandes dans Approvisionnements.',
      targetRoute: 'purchase_requests',
    });
  }

  return issues;
}

