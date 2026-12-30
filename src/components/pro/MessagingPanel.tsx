import React, { useMemo, useState } from 'react';
import { Send, MessageSquare } from 'lucide-react';
import type { BusinessRecord, Project, RecordKind, UserProfile } from '../../types/domain';

interface MessagingPanelProps {
  profile: UserProfile;
  projects: Project[];
  activeProjectId: string;
  messages: BusinessRecord[];
  onCreate: (input: { kind: RecordKind; projectId: string; code: string; status: string; payload: Record<string, unknown> }) => Promise<void>;
}

export const MessagingPanel: React.FC<MessagingPanelProps> = ({
  profile,
  projects,
  activeProjectId,
  messages,
  onCreate,
}) => {
  const [selectedProjId, setSelectedProjId] = useState(
    activeProjectId !== 'all' ? activeProjectId : projects[0]?.id || ''
  );
  const [category, setCategory] = useState('Instruction DG');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const effectiveProjId = activeProjectId !== 'all' ? activeProjectId : selectedProjId;

  const thread = useMemo(() => {
    return messages
      .filter((m) => !effectiveProjId || m.projectId === effectiveProjId)
      .slice()
      .sort((a, b) => String(a.payload.isoDate || '').localeCompare(String(b.payload.isoDate || '')));
  }, [messages, effectiveProjId]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !effectiveProjId) return;
    setSending(true);
    try {
      await onCreate({
        kind: 'message',
        projectId: effectiveProjId,
        code: `MSG-${String(messages.length + 1).padStart(4, '0')}`,
        status: 'envoye',
        payload: {
          senderName: profile.displayName,
          senderEmail: profile.email,
          senderRole: profile.role === 'dg' ? 'Directeur Général' : 'Chef chantier',
          category,
          body: text.trim(),
          isoDate: new Date().toISOString(),
          displayDate: new Date().toLocaleString('fr-FR'),
        },
      });
      setText('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col h-[620px]">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#0F2137] flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#EA580C]" /> Messagerie DG ↔ Chef chantier (§16)
          </h2>
          <p className="text-[11px] text-slate-500">Instructions, signalements et demandes associés au chantier sélectionné.</p>
        </div>
        {activeProjectId === 'all' && projects.length > 0 && (
          <select
            value={selectedProjId}
            onChange={(e) => setSelectedProjId(e.target.value)}
            className="text-xs px-2.5 py-1.5 border border-slate-300 rounded bg-slate-50 font-medium text-[#0F2137]"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
            ))}
          </select>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F4F6F9]">
        {!effectiveProjId ? (
          <div className="text-xs text-slate-500 text-center py-12">Créez ou sélectionnez un chantier pour ouvrir le fil de discussion.</div>
        ) : thread.length === 0 ? (
          <div className="text-xs text-slate-500 text-center py-12">Aucun message enregistré sur ce chantier. Envoyez une première instruction ou observation.</div>
        ) : (
          thread.map((m) => {
            const isMe = String(m.payload.senderEmail || '') === profile.email;
            return (
              <div key={m.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[78%] rounded-lg px-3.5 py-2.5 text-xs space-y-1 border ${
                    isMe ? 'bg-[#0F2137] text-white border-[#0F2137]' : 'bg-white text-slate-800 border-slate-200'
                  }`}
                >
                  <div className={`flex items-center justify-between gap-3 text-[10px] ${isMe ? 'text-slate-300' : 'text-slate-500'}`}>
                    <span className="font-semibold">{String(m.payload.senderName || 'Utilisateur')} · {String(m.payload.senderRole || '')}</span>
                    <span>{String(m.payload.category || '')}</span>
                  </div>
                  <div className="whitespace-pre-wrap leading-relaxed">{String(m.payload.body || '')}</div>
                  <div className={`text-[10px] font-mono ${isMe ? 'text-slate-400' : 'text-slate-400'}`}>
                    {m.code} · {String(m.payload.displayDate || '')}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <form onSubmit={handleSend} className="p-3 border-t border-slate-200 bg-white space-y-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded">
            <option>Instruction DG</option>
            <option>Demande d’approvisionnement</option>
            <option>Difficulté / Incident</option>
            <option>Validation demandée</option>
            <option>Observation terrain</option>
          </select>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Rédigez un message ou une instruction liée à ce chantier..."
            className="flex-1 min-w-[200px] px-3 py-1.5 border border-slate-300 rounded focus:outline-none focus:border-[#EA580C]"
          />
          <button
            type="submit"
            disabled={sending || !text.trim() || !effectiveProjId}
            className="px-4 py-1.5 bg-[#EA580C] hover:bg-[#C2410C] text-white font-semibold rounded flex items-center gap-1.5 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" /> Envoyer
          </button>
        </div>
      </form>
    </div>
  );
};
