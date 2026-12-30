import React, { useMemo, useRef, useState } from 'react';
import {
  MousePointer2, Hand, Minus, Square, Circle, Columns3, DoorOpen,
  LayoutGrid, Ruler, Type, Undo2, Redo2, Trash2, Copy, RotateCw,
  ZoomIn, ZoomOut, Maximize2, Upload, Download, Layers, SlidersHorizontal,
  Sparkles, Crosshair, Move, Hash, CornerUpRight, ArrowRight
} from 'lucide-react';
import jsPDF from 'jspdf';
import type { CadEntity, CadPlan, CadTool, Point2D } from '../../types/domain';
import {
  dist2D, exportPlanToDxf, exportPlanToIfc, parseDxfFile, parseIfcSummary,
  polylineLength, rectDimensions, roundNum, snapPoint
} from '../../engines/cadGeometry';

interface CadEditorProps {
  plan: CadPlan;
  onChange: (next: CadPlan) => void;
  onExtractMetre: (plan: CadPlan) => void;
  title?: string;
}

const TOOL_GROUPS: Array<{ label: string; tools: Array<{ id: CadTool; name: string; icon: React.ReactNode }> }> = [
  {
    label: 'Navigation',
    tools: [
      { id: 'select', name: 'Sélection', icon: <MousePointer2 className="w-4 h-4" /> },
      { id: 'pan', name: 'Déplacer vue', icon: <Hand className="w-4 h-4" /> },
      { id: 'move', name: 'Déplacer objet', icon: <Move className="w-4 h-4" /> },
      { id: 'copy', name: 'Copier', icon: <Copy className="w-4 h-4" /> },
      { id: 'rotate', name: 'Pivoter', icon: <RotateCw className="w-4 h-4" /> },
      { id: 'offset', name: 'Décaler', icon: <CornerUpRight className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Architecture',
    tools: [
      { id: 'wall', name: 'Mur', icon: <Minus className="w-4 h-4 stroke-[3]" /> },
      { id: 'partition', name: 'Cloison', icon: <Minus className="w-4 h-4 stroke-[1.75]" /> },
      { id: 'door', name: 'Porte', icon: <DoorOpen className="w-4 h-4" /> },
      { id: 'window', name: 'Fenêtre', icon: <Square className="w-4 h-4" /> },
      { id: 'column', name: 'Poteau', icon: <Columns3 className="w-4 h-4" /> },
      { id: 'room', name: 'Pièce', icon: <LayoutGrid className="w-4 h-4" /> },
      { id: 'stair', name: 'Escalier', icon: <Hash className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Dessin 2D',
    tools: [
      { id: 'line', name: 'Ligne', icon: <Minus className="w-4 h-4" /> },
      { id: 'polyline', name: 'Polyligne', icon: <ArrowRight className="w-4 h-4" /> },
      { id: 'rect', name: 'Rectangle', icon: <Square className="w-4 h-4" /> },
      { id: 'circle', name: 'Cercle', icon: <Circle className="w-4 h-4" /> },
      { id: 'arc', name: 'Arc', icon: <CornerUpRight className="w-4 h-4" /> },
      { id: 'hatch', name: 'Hachure', icon: <LayoutGrid className="w-4 h-4" /> },
      { id: 'dimension', name: 'Cotation', icon: <Ruler className="w-4 h-4" /> },
      { id: 'text', name: 'Texte', icon: <Type className="w-4 h-4" /> },
      { id: 'calibrate', name: 'Calibrer échelle', icon: <Crosshair className="w-4 h-4" /> },
    ],
  },
];

export const CadEditor: React.FC<CadEditorProps> = ({ plan, onChange, onExtractMetre, title }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tool, setTool] = useState<CadTool>('select');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeLayerId, setActiveLayerId] = useState<string>('murs');
  const [rightTab, setRightTab] = useState<'props' | 'layers' | 'params'>('params');

  // View transform (world meters -> screen pixels)
  const [zoom, setZoom] = useState<number>(42); // px per meter
  const [pan, setPan] = useState<Point2D>({ x: 70, y: 55 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState<Point2D>({ x: 0, y: 0 });

  // Snapping
  const [snapGrid, setSnapGrid] = useState(true);
  const [snapGeo, setSnapGeo] = useState(true);
  const [ortho, setOrtho] = useState(true);
  const [gridStep, setGridStep] = useState(0.5);
  const [cursor, setCursor] = useState<Point2D>({ x: 0, y: 0 });
  const [snapBadge, setSnapBadge] = useState<string | null>(null);

  // Drawing in progress
  const [draftPts, setDraftPts] = useState<Point2D[]>([]);
  const [history, setHistory] = useState<CadEntity[][]>([]);
  const [future, setFuture] = useState<CadEntity[][]>([]);

  // Calibration modal
  const [calibDistInput, setCalibDistInput] = useState('10');
  const [calibPts, setCalibPts] = useState<Point2D[] | null>(null);

  // Import/export feedback & AI analysis
  const [notice, setNotice] = useState<{ kind: 'info' | 'warn' | 'ok'; text: string } | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const selectedEntity = useMemo(
    () => plan.entities.find((e) => e.id === selectedId) || null,
    [plan.entities, selectedId]
  );

  const layerMap = useMemo(() => new Map(plan.layers.map((l) => [l.id, l])), [plan.layers]);

  const commitEntities = (nextEntities: CadEntity[], bumpVersion = false) => {
    setHistory((h) => [...h.slice(-25), plan.entities]);
    setFuture([]);
    onChange({
      ...plan,
      version: bumpVersion ? plan.version + 1 : plan.version,
      updatedAt: new Date().toISOString(),
      entities: nextEntities,
    });
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setFuture((f) => [plan.entities, ...f]);
    setHistory((h) => h.slice(0, -1));
    onChange({ ...plan, entities: prev, updatedAt: new Date().toISOString() });
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const nxt = future[0];
    setHistory((h) => [...h, plan.entities]);
    setFuture((f) => f.slice(1));
    onChange({ ...plan, entities: nxt, updatedAt: new Date().toISOString() });
  };

  const screenToWorld = (clientX: number, clientY: number): Point2D => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

  const worldToScreen = (p: Point2D): Point2D => ({
    x: p.x * zoom + pan.x,
    y: p.y * zoom + pan.y,
  });

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isPanning) {
      setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
      return;
    }
    const raw = screenToWorld(e.clientX, e.clientY);
    const snapped = snapPoint(raw, plan.entities, {
      grid: snapGrid,
      gridStep,
      endpoint: snapGeo,
      midpoint: snapGeo,
      intersection: snapGeo,
      ortho: ortho && draftPts.length > 0 && ['wall', 'partition', 'line', 'dimension', 'polyline'].includes(tool),
      anchor: draftPts[draftPts.length - 1] || null,
    });
    setCursor(snapped.point);
    setSnapBadge(snapped.snapType);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || tool === 'pan') {
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      return;
    }
    const pt = cursor;

    if (tool === 'calibrate') {
      if (draftPts.length === 0) {
        setDraftPts([pt]);
        setNotice({ kind: 'info', text: 'Cliquez le second point de la cote de référence connue.' });
      } else {
        setCalibPts([draftPts[0], pt]);
        setDraftPts([]);
      }
      return;
    }

    if (tool === 'select') {
      setSelectedId(null);
      return;
    }

    if (tool === 'move' && selectedEntity) {
      const ref = selectedEntity.points[0];
      const dx = pt.x - ref.x;
      const dy = pt.y - ref.y;
      commitEntities(
        plan.entities.map((ent) =>
          ent.id === selectedEntity.id
            ? { ...ent, points: ent.points.map((p) => ({ x: roundNum(p.x + dx, 3), y: roundNum(p.y + dy, 3) })) }
            : ent
        )
      );
      setNotice({ kind: 'ok', text: 'Objet déplacé aux coordonnées réelles.' });
      return;
    }

    if (tool === 'copy' && selectedEntity) {
      const ref = selectedEntity.points[0];
      const dx = pt.x - ref.x;
      const dy = pt.y - ref.y;
      const clone: CadEntity = {
        ...selectedEntity,
        id: `${selectedEntity.type}-${Date.now()}`,
        points: selectedEntity.points.map((p) => ({ x: roundNum(p.x + dx, 3), y: roundNum(p.y + dy, 3) })),
      };
      commitEntities([...plan.entities, clone]);
      setSelectedId(clone.id);
      return;
    }

    // Single-click placement architectural objects
    if (tool === 'door' || tool === 'window' || tool === 'column' || tool === 'stair' || tool === 'text') {
      const newEnt: CadEntity = {
        id: `${tool}-${Date.now()}`,
        type: tool,
        layerId:
          tool === 'door' || tool === 'window'
            ? 'menuiseries'
            : tool === 'column' || tool === 'stair'
              ? 'structure'
              : 'annotations',
        points: [pt],
        width:
          tool === 'door'
            ? plan.params.doorWidth
            : tool === 'window'
              ? plan.params.windowWidth
              : tool === 'column'
                ? plan.params.columnWidth
                : tool === 'stair'
                  ? 1.2
                  : undefined,
        height:
          tool === 'door'
            ? plan.params.doorHeight
            : tool === 'window'
              ? plan.params.windowHeight
              : tool === 'column'
                ? plan.params.wallHeight
                : undefined,
        thickness: tool === 'column' ? plan.params.columnDepth : undefined,
        swingDirection: tool === 'door' ? 'left' : undefined,
        rotation: 0,
        label:
          tool === 'text'
            ? 'Note'
            : tool === 'door'
              ? `P${plan.entities.filter((x) => x.type === 'door').length + 1}`
              : tool === 'window'
                ? `F${plan.entities.filter((x) => x.type === 'window').length + 1}`
                : tool === 'stair'
                  ? 'Escalier'
                  : undefined,
        source: 'dessin',
      };
      commitEntities([...plan.entities, newEnt]);
      setSelectedId(newEnt.id);
      setRightTab('props');
      return;
    }

    // Multi-point tools
    if (tool === 'polyline') {
      setDraftPts((prev) => [...prev, pt]);
      return;
    }

    // 2-point tools
    if (draftPts.length === 0) {
      setDraftPts([pt]);
    } else {
      const p0 = draftPts[0];
      if (dist2D(p0, pt) < 0.05) return;
      let newEnt: CadEntity;
      if (tool === 'circle') {
        newEnt = {
          id: `circle-${Date.now()}`,
          type: 'circle',
          layerId: activeLayerId,
          points: [p0],
          radius: roundNum(dist2D(p0, pt), 3),
          source: 'dessin',
        };
      } else if (tool === 'arc') {
        newEnt = {
          id: `arc-${Date.now()}`,
          type: 'arc',
          layerId: activeLayerId,
          points: [p0, pt],
          radius: roundNum(dist2D(p0, pt) / 2, 3),
          source: 'dessin',
        };
      } else if (tool === 'room') {
        const count = plan.entities.filter((x) => x.type === 'room').length + 1;
        newEnt = {
          id: `room-${Date.now()}`,
          type: 'room',
          layerId: 'pieces',
          points: [p0, pt],
          label: `Pièce ${count}`,
          source: 'dessin',
        };
      } else if (tool === 'hatch') {
        newEnt = {
          id: `hatch-${Date.now()}`,
          type: 'hatch',
          layerId: 'annotations',
          points: [p0, pt],
          fillPattern: 'diagonal',
          source: 'dessin',
        };
      } else if (tool === 'dimension') {
        newEnt = {
          id: `dim-${Date.now()}`,
          type: 'dimension',
          layerId: 'cotations',
          points: [p0, pt],
          source: 'dessin',
        };
      } else {
        newEnt = {
          id: `${tool}-${Date.now()}`,
          type: tool as CadEntity['type'],
          layerId: tool === 'wall' ? 'murs' : tool === 'partition' ? 'cloisons' : activeLayerId,
          points: [p0, pt],
          thickness: tool === 'wall' ? plan.params.wallThickness : tool === 'partition' ? plan.params.partitionThickness : undefined,
          height: tool === 'wall' ? plan.params.wallHeight : tool === 'partition' ? plan.params.ceilingHeight : undefined,
          source: 'dessin',
        };
      }
      commitEntities([...plan.entities, newEnt]);
      setSelectedId(newEnt.id);
      setDraftPts([]);
    }
  };

  const handleFinishPolyline = () => {
    if (tool === 'polyline' && draftPts.length >= 2) {
      commitEntities([
        ...plan.entities,
        { id: `poly-${Date.now()}`, type: 'polyline', layerId: activeLayerId, points: draftPts, source: 'dessin' },
      ]);
    }
    setDraftPts([]);
  };

  const handleDeleteSelected = () => {
    if (!selectedId) return;
    commitEntities(plan.entities.filter((e) => e.id !== selectedId));
    setSelectedId(null);
  };

  const handleRotateSelected = () => {
    if (!selectedEntity) return;
    if (selectedEntity.points.length === 1) {
      commitEntities(
        plan.entities.map((e) => (e.id === selectedEntity.id ? { ...e, rotation: ((e.rotation || 0) + 90) % 360 } : e))
      );
    } else if (selectedEntity.points.length >= 2) {
      const c = selectedEntity.points[0];
      commitEntities(
        plan.entities.map((e) =>
          e.id === selectedEntity.id
            ? {
                ...e,
                points: e.points.map((p) => ({
                  x: roundNum(c.x - (p.y - c.y), 3),
                  y: roundNum(c.y + (p.x - c.x), 3),
                })),
              }
            : e
        )
      );
    }
  };

  const handleOffsetSelected = () => {
    if (!selectedEntity || selectedEntity.points.length < 2) return;
    const off = 0.5;
    const clone: CadEntity = {
      ...selectedEntity,
      id: `${selectedEntity.type}-off-${Date.now()}`,
      points: selectedEntity.points.map((p) => ({ x: roundNum(p.x + off, 3), y: roundNum(p.y + off, 3) })),
    };
    commitEntities([...plan.entities, clone]);
    setSelectedId(clone.id);
    setNotice({ kind: 'ok', text: 'Objet décalé de +0,50 m (modifiable dans Propriétés).' });
  };

  const handleApplyCalibration = () => {
    if (!calibPts || !plan.underlay) return;
    const measured = dist2D(calibPts[0], calibPts[1]);
    const target = parseFloat(calibDistInput);
    if (!isFinite(target) || target <= 0 || measured <= 0.01) {
      setNotice({ kind: 'warn', text: 'Entrez une distance réelle valide supérieure à 0 m.' });
      return;
    }
    const factor = target / measured;
    onChange({
      ...plan,
      underlay: {
        ...plan.underlay,
        widthMeters: roundNum(plan.underlay.widthMeters * factor, 2),
        heightMeters: roundNum(plan.underlay.heightMeters * factor, 2),
        calibrated: true,
      },
    });
    setCalibPts(null);
    setTool('select');
    setNotice({ kind: 'ok', text: `Échelle calibrée avec succès (facteur ×${roundNum(factor, 3)}).` });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    try {
      if (ext === 'dwg' || ext === 'pln') {
        setNotice({
          kind: 'warn',
          text: `Format natif .${ext.toUpperCase()} détecté : aucun convertisseur propriétaire ${ext.toUpperCase()} n'est intégré. Exportez votre plan depuis AutoCAD ou Archicad au format DXF ou IFC pour l'exploiter directement dans CHANTIER360 Plan.`,
        });
      } else if (ext === 'dxf') {
        const text = await file.text();
        const res = parseDxfFile(text);
        if (res.entities.length > 0) {
          commitEntities([...plan.entities, ...res.entities], true);
          setNotice({
            kind: res.warnings.length > 0 ? 'warn' : 'ok',
            text: `DXF importé : ${res.entities.length} entité(s) · Unité : ${res.unitHint}. ${res.warnings.join(' ')}`,
          });
        } else {
          setNotice({ kind: 'warn', text: res.warnings.join(' ') });
        }
      } else if (ext === 'ifc') {
        const text = await file.text();
        const summary = parseIfcSummary(file.name, text);
        onChange({ ...plan, ifcSummary: summary });
        setNotice({
          kind: 'info',
          text: `IFC analysé : ${summary.walls} mur(s), ${summary.doors} porte(s), ${summary.windows} fenêtre(s), ${summary.columns} poteau(x), ${summary.slabs} dalle(s).`,
        });
      } else if (ext === 'png' || ext === 'jpg' || ext === 'jpeg') {
        const reader = new FileReader();
        reader.onload = () => {
          onChange({
            ...plan,
            underlay: {
              name: file.name,
              mimeType: file.type || 'image/png',
              dataUrl: String(reader.result || ''),
              widthMeters: 16,
              heightMeters: 12,
              offsetX: 1,
              offsetY: 1,
              opacity: 0.45,
              calibrated: false,
              kind: 'image',
              warnings: ["Échelle non calibrée : utilisez l'outil 'Calibrer échelle' à partir d'une cote connue."],
            },
          });
          setNotice({
            kind: 'info',
            text: `Image importée (${file.name}). Utilisez « Calibrer échelle » avant de relever des mesures.`,
          });
        };
        reader.readAsDataURL(file);
      } else if (ext === 'pdf') {
        const reader = new FileReader();
        reader.onload = () => {
          onChange({
            ...plan,
            underlay: {
              name: file.name,
              mimeType: 'application/pdf',
              dataUrl: String(reader.result || ''),
              widthMeters: 16,
              heightMeters: 12,
              offsetX: 1,
              offsetY: 1,
              opacity: 0.65,
              calibrated: false,
              kind: 'pdf',
              warnings: [
                'Aperçu PDF chargé. Pour un accrochage direct de haute précision, exportez la page en PNG/JPG haute résolution ou en DXF.',
              ],
            },
          });
          setNotice({ kind: 'info', text: `Plan PDF attaché (${file.name}). Vérifiez les cotes et l'échelle avant métré.` });
        };
        reader.readAsDataURL(file);
      } else {
        setNotice({ kind: 'warn', text: `Format .${ext} non pris en charge. Formats acceptés : DXF, IFC, PNG, JPG, PDF.` });
      }
    } catch (err) {
      setNotice({ kind: 'warn', text: `Erreur d'import : ${err instanceof Error ? err.message : 'fichier illisible'}` });
    }
    e.target.value = '';
  };

  const downloadBlob = (content: string | Blob, filename: string, mime = 'text/plain;charset=utf-8') => {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportDxf = () => {
    const dxf = exportPlanToDxf(plan);
    downloadBlob(dxf, `CHANTIER360_${plan.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.dxf`);
    setNotice({ kind: 'ok', text: 'Plan exporté au format DXF (unités : mètres).' });
  };

  const handleExportIfc = () => {
    const ifc = exportPlanToIfc(plan);
    downloadBlob(ifc, `CHANTIER360_${plan.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.ifc`);
    setNotice({ kind: 'ok', text: 'Échange BIM IFC2x3 généré (squelette structurel).' });
  };

  const handleExportImage = (format: 'png' | 'jpeg') => {
    const svg = svgRef.current;
    if (!svg) return;
    const serialized = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1600;
      canvas.height = 1000;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (out) => {
            if (out) downloadBlob(out, `CHANTIER360_Plan.${format === 'jpeg' ? 'jpg' : 'png'}`);
          },
          `image/${format}`,
          0.95
        );
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleExportPdf = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const serialized = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1600;
      canvas.height = 960;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/png');
        const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        pdf.setFillColor(15, 33, 55);
        pdf.rect(0, 0, 297, 16, 'F');
        pdf.setTextColor(255, 255, 255);
        pdf.setFontSize(12);
        pdf.text(`CHANTIER360 PLAN — ${title || plan.name}`, 10, 10);
        pdf.setFontSize(9);
        pdf.text(`Échelle : ${plan.params.scaleLabel} · Unité : ${plan.params.unit} · v${plan.version}`, 287, 10, { align: 'right' });
        pdf.addImage(dataUrl, 'PNG', 10, 20, 277, 166);
        pdf.setDrawColor(15, 33, 55);
        pdf.rect(10, 189, 277, 14);
        pdf.setTextColor(15, 33, 55);
        pdf.setFontSize(8.5);
        pdf.text(
          `Murs: ${stats.wallLen} m · Cloisons: ${stats.partLen} m · Pièces: ${stats.roomArea} m² · Poteaux: ${stats.columns} · Portes: ${stats.doors} · Fenêtres: ${stats.windows}`,
          14,
          197
        );
        pdf.save(`CHANTIER360_Plan_v${plan.version}.pdf`);
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleAnalyzeUnderlayWithAi = async () => {
    if (!plan.underlay || plan.underlay.kind !== 'image') {
      setNotice({ kind: 'warn', text: "Importez un plan image (PNG/JPG) pour lancer l'analyse visuelle assistée." });
      return;
    }
    setAiLoading(true);
    setAiAnalysis(null);
    try {
      const resp = await fetch('/api/ai/analyze-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: plan.underlay.dataUrl,
          mimeType: plan.underlay.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png',
          projectContext: `${plan.name} · Échelle déclarée : ${plan.params.scaleLabel}`,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Erreur serveur');
      setAiAnalysis(json.analysis);
    } catch (err) {
      setAiAnalysis(`Impossible d'analyser le plan : ${err instanceof Error ? err.message : 'erreur inconnue'}`);
    } finally {
      setAiLoading(false);
    }
  };

  const stats = useMemo(() => {
    const wallLen = roundNum(plan.entities.filter((e) => e.type === 'wall').reduce((s, e) => s + polylineLength(e.points), 0), 2);
    const partLen = roundNum(plan.entities.filter((e) => e.type === 'partition').reduce((s, e) => s + polylineLength(e.points), 0), 2);
    const roomArea = roundNum(
      plan.entities
        .filter((e) => e.type === 'room' && e.points.length >= 2)
        .reduce((s, e) => s + rectDimensions(e.points[0], e.points[1]).area, 0),
      2
    );
    return {
      wallLen,
      partLen,
      roomArea,
      columns: plan.entities.filter((e) => e.type === 'column').length,
      doors: plan.entities.filter((e) => e.type === 'door').length,
      windows: plan.entities.filter((e) => e.type === 'window').length,
    };
  }, [plan.entities]);

  const updateSelected = (patch: Partial<CadEntity>) => {
    if (!selectedId) return;
    commitEntities(plan.entities.map((e) => (e.id === selectedId ? { ...e, ...patch } : e)));
  };

  const fitView = () => {
    setZoom(40);
    setPan({ x: 70, y: 55 });
  };

  // Grid lines generation (world meters)
  const gridLines = useMemo(() => {
    const out: React.ReactNode[] = [];
    for (let x = -4; x <= 32; x += 1) {
      const sx = x * zoom + pan.x;
      const major = x % 5 === 0;
      out.push(
        <line
          key={`gx-${x}`}
          x1={sx}
          y1={0}
          x2={sx}
          y2={1200}
          stroke={major ? '#CBD5E1' : '#E8EEF5'}
          strokeWidth={major ? 1 : 0.7}
        />
      );
      if (major && x >= 0) {
        out.push(
          <text key={`tx-${x}`} x={sx + 4} y={14} fontSize={10} fill="#64748B" fontFamily="JetBrains Mono, monospace">
            {x}m
          </text>
        );
      }
    }
    for (let y = -4; y <= 24; y += 1) {
      const sy = y * zoom + pan.y;
      const major = y % 5 === 0;
      out.push(
        <line
          key={`gy-${y}`}
          x1={0}
          y1={sy}
          x2={2000}
          y2={sy}
          stroke={major ? '#CBD5E1' : '#E8EEF5'}
          strokeWidth={major ? 1 : 0.7}
        />
      );
      if (major && y >= 0) {
        out.push(
          <text key={`ty-${y}`} x={4} y={sy - 3} fontSize={10} fill="#64748B" fontFamily="JetBrains Mono, monospace">
            {y}m
          </text>
        );
      }
    }
    return out;
  }, [zoom, pan]);

  const renderEntity = (e: CadEntity) => {
    const layer = layerMap.get(e.layerId);
    if (layer && !layer.visible) return null;
    const isSel = e.id === selectedId;
    const stroke = isSel ? '#EA580C' : e.color || layer?.color || '#0F2137';

    const selectHandler = (ev: React.MouseEvent) => {
      if (tool === 'select' || tool === 'move' || tool === 'copy' || tool === 'rotate' || tool === 'offset') {
        ev.stopPropagation();
        if (layer?.locked) return;
        setSelectedId(e.id);
        setRightTab('props');
      }
    };

    if ((e.type === 'wall' || e.type === 'partition' || e.type === 'line') && e.points.length >= 2) {
      const a = worldToScreen(e.points[0]);
      const b = worldToScreen(e.points[1]);
      const sw = e.type === 'line' ? 1.5 : Math.max(3, (e.thickness || 0.2) * zoom);
      return (
        <g key={e.id} onClick={selectHandler} className="cursor-pointer">
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={Math.max(12, sw + 6)} />
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={stroke} strokeWidth={sw} strokeLinecap="square" />
          {isSel && (
            <>
              <circle cx={a.x} cy={a.y} r={4.5} fill="#EA580C" />
              <circle cx={b.x} cy={b.y} r={4.5} fill="#EA580C" />
            </>
          )}
        </g>
      );
    }

    if (e.type === 'polyline' && e.points.length >= 2) {
      const pts = e.points.map(worldToScreen).map((p) => `${p.x},${p.y}`).join(' ');
      return (
        <polyline
          key={e.id}
          points={pts}
          fill="none"
          stroke={stroke}
          strokeWidth={isSel ? 2.5 : 1.5}
          onClick={selectHandler}
          className="cursor-pointer"
        />
      );
    }

    if ((e.type === 'rect' || e.type === 'room' || e.type === 'hatch') && e.points.length >= 2) {
      const p0 = worldToScreen(e.points[0]);
      const p1 = worldToScreen(e.points[1]);
      const x = Math.min(p0.x, p1.x);
      const y = Math.min(p0.y, p1.y);
      const w = Math.abs(p1.x - p0.x);
      const h = Math.abs(p1.y - p0.y);
      const dims = rectDimensions(e.points[0], e.points[1]);
      return (
        <g key={e.id} onClick={selectHandler} className="cursor-pointer">
          <rect
            x={x}
            y={y}
            width={w}
            height={h}
            fill={e.type === 'room' ? 'rgba(3,105,161,0.06)' : e.type === 'hatch' ? 'url(#hatchDiag)' : 'none'}
            stroke={e.type === 'room' ? (isSel ? '#EA580C' : 'rgba(3,105,161,0.4)') : stroke}
            strokeDasharray={e.type === 'room' ? '4 4' : undefined}
            strokeWidth={isSel ? 2 : 1.2}
          />
          {e.type === 'room' && (
            <g>
              <text x={x + w / 2} y={y + h / 2 - 4} textAnchor="middle" fontSize={11} fontWeight={600} fill="#0F2137">
                {e.label || 'Pièce'}
              </text>
              <text
                x={x + w / 2}
                y={y + h / 2 + 11}
                textAnchor="middle"
                fontSize={10}
                fill="#0369A1"
                fontFamily="JetBrains Mono, monospace"
              >
                {roundNum(dims.area, 2)} m² ({roundNum(dims.width, 1)}×{roundNum(dims.height, 1)} m)
              </text>
            </g>
          )}
        </g>
      );
    }

    if (e.type === 'circle' && e.points.length >= 1) {
      const c = worldToScreen(e.points[0]);
      const r = (e.radius || 0.5) * zoom;
      return <circle key={e.id} cx={c.x} cy={c.y} r={r} fill="none" stroke={stroke} strokeWidth={isSel ? 2.5 : 1.5} onClick={selectHandler} />;
    }

    if (e.type === 'arc' && e.points.length >= 2) {
      const a = worldToScreen(e.points[0]);
      const b = worldToScreen(e.points[1]);
      const r = Math.max(8, dist2D(a, b) * 0.7);
      return (
        <path
          key={e.id}
          d={`M ${a.x} ${a.y} A ${r} ${r} 0 0 1 ${b.x} ${b.y}`}
          fill="none"
          stroke={stroke}
          strokeWidth={isSel ? 2.5 : 1.5}
          onClick={selectHandler}
        />
      );
    }

    if (e.type === 'column' && e.points.length >= 1) {
      const c = worldToScreen(e.points[0]);
      const w = (e.width || 0.2) * zoom;
      const h = (e.thickness || 0.2) * zoom;
      return (
        <rect
          key={e.id}
          x={c.x - w / 2}
          y={c.y - h / 2}
          width={Math.max(7, w)}
          height={Math.max(7, h)}
          fill={isSel ? '#EA580C' : '#B91C1C'}
          stroke="#FFFFFF"
          strokeWidth={1}
          onClick={selectHandler}
          className="cursor-pointer"
        />
      );
    }

    if (e.type === 'door' && e.points.length >= 1) {
      const p = worldToScreen(e.points[0]);
      const w = (e.width || 0.9) * zoom;
      const rot = e.rotation || 0;
      const swing = e.swingDirection === 'right' ? 1 : -1;
      return (
        <g key={e.id} transform={`translate(${p.x},${p.y}) rotate(${rot})`} onClick={selectHandler} className="cursor-pointer">
          <line x1={-w / 2} y1={0} x2={w / 2} y2={0} stroke="#FFFFFF" strokeWidth={Math.max(5, 0.22 * zoom)} />
          <line x1={-w / 2} y1={0} x2={-w / 2} y2={swing * w} stroke={stroke} strokeWidth={2} />
          <path d={`M ${-w / 2} ${swing * w} A ${w} ${w} 0 0 ${swing > 0 ? 0 : 1} ${w / 2} 0`} fill="none" stroke={stroke} strokeWidth={1.2} strokeDasharray="3 2" />
          <text x={0} y={swing > 0 ? 12 : -6} textAnchor="middle" fontSize={9} fill={stroke} fontFamily="JetBrains Mono, monospace">
            {e.label || 'P'}
          </text>
        </g>
      );
    }

    if (e.type === 'window' && e.points.length >= 1) {
      const p = worldToScreen(e.points[0]);
      const w = (e.width || 1.2) * zoom;
      const rot = e.rotation || 0;
      return (
        <g key={e.id} transform={`translate(${p.x},${p.y}) rotate(${rot})`} onClick={selectHandler} className="cursor-pointer">
          <rect x={-w / 2} y={-5} width={w} height={10} fill="#FFFFFF" stroke={stroke} strokeWidth={1.6} />
          <line x1={-w / 2} y1={-1.5} x2={w / 2} y2={-1.5} stroke="#0369A1" strokeWidth={1.2} />
          <line x1={-w / 2} y1={1.5} x2={w / 2} y2={1.5} stroke="#0369A1" strokeWidth={1.2} />
          <text x={0} y={-9} textAnchor="middle" fontSize={9} fill={stroke} fontFamily="JetBrains Mono, monospace">
            {e.label || 'F'}
          </text>
        </g>
      );
    }

    if (e.type === 'stair' && e.points.length >= 1) {
      const p = worldToScreen(e.points[0]);
      const w = (e.width || 1.2) * zoom;
      const len = 3 * zoom;
      return (
        <g key={e.id} transform={`translate(${p.x},${p.y}) rotate(${e.rotation || 0})`} onClick={selectHandler} className="cursor-pointer">
          <rect x={0} y={0} width={w} height={len} fill="#F8FAFC" stroke={stroke} strokeWidth={1.5} />
          {Array.from({ length: 10 }).map((_, i) => (
            <line key={i} x1={0} y1={(i + 1) * (len / 11)} x2={w} y2={(i + 1) * (len / 11)} stroke={stroke} strokeWidth={1} />
          ))}
          <line x1={w / 2} y1={len - 6} x2={w / 2} y2={6} stroke="#EA580C" strokeWidth={1.5} />
        </g>
      );
    }

    if (e.type === 'dimension' && e.points.length >= 2) {
      const a = worldToScreen(e.points[0]);
      const b = worldToScreen(e.points[1]);
      const len = roundNum(dist2D(e.points[0], e.points[1]), 2);
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      return (
        <g key={e.id} onClick={selectHandler} className="cursor-pointer">
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#15803D" strokeWidth={1.2} />
          <circle cx={a.x} cy={a.y} r={3} fill="#15803D" />
          <circle cx={b.x} cy={b.y} r={3} fill="#15803D" />
          <rect x={midX - 24} y={midY - 9} width={48} height={16} rx={2} fill="#FFFFFF" stroke="#15803D" strokeWidth={0.8} />
          <text x={midX} y={midY + 2} textAnchor="middle" fontSize={10} fill="#15803D" fontFamily="JetBrains Mono, monospace">
            {len} m
          </text>
        </g>
      );
    }

    if (e.type === 'text' && e.points.length >= 1) {
      const p = worldToScreen(e.points[0]);
      return (
        <text key={e.id} x={p.x} y={p.y} fontSize={12} fontWeight={600} fill={stroke} onClick={selectHandler} className="cursor-pointer">
          {e.label || 'Note'}
        </text>
      );
    }

    return null;
  };

  return (
    <div className="flex flex-col bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Top CAD Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#0F2137] text-white">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-semibold text-sm truncate">Chantier360 Plan</span>
          <span className="text-slate-400 text-xs">·</span>
          <span className="text-xs text-slate-200 truncate">{plan.name} (v{plan.version})</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={handleUndo}
            disabled={history.length === 0}
            className="p-1.5 rounded hover:bg-white/10 disabled:opacity-40 whitespace-nowrap"
            title="Annuler"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleRedo}
            disabled={future.length === 0}
            className="p-1.5 rounded hover:bg-white/10 disabled:opacity-40 whitespace-nowrap"
            title="Rétablir"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <span className="w-px h-5 bg-white/20 mx-1" />
          <input ref={fileInputRef} type="file" className="hidden" accept=".dxf,.dwg,.ifc,.pln,.png,.jpg,.jpeg,.pdf" onChange={handleImportFile} />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/20 rounded whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            Importer
          </button>
          <div className="relative group">
            <button className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white/10 hover:bg-white/20 rounded whitespace-nowrap shrink-0">
              <Download className="w-3.5 h-3.5" />
              Exporter
            </button>
            <div className="hidden group-hover:flex flex-col absolute right-0 top-full mt-1 w-44 bg-white text-slate-800 border border-slate-200 rounded-md shadow-lg z-30 py-1 text-xs">
              <button onClick={handleExportPdf} className="px-3 py-2 text-left hover:bg-slate-50">PDF architectural</button>
              <button onClick={() => handleExportImage('png')} className="px-3 py-2 text-left hover:bg-slate-50">Image PNG</button>
              <button onClick={() => handleExportImage('jpeg')} className="px-3 py-2 text-left hover:bg-slate-50">Image JPG</button>
              <button onClick={handleExportDxf} className="px-3 py-2 text-left hover:bg-slate-50">AutoCAD DXF (m)</button>
              <button onClick={handleExportIfc} className="px-3 py-2 text-left hover:bg-slate-50">BIM IFC2x3</button>
            </div>
          </div>
          {plan.underlay?.kind === 'image' && (
            <button
              onClick={handleAnalyzeUnderlayWithAi}
              disabled={aiLoading}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#1E3A5F] hover:bg-[#2C4F7C] rounded whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {aiLoading ? 'Analyse...' : 'Analyser plan IA'}
            </button>
          )}
          <button
            onClick={() => onExtractMetre(plan)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#EA580C] hover:bg-[#C2410C] text-white rounded whitespace-nowrap shrink-0"
          >
            Extraire vers Métré
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-2 text-xs flex items-center justify-between gap-3 border-b border-slate-200 ${
            notice.kind === 'warn'
              ? 'bg-amber-50 text-amber-900'
              : notice.kind === 'ok'
                ? 'bg-emerald-50 text-emerald-900'
                : 'bg-slate-50 text-slate-700'
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="text-xs font-semibold underline shrink-0">
            Fermer
          </button>
        </div>
      )}

      {/* Main 3-Column CAD Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[200px_1fr_290px] min-h-[600px]">
        {/* Left Tool Palette */}
        <div className="border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50 p-3 space-y-4 overflow-y-auto max-h-[660px]">
          {TOOL_GROUPS.map((grp) => (
            <div key={grp.label}>
              <div className="text-[11px] font-semibold text-slate-500 mb-1.5 px-1">{grp.label}</div>
              <div className="grid grid-cols-3 lg:grid-cols-2 gap-1">
                {grp.tools.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      setTool(t.id);
                      setDraftPts([]);
                    }}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded text-xs font-medium transition-colors whitespace-nowrap truncate ${
                      tool === t.id
                        ? 'bg-[#EA580C] text-white'
                        : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
                    }`}
                    title={t.name}
                  >
                    {t.icon}
                    <span className="truncate">{t.name}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}

          {/* Snapping toggles */}
          <div className="pt-2 border-t border-slate-200 space-y-2">
            <div className="text-[11px] font-semibold text-slate-500 px-1">Accrochage</div>
            <label className="flex items-center justify-between text-xs text-slate-700 px-1 cursor-pointer">
              <span>Grille ({gridStep} m)</span>
              <input type="checkbox" checked={snapGrid} onChange={(e) => setSnapGrid(e.target.checked)} className="accent-[#EA580C]" />
            </label>
            <label className="flex items-center justify-between text-xs text-slate-700 px-1 cursor-pointer">
              <span>Points / Axes</span>
              <input type="checkbox" checked={snapGeo} onChange={(e) => setSnapGeo(e.target.checked)} className="accent-[#EA580C]" />
            </label>
            <label className="flex items-center justify-between text-xs text-slate-700 px-1 cursor-pointer">
              <span>Ortho (90°)</span>
              <input type="checkbox" checked={ortho} onChange={(e) => setOrtho(e.target.checked)} className="accent-[#EA580C]" />
            </label>
          </div>
        </div>

        {/* Center Real-Coordinate Canvas */}
        <div className="relative flex flex-col bg-white overflow-hidden">
          {tool === 'polyline' && draftPts.length >= 2 && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-[#0F2137] text-white px-3 py-1.5 rounded text-xs shadow">
              <span>{draftPts.length} point(s)</span>
              <button onClick={handleFinishPolyline} className="px-2 py-0.5 bg-[#EA580C] rounded font-semibold">
                Terminer
              </button>
              <button onClick={() => setDraftPts([])} className="px-2 py-0.5 bg-white/10 rounded">
                Annuler
              </button>
            </div>
          )}

          {/* Calibration prompt */}
          {calibPts && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-white border border-slate-300 px-3 py-2 rounded shadow-lg text-xs">
              <span>Distance réelle connue (m) :</span>
              <input
                type="number"
                step="0.1"
                value={calibDistInput}
                onChange={(e) => setCalibDistInput(e.target.value)}
                className="w-20 px-2 py-1 border border-slate-300 rounded font-mono"
              />
              <button onClick={handleApplyCalibration} className="px-2.5 py-1 bg-[#EA580C] text-white rounded font-semibold">
                Valider
              </button>
              <button onClick={() => setCalibPts(null)} className="px-2 py-1 text-slate-600">
                Annuler
              </button>
            </div>
          )}

          <svg
            ref={svgRef}
            className="w-full h-[560px] lg:h-[600px] touch-none select-none"
            style={{ cursor: tool === 'pan' ? 'grab' : tool === 'select' ? 'default' : 'crosshair' }}
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerDown}
            onPointerUp={() => setIsPanning(false)}
            onWheel={(e) => {
              e.preventDefault();
              setZoom((z) => Math.max(12, Math.min(180, z * (e.deltaY > 0 ? 0.9 : 1.1))));
            }}
          >
            <defs>
              <pattern id="hatchDiag" width="8" height="8" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                <line x1="0" y1="0" x2="0" y2="8" stroke="#64748B" strokeWidth="1" />
              </pattern>
            </defs>

            {/* Underlay Plan Image */}
            {plan.underlay && plan.underlay.kind === 'image' && layerMap.get('plan_importe')?.visible !== false && (
              <image
                href={plan.underlay.dataUrl}
                x={worldToScreen({ x: plan.underlay.offsetX, y: plan.underlay.offsetY }).x}
                y={worldToScreen({ x: plan.underlay.offsetX, y: plan.underlay.offsetY }).y}
                width={plan.underlay.widthMeters * zoom}
                height={plan.underlay.heightMeters * zoom}
                opacity={plan.underlay.opacity}
              />
            )}

            {/* Metric Grid */}
            {gridLines}

            {/* Site boundary */}
            <rect
              x={worldToScreen({ x: 0, y: 0 }).x}
              y={worldToScreen({ x: 0, y: 0 }).y}
              width={plan.params.siteWidth * zoom}
              height={plan.params.siteLength * zoom}
              fill="none"
              stroke="#94A3B8"
              strokeDasharray="6 4"
              strokeWidth={1}
            />

            {/* CAD Entities */}
            {plan.entities.map(renderEntity)}

            {/* Draft Preview */}
            {draftPts.length > 0 && (
              <g>
                {(() => {
                  const a = worldToScreen(draftPts[draftPts.length - 1]);
                  const b = worldToScreen(cursor);
                  const len = roundNum(dist2D(draftPts[draftPts.length - 1], cursor), 2);
                  return (
                    <>
                      {tool === 'rect' || tool === 'room' || tool === 'hatch' ? (
                        <rect
                          x={Math.min(a.x, b.x)}
                          y={Math.min(a.y, b.y)}
                          width={Math.abs(b.x - a.x)}
                          height={Math.abs(b.y - a.y)}
                          fill="rgba(234,88,12,0.08)"
                          stroke="#EA580C"
                          strokeDasharray="4 3"
                          strokeWidth={1.5}
                        />
                      ) : tool === 'circle' ? (
                        <circle cx={a.x} cy={a.y} r={dist2D(a, b)} fill="none" stroke="#EA580C" strokeDasharray="4 3" strokeWidth={1.5} />
                      ) : (
                        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#EA580C" strokeDasharray="4 3" strokeWidth={2} />
                      )}
                      <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 8} textAnchor="middle" fontSize={11} fontWeight={600} fill="#EA580C" fontFamily="JetBrains Mono, monospace">
                        {len} m
                      </text>
                    </>
                  );
                })()}
              </g>
            )}

            {/* Live Snap Crosshair */}
            <circle cx={worldToScreen(cursor).x} cy={worldToScreen(cursor).y} r={3.5} fill="none" stroke="#EA580C" strokeWidth={1.2} />
          </svg>

          {/* PDF Underlay Notice Overlay */}
          {plan.underlay?.kind === 'pdf' && (
            <div className="p-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-700">
              <span>PDF joint : <strong>{plan.underlay.name}</strong> (non vectorisé). Exportez en DXF ou PNG pour calage au pixel près.</span>
              <button
                onClick={() => onChange({ ...plan, underlay: null })}
                className="text-red-700 font-semibold hover:underline"
              >
                Retirer
              </button>
            </div>
          )}

          {/* IFC Summary Banner */}
          {plan.ifcSummary && (
            <div className="p-3 border-t border-slate-200 bg-slate-50 text-xs text-slate-700 space-y-1">
              <div className="font-semibold text-[#0F2137]">
                Inventaire BIM IFC : {plan.ifcSummary.filename}
              </div>
              <div className="font-mono tabular-nums text-[11px]">
                Murs: {plan.ifcSummary.walls} · Portes: {plan.ifcSummary.doors} · Fenêtres: {plan.ifcSummary.windows} · Poteaux: {plan.ifcSummary.columns} · Dalles: {plan.ifcSummary.slabs} · Pièces: {plan.ifcSummary.spaces}
              </div>
              <div className="text-amber-800 text-[11px]">{plan.ifcSummary.warnings[0]}</div>
            </div>
          )}

          {/* Bottom Coordinate & Zoom Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-slate-200 bg-slate-50 text-[11px] font-mono tabular-nums text-slate-600">
            <div className="flex items-center gap-3">
              <span>X: {cursor.x.toFixed(2)} m · Y: {cursor.y.toFixed(2)} m</span>
              {snapBadge && <span className="text-[#EA580C] font-semibold">Accrochage : {snapBadge}</span>}
            </div>
            <div className="flex items-center gap-3">
              <span>Murs {stats.wallLen} m · Cloisons {stats.partLen} m · Pièces {stats.roomArea} m²</span>
              <button onClick={() => setZoom((z) => Math.max(12, z - 8))} className="p-1 hover:bg-slate-200 rounded"><ZoomOut className="w-3.5 h-3.5" /></button>
              <span>{Math.round(zoom)} px/m</span>
              <button onClick={() => setZoom((z) => Math.min(180, z + 8))} className="p-1 hover:bg-slate-200 rounded"><ZoomIn className="w-3.5 h-3.5" /></button>
              <button onClick={fitView} className="p-1 hover:bg-slate-200 rounded" title="Ajuster la vue"><Maximize2 className="w-3.5 h-3.5" /></button>
            </div>
          </div>
        </div>

        {/* Right Inspector Panel */}
        <div className="border-t lg:border-t-0 lg:border-l border-slate-200 bg-slate-50 flex flex-col max-h-[660px]">
          <div className="grid grid-cols-3 border-b border-slate-200 bg-white text-xs font-medium">
            <button
              onClick={() => setRightTab('params')}
              className={`py-2.5 flex items-center justify-center gap-1 border-b-2 ${rightTab === 'params' ? 'border-[#EA580C] text-[#0F2137]' : 'border-transparent text-slate-500'}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" /> Param.
            </button>
            <button
              onClick={() => setRightTab('props')}
              className={`py-2.5 flex items-center justify-center gap-1 border-b-2 ${rightTab === 'props' ? 'border-[#EA580C] text-[#0F2137]' : 'border-transparent text-slate-500'}`}
            >
              Objet
            </button>
            <button
              onClick={() => setRightTab('layers')}
              className={`py-2.5 flex items-center justify-center gap-1 border-b-2 ${rightTab === 'layers' ? 'border-[#EA580C] text-[#0F2137]' : 'border-transparent text-slate-500'}`}
            >
              <Layers className="w-3.5 h-3.5" /> Calques
            </button>
          </div>

          <div className="p-3 overflow-y-auto flex-1 space-y-3 text-xs">
            {rightTab === 'params' && (
              <>
                <div>
                  <label className="block text-slate-600 mb-1">Nom du plan</label>
                  <input
                    value={plan.name}
                    onChange={(e) => onChange({ ...plan, name: e.target.value })}
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-600 mb-1">Échelle</label>
                    <select
                      value={plan.params.scaleLabel}
                      onChange={(e) => onChange({ ...plan, params: { ...plan.params, scaleLabel: e.target.value } })}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded"
                    >
                      <option>1:50</option>
                      <option>1:100</option>
                      <option>1:200</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Pas grille (m)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={gridStep}
                      onChange={(e) => setGridStep(Math.max(0.1, Number(e.target.value) || 0.5))}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-600 mb-1">Terrain L (m)</label>
                    <input
                      type="number"
                      value={plan.params.siteWidth}
                      onChange={(e) => onChange({ ...plan, params: { ...plan.params, siteWidth: Math.max(5, Number(e.target.value) || 20) } })}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Terrain P (m)</label>
                    <input
                      type="number"
                      value={plan.params.siteLength}
                      onChange={(e) => onChange({ ...plan, params: { ...plan.params, siteLength: Math.max(5, Number(e.target.value) || 25) } })}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Ép. murs (m)</label>
                    <input
                      type="number"
                      step="0.05"
                      value={plan.params.wallThickness}
                      onChange={(e) => onChange({ ...plan, params: { ...plan.params, wallThickness: Math.max(0.05, Number(e.target.value) || 0.2) } })}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Hauteur mur (m)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={plan.params.wallHeight}
                      onChange={(e) => onChange({ ...plan, params: { ...plan.params, wallHeight: Math.max(1, Number(e.target.value) || 3) } })}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Hauteur plaf. (m)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={plan.params.ceilingHeight}
                      onChange={(e) => onChange({ ...plan, params: { ...plan.params, ceilingHeight: Math.max(1, Number(e.target.value) || 3) } })}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Ép. dalle (m)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={plan.params.slabThickness}
                      onChange={(e) => onChange({ ...plan, params: { ...plan.params, slabThickness: Math.max(0.05, Number(e.target.value) || 0.15) } })}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Poteau (m)</label>
                    <input
                      type="number"
                      step="0.05"
                      value={plan.params.columnWidth}
                      onChange={(e) => {
                        const v = Math.max(0.1, Number(e.target.value) || 0.2);
                        onChange({ ...plan, params: { ...plan.params, columnWidth: v, columnDepth: v } });
                      }}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Niveaux</label>
                    <input
                      type="number"
                      min="1"
                      max="10"
                      value={plan.params.floors}
                      onChange={(e) => onChange({ ...plan, params: { ...plan.params, floors: Math.max(1, Number(e.target.value) || 1) } })}
                      className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                    />
                  </div>
                </div>
                {plan.underlay && (
                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <div className="font-semibold text-slate-700">Fond importé</div>
                    <label className="block text-slate-600">
                      Opacité ({Math.round(plan.underlay.opacity * 100)}%)
                      <input
                        type="range"
                        min="0.1"
                        max="1"
                        step="0.05"
                        value={plan.underlay.opacity}
                        onChange={(e) =>
                          onChange({ ...plan, underlay: { ...plan.underlay!, opacity: Number(e.target.value) } })
                        }
                        className="w-full accent-[#EA580C]"
                      />
                    </label>
                    <button
                      onClick={() => onChange({ ...plan, underlay: null })}
                      className="text-red-700 font-medium hover:underline"
                    >
                      Supprimer le fond importé
                    </button>
                  </div>
                )}
              </>
            )}

            {rightTab === 'props' && (
              <>
                {!selectedEntity ? (
                  <div className="text-slate-500 py-6 text-center">
                    Sélectionnez un élément sur le plan pour modifier ses dimensions et propriétés.
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="font-semibold text-[#0F2137] capitalize">
                      {selectedEntity.type} · <span className="font-mono text-[11px]">{selectedEntity.id}</span>
                    </div>
                    <div>
                      <label className="block text-slate-600 mb-1">Étiquette / Nom</label>
                      <input
                        value={selectedEntity.label || ''}
                        onChange={(e) => updateSelected({ label: e.target.value })}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {(selectedEntity.type === 'wall' || selectedEntity.type === 'partition' || selectedEntity.type === 'column') && (
                        <>
                          <div>
                            <label className="block text-slate-600 mb-1">Épaisseur (m)</label>
                            <input
                              type="number"
                              step="0.05"
                              value={selectedEntity.thickness ?? 0.2}
                              onChange={(e) => updateSelected({ thickness: Number(e.target.value) })}
                              className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-600 mb-1">Hauteur (m)</label>
                            <input
                              type="number"
                              step="0.1"
                              value={selectedEntity.height ?? 3}
                              onChange={(e) => updateSelected({ height: Number(e.target.value) })}
                              className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                            />
                          </div>
                        </>
                      )}
                      {(selectedEntity.type === 'door' || selectedEntity.type === 'window') && (
                        <>
                          <div>
                            <label className="block text-slate-600 mb-1">Largeur (m)</label>
                            <input
                              type="number"
                              step="0.05"
                              value={selectedEntity.width ?? 0.9}
                              onChange={(e) => updateSelected({ width: Number(e.target.value) })}
                              className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-600 mb-1">Hauteur (m)</label>
                            <input
                              type="number"
                              step="0.05"
                              value={selectedEntity.height ?? 2.1}
                              onChange={(e) => updateSelected({ height: Number(e.target.value) })}
                              className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded font-mono"
                            />
                          </div>
                        </>
                      )}
                    </div>
                    {selectedEntity.type === 'door' && (
                      <button
                        onClick={() => updateSelected({ swingDirection: selectedEntity.swingDirection === 'left' ? 'right' : 'left' })}
                        className="w-full py-1.5 border border-slate-300 bg-white rounded hover:bg-slate-100"
                      >
                        Inverser sens d’ouverture ({selectedEntity.swingDirection === 'left' ? 'Gauche' : 'Droite'})
                      </button>
                    )}
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
                      <button onClick={handleRotateSelected} className="flex-1 py-1.5 bg-white border border-slate-300 rounded hover:bg-slate-100 flex items-center justify-center gap-1">
                        <RotateCw className="w-3.5 h-3.5" /> Pivoter
                      </button>
                      <button onClick={handleOffsetSelected} className="flex-1 py-1.5 bg-white border border-slate-300 rounded hover:bg-slate-100 flex items-center justify-center gap-1">
                        <CornerUpRight className="w-3.5 h-3.5" /> Décaler
                      </button>
                    </div>
                    <button
                      onClick={handleDeleteSelected}
                      className="w-full py-1.5 bg-red-50 text-red-700 border border-red-200 rounded hover:bg-red-100 flex items-center justify-center gap-1 font-medium"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Supprimer l’objet
                    </button>
                  </div>
                )}
              </>
            )}

            {rightTab === 'layers' && (
              <div className="space-y-1.5">
                {plan.layers.map((layer) => (
                  <div
                    key={layer.id}
                    onClick={() => setActiveLayerId(layer.id)}
                    className={`flex items-center justify-between gap-2 p-2 rounded border cursor-pointer ${
                      activeLayerId === layer.id ? 'bg-white border-[#EA580C]' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: layer.color }} />
                      <span className="truncate font-medium text-slate-800">{layer.name}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="checkbox"
                        checked={layer.visible}
                        onClick={(ev) => ev.stopPropagation()}
                        onChange={(ev) =>
                          onChange({
                            ...plan,
                            layers: plan.layers.map((l) => (l.id === layer.id ? { ...l, visible: ev.target.checked } : l)),
                          })
                        }
                        title="Visibilité"
                        className="accent-[#0F2137]"
                      />
                      <button
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onChange({
                            ...plan,
                            layers: plan.layers.map((l) => (l.id === layer.id ? { ...l, locked: !l.locked } : l)),
                          });
                        }}
                        className={`text-[10px] px-1.5 py-0.5 rounded border ${layer.locked ? 'bg-amber-100 border-amber-300 text-amber-900' : 'border-slate-200 text-slate-500'}`}
                      >
                        {layer.locked ? 'Verr.' : 'Libre'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* AI Plan Analysis Result */}
      {aiAnalysis && (
        <div className="p-4 border-t border-slate-200 bg-slate-50">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[#0F2137]">Analyse assistée par IA (à vérifier avant métré)</span>
            <button onClick={() => setAiAnalysis(null)} className="text-xs text-slate-500 hover:underline">Fermer</button>
          </div>
          <div className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">{aiAnalysis}</div>
        </div>
      )}
    </div>
  );
};
