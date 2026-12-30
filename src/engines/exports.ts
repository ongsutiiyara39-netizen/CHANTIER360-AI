import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CadPlan, DqeSummary, MetreLine, PublicStudySession, WorkItemStudy } from '../types/domain';
import { formatFcfa, formatNum } from './calculations';

/**
 * Exporte un classeur Excel .xlsx RÉELLEMENT modifiable avec formules Excel fiables et feuilles structurées
 */
export function exportStudyToExcel(study: {
  title: string;
  clientLabel?: string;
  location?: string;
  plan?: CadPlan;
  metreLines: MetreLine[];
  workItems: WorkItemStudy[];
  dqe: DqeSummary;
}) {
  const wb = XLSX.utils.book_new();

  // Feuille 1 : Paramètres
  const paramRows: (string | number)[][] = [
    ['CHANTIER360 AI — DOSSIER D’ÉTUDE TECHNIQUE & DEVIS'],
    ['Projet / Étude', study.title],
    ['Client', study.clientLabel || 'Non renseigné'],
    ['Localisation', study.location || 'Non renseignée'],
    ['Devise', 'FCFA'],
    ['Taux TVA (%)', study.dqe.tvaRate],
    ['Date d’export', new Date().toLocaleDateString('fr-FR')],
  ];
  if (study.plan) {
    paramRows.push(
      [''],
      ['PARAMÈTRES ARCHITECTURAUX DU PLAN'],
      ['Unité', study.plan.params.unit],
      ['Échelle', study.plan.params.scaleLabel],
      ['Nombre de niveaux', study.plan.params.floors],
      ['Épaisseur murs porteurs (m)', study.plan.params.wallThickness],
      ['Hauteur sous plafond (m)', study.plan.params.ceilingHeight],
      ['Épaisseur dalle (m)', study.plan.params.slabThickness],
      ['Section poteaux (m)', `${study.plan.params.columnWidth} × ${study.plan.params.columnDepth}`]
    );
  }
  const wsParams = XLSX.utils.aoa_to_sheet(paramRows);
  wsParams['!cols'] = [{ wch: 30 }, { wch: 42 }];
  XLSX.utils.book_append_sheet(wb, wsParams, 'Parametres');

  // Feuille 2 : Métré détaillé (avec formules)
  const metreAoA: (string | number | { t: string; f: string })[][] = [
    ['Code ouvrage', 'Lot', 'Désignation', 'Localisation', 'Unité', 'Long. (m)', 'Larg./H (m)', 'Nombre', 'Coeff.', 'Déduction', 'Qté brute', 'Qté nette', 'Formule & Source', 'Statut'],
  ];
  study.metreLines.forEach((m, i) => {
    const r = i + 2;
    metreAoA.push([
      m.workItemCode,
      m.lot,
      m.designation,
      m.location,
      m.unit,
      m.length ?? '',
      m.width ?? m.height ?? m.thickness ?? '',
      m.count,
      m.coefficient,
      m.deductionArea ?? 0,
      m.computedQty,
      { t: 'n', f: `MAX(0,K${r}-J${r})` },
      `${m.formula} (${m.sourceNote})`,
      m.status,
    ]);
  });
  const wsMetre = XLSX.utils.aoa_to_sheet(metreAoA);
  wsMetre['!cols'] = [
    { wch: 12 }, { wch: 24 }, { wch: 36 }, { wch: 22 }, { wch: 8 },
    { wch: 10 }, { wch: 10 }, { wch: 9 }, { wch: 8 }, { wch: 10 },
    { wch: 11 }, { wch: 11 }, { wch: 40 }, { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMetre, 'Metre_Detaille');

  // Feuille 3 : Compositions matériaux
  const compAoA: (string | number | { t: string; f: string })[][] = [
    ['Code ouvrage', 'Désignation ouvrage', 'Code MAT', 'Matériau', 'Unité', 'Qté / u', 'Pertes (%)', 'PU (FCFA)', 'Coût matériau / u'],
  ];
  let cr = 2;
  for (const wi of study.workItems) {
    for (const mat of wi.materials) {
      compAoA.push([
        wi.code,
        wi.designation,
        mat.materialCode,
        mat.materialName,
        mat.unit,
        mat.qtyPerUnit,
        mat.wastePct,
        mat.unitPrice,
        { t: 'n', f: `F${cr}*(1+G${cr}/100)*H${cr}` },
      ]);
      cr++;
    }
  }
  const wsComp = XLSX.utils.aoa_to_sheet(compAoA);
  wsComp['!cols'] = [{ wch: 12 }, { wch: 32 }, { wch: 12 }, { wch: 30 }, { wch: 8 }, { wch: 10 }, { wch: 10 }, { wch: 14 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsComp, 'Compositions');

  // Feuille 4 : Déboursé sec & Sous-détail de prix (avec formules SUM)
  const dsAoA: (string | number | { t: string; f: string })[][] = [
    ['Code', 'Désignation', 'Unité', 'Matériaux / u', 'Main-d’œuvre / u', 'Matériel / u', 'Sous-trait. / u', 'Transport / u', 'Autres / u', 'DS unitaire', 'Coeff.', 'PU HT vente'],
  ];
  study.dqe.lines.forEach((l, i) => {
    const r = i + 2;
    dsAoA.push([
      l.workItemCode,
      l.designation,
      l.unit,
      l.materialCostUnit,
      l.laborCostUnit,
      l.equipmentCostUnit,
      l.subcontractCostUnit,
      l.transportCostUnit,
      l.otherDirectUnit,
      { t: 'n', f: `SUM(D${r}:I${r})` },
      l.coefficient,
      { t: 'n', f: `ROUND(J${r}*K${r},0)` },
    ]);
  });
  const wsDs = XLSX.utils.aoa_to_sheet(dsAoA);
  wsDs['!cols'] = [{ wch: 12 }, { wch: 36 }, { wch: 8 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 9 }, { wch: 15 }];
  XLSX.utils.book_append_sheet(wb, wsDs, 'Debourse_Sec');

  // Feuille 5 : DQE / Devis Quantitatif et Estimatif (avec formules)
  const dqeAoA: (string | number | { t: string; f: string })[][] = [
    ['Code', 'Lot', 'Désignation', 'Unité', 'Quantité', 'DS unitaire', 'DS total (FCFA)', 'PU HT (FCFA)', 'Montant HT (FCFA)'],
  ];
  study.dqe.lines.forEach((l, i) => {
    const r = i + 2;
    dqeAoA.push([
      l.workItemCode,
      l.lot,
      l.designation,
      l.unit,
      l.qty,
      l.debourseSecUnit,
      { t: 'n', f: `E${r}*F${r}` },
      l.sellingUnitPrice,
      { t: 'n', f: `E${r}*H${r}` },
    ]);
  });
  const lastDataRow = Math.max(2, study.dqe.lines.length + 1);
  dqeAoA.push(
    ['', '', '', '', '', 'TOTAL DÉBOURSÉ SEC', { t: 'n', f: `SUM(G2:G${lastDataRow})` }, 'TOTAL HT', { t: 'n', f: `SUM(I2:I${lastDataRow})` }],
    ['', '', '', '', '', '', '', `TVA (${study.dqe.tvaRate}%)`, { t: 'n', f: `ROUND(I${lastDataRow + 1}*${study.dqe.tvaRate}/100,0)` }],
    ['', '', '', '', '', '', '', 'TOTAL TTC (FCFA)', { t: 'n', f: `I${lastDataRow + 1}+I${lastDataRow + 2}` }]
  );
  const wsDqe = XLSX.utils.aoa_to_sheet(dqeAoA);
  wsDqe['!cols'] = [{ wch: 12 }, { wch: 24 }, { wch: 38 }, { wch: 8 }, { wch: 11 }, { wch: 14 }, { wch: 16 }, { wch: 14 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsDqe, 'DQE_Recap');

  const safeName = study.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  XLSX.writeFile(wb, `CHANTIER360_${safeName}.xlsx`);
}

function addPdfHeader(doc: jsPDF, title: string, subtitle: string) {
  doc.setFillColor(15, 33, 55); // Navy #0F2137
  doc.rect(0, 0, 210, 28, 'F');
  doc.setFillColor(234, 88, 12); // Orange #EA580C
  doc.rect(0, 28, 210, 2.2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text('CHANTIER360 AI', 14, 13);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('Votre chantier, votre entreprise, votre intelligence de gestion.', 14, 20);

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(title, 196, 13, { align: 'right' });
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(subtitle, 196, 20, { align: 'right' });
}

export function exportDqeToPdf(study: Pick<PublicStudySession, 'title' | 'clientLabel' | 'location'>, metreLines: MetreLine[], dqe: DqeSummary) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  addPdfHeader(doc, 'DQE & DÉBOURSÉ SEC', `Édité le ${new Date().toLocaleDateString('fr-FR')}`);

  doc.setTextColor(15, 33, 55);
  doc.setFontSize(10);
  doc.text(`Étude : ${study.title}`, 14, 38);
  doc.text(`Client : ${study.clientLabel || 'Non renseigné'} · Localisation : ${study.location || 'Non renseignée'}`, 14, 44);

  autoTable(doc, {
    startY: 50,
    head: [['Code', 'Désignation', 'Unité', 'Qté', 'DS unit.', 'PU HT', 'Montant HT']],
    body: dqe.lines.map((l) => [
      l.workItemCode,
      l.designation,
      l.unit,
      formatNum(l.qty, 2),
      formatFcfa(l.debourseSecUnit),
      formatFcfa(l.sellingUnitPrice),
      formatFcfa(l.amountHt),
    ]),
    styles: { fontSize: 7.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 33, 55], textColor: 255 },
    columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 120;
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`Total Déboursé Sec : ${formatFcfa(dqe.totalDebourseSec)}`, 196, finalY + 10, { align: 'right' });
  doc.text(`Total HT : ${formatFcfa(dqe.totalHt)}`, 196, finalY + 16, { align: 'right' });
  doc.text(`TVA (${dqe.tvaRate}%) : ${formatFcfa(dqe.tvaAmount)}`, 196, finalY + 22, { align: 'right' });
  doc.setTextColor(234, 88, 12);
  doc.setFontSize(11);
  doc.text(`TOTAL TTC : ${formatFcfa(dqe.totalTtc)}`, 196, finalY + 30, { align: 'right' });

  // Page 2: Métré détaillé
  if (metreLines.length > 0) {
    doc.addPage();
    addPdfHeader(doc, 'MÉTRÉ DÉTAILLÉ', study.title);
    autoTable(doc, {
      startY: 38,
      head: [['Code', 'Désignation', 'Unité', 'Formule de calcul', 'Qté nette', 'Statut']],
      body: metreLines.map((m) => [
        m.workItemCode,
        m.designation,
        m.unit,
        m.formula,
        formatNum(m.netQty, 2),
        m.status === 'valide' ? 'Validé' : m.status === 'estime' ? 'Estimation' : 'À vérifier',
      ]),
      styles: { fontSize: 7.5, cellPadding: 2.5 },
      headStyles: { fillColor: [15, 33, 55], textColor: 255 },
      columnStyles: { 4: { halign: 'right' } },
    });
  }

  doc.setTextColor(100, 116, 139);
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.text('Document généré par CHANTIER360 AI — À vérifier et valider par un ingénieur / métreur qualifié avant exécution.', 14, 288);

  const safeName = study.title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
  doc.save(`CHANTIER360_DQE_${safeName}.pdf`);
}

export function exportTextReportToPdf(title: string, subtitle: string, bodyText: string) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  addPdfHeader(doc, title.toUpperCase().slice(0, 40), subtitle);
  doc.setTextColor(15, 33, 55);
  doc.setFontSize(9.5);
  const split = doc.splitTextToSize(bodyText, 182);
  let y = 40;
  for (const line of split) {
    if (y > 278) {
      doc.addPage();
      y = 20;
    }
    doc.text(String(line), 14, y);
    y += 5;
  }
  doc.save(`CHANTIER360_${title.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32)}.pdf`);
}

export function exportTableToExcel(filename: string, sheetName: string, headers: string[], rows: (string | number)[][]) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, `CHANTIER360_${filename}.xlsx`);
}

export function exportSituationsToPdf(params: {
  companyName: string;
  projectName: string;
  tvaRate: number;
  rows: Array<{
    code: string;
    period: string;
    designation: string;
    prevQty: number;
    cumQty: number;
    periodQty: number;
    unitPrice: number;
    periodAmount: number;
    retentionPct: number;
    retentionAmount: number;
    netPayable: number;
    status: string;
  }>;
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFillColor(15, 33, 55);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setFillColor(234, 88, 12);
  doc.rect(0, 26, 297, 2, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text('CHANTIER360 AI — SITUATION / ATTACHEMENT DE TRAVAUX', 14, 12);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`${params.companyName} · Chantier : ${params.projectName}`, 14, 19);
  doc.text(`Édité le ${new Date().toLocaleDateString('fr-FR')}`, 283, 19, { align: 'right' });

  const totalPeriodHt = params.rows.reduce((s, r) => s + r.periodAmount, 0);
  const totalTva = Math.round((totalPeriodHt * params.tvaRate) / 100);
  const totalRetention = params.rows.reduce((s, r) => s + r.retentionAmount, 0);
  const totalNet = totalPeriodHt + totalTva - totalRetention;

  autoTable(doc, {
    startY: 34,
    head: [['Code', 'Période', 'Désignation', 'Cum. préc.', 'Cum. act.', 'Qté période', 'PU HT', 'Montant HT', 'Retenue', 'Net HT', 'Statut']],
    body: params.rows.map((r) => [
      r.code,
      r.period,
      r.designation,
      formatNum(r.prevQty, 2),
      formatNum(r.cumQty, 2),
      formatNum(r.periodQty, 2),
      formatFcfa(r.unitPrice),
      formatFcfa(r.periodAmount),
      `${r.retentionPct}% (${formatFcfa(r.retentionAmount)})`,
      formatFcfa(r.netPayable),
      r.status,
    ]),
    styles: { fontSize: 7.5, cellPadding: 2.2 },
    headStyles: { fillColor: [15, 33, 55], textColor: 255 },
    columnStyles: {
      3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' },
      6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 120;
  doc.setTextColor(15, 33, 55);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`Total Période HT : ${formatFcfa(totalPeriodHt)}`, 283, finalY + 10, { align: 'right' });
  doc.text(`TVA (${params.tvaRate}%) : ${formatFcfa(totalTva)}`, 283, finalY + 16, { align: 'right' });
  doc.text(`Retenues de garantie : − ${formatFcfa(totalRetention)}`, 283, finalY + 22, { align: 'right' });
  doc.setTextColor(234, 88, 12);
  doc.setFontSize(11);
  doc.text(`NET À PAYER TTC : ${formatFcfa(totalNet)}`, 283, finalY + 30, { align: 'right' });

  doc.setTextColor(100, 116, 139);
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.text('Situation figée après validation DG. Toute correction s’effectue par révision ou nouvelle situation.', 14, 198);

  doc.save(`CHANTIER360_SITUATION_${params.projectName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 30)}.pdf`);
}

