import React, { useState } from 'react';
import { Calculator, FileText } from 'lucide-react';
import { calcConcrete, calcEarthwork, calcMasonry, calcRebar, calcRoof, formatNum } from '../../engines/calculations';
import { exportTextReportToPdf } from '../../engines/exports';

export const CivilCalculator: React.FC = () => {
  const [kind, setKind] = useState<'beton' | 'terrassement' | 'maconnerie' | 'ferraillage' | 'toiture' | 'geometrie'>('beton');

  // Béton
  const [concVol, setConcVol] = useState(5);
  const [concDosage, setConcDosage] = useState(350);
  const concRes = calcConcrete(concVol, concDosage);

  // Terrassement
  const [ewL, setEwL] = useState(12);
  const [ewW, setEwW] = useState(0.8);
  const [ewD, setEwD] = useState(1.2);
  const [ewBulk, setEwBulk] = useState(25);
  const [ewTruck, setEwTruck] = useState(12);
  const ewRes = calcEarthwork(ewL, ewW, ewD, ewBulk, ewTruck);

  // Maçonnerie
  const [macArea, setMacArea] = useState(120);
  const [macOpen, setMacOpen] = useState(18);
  const [macType, setMacType] = useState<'agglo15' | 'agglo20' | 'btc'>('agglo15');
  const macRes = calcMasonry(macArea, macOpen, macType);

  // Ferraillage
  const [rbDia, setRbDia] = useState(12);
  const [rbLen, setRbLen] = useState(4.2);
  const [rbCount, setRbCount] = useState(24);
  const rbRes = calcRebar(rbDia, rbLen, rbCount, 12);

  // Toiture
  const [rfSpan, setRfSpan] = useState(9);
  const [rfLen, setRfLen] = useState(12);
  const [rfSlope, setRfSlope] = useState(25);
  const rfRes = calcRoof(rfSpan, rfLen, rfSlope, 1.0);

  // Géométrie
  const [geoA, setGeoA] = useState(12);
  const [geoB, setGeoB] = useState(9);
  const [geoC, setGeoC] = useState(3);

  const exportSheet = () => {
    let body = '';
    if (kind === 'beton') {
      body = `CALCUL DE BÉTON\nVolume : ${concVol} m³\nDosage : ${concDosage} kg/m³\nFormule : ${concRes.formula}\n\nCiment : ${concRes.cementKg} kg (${concRes.cementBags50} sacs de 50 kg)\nSable : ${concRes.sandM3} m³\nGravier : ${concRes.gravelM3} m³\nEau : ${concRes.waterL} L`;
    } else if (kind === 'terrassement') {
      body = `CALCUL DE TERRASSEMENT\nDimensions : ${ewL} × ${ewW} × ${ewD} m\nFoisonnement : ${ewBulk} %\nFormule : ${ewRes.formula}\nVolume en place : ${ewRes.rawVol} m³\nVolume foisonné : ${ewRes.bulkedVol} m³\nRotations camion (${ewTruck} m³) : ${ewRes.rotations}`;
    } else if (kind === 'maconnerie') {
      body = `CALCUL DE MAÇONNERIE (${macType})\nSurface brute : ${macArea} m²\nOuvertures : ${macOpen} m²\nFormule : ${macRes.formula}\nSurface nette : ${macRes.netArea} m²\nNombre de blocs (+5%) : ${macRes.blocks}\nMortier : ${macRes.mortarM3} m³ (${macRes.cementBags} sacs ciment)`;
    } else if (kind === 'ferraillage') {
      body = `CALCUL DE FERRAILLAGE HA ${rbDia}\nLongueur unitaire : ${rbLen} m × ${rbCount} barres\nFormule : ${rbRes.formula}\nLongueur totale : ${rbRes.totalLen} m\nPoids linéaire : ${rbRes.weightPerM} kg/m\nPoids total : ${rbRes.totalWeightKg} kg\nBarres commerciales 12 m (+5%) : ${rbRes.commercialBars}`;
    } else if (kind === 'toiture') {
      body = `CALCUL DE TOITURE\nPortée : ${rfSpan} m · Longueur : ${rfLen} m · Pente : ${rfSlope}%\nFormule : ${rfRes.formula}\nFlèche (hauteur faîtage) : ${rfRes.rise} m\nLongueur rampant : ${rfRes.rafterLen} m\nSurface toiture : ${rfRes.roofArea} m²\nTôles indicatives : ${rfRes.sheets} · Pannes : ${rfRes.totalPurlins}`;
    } else {
      body = `CALCUL GÉOMÉTRIQUE\nLongueur A : ${geoA} m · Largeur B : ${geoB} m · Hauteur C : ${geoC} m\nSurface (A×B) : ${formatNum(geoA * geoB)} m²\nPérimètre : ${formatNum(2 * (geoA + geoB))} m\nVolume (A×B×C) : ${formatNum(geoA * geoB * geoC)} m³\nDiagonale : ${formatNum(Math.hypot(geoA, geoB))} m`;
    }
    body += '\n\nNote : Les calculs de dimensionnement structurel doivent toujours être vérifiés et validés par un ingénieur qualifié.';
    exportTextReportToPdf(`Fiche Calcul ${kind}`, new Date().toLocaleDateString('fr-FR'), body);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#0F2137] flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#EA580C]" /> Assistant de calcul de génie civil
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Formules déterministes vérifiables (indépendantes de l’IA). Soumettre les dimensionnements structurels à validation professionnelle.
          </p>
        </div>
        <button
          onClick={exportSheet}
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#0F2137] text-white rounded-md hover:bg-[#1E3A5F]"
        >
          <FileText className="w-3.5 h-3.5" /> Exporter la fiche PDF
        </button>
      </div>

      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {[
          { id: 'beton', label: 'Béton' },
          { id: 'terrassement', label: 'Terrassement' },
          { id: 'maconnerie', label: 'Maçonnerie' },
          { id: 'ferraillage', label: 'Ferraillage' },
          { id: 'toiture', label: 'Toiture' },
          { id: 'geometrie', label: 'Géométrie' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setKind(t.id as typeof kind)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${kind === t.id ? 'bg-white text-[#0F2137] shadow-sm' : 'text-slate-600'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-3 text-sm">
          {kind === 'beton' && (
            <>
              <Field label="Volume de béton (m³)" value={concVol} onChange={setConcVol} step={0.1} />
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Dosage (kg/m³)</span>
                <select value={concDosage} onChange={(e) => setConcDosage(Number(e.target.value))} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded font-mono">
                  <option value={150}>150 kg/m³ (béton de propreté)</option>
                  <option value={200}>200 kg/m³ (dallage simple)</option>
                  <option value={250}>250 kg/m³ (fondations légères)</option>
                  <option value={300}>300 kg/m³ (dalle / semelles)</option>
                  <option value={350}>350 kg/m³ (béton armé structure)</option>
                  <option value={400}>400 kg/m³ (ouvrages sollicités)</option>
                </select>
              </label>
            </>
          )}
          {kind === 'terrassement' && (
            <>
              <Field label="Longueur (m)" value={ewL} onChange={setEwL} />
              <Field label="Largeur (m)" value={ewW} onChange={setEwW} />
              <Field label="Profondeur (m)" value={ewD} onChange={setEwD} />
              <Field label="Coefficient de foisonnement (%)" value={ewBulk} onChange={setEwBulk} step={1} />
              <Field label="Capacité camion benne (m³)" value={ewTruck} onChange={setEwTruck} step={1} />
            </>
          )}
          {kind === 'maconnerie' && (
            <>
              <Field label="Surface brute de murs (m²)" value={macArea} onChange={setMacArea} />
              <Field label="Surface ouvertures à déduire (m²)" value={macOpen} onChange={setMacOpen} />
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Type de bloc</span>
                <select value={macType} onChange={(e) => setMacType(e.target.value as typeof macType)} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded">
                  <option value="agglo15">Agglo creux 15 cm (12,5 u/m²)</option>
                  <option value="agglo20">Agglo creux 20 cm (12,5 u/m²)</option>
                  <option value="btc">Brique de Terre Comprimée BTC (36 u/m²)</option>
                </select>
              </label>
            </>
          )}
          {kind === 'ferraillage' && (
            <>
              <label className="block">
                <span className="text-xs font-medium text-slate-600">Diamètre HA (mm)</span>
                <select value={rbDia} onChange={(e) => setRbDia(Number(e.target.value))} className="mt-1 w-full px-3 py-2 border border-slate-300 rounded font-mono">
                  {[6, 8, 10, 12, 14, 16, 20, 25].map((d) => <option key={d} value={d}>HA {d} mm</option>)}
                </select>
              </label>
              <Field label="Longueur unitaire (m)" value={rbLen} onChange={setRbLen} />
              <Field label="Nombre de barres" value={rbCount} onChange={setRbCount} step={1} />
            </>
          )}
          {kind === 'toiture' && (
            <>
              <Field label="Portée totale / largeur bâtiment (m)" value={rfSpan} onChange={setRfSpan} />
              <Field label="Longueur bâtiment (m)" value={rfLen} onChange={setRfLen} />
              <Field label="Pente (%)" value={rfSlope} onChange={setRfSlope} step={1} />
            </>
          )}
          {kind === 'geometrie' && (
            <>
              <Field label="Longueur A (m)" value={geoA} onChange={setGeoA} />
              <Field label="Largeur B (m)" value={geoB} onChange={setGeoB} />
              <Field label="Hauteur C (m)" value={geoC} onChange={setGeoC} />
            </>
          )}
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="text-xs font-semibold text-[#0F2137]">Résultats calculés</div>
          {kind === 'beton' && (
            <>
              <ResultRow label="Ciment (kg)" value={`${concRes.cementKg} kg`} />
              <ResultRow label="Sacs de ciment 50 kg" value={`${concRes.cementBags50} sacs`} accent />
              <ResultRow label="Sable" value={`${concRes.sandM3} m³`} />
              <ResultRow label="Gravier" value={`${concRes.gravelM3} m³`} />
              <ResultRow label="Eau (indicative)" value={`${concRes.waterL} L`} />
              <div className="text-[11px] font-mono text-slate-500 pt-2 border-t border-slate-200">{concRes.formula}</div>
            </>
          )}
          {kind === 'terrassement' && (
            <>
              <ResultRow label="Volume en place" value={`${ewRes.rawVol} m³`} />
              <ResultRow label="Volume foisonné" value={`${ewRes.bulkedVol} m³`} accent />
              <ResultRow label="Rotations camion" value={`${ewRes.rotations} voyage(s)`} />
              <div className="text-[11px] font-mono text-slate-500 pt-2 border-t border-slate-200">{ewRes.formula}</div>
            </>
          )}
          {kind === 'maconnerie' && (
            <>
              <ResultRow label="Surface nette" value={`${macRes.netArea} m²`} />
              <ResultRow label="Nombre de blocs (+5% casse)" value={`${macRes.blocks} u`} accent />
              <ResultRow label="Volume de mortier" value={`${macRes.mortarM3} m³`} />
              <ResultRow label="Ciment mortier (300 kg/m³)" value={`${macRes.cementBags} sacs`} />
              <div className="text-[11px] font-mono text-slate-500 pt-2 border-t border-slate-200">{macRes.formula}</div>
            </>
          )}
          {kind === 'ferraillage' && (
            <>
              <ResultRow label="Poids linéaire" value={`${rbRes.weightPerM} kg/ml`} />
              <ResultRow label="Longueur totale" value={`${rbRes.totalLen} m`} />
              <ResultRow label="Poids d’acier total" value={`${rbRes.totalWeightKg} kg`} accent />
              <ResultRow label="Barres commerciales 12 m (+5%)" value={`${rbRes.commercialBars} barres`} />
              <div className="text-[11px] font-mono text-slate-500 pt-2 border-t border-slate-200">{rbRes.formula}</div>
            </>
          )}
          {kind === 'toiture' && (
            <>
              <ResultRow label="Hauteur faîtage (flèche)" value={`${rfRes.rise} m`} />
              <ResultRow label="Longueur rampant" value={`${rfRes.rafterLen} m`} />
              <ResultRow label="Surface de toiture" value={`${rfRes.roofArea} m²`} accent />
              <ResultRow label="Tôles (base 1 m²/tôle +8%)" value={`${rfRes.sheets} u`} />
              <ResultRow label="Pannes indicatives (esp. 1,2 m)" value={`${rfRes.totalPurlins} u`} />
              <div className="text-[11px] font-mono text-slate-500 pt-2 border-t border-slate-200">{rfRes.formula}</div>
            </>
          )}
          {kind === 'geometrie' && (
            <>
              <ResultRow label="Surface (A × B)" value={`${formatNum(geoA * geoB)} m²`} accent />
              <ResultRow label="Périmètre" value={`${formatNum(2 * (geoA + geoB))} m`} />
              <ResultRow label="Volume (A × B × C)" value={`${formatNum(geoA * geoB * geoC)} m³`} />
              <ResultRow label="Diagonale" value={`${formatNum(Math.hypot(geoA, geoB))} m`} />
            </>
          )}
        </div>
      </div>
    </div>
  );
};

const Field: React.FC<{ label: string; value: number; onChange: (n: number) => void; step?: number }> = ({ label, value, onChange, step = 0.1 }) => (
  <label className="block">
    <span className="text-xs font-medium text-slate-600">{label}</span>
    <input
      type="number"
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value) || 0)}
      className="mt-1 w-full px-3 py-2 border border-slate-300 rounded font-mono tabular-nums"
    />
  </label>
);

const ResultRow: React.FC<{ label: string; value: string; accent?: boolean }> = ({ label, value, accent }) => (
  <div className="flex items-center justify-between text-xs py-1.5 border-b border-slate-200/70 last:border-b-0">
    <span className="text-slate-600">{label}</span>
    <span className={`font-mono font-bold tabular-nums ${accent ? 'text-[#EA580C] text-sm' : 'text-[#0F2137]'}`}>{value}</span>
  </div>
);
