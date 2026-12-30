import React, { useState } from 'react';
import { Send, Camera, FileEdit, TrendingUp, AlertCircle } from 'lucide-react';
import { exportTextReportToPdf } from '../../engines/exports';

interface AiAssistantPanelProps {
  role: 'public' | 'dg' | 'chef_chantier';
  contextData: Record<string, unknown>;
  companyName?: string;
  projectName?: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

const SUGGESTIONS_PRO = [
  'Quel est le montant total engagé et payé sur les chantiers ?',
  'Quels travaux ou tâches sont actuellement en retard ?',
  'Quels matériaux risquent la rupture et faut-il commander ?',
  'Compare le budget prévisionnel aux dépenses réelles.',
  'Prépare un résumé hebdomadaire pour le DG.',
];

const SUGGESTIONS_PUBLIC = [
  'Vérifie la cohérence de mon métré et de mon DQE.',
  'Quels postes pèsent le plus lourd dans le déboursé sec ?',
  'Quelles données manquantes dois-je confirmer avant de lancer les travaux ?',
];

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({
  role,
  contextData,
  companyName,
  projectName,
}) => {
  const [tab, setTab] = useState<'chat' | 'photo' | 'courrier' | 'previsions'>('chat');

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content:
        role === 'public'
          ? "Bonjour, je suis l'assistant CHANTIER360 AI. Je peux analyser les données de votre étude publique en cours (plan, métré, déboursé sec, DQE) sans jamais inventer de chiffres absents."
          : "Bonjour, je suis l'assistant CHANTIER360 AI. Posez-moi une question sur les données réellement enregistrées auxquelles votre profil a accès.",
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  // Photo state
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [photoMime, setPhotoMime] = useState<'image/jpeg' | 'image/png' | 'image/webp'>('image/jpeg');
  const [photoPrompt, setPhotoPrompt] = useState('Décris les travaux visibles, relève les défauts apparents et propose les points de contrôle.');
  const [photoResult, setPhotoResult] = useState('');
  const [photoLoading, setPhotoLoading] = useState(false);

  // Document drafting state
  const [docType, setDocType] = useState('Demande de paiement / Décompte');
  const [recipient, setRecipient] = useState('');
  const [docDetails, setDocDetails] = useState('');
  const [docDraft, setDocDraft] = useState('');
  const [docLoading, setDocLoading] = useState(false);

  // Predictions state
  const [predLoading, setPredLoading] = useState(false);
  const [predResult, setPredResult] = useState<{
    synthese?: string;
    risques?: Array<{ categorie: string; gravite: string; titre: string; justification: string; recommandation: string; incertitude: string }>;
  } | null>(null);
  const [predError, setPredError] = useState<string | null>(null);

  const sendMessage = async (text: string) => {
    const clean = text.trim();
    if (!clean || loading) return;
    const nextHistory = [...messages, { role: 'user' as const, content: clean }];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);
    try {
      const resp = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: messages.slice(-8),
          context: contextData,
          role,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Erreur du service IA.');
      setMessages([...nextHistory, { role: 'assistant', content: json.reply }]);
    } catch (err) {
      setMessages([
        ...nextHistory,
        {
          role: 'assistant',
          content: `Impossible de contacter l’assistant IA : ${err instanceof Error ? err.message : 'erreur inconnue'}.`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const mime = file.type === 'image/png' ? 'image/png' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    setPhotoMime(mime);
    const reader = new FileReader();
    reader.onload = () => setPhotoBase64(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const runPhotoAnalysis = async () => {
    if (!photoBase64) return;
    setPhotoLoading(true);
    setPhotoResult('');
    try {
      const resp = await fetch('/api/ai/analyze-photo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: photoBase64,
          mimeType: photoMime,
          prompt: photoPrompt,
          projectContext: projectName || companyName || 'Chantier',
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Erreur analyse photo.');
      setPhotoResult(json.analysis);
    } catch (err) {
      setPhotoResult(`Erreur : ${err instanceof Error ? err.message : 'inconnue'}`);
    } finally {
      setPhotoLoading(false);
    }
  };

  const runDraftDoc = async () => {
    if (!docDetails.trim()) return;
    setDocLoading(true);
    setDocDraft('');
    try {
      const resp = await fetch('/api/ai/draft-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          docType,
          companyName,
          projectName,
          recipient,
          details: docDetails,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Erreur rédaction.');
      setDocDraft(json.draft);
    } catch (err) {
      setDocDraft(`Erreur : ${err instanceof Error ? err.message : 'inconnue'}`);
    } finally {
      setDocLoading(false);
    }
  };

  const runPredictions = async () => {
    setPredLoading(true);
    setPredError(null);
    setPredResult(null);
    try {
      const resp = await fetch('/api/ai/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshot: contextData }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Erreur prévisions.');
      setPredResult(json);
    } catch (err) {
      setPredError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setPredLoading(false);
    }
  };

  const suggestions = role === 'public' ? SUGGESTIONS_PUBLIC : SUGGESTIONS_PRO;

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#0F2137]">Assistant intelligent CHANTIER360 AI</h3>
          <p className="text-[11px] text-slate-500">Connecté aux données autorisées · Ne valide jamais automatiquement une opération.</p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
          <button onClick={() => setTab('chat')} className={`px-3 py-1 rounded ${tab === 'chat' ? 'bg-white shadow-sm text-[#0F2137] font-medium' : 'text-slate-600'}`}>Conversation</button>
          <button onClick={() => setTab('photo')} className={`px-3 py-1 rounded flex items-center gap-1 ${tab === 'photo' ? 'bg-white shadow-sm text-[#0F2137] font-medium' : 'text-slate-600'}`}><Camera className="w-3.5 h-3.5" /> Photo</button>
          <button onClick={() => setTab('courrier')} className={`px-3 py-1 rounded flex items-center gap-1 ${tab === 'courrier' ? 'bg-white shadow-sm text-[#0F2137] font-medium' : 'text-slate-600'}`}><FileEdit className="w-3.5 h-3.5" /> Courriers</button>
          {role !== 'public' && (
            <button onClick={() => setTab('previsions')} className={`px-3 py-1 rounded flex items-center gap-1 ${tab === 'previsions' ? 'bg-white shadow-sm text-[#0F2137] font-medium' : 'text-slate-600'}`}><TrendingUp className="w-3.5 h-3.5" /> Prévisions</button>
          )}
        </div>
      </div>

      {tab === 'chat' && (
        <div className="flex flex-col h-[520px]">
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[82%] px-3.5 py-2.5 rounded-lg text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#0F2137] text-white'
                      : 'bg-white border border-slate-200 text-slate-800'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))}
            {loading && <div className="text-xs text-slate-500">Analyse des données enregistrées en cours...</div>}
          </div>

          <div className="p-3 border-t border-slate-200 bg-white space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {suggestions.slice(0, 3).map((s) => (
                <button
                  key={s}
                  onClick={() => sendMessage(s)}
                  className="text-[11px] px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(input);
              }}
              className="flex gap-2"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Posez une question sur vos données réelles..."
                className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#EA580C]"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="px-4 py-2 bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white rounded-md text-xs font-semibold flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" /> Envoyer
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === 'photo' && (
        <div className="p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handlePhotoSelect} className="text-xs" />
            <button
              onClick={runPhotoAnalysis}
              disabled={!photoBase64 || photoLoading}
              className="px-3.5 py-2 bg-[#EA580C] text-white rounded font-semibold disabled:opacity-50"
            >
              {photoLoading ? 'Analyse...' : 'Analyser la photo'}
            </button>
          </div>
          <input
            value={photoPrompt}
            onChange={(e) => setPhotoPrompt(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded"
            placeholder="Consigne d’analyse..."
          />
          {photoBase64 && (
            <img src={photoBase64} alt="Aperçu photo de chantier" className="max-h-60 rounded border border-slate-200 object-contain" />
          )}
          {photoResult && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded whitespace-pre-wrap leading-relaxed text-slate-800">
              {photoResult}
            </div>
          )}
          <div className="text-[11px] text-amber-800 flex items-start gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>Une photographie ne certifie jamais la résistance d’une structure, la qualité interne du béton ni le ferraillage caché.</span>
          </div>
        </div>
      )}

      {tab === 'courrier' && (
        <div className="p-4 space-y-3 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-600 mb-1">Type de document</label>
              <select value={docType} onChange={(e) => setDocType(e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded">
                <option>Demande de paiement / Décompte</option>
                <option>Demande de constat d’achèvement</option>
                <option>Justification de retard (intempéries / imprévu)</option>
                <option>Demande d’approvisionnement urgente</option>
                <option>Lettre administrative au client</option>
                <option>Compte rendu de réunion de chantier</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Destinataire</label>
              <input value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="Nom / Maitre d’ouvrage" className="w-full px-2.5 py-2 border border-slate-300 rounded" />
            </div>
          </div>
          <textarea
            rows={4}
            value={docDetails}
            onChange={(e) => setDocDetails(e.target.value)}
            placeholder="Décrivez les faits, dates, références et éléments vérifiés à intégrer..."
            className="w-full px-3 py-2 border border-slate-300 rounded"
          />
          <div className="flex items-center gap-2">
            <button onClick={runDraftDoc} disabled={docLoading || !docDetails.trim()} className="px-4 py-2 bg-[#0F2137] text-white rounded font-semibold disabled:opacity-50">
              {docLoading ? 'Rédaction...' : 'Générer le brouillon'}
            </button>
            {docDraft && (
              <button
                onClick={() => exportTextReportToPdf(docType, projectName || companyName || 'CHANTIER360 AI', docDraft)}
                className="px-3 py-2 bg-[#EA580C] text-white rounded font-semibold"
              >
                Exporter en PDF
              </button>
            )}
          </div>
          {docDraft && (
            <textarea
              rows={10}
              value={docDraft}
              onChange={(e) => setDocDraft(e.target.value)}
              className="w-full p-3 border border-slate-300 rounded bg-slate-50 font-sans leading-relaxed"
            />
          )}
        </div>
      )}

      {tab === 'previsions' && (
        <div className="p-4 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <p className="text-slate-600">Analyse des risques de retard, dérive budgétaire et ruptures de stock à partir des données enregistrées.</p>
            <button
              onClick={runPredictions}
              disabled={predLoading}
              className="px-3.5 py-2 bg-[#0F2137] text-white rounded font-semibold disabled:opacity-50 whitespace-nowrap"
            >
              {predLoading ? 'Calcul...' : 'Lancer l’analyse'}
            </button>
          </div>
          {predError && <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded">{predError}</div>}
          {predResult && (
            <div className="space-y-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded text-slate-800">{predResult.synthese}</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(predResult.risques || []).map((r, i) => (
                  <div key={i} className="p-3 border border-slate-200 rounded bg-white space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#0F2137]">{r.titre}</span>
                      <span className={`font-medium ${r.gravite.toLowerCase().includes('crit') ? 'text-red-700' : 'text-amber-700'}`}>{r.gravite}</span>
                    </div>
                    <div className="text-slate-500">{r.categorie}</div>
                    <div className="text-slate-700">{r.justification}</div>
                    <div className="text-[#0F2137] font-medium">Action : {r.recommandation}</div>
                    <div className="text-[11px] text-slate-400">Incertitude : {r.incertitude}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
