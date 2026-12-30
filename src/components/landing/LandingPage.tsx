import React from 'react';
import {
  ArrowRight, Building2, Calculator, CheckCircle2, ClipboardList,
  Database, FileSpreadsheet, HardHat, Layers, MessageSquare, Package,
  ShieldCheck, Sparkles, Truck, Users, Wallet, CalendarRange, Wrench
} from 'lucide-react';
import { CivilCalculator } from '../tools/CivilCalculator';

interface LandingPageProps {
  isAuthenticated: boolean;
  onEnterPro: () => void;
}

const CORE_MODULES = [
  {
    icon: <HardHat className="w-5 h-5 text-[#EA580C]" />,
    title: 'Multi-chantiers & RBAC strict',
    desc: 'Un Directeur Général supervise l’ensemble de l’entreprise. Chaque chef chantier accède uniquement au chantier qui lui est affecté, avec historique de réaffectation.',
  },
  {
    icon: <Layers className="w-5 h-5 text-[#EA580C]" />,
    title: 'Chaîne économique Excel → SaaS',
    desc: 'Référentiels codifiés (OUV, MAT, MO, ENG, FOU, ST) reliés du métré dimensionnel à la composition, au déboursé sec, au DQE et aux situations de travaux.',
  },
  {
    icon: <Wallet className="w-5 h-5 text-[#EA580C]" />,
    title: 'Finances sans double comptage',
    desc: 'Distinction stricte entre budget prévisionnel, engagé (BC et contrats), payé (trésorerie réelle) et constaté (sorties de stock et pointages valorisés).',
  },
  {
    icon: <Package className="w-5 h-5 text-[#EA580C]" />,
    title: 'Achats, livraisons & stock PMP',
    desc: 'Demandes d’achat validées par le DG, réceptions partielles liées au BC, entrée en stock automatique et valorisation au Prix Moyen Pondéré (PMP).',
  },
  {
    icon: <Users className="w-5 h-5 text-[#EA580C]" />,
    title: 'Personnel, pointages & paie',
    desc: 'Fiches ouvriers et artisans (sans compte requis), suivi des présences, absences, retards et calcul des salaires dus, avances et soldes restants.',
  },
  {
    icon: <CalendarRange className="w-5 h-5 text-[#EA580C]" />,
    title: 'Planning Gantt & chemin critique',
    desc: 'Comparaison prévu / réel, dépendances, retards en jours et suivi quotidien (météo, effectifs, quantités exécutées, difficultés et décisions).',
  },
  {
    icon: <Wrench className="w-5 h-5 text-[#EA580C]" />,
    title: 'Matériel, sous-traitants & QHSE',
    desc: 'Suivi des engins et maintenances, contrats de sous-traitance avec retenue de garantie, fiches qualité/sécurité, EPI et registre des imprévus.',
  },
  {
    icon: <ShieldCheck className="w-5 h-5 text-[#EA580C]" />,
    title: 'Contrôles automatiques (32_CONTROLES)',
    desc: 'Détection des doublons, dépenses sans justificatif, livraisons excédentaires, stocks négatifs, écarts de caisse et tâches échues avec liens directs.',
  },
  {
    icon: <Sparkles className="w-5 h-5 text-[#EA580C]" />,
    title: 'Intelligence IA encadrée',
    desc: 'Assistant Gemini connecté aux données autorisées, rapports périodiques, comparaison photo avant/après et rédaction de courriers sans jamais inventer de chiffres.',
  },
];

const WORKFLOW_STEPS = [
  { code: '01', title: 'Paramètres & Référentiels', detail: 'Entreprise, TVA, retenue de garantie, matériaux MAT, ouvrages OUV, ouvriers MO, engins ENG, fournisseurs FOU et sous-traitants ST.' },
  { code: '02', title: 'Métré & Étude de prix', detail: 'Calculs dimensionnels traçables, compositions datées, sous-détail de prix, déboursé sec unitaire et DQE récapitulatif par lot.' },
  { code: '03', title: 'Achats, Stocks & Exécution', detail: 'Demande d’achat → Bon de commande → Livraison partielle → Stock PMP → Pointages et suivi journalier.' },
  { code: '04', title: 'Situations, Contrôles & IA', detail: 'Avancement pondéré par déboursé sec, situations figées après validation, export PDF/Excel et synthèses DG assistées.' },
];

export const LandingPage: React.FC<LandingPageProps> = ({ isAuthenticated, onEnterPro }) => {
  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#0F2137] flex flex-col">
      {/* 3-Zone Header */}
      <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
        <a href="#top" className="font-extrabold text-lg tracking-tight text-[#0F2137] whitespace-nowrap shrink-0">
          CHANTIER360 <span className="text-[#EA580C]">AI</span>
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <a href="#fonctionnalites" className="hover:text-[#0F2137] whitespace-nowrap shrink-0">Fonctionnalités</a>
          <a href="#chaine-metier" className="hover:text-[#0F2137] whitespace-nowrap shrink-0">Chaîne métier</a>
          <a href="#calculs-gc" className="hover:text-[#0F2137] whitespace-nowrap shrink-0">Calculs GC</a>
          <a href="#architecture" className="hover:text-[#0F2137] whitespace-nowrap shrink-0">Architecture</a>
        </nav>

        <button
          onClick={onEnterPro}
          className="px-4 py-2 text-xs font-semibold bg-[#EA580C] hover:bg-[#C2410C] text-white rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
        >
          {isAuthenticated ? 'Ouvrir mon espace Pro' : 'Connexion Pro'}
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="bg-[#0F2137] text-white border-b-4 border-[#EA580C]">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#FDBA74]">
                Plateforme BTP & Génie Civil · Bénin & Afrique de l’Ouest · FCFA
              </div>
              <h1 className="text-3xl sm:text-5xl font-extrabold leading-tight tracking-tight">
                Votre chantier, votre entreprise, votre intelligence de gestion.
              </h1>
              <p className="text-base sm:text-lg text-slate-300 max-w-2xl leading-relaxed">
                Centralisez vos chantiers, études techniques (métrés, compositions, déboursés secs, DQE), achats, stocks valorisés au PMP, pointages, finances sans double comptage et rapports journaliers dans un seul espace sécurisé.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  onClick={onEnterPro}
                  className="px-6 py-3 bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-semibold rounded-md transition-colors flex items-center gap-2 whitespace-nowrap"
                >
                  {isAuthenticated ? 'Accéder au tableau de bord' : 'Créer ou rejoindre un espace entreprise'}
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#calculs-gc"
                  className="px-5 py-3 border border-white/25 hover:bg-white/10 text-white text-sm font-semibold rounded-md transition-colors whitespace-nowrap"
                >
                  Tester les calculs génie civil
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300 pt-2">
                <span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-[#EA580C]" /> Aucun abonnement payant</span>
                <span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-[#EA580C]" /> Isolation stricte DG / Chef chantier</span>
                <span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-[#EA580C]" /> Moteurs déterministes vérifiables</span>
              </div>
            </div>

            {/* Structured Reference Ledger Preview (pure domain summary, no fake KPIs) */}
            <div className="lg:col-span-5">
              <div className="bg-white text-[#0F2137] rounded-lg border border-slate-200 shadow-2xl overflow-hidden">
                <div className="px-5 py-3.5 bg-[#162C46] text-white flex items-center justify-between text-xs">
                  <span className="font-semibold">Périmètre fonctionnel intégré</span>
                  <span className="font-mono text-[#FDBA74]">FCFA · FR</span>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  <SpecRow icon={<Building2 className="w-4 h-4 text-[#0F2137]" />} label="Profils & Sécurité" value="DG & Chef chantier (par site)" />
                  <SpecRow icon={<FileSpreadsheet className="w-4 h-4 text-[#0F2137]" />} label="Migration Excel (.xlsx)" value="Assistant d’import contrôlé" />
                  <SpecRow icon={<Calculator className="w-4 h-4 text-[#0F2137]" />} label="Études & Devis" value="Métré · DS · DQE · Situations" />
                  <SpecRow icon={<Truck className="w-4 h-4 text-[#0F2137]" />} label="Approvisionnements" value="DA · BC · Livraisons · Stock PMP" />
                  <SpecRow icon={<ClipboardList className="w-4 h-4 text-[#0F2137]" />} label="Exécution terrain" value="Journal · Pointages · Planning Gantt" />
                  <SpecRow icon={<MessageSquare className="w-4 h-4 text-[#0F2137]" />} label="Pilotage & IA" value="Messagerie · 32_CONTROLES · Photo" />
                </div>
                <div className="px-5 py-3 bg-[#F4F6F9] text-[11px] text-slate-600">
                  Données d’entreprise stockées sur Cloud Firestore avec règles d’accès par rôle et par chantier.
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Modules Matrix */}
        <section id="fonctionnalites" className="py-16 lg:py-20 bg-[#F4F6F9]">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-10">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#EA580C]">Modules métier interconnectés</div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2137]">
                Une information saisie une seule fois, réutilisée partout.
              </h2>
              <p className="text-sm text-slate-600">
                Inspirée des méthodes réelles de suivi BTP et des classeurs de génie civil professionnels, chaque entité possède un code unique relié aux autres modules.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {CORE_MODULES.map((m) => (
                <div key={m.title} className="bg-white border border-slate-200 rounded-lg p-5 space-y-2.5">
                  <div className="w-9 h-9 rounded-md bg-orange-50 flex items-center justify-center">
                    {m.icon}
                  </div>
                  <h3 className="text-sm font-bold text-[#0F2137]">{m.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{m.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Business Chain */}
        <section id="chaine-metier" className="py-16 lg:py-20 bg-white border-y border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-10">
            <div className="max-w-2xl space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#EA580C]">Architecture Excel → SaaS</div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2137]">
                De la saisie terrain jusqu’au décompte et au rapport DG
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              {WORKFLOW_STEPS.map((step) => (
                <div key={step.code} className="p-5 rounded-lg bg-[#F4F6F9] border border-slate-200 space-y-2">
                  <div className="font-mono text-xs font-bold text-[#EA580C]">{step.code}</div>
                  <h3 className="text-sm font-bold text-[#0F2137]">{step.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{step.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Embedded Deterministic Civil Engineering Calculator (accessible without login) */}
        <section id="calculs-gc" className="py-16 lg:py-20 bg-[#F4F6F9]">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="max-w-2xl space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#EA580C]">Accès libre sans compte</div>
                <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2137]">
                  Assistant de calcul de génie civil déterministe
                </h2>
                <p className="text-sm text-slate-600">
                  Terrassement, béton, maçonnerie, ferraillage et toiture : des formules codées et vérifiables indépendamment de l’IA, avec export PDF immédiat.
                </p>
              </div>
              <button
                onClick={onEnterPro}
                className="text-xs font-semibold text-[#0F2137] hover:text-[#EA580C] flex items-center gap-1 whitespace-nowrap"
              >
                Ouvrir l’espace entreprise complet <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <CivilCalculator />
          </div>
        </section>

        {/* Architecture & Principles */}
        <section id="architecture" className="py-16 lg:py-20 bg-white border-t border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
            <div className="space-y-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#EA580C]">Règles de gouvernance & sécurité</div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0F2137]">
                Fiabilité des données avant les prédictions
              </h2>
              <ul className="space-y-3 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <Database className="w-4 h-4 text-[#EA580C] shrink-0 mt-1" />
                  <span><strong>Isolation multi-entreprises :</strong> chaque enregistrement est rattaché à un <code>companyId</code> et protégé par les règles serveur Firestore.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-[#EA580C] shrink-0 mt-1" />
                  <span><strong>Validation humaine obligatoire :</strong> l’IA ne modifie ni ne valide jamais automatiquement un métré, une dépense, une situation ou un paiement.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-[#EA580C] shrink-0 mt-1" />
                  <span><strong>Traçabilité des calculs :</strong> les formules financières, de stock PMP, d’avancement pondéré et de génie civil tournent indépendamment de Gemini.</span>
                </li>
              </ul>
            </div>

            <div className="bg-[#0F2137] text-white rounded-lg p-7 space-y-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#FDBA74]">Modèle sans abonnement</div>
              <h3 className="text-xl font-bold">Toutes les fonctionnalités accessibles dès la création de votre espace.</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Conformément au cahier des charges, aucun forfait Starter, Professionnel ou Entreprise ni paiement récurrent n’est intégré à CHANTIER360 AI. Connectez-vous avec Google pour initialiser votre espace Directeur Général ou rejoindre un chantier affecté par votre DG.
              </p>
              <button
                onClick={onEnterPro}
                className="px-5 py-2.5 bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold rounded-md transition-colors flex items-center gap-2"
              >
                {isAuthenticated ? 'Aller sur mon tableau de bord' : 'Se connecter avec Google'}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#0F2137] text-slate-400 border-t border-white/10 py-8 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <span className="font-bold text-white">CHANTIER360 <span className="text-[#EA580C]">AI</span></span>
            <span className="mx-2 text-slate-600">·</span>
            <span>Votre chantier, votre entreprise, votre intelligence de gestion.</span>
          </div>
          <div>Bâtiment & Travaux Publics · Français · FCFA · Aucun abonnement</div>
        </div>
      </footer>
    </div>
  );
};

const SpecRow: React.FC<{ icon: React.ReactNode; label: string; value: string }> = ({ icon, label, value }) => (
  <div className="px-5 py-3 flex items-center justify-between gap-3">
    <div className="flex items-center gap-2.5 font-medium text-slate-700">
      {icon}
      <span>{label}</span>
    </div>
    <span className="font-semibold text-[#0F2137] text-right">{value}</span>
  </div>
);
