import React, { useMemo, useState } from 'react';
import { ArrowRight, LogIn, FolderUp, RotateCcw } from 'lucide-react';
import type { PublicStudySession } from '../../types/domain';
import { CadEditor } from '../cad/CadEditor';
import { StudyWorkspace } from '../studies/StudyWorkspace';
import { CivilCalculator } from '../tools/CivilCalculator';
import { AiAssistantPanel } from '../ai/AiAssistantPanel';
import { extractMetreFromPlan } from '../../engines/cadGeometry';
import { calculateDqe, syncMetreToWorkItems } from '../../engines/calculations';

interface PublicWorkspaceProps {
  study: PublicStudySession;
  onUpdateStudy: (next: PublicStudySession) => void;
  onResetStudy: () => void;
  onEnterPro: () => void;
  isAuthenticated: boolean;
  onTransferToPro?: () => void;
}

export const PublicWorkspace: React.FC<PublicWorkspaceProps> = ({
  study,
  onUpdateStudy,
  onResetStudy,
  onEnterPro,
  isAuthenticated,
  onTransferToPro,
}) => {
  const [section, setSection] = useState<'plan' | 'devis' | 'calculs' | 'ia'>('plan');

  const dqe = useMemo(() => calculateDqe(study.workItems, study.tvaRate), [study.workItems, study.tvaRate]);

  const handleExtractFromPlan = (plan: PublicStudySession['plan']) => {
    const extracted = extractMetreFromPlan(plan);
    const manualLines = study.metreLines.filter((m) => m.mode === 'manuel');
    const mergedMetre = [...extracted, ...manualLines];
    const syncedItems = syncMetreToWorkItems(mergedMetre, study.workItems);
    onUpdateStudy({
      ...study,
      plan,
      metreLines: mergedMetre,
      workItems: syncedItems,
      updatedAt: new Date().toISOString(),
    });
    setSection('devis');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F9]">
      {/* Top Bar Contract: 3 zones only — Brand | 4 single-line links | 1 primary action */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between gap-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setSection('plan');
          }}
          className="text-lg font-extrabold tracking-tight text-[#0F2137] whitespace-nowrap shrink-0"
        >
          CHANTIER360 <span className="text-[#EA580C]">AI</span>
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <button
            onClick={() => setSection('plan')}
            className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors ${section === 'plan' ? 'border-[#EA580C] text-[#0F2137]' : 'border-transparent hover:text-[#0F2137]'}`}
          >
            Plan 2D
          </button>
          <button
            onClick={() => setSection('devis')}
            className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors ${section === 'devis' ? 'border-[#EA580C] text-[#0F2137]' : 'border-transparent hover:text-[#0F2137]'}`}
          >
            Métré & DQE
          </button>
          <button
            onClick={() => setSection('calculs')}
            className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors ${section === 'calculs' ? 'border-[#EA580C] text-[#0F2137]' : 'border-transparent hover:text-[#0F2137]'}`}
          >
            Calculs GC
          </button>
          <button
            onClick={() => setSection('ia')}
            className={`whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors ${section === 'ia' ? 'border-[#EA580C] text-[#0F2137]' : 'border-transparent hover:text-[#0F2137]'}`}
          >
            Assistant IA
          </button>
        </nav>

        <button
          onClick={onEnterPro}
          className="px-4 py-2 text-xs font-semibold text-white bg-[#0F2137] hover:bg-[#1E3A5F] rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <LogIn className="w-3.5 h-3.5" />
          {isAuthenticated ? 'Espace Pro' : 'Connexion Pro'}
        </button>
      </header>

      {/* Compact Contextual Strip (Public Session Notice + Mobile Tabs) */}
      <div className="bg-white border-b border-slate-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="text-slate-600">
          <span className="font-semibold text-[#0F2137]">Espace public · sans compte</span>
          <span className="mx-1.5 text-slate-300">·</span>
          <span>Session locale temporaire</span>
          <span className="mx-1.5 text-slate-300">·</span>
          <span>Votre chantier, votre entreprise, votre intelligence de gestion.</span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {isAuthenticated && onTransferToPro && (
            <button onClick={onTransferToPro} className="inline-flex items-center gap-1 font-semibold text-[#EA580C] hover:underline whitespace-nowrap">
              <FolderUp className="w-3.5 h-3.5" /> Transférer vers mon espace pro
            </button>
          )}
          <button onClick={onResetStudy} className="inline-flex items-center gap-1 text-slate-500 hover:text-[#0F2137] whitespace-nowrap">
            <RotateCcw className="w-3.5 h-3.5" /> Réinitialiser l’exemple
          </button>
        </div>
      </div>

      {/* Mobile navigation strip */}
      <div className="flex md:hidden items-center gap-1 px-4 py-2 bg-white border-b border-slate-200 overflow-x-auto">
        {[
          { id: 'plan', label: 'Plan 2D' },
          { id: 'devis', label: 'Métré & DQE' },
          { id: 'calculs', label: 'Calculs GC' },
          { id: 'ia', label: 'Assistant IA' },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setSection(item.id as typeof section)}
            className={`px-3 py-1.5 rounded text-xs font-medium whitespace-nowrap ${section === item.id ? 'bg-[#0F2137] text-white' : 'bg-slate-100 text-slate-700'}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      <main id="top" className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {section === 'plan' && (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-[#0F2137] tracking-tight" style={{ textWrap: 'balance' }}>
                  Devis, plans 2D et métrés automatiques
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Dessinez à l’échelle en mètres ou importez un plan (DXF, IFC, PNG, JPG, PDF), puis générez votre déboursé sec et DQE en FCFA.
                </p>
              </div>
              <button
                onClick={() => handleExtractFromPlan(study.plan)}
                className="px-4 py-2 text-xs font-semibold bg-[#EA580C] hover:bg-[#C2410C] text-white rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                Calculer le métré & devis <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <CadEditor
              plan={study.plan}
              onChange={(plan) => onUpdateStudy({ ...study, plan, updatedAt: new Date().toISOString() })}
              onExtractMetre={handleExtractFromPlan}
              title={study.title}
            />
          </>
        )}

        {section === 'devis' && (
          <StudyWorkspace
            title={study.title}
            clientLabel={study.clientLabel}
            location={study.location}
            tvaRate={study.tvaRate}
            plan={study.plan}
            materials={study.materials}
            metreLines={study.metreLines}
            workItems={study.workItems}
            onChangeMetre={(metreLines) => onUpdateStudy({ ...study, metreLines, updatedAt: new Date().toISOString() })}
            onChangeWorkItems={(workItems) => onUpdateStudy({ ...study, workItems, updatedAt: new Date().toISOString() })}
            onChangeMaterials={(materials) => onUpdateStudy({ ...study, materials, updatedAt: new Date().toISOString() })}
            onChangeMeta={(patch) => onUpdateStudy({ ...study, ...patch, updatedAt: new Date().toISOString() })}
          />
        )}

        {section === 'calculs' && <CivilCalculator />}

        {section === 'ia' && (
          <AiAssistantPanel
            role="public"
            projectName={study.title}
            contextData={{
              titre: study.title,
              localisation: study.location,
              tvaRate: study.tvaRate,
              planParams: study.plan.params,
              nbEntitesPlan: study.plan.entities.length,
              metreLines: study.metreLines,
              dqeTotals: {
                totalDebourseSec: dqe.totalDebourseSec,
                totalHt: dqe.totalHt,
                tvaAmount: dqe.tvaAmount,
                totalTtc: dqe.totalTtc,
                lots: dqe.lots,
              },
            }}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>CHANTIER360 AI — Aucun abonnement requis · Adapté au marché béninois et africain (FCFA)</span>
        <span>Les études publiques ne sont jamais versées automatiquement dans un espace privé.</span>
      </footer>
    </div>
  );
};
