import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Upload, CheckCircle2, AlertTriangle, FileSpreadsheet } from 'lucide-react';
import type { BusinessRecord, Project, RecordKind } from '../../types/domain';

interface ExcelImportWizardProps {
  projects: Project[];
  existingRecords: BusinessRecord[];
  onCreateRecord: (input: { kind: RecordKind; projectId: string; code: string; status: string; payload: Record<string, unknown> }) => Promise<void>;
  onWriteAudit: (action: string, code?: string) => Promise<void>;
}

type ImportTarget = 'material' | 'employee' | 'expense' | 'supplier' | 'client' | 'work_item';

const TARGET_SCHEMAS: Record<ImportTarget, { label: string; prefix: string; fields: Array<{ key: string; label: string; required?: boolean; numeric?: boolean }> }> = {
  material: {
    label: 'Matériaux (MAT)',
    prefix: 'MAT',
    fields: [
      { key: 'code', label: 'Code unique' },
      { key: 'name', label: 'Désignation', required: true },
      { key: 'category', label: 'Catégorie' },
      { key: 'unit', label: 'Unité' },
      { key: 'unitPrice', label: 'Prix unitaire', numeric: true },
      { key: 'initialStock', label: 'Stock initial', numeric: true },
      { key: 'minStock', label: 'Seuil alerte', numeric: true },
    ],
  },
  employee: {
    label: 'Personnel & Ouvriers (MO)',
    prefix: 'MO',
    fields: [
      { key: 'code', label: 'Matricule' },
      { key: 'name', label: 'Nom & prénoms', required: true },
      { key: 'trade', label: 'Métier / Qualification' },
      { key: 'phone', label: 'Téléphone' },
      { key: 'dailyRate', label: 'Tarif journalier', numeric: true },
    ],
  },
  expense: {
    label: 'Dépenses (DEP)',
    prefix: 'DEP',
    fields: [
      { key: 'code', label: 'Code' },
      { key: 'date', label: 'Date' },
      { key: 'category', label: 'Catégorie' },
      { key: 'description', label: 'Description', required: true },
      { key: 'beneficiary', label: 'Bénéficiaire' },
      { key: 'amount', label: 'Montant (FCFA)', required: true, numeric: true },
    ],
  },
  supplier: {
    label: 'Fournisseurs (FOU)',
    prefix: 'FOU',
    fields: [
      { key: 'code', label: 'Code' },
      { key: 'name', label: 'Raison sociale', required: true },
      { key: 'specialty', label: 'Spécialité' },
      { key: 'phone', label: 'Téléphone' },
      { key: 'address', label: 'Adresse' },
    ],
  },
  client: {
    label: 'Clients (CLI)',
    prefix: 'CLI',
    fields: [
      { key: 'code', label: 'Code' },
      { key: 'name', label: 'Nom / Raison sociale', required: true },
      { key: 'phone', label: 'Téléphone' },
      { key: 'address', label: 'Adresse' },
      { key: 'contractTotal', label: 'Montant marchés', numeric: true },
    ],
  },
  work_item: {
    label: 'Ouvrages / DQE (OUV)',
    prefix: 'OUV',
    fields: [
      { key: 'code', label: 'Code ouvrage' },
      { key: 'lot', label: 'Lot' },
      { key: 'designation', label: 'Désignation', required: true },
      { key: 'unit', label: 'Unité' },
      { key: 'qty', label: 'Quantité', numeric: true },
      { key: 'debourseSecUnit', label: 'DS unitaire', numeric: true },
    ],
  },
};

export const ExcelImportWizard: React.FC<ExcelImportWizardProps> = ({
  projects,
  existingRecords,
  onCreateRecord,
  onWriteAudit,
}) => {
  const [filename, setFilename] = useState('');
  const [sheets, setSheets] = useState<Record<string, { headers: string[]; rows: string[][] }>>({});
  const [activeSheet, setActiveSheet] = useState('');
  const [target, setTarget] = useState<ImportTarget>('material');
  const [projectId, setProjectId] = useState(projects[0]?.id || '');
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [importing, setImporting] = useState(false);
  const [resultMsg, setResultMsg] = useState('');

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFilename(file.name);
    setResultMsg('');
    const reader = new FileReader();
    reader.onload = (ev) => {
      const data = ev.target?.result;
      if (!data) return;
      // raw: false => lit les valeurs affichées et évite d'importer les formules brutes comme texte
      const wb = XLSX.read(data, { type: 'array', cellFormula: false });
      const parsed: Record<string, { headers: string[]; rows: string[][] }> = {};
      for (const name of wb.SheetNames) {
        const ws = wb.Sheets[name];
        const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
        if (aoa.length === 0) continue;
        const headers = (aoa[0] || []).map((h, i) => String(h || `Col_${i + 1}`).trim());
        const rows = aoa.slice(1, 201).map((r) => headers.map((_, i) => String(r[i] ?? '').trim())).filter((r) => r.some((c) => c !== ''));
        parsed[name] = { headers, rows };
      }
      setSheets(parsed);
      const first = Object.keys(parsed)[0] || '';
      setActiveSheet(first);
      setMapping({});
    };
    reader.readAsArrayBuffer(file);
  };

  const sheetData = sheets[activeSheet];
  const schema = TARGET_SCHEMAS[target];

  const existingCodes = useMemo(
    () => new Set(existingRecords.filter((r) => r.kind === target).map((r) => r.code.toLowerCase())),
    [existingRecords, target]
  );

  const previewRows = useMemo(() => {
    if (!sheetData) return [];
    const seen = new Set<string>();
    return sheetData.rows.map((row, idx) => {
      const obj: Record<string, string | number> = {};
      const issues: string[] = [];
      for (const f of schema.fields) {
        const colName = mapping[f.key];
        const colIdx = colName ? sheetData.headers.indexOf(colName) : -1;
        const raw = colIdx >= 0 ? row[colIdx] : '';
        if (f.required && !raw) issues.push(`Champ requis manquant : ${f.label}`);
        if (f.numeric) {
          const num = Number(String(raw).replace(/\s/g, '').replace(',', '.'));
          if (raw && Number.isNaN(num)) issues.push(`Nombre invalide : ${f.label}`);
          obj[f.key] = Number.isNaN(num) ? 0 : num;
        } else {
          obj[f.key] = raw;
        }
      }
      const code = String(obj.code || `${schema.prefix}-IMP-${String(idx + 1).padStart(3, '0')}`);
      if (existingCodes.has(code.toLowerCase()) || seen.has(code.toLowerCase())) {
        issues.push(`Doublon de code : ${code}`);
      }
      seen.add(code.toLowerCase());
      const status: 'acceptee' | 'a_corriger' = issues.length === 0 ? 'acceptee' : 'a_corriger';
      return { idx: idx + 1, code, obj, issues, status };
    });
  }, [sheetData, mapping, schema, existingCodes]);

  const acceptedCount = previewRows.filter((r) => r.status === 'acceptee').length;
  const rejectedCount = previewRows.length - acceptedCount;

  const handleConfirmImport = async () => {
    const validRows = previewRows.filter((r) => r.status === 'acceptee');
    if (validRows.length === 0) return;
    setImporting(true);
    setResultMsg('');
    try {
      for (const row of validRows) {
        const payload: Record<string, unknown> = { ...row.obj, importSource: filename };
        delete payload.code;
        await onCreateRecord({
          kind: target,
          projectId: target === 'expense' || target === 'work_item' ? projectId : '',
          code: row.code,
          status: target === 'expense' ? 'en_attente' : 'actif',
          payload,
        });
      }
      await onWriteAudit(`Import Excel (${filename}) : ${validRows.length} ligne(s) ${target} validée(s) par DG`, 'AUD-IMP');
      setResultMsg(`${validRows.length} ligne(s) importée(s) dans ${schema.label}. ${rejectedCount} ligne(s) ignorée(s) pour correction.`);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-[#0F2137] flex items-center gap-2">
          <FileSpreadsheet className="w-5 h-5 text-[#EA580C]" /> Assistant d’importation Excel (§46)
        </h2>
        <p className="text-xs text-slate-600 mt-0.5">
          Prévisualisez vos feuilles, associez les colonnes, vérifiez les doublons et validez explicitement avant insertion dans Firestore. Les formules Excel ne sont jamais importées comme règles statiques.
        </p>
      </div>

      {resultMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {resultMsg}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="block">
            <span className="font-medium text-slate-700">1. Fichier Excel (.xlsx / .csv)</span>
            <div className="mt-1 flex items-center gap-2">
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded bg-slate-50 hover:bg-slate-100 font-medium text-[#0F2137]">
                <Upload className="w-3.5 h-3.5" /> Choisir un fichier
                <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFile} className="hidden" />
              </label>
              <span className="text-slate-500 truncate">{filename || 'Aucun fichier'}</span>
            </div>
          </label>

          <label className="block">
            <span className="font-medium text-slate-700">2. Module cible</span>
            <select value={target} onChange={(e) => { setTarget(e.target.value as ImportTarget); setMapping({}); }} className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded">
              {Object.entries(TARGET_SCHEMAS).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </label>

          {Object.keys(sheets).length > 0 && (
            <label className="block">
              <span className="font-medium text-slate-700">3. Feuille du classeur</span>
              <select value={activeSheet} onChange={(e) => { setActiveSheet(e.target.value); setMapping({}); }} className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded">
                {Object.keys(sheets).map((s) => (
                  <option key={s} value={s}>{s} ({sheets[s].rows.length} lignes)</option>
                ))}
              </select>
            </label>
          )}
        </div>

        {(target === 'expense' || target === 'work_item') && projects.length > 0 && (
          <label className="block max-w-sm">
            <span className="font-medium text-slate-700">Chantier de rattachement</span>
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="mt-1 w-full px-2.5 py-2 border border-slate-300 rounded">
              {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
            </select>
          </label>
        )}

        {sheetData && (
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="font-semibold text-[#0F2137]">4. Correspondance des colonnes</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {schema.fields.map((f) => (
                <label key={f.key} className="block">
                  <span className="text-slate-600">{f.label}{f.required ? ' *' : ''}</span>
                  <select
                    value={mapping[f.key] || ''}
                    onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded"
                  >
                    <option value="">— Ignorer —</option>
                    {sheetData.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {sheetData && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-4">
              <span className="font-semibold text-[#0F2137]">Rapport de pré-importation</span>
              <span className="text-emerald-700 font-medium">{acceptedCount} acceptée(s)</span>
              <span className="text-amber-700 font-medium">{rejectedCount} à corriger / ignorée(s)</span>
            </div>
            <button
              onClick={handleConfirmImport}
              disabled={importing || acceptedCount === 0}
              className="px-4 py-2 bg-[#EA580C] hover:bg-[#C2410C] text-white font-semibold rounded disabled:opacity-50"
            >
              {importing ? 'Import en cours...' : `Valider et importer (${acceptedCount})`}
            </button>
          </div>
          <div className="overflow-x-auto max-h-[360px]">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left">Ligne</th>
                  <th className="px-3 py-2 text-left">Code</th>
                  {schema.fields.slice(1, 5).map((f) => (
                    <th key={f.key} className="px-3 py-2 text-left">{f.label}</th>
                  ))}
                  <th className="px-3 py-2 text-left">Contrôle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previewRows.slice(0, 50).map((r) => (
                  <tr key={r.idx} className={r.status === 'a_corriger' ? 'bg-amber-50/40' : ''}>
                    <td className="px-3 py-2 font-mono text-slate-500">#{r.idx}</td>
                    <td className="px-3 py-2 font-mono font-medium text-[#0F2137]">{r.code}</td>
                    {schema.fields.slice(1, 5).map((f) => (
                      <td key={f.key} className="px-3 py-2 text-slate-700 truncate max-w-[180px]">{String(r.obj[f.key] ?? '—')}</td>
                    ))}
                    <td className="px-3 py-2">
                      {r.status === 'acceptee' ? (
                        <span className="text-emerald-700 font-medium">Acceptée</span>
                      ) : (
                        <span className="text-amber-700 inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {r.issues.join(' · ')}
                        </span>
                      )}
                    </td>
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
