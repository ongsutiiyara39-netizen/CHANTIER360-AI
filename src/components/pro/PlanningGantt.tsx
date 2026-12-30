import React, { useMemo } from 'react';
import type { BusinessRecord } from '../../types/domain';

export const PlanningGantt: React.FC<{ tasks: BusinessRecord[] }> = ({ tasks }) => {
  const parsed = useMemo(() => {
    const today = Date.now();
    const items = tasks
      .map((t) => {
        const s = Date.parse(String(t.payload.startDate || '')) || today;
        const e = Date.parse(String(t.payload.endDate || '')) || s + 7 * 86400000;
        const start = Math.min(s, e);
        const end = Math.max(e, start + 86400000);
        return {
          id: t.id,
          code: t.code,
          title: String(t.payload.title || t.code),
          owner: String(t.payload.owner || '—'),
          progress: Math.min(100, Math.max(0, Number(t.payload.progress || 0))),
          start,
          end,
          overdue: end < today && Number(t.payload.progress || 0) < 100,
        };
      })
      .sort((a, b) => a.start - b.start);

    const minTime = items.length > 0 ? Math.min(...items.map((x) => x.start)) : today;
    const maxTime = items.length > 0 ? Math.max(...items.map((x) => x.end)) : today + 30 * 86400000;
    const span = Math.max(7 * 86400000, maxTime - minTime);
    return { items, minTime, maxTime, span };
  }, [tasks]);

  if (parsed.items.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 text-center text-xs text-slate-500">
        Ajoutez des tâches avec dates de début et de fin pour visualiser le diagramme de Gantt.
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
      <div className="flex items-center justify-between mb-3">
        <div className="text-sm font-semibold text-[#0F2137]">Diagramme de Gantt (dates planifiées & avancement)</div>
        <div className="text-[11px] text-slate-500">
          {new Date(parsed.minTime).toLocaleDateString('fr-FR')} → {new Date(parsed.maxTime).toLocaleDateString('fr-FR')}
        </div>
      </div>
      <div className="min-w-[680px] space-y-2.5">
        {parsed.items.map((item) => {
          const leftPct = ((item.start - parsed.minTime) / parsed.span) * 100;
          const widthPct = Math.max(4, ((item.end - item.start) / parsed.span) * 100);
          return (
            <div key={item.id} className="grid grid-cols-[210px_1fr] items-center gap-3 text-xs">
              <div className="truncate">
                <span className="font-mono text-[10px] text-slate-500 mr-1.5">{item.code}</span>
                <span className="font-medium text-[#0F2137]">{item.title}</span>
              </div>
              <div className="relative h-6 bg-slate-100 rounded overflow-hidden">
                <div
                  className={`absolute top-0 bottom-0 rounded ${item.overdue ? 'bg-red-200 border border-red-400' : 'bg-[#0F2137]/20 border border-[#0F2137]/40'}`}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                >
                  <div
                    className={`h-full ${item.overdue ? 'bg-red-600' : 'bg-[#EA580C]'}`}
                    style={{ width: `${item.progress}%` }}
                  />
                </div>
                <span
                  className="absolute top-1/2 -translate-y-1/2 text-[10px] font-mono font-semibold text-[#0F2137] px-1"
                  style={{ left: `${Math.min(88, leftPct + widthPct + 1)}%` }}
                >
                  {item.progress}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
