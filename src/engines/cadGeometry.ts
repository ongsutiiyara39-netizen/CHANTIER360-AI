import DxfParser from 'dxf-parser';
import type { CadEntity, CadPlan, MetreLine, Point2D } from '../types/domain';

export function dist2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function roundNum(val: number, decimals = 2): number {
  const f = Math.pow(10, decimals);
  return Math.round(val * f) / f;
}

export function polylineLength(points: Point2D[], closed = false): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += dist2D(points[i - 1], points[i]);
  }
  if (closed && points.length > 2) {
    total += dist2D(points[points.length - 1], points[0]);
  }
  return total;
}

export function rectDimensions(p1: Point2D, p2: Point2D): { width: number; height: number; area: number; perimeter: number } {
  const width = Math.abs(p2.x - p1.x);
  const height = Math.abs(p2.y - p1.y);
  return {
    width,
    height,
    area: width * height,
    perimeter: 2 * (width + height),
  };
}

export function snapPoint(
  raw: Point2D,
  entities: CadEntity[],
  options: { grid: boolean; gridStep: number; endpoint: boolean; midpoint: boolean; intersection: boolean; ortho: boolean; anchor?: Point2D | null }
): { point: Point2D; snapType: string | null } {
  let target = { ...raw };
  let snapType: string | null = null;
  const tol = 0.35; // meters

  // Endpoint & midpoint snapping
  if (options.endpoint || options.midpoint) {
    let bestDist = tol;
    for (const ent of entities) {
      if (options.endpoint) {
        for (const pt of ent.points) {
          const d = dist2D(raw, pt);
          if (d < bestDist) {
            bestDist = d;
            target = { x: pt.x, y: pt.y };
            snapType = 'Extrémité';
          }
        }
      }
      if (options.midpoint && ent.points.length >= 2) {
        for (let i = 1; i < ent.points.length; i++) {
          const mid = {
            x: (ent.points[i - 1].x + ent.points[i].x) / 2,
            y: (ent.points[i - 1].y + ent.points[i].y) / 2,
          };
          const d = dist2D(raw, mid);
          if (d < bestDist) {
            bestDist = d;
            target = mid;
            snapType = 'Milieu';
          }
        }
      }
    }
  }

  // Segment intersection snapping
  if (!snapType && options.intersection) {
    const segs: Array<[Point2D, Point2D]> = [];
    for (const ent of entities) {
      if (ent.type === 'wall' || ent.type === 'partition' || ent.type === 'line') {
        if (ent.points.length >= 2) segs.push([ent.points[0], ent.points[1]]);
      }
    }
    let bestDist = tol;
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        const hit = segmentIntersection(segs[i][0], segs[i][1], segs[j][0], segs[j][1]);
        if (hit) {
          const d = dist2D(raw, hit);
          if (d < bestDist) {
            bestDist = d;
            target = hit;
            snapType = 'Intersection';
          }
        }
      }
    }
  }

  // Grid snap if no geometric snap hit
  if (!snapType && options.grid && options.gridStep > 0) {
    target = {
      x: Math.round(raw.x / options.gridStep) * options.gridStep,
      y: Math.round(raw.y / options.gridStep) * options.gridStep,
    };
    snapType = 'Grille';
  }

  // Ortho lock relative to anchor
  if (options.ortho && options.anchor) {
    const dx = Math.abs(target.x - options.anchor.x);
    const dy = Math.abs(target.y - options.anchor.y);
    if (dx >= dy) {
      target.y = options.anchor.y;
    } else {
      target.x = options.anchor.x;
    }
    snapType = snapType ? `${snapType} · Axe` : 'Axe';
  }

  return { point: { x: roundNum(target.x, 3), y: roundNum(target.y, 3) }, snapType };
}

function segmentIntersection(a: Point2D, b: Point2D, c: Point2D, d: Point2D): Point2D | null {
  const denom = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x);
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((a.x - c.x) * (c.y - d.y) - (a.y - c.y) * (c.x - d.x)) / denom;
  const u = -((a.x - b.x) * (a.y - c.y) - (a.y - b.y) * (a.x - c.x)) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
  }
  return null;
}

/**
 * Moteur déterministe d'extraction du métré à partir de la géométrie réelle du plan.
 * N'invente aucune dimension absente.
 */
export function extractMetreFromPlan(plan: CadPlan): MetreLine[] {
  const { params, entities } = plan;
  const floors = Math.max(1, params.floors || 1);
  const lines: MetreLine[] = [];

  // Murs porteurs
  const walls = entities.filter((e) => e.type === 'wall' && e.points.length >= 2);
  const partitions = entities.filter((e) => e.type === 'partition' && e.points.length >= 2);
  const doors = entities.filter((e) => e.type === 'door');
  const windows = entities.filter((e) => e.type === 'window');
  const columns = entities.filter((e) => e.type === 'column');
  const rooms = entities.filter((e) => e.type === 'room' && e.points.length >= 2);
  const stairs = entities.filter((e) => e.type === 'stair');

  let doorAreaTotal = 0;
  let doorCount = 0;
  doors.forEach((d) => {
    const w = d.width ?? params.doorWidth;
    const h = d.height ?? params.doorHeight;
    doorAreaTotal += w * h;
    doorCount += 1;
  });

  let windowAreaTotal = 0;
  let windowCount = 0;
  windows.forEach((w) => {
    const width = w.width ?? params.windowWidth;
    const height = w.height ?? params.windowHeight;
    windowAreaTotal += width * height;
    windowCount += 1;
  });

  if (walls.length > 0) {
    const totalLen = walls.reduce((s, w) => s + polylineLength(w.points), 0);
    const h = walls[0].height ?? params.wallHeight;
    const grossArea = totalLen * h * floors;
    // Deduct windows + exterior doors from gross exterior walls; keep explicit deduction visible
    const deduction = roundNum((windowAreaTotal + Math.min(doorAreaTotal, totalLen * h * 0.25)) * floors, 2);
    const netArea = Math.max(0, roundNum(grossArea - deduction, 2));
    lines.push({
      id: 'auto-murs',
      workItemCode: 'OUV-001',
      lot: '04. Maçonnerie & Cloisons',
      designation: 'Maçonnerie en agglos creux de 20 cm (murs porteurs)',
      location: `${walls.length} segments × ${floors} niveau(x)`,
      unit: 'm2',
      length: roundNum(totalLen, 2),
      height: roundNum(h, 2),
      thickness: roundNum(params.wallThickness, 2),
      count: floors,
      deductionArea: deduction,
      coefficient: 1,
      computedQty: roundNum(grossArea, 2),
      netQty: netArea,
      formula: `${roundNum(totalLen, 2)} m × ${roundNum(h, 2)} m × ${floors} niv. − ${deduction} m² (ouvertures)`,
      mode: 'automatique',
      status: 'a_verifier',
      sourceNote: 'Extrait de la géométrie du plan (calque Murs porteurs)',
    });
  }

  if (partitions.length > 0) {
    const totalLen = partitions.reduce((s, p) => s + polylineLength(p.points), 0);
    const h = partitions[0].height ?? params.ceilingHeight;
    const grossArea = totalLen * h * floors;
    lines.push({
      id: 'auto-cloisons',
      workItemCode: 'OUV-002',
      lot: '04. Maçonnerie & Cloisons',
      designation: 'Cloisons intérieures en agglos creux de 15 cm',
      location: `${partitions.length} segments × ${floors} niveau(x)`,
      unit: 'm2',
      length: roundNum(totalLen, 2),
      height: roundNum(h, 2),
      thickness: roundNum(params.partitionThickness, 2),
      count: floors,
      deductionArea: 0,
      coefficient: 1,
      computedQty: roundNum(grossArea, 2),
      netQty: roundNum(grossArea, 2),
      formula: `${roundNum(totalLen, 2)} m × ${roundNum(h, 2)} m × ${floors} niv.`,
      mode: 'automatique',
      status: 'a_verifier',
      sourceNote: 'Extrait de la géométrie du plan (calque Cloisons)',
    });
  }

  if (columns.length > 0) {
    const cw = params.columnWidth;
    const cd = params.columnDepth;
    const ch = params.wallHeight;
    const vol = columns.length * cw * cd * ch * floors;
    lines.push({
      id: 'auto-poteaux',
      workItemCode: 'OUV-003',
      lot: '03. Gros œuvre & Béton armé',
      designation: 'Béton armé pour poteaux dosé à 350 kg/m³',
      location: `${columns.length} poteaux (${cw}×${cd} m)`,
      unit: 'm3',
      length: cw,
      width: cd,
      height: ch,
      count: columns.length * floors,
      coefficient: 1,
      computedQty: roundNum(vol, 3),
      netQty: roundNum(vol, 3),
      formula: `${columns.length * floors} × ${cw} × ${cd} × ${ch} m`,
      mode: 'automatique',
      status: 'a_verifier',
      sourceNote: 'Extrait de la géométrie du plan (calque Structure)',
    });
  }

  if (rooms.length > 0) {
    const totalRoomArea = rooms.reduce((s, r) => s + rectDimensions(r.points[0], r.points[1]).area, 0);
    const slabVol = totalRoomArea * params.slabThickness * floors;
    lines.push({
      id: 'auto-dalle',
      workItemCode: 'OUV-004',
      lot: '03. Gros œuvre & Béton armé',
      designation: 'Dalle / dallage en béton dosé à 300 kg/m³',
      location: `${rooms.length} pièce(s) · ép. ${params.slabThickness} m`,
      unit: 'm3',
      length: roundNum(totalRoomArea, 2),
      thickness: params.slabThickness,
      count: floors,
      coefficient: 1,
      computedQty: roundNum(slabVol, 2),
      netQty: roundNum(slabVol, 2),
      formula: `${roundNum(totalRoomArea, 2)} m² × ${params.slabThickness} m × ${floors} niv.`,
      mode: 'automatique',
      status: 'a_verifier',
      sourceNote: 'Calculé depuis les surfaces de pièces dessinées',
    });

    lines.push({
      id: 'auto-carrelage',
      workItemCode: 'OUV-005',
      lot: '06. Enduits & Revêtements',
      designation: 'Revêtement de sol en carrelage grès cérame 45×45',
      location: `${rooms.length} pièce(s)`,
      unit: 'm2',
      length: roundNum(totalRoomArea, 2),
      count: floors,
      coefficient: 1,
      computedQty: roundNum(totalRoomArea * floors, 2),
      netQty: roundNum(totalRoomArea * floors, 2),
      formula: `${roundNum(totalRoomArea, 2)} m² × ${floors} niv.`,
      mode: 'automatique',
      status: 'a_verifier',
      sourceNote: 'Surfaces nettes des pièces dessinées',
    });
  }

  if (doorCount > 0) {
    lines.push({
      id: 'auto-portes',
      workItemCode: 'OUV-006',
      lot: '07. Menuiseries',
      designation: 'Fourniture et pose porte bois isoplane complète',
      location: `Ouverture totale : ${roundNum(doorAreaTotal * floors, 2)} m²`,
      unit: 'u',
      count: doorCount * floors,
      coefficient: 1,
      computedQty: doorCount * floors,
      netQty: doorCount * floors,
      formula: `${doorCount} porte(s) × ${floors} niv.`,
      mode: 'automatique',
      status: 'a_verifier',
      sourceNote: 'Comptage automatique des symboles porte',
    });
  }

  if (windowCount > 0) {
    lines.push({
      id: 'auto-fenetres',
      workItemCode: 'OUV-007',
      lot: '07. Menuiseries',
      designation: 'Fourniture et pose fenêtre aluminium coulissante vitrée',
      location: `Ouverture totale : ${roundNum(windowAreaTotal * floors, 2)} m²`,
      unit: 'u',
      count: windowCount * floors,
      coefficient: 1,
      computedQty: windowCount * floors,
      netQty: windowCount * floors,
      formula: `${windowCount} fenêtre(s) × ${floors} niv.`,
      mode: 'automatique',
      status: 'a_verifier',
      sourceNote: 'Comptage automatique des symboles fenêtre',
    });
  }

  if (walls.length > 0 || partitions.length > 0) {
    const wallArea = walls.reduce((s, w) => s + polylineLength(w.points) * (w.height ?? params.wallHeight), 0);
    const partArea = partitions.reduce((s, p) => s + polylineLength(p.points) * (p.height ?? params.ceilingHeight), 0);
    const paintArea = Math.max(0, (wallArea * 2 + partArea * 2 - (doorAreaTotal + windowAreaTotal) * 2) * floors);
    lines.push({
      id: 'auto-peinture',
      workItemCode: 'OUV-008',
      lot: '10. Peinture & Finitions',
      designation: 'Peinture acrylique 2 couches sur murs intérieurs/extérieurs',
      location: '2 faces murs & cloisons (déduction ouvertures)',
      unit: 'm2',
      length: roundNum(paintArea, 2),
      count: 1,
      coefficient: 1,
      computedQty: roundNum(paintArea, 2),
      netQty: roundNum(paintArea, 2),
      formula: `2 × (${roundNum(wallArea, 2)} + ${roundNum(partArea, 2)} − ouvertures) × ${floors}`,
      mode: 'automatique',
      status: 'estime',
      sourceNote: 'Estimation géométrique 2 faces à confirmer selon finition souhaitée',
    });
  }

  if (stairs.length > 0) {
    const vol = stairs.length * 1.4 * floors;
    lines.push({
      id: 'auto-escalier',
      workItemCode: 'OUV-003',
      lot: '03. Gros œuvre & Béton armé',
      designation: 'Escalier béton armé (volume indicatif)',
      location: `${stairs.length} volée(s)`,
      unit: 'm3',
      count: stairs.length * floors,
      coefficient: 1,
      computedQty: roundNum(vol, 2),
      netQty: roundNum(vol, 2),
      formula: `${stairs.length} × 1,40 m³ (estimation forfaitaire — à vérifier sur coupe)`,
      mode: 'semi_automatique',
      status: 'estime',
      sourceNote: 'Estimation à vérifier sur plan de coupe / ferraillage',
    });
  }

  return lines;
}

/**
 * Parse real ASCII DXF files into CHANTIER360 CadEntity[]
 */
export function parseDxfFile(text: string): { entities: CadEntity[]; warnings: string[]; unitHint: string } {
  const warnings: string[] = [];
  const parser = new DxfParser();
  const parsed = parser.parseSync(text);
  if (!parsed || !parsed.entities) {
    return { entities: [], warnings: ['Aucune entité lisible détectée dans le fichier DXF.'], unitHint: 'inconnue' };
  }

  const headerUnit = parsed.header?.$INSUNITS as number | undefined;
  let scale = 1;
  let unitHint = 'mètres (supposé)';
  if (headerUnit === 4) {
    scale = 0.001;
    unitHint = 'millimètres (convertis en mètres)';
  } else if (headerUnit === 5) {
    scale = 0.01;
    unitHint = 'centimètres (convertis en mètres)';
  } else if (headerUnit === 6) {
    scale = 1;
    unitHint = 'mètres';
  } else {
    warnings.push("Unité DXF non déclarée ($INSUNITS absent). Vérifiez l'échelle après import.");
  }

  const out: CadEntity[] = [];
  let minX = Infinity;
  let minY = Infinity;

  const rawEntities = parsed.entities.slice(0, 600);
  if (parsed.entities.length > 600) {
    warnings.push(`Fichier volumineux : les 600 premières entités sur ${parsed.entities.length} ont été importées.`);
  }

  for (let i = 0; i < rawEntities.length; i++) {
    const e = rawEntities[i] as unknown as Record<string, unknown>;
    const type = String(e.type || '');
    if (type === 'LINE' && Array.isArray(e.vertices) && e.vertices.length >= 2) {
      const v0 = e.vertices[0] as { x: number; y: number };
      const v1 = e.vertices[1] as { x: number; y: number };
      const p0 = { x: v0.x * scale, y: -v0.y * scale };
      const p1 = { x: v1.x * scale, y: -v1.y * scale };
      minX = Math.min(minX, p0.x, p1.x);
      minY = Math.min(minY, p0.y, p1.y);
      out.push({ id: `dxf-${i}`, type: 'line', layerId: 'plan_importe', points: [p0, p1], source: 'import_dxf' });
    } else if ((type === 'LWPOLYLINE' || type === 'POLYLINE') && Array.isArray(e.vertices) && e.vertices.length >= 2) {
      const pts = (e.vertices as Array<{ x: number; y: number }>).map((v) => ({
        x: v.x * scale,
        y: -v.y * scale,
      }));
      pts.forEach((p) => {
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
      });
      out.push({ id: `dxf-${i}`, type: 'polyline', layerId: 'plan_importe', points: pts, source: 'import_dxf' });
    } else if (type === 'CIRCLE' && e.center && typeof e.radius === 'number') {
      const c = e.center as { x: number; y: number };
      const pt = { x: c.x * scale, y: -c.y * scale };
      minX = Math.min(minX, pt.x);
      minY = Math.min(minY, pt.y);
      out.push({
        id: `dxf-${i}`,
        type: 'circle',
        layerId: 'plan_importe',
        points: [pt],
        radius: Math.max(0.05, e.radius * scale),
        source: 'import_dxf',
      });
    } else if ((type === 'TEXT' || type === 'MTEXT') && (e.startPoint || e.position)) {
      const pos = (e.startPoint || e.position) as { x: number; y: number };
      const pt = { x: pos.x * scale, y: -pos.y * scale };
      minX = Math.min(minX, pt.x);
      minY = Math.min(minY, pt.y);
      out.push({
        id: `dxf-${i}`,
        type: 'text',
        layerId: 'annotations',
        points: [pt],
        label: String(e.text || '').slice(0, 80),
        source: 'import_dxf',
      });
    }
  }

  // Normalize origin near (2, 2)
  if (isFinite(minX) && isFinite(minY)) {
    const shiftX = 2 - minX;
    const shiftY = 2 - minY;
    for (const ent of out) {
      ent.points = ent.points.map((p) => ({
        x: roundNum(p.x + shiftX, 3),
        y: roundNum(p.y + shiftY, 3),
      }));
    }
  }

  if (out.length === 0) {
    warnings.push('Aucune géométrie 2D LINE/POLYLINE/CIRCLE/TEXT compatible détectée.');
  }

  return { entities: out, warnings, unitHint };
}

/**
 * Lightweight IFC STEP entity inspector (reads real counts without faking full 3D BIM mesh conversion)
 */
export function parseIfcSummary(filename: string, text: string) {
  const count = (token: string) => {
    const rx = new RegExp(`=\\s*${token}\\s*\\(`, 'gi');
    return (text.match(rx) || []).length;
  };
  const walls = count('IFCWALL') + count('IFCWALLSTANDARDCASE');
  const doors = count('IFCDOOR');
  const windows = count('IFCWINDOW');
  const columns = count('IFCCOLUMN');
  const slabs = count('IFCSLAB');
  const spaces = count('IFCSPACE');
  const storeys = count('IFCBUILDINGSTOREY');
  const warnings = [
    'Lecture structurelle STEP/IFC effectuée (inventaire des classes BIM). La géométrie 3D complète IFC nécessite un convertisseur BIM externe ou un export DXF 2D depuis Archicad/Revit pour le tracé exact.',
  ];
  if (walls + doors + windows + columns + slabs === 0) {
    warnings.push('Aucun élément constructif IFC standard détecté dans ce fichier.');
  }
  return { filename, walls, doors, windows, columns, slabs, spaces, storeys, warnings };
}

/**
 * Export real AutoCAD R12 ASCII DXF file preserving meters & layers
 */
export function exportPlanToDxf(plan: CadPlan): string {
  const lines: string[] = [
    '0', 'SECTION',
    '2', 'HEADER',
    '9', '$INSUNITS', '70', '6', // Meters
    '0', 'ENDSEC',
    '0', 'SECTION',
    '2', 'ENTITIES',
  ];

  const layerName = (id: string) => (plan.layers.find((l) => l.id === id)?.name || id).replace(/[^a-zA-Z0-9_]/g, '_');

  for (const e of plan.entities) {
    const ln = layerName(e.layerId);
    if ((e.type === 'line' || e.type === 'wall' || e.type === 'partition' || e.type === 'dimension') && e.points.length >= 2) {
      lines.push(
        '0', 'LINE',
        '8', ln,
        '10', String(roundNum(e.points[0].x, 3)),
        '20', String(roundNum(-e.points[0].y, 3)),
        '30', '0',
        '11', String(roundNum(e.points[1].x, 3)),
        '21', String(roundNum(-e.points[1].y, 3)),
        '31', '0'
      );
    } else if (e.type === 'rect' || e.type === 'room' || e.type === 'hatch') {
      if (e.points.length >= 2) {
        const x1 = e.points[0].x;
        const y1 = -e.points[0].y;
        const x2 = e.points[1].x;
        const y2 = -e.points[1].y;
        const corners = [
          [x1, y1, x2, y1],
          [x2, y1, x2, y2],
          [x2, y2, x1, y2],
          [x1, y2, x1, y1],
        ];
        for (const [ax, ay, bx, by] of corners) {
          lines.push('0', 'LINE', '8', ln, '10', String(roundNum(ax, 3)), '20', String(roundNum(ay, 3)), '11', String(roundNum(bx, 3)), '21', String(roundNum(by, 3)));
        }
        if (e.label) {
          lines.push('0', 'TEXT', '8', ln, '10', String(roundNum((x1 + x2) / 2, 3)), '20', String(roundNum((y1 + y2) / 2, 3)), '40', '0.35', '1', e.label);
        }
      }
    } else if (e.type === 'polyline' && e.points.length >= 2) {
      for (let i = 1; i < e.points.length; i++) {
        lines.push(
          '0', 'LINE', '8', ln,
          '10', String(roundNum(e.points[i - 1].x, 3)), '20', String(roundNum(-e.points[i - 1].y, 3)),
          '11', String(roundNum(e.points[i].x, 3)), '21', String(roundNum(-e.points[i].y, 3))
        );
      }
    } else if (e.type === 'circle' && e.points.length >= 1) {
      lines.push(
        '0', 'CIRCLE', '8', ln,
        '10', String(roundNum(e.points[0].x, 3)), '20', String(roundNum(-e.points[0].y, 3)),
        '40', String(roundNum(e.radius ?? 0.5, 3))
      );
    } else if (e.type === 'text' && e.points.length >= 1 && e.label) {
      lines.push(
        '0', 'TEXT', '8', ln,
        '10', String(roundNum(e.points[0].x, 3)), '20', String(roundNum(-e.points[0].y, 3)),
        '40', '0.35', '1', e.label
      );
    }
  }

  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\n');
}

/**
 * Export clean IFC2x3 STEP interchange skeleton for BIM tools (Archicad, Revit, FreeCAD)
 */
export function exportPlanToIfc(plan: CadPlan): string {
  const isoDate = new Date().toISOString().slice(0, 19);
  const rows: string[] = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('CHANTIER360 AI BIM Exchange'),'2;1');`,
    `FILE_NAME('${plan.name.replace(/'/g, '')}.ifc','${isoDate}',('CHANTIER360 AI'),(''),'','','');`,
    `FILE_SCHEMA(('IFC2X3'));`,
    'ENDSEC;',
    'DATA;',
    `#1=IFCPROJECT('C360-PROJ',#2,'${plan.name.replace(/'/g, '')}',$,$,$,$,$,#3);`,
    `#2=IFCOWNERHISTORY($,$,$,.ADDED.,$,$,$,0);`,
    `#3=IFCUNITASSIGNMENT((#4));`,
    `#4=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);`,
    `#5=IFCBUILDINGSTOREY('C360-LVL-0',#2,'RDC',$,$,$,$,$,.ELEMENT.,0.);`,
  ];
  let idx = 10;
  for (const e of plan.entities) {
    if (e.type === 'wall' || e.type === 'partition') {
      const len = roundNum(polylineLength(e.points), 3);
      rows.push(`#${idx}=IFCWALLSTANDARDCASE('${e.id}',#2,'Mur ${e.type} L=${len}m',$,$,$,$,$);`);
      idx++;
    } else if (e.type === 'door') {
      rows.push(`#${idx}=IFCDOOR('${e.id}',#2,'${e.label || 'Porte'}',$,$,$,$,$,${e.height ?? plan.params.doorHeight},${e.width ?? plan.params.doorWidth});`);
      idx++;
    } else if (e.type === 'window') {
      rows.push(`#${idx}=IFCWINDOW('${e.id}',#2,'${e.label || 'Fenetre'}',$,$,$,$,$,${e.height ?? plan.params.windowHeight},${e.width ?? plan.params.windowWidth});`);
      idx++;
    } else if (e.type === 'column') {
      rows.push(`#${idx}=IFCCOLUMN('${e.id}',#2,'Poteau',$,$,$,$,$);`);
      idx++;
    } else if (e.type === 'room') {
      const dims = e.points.length >= 2 ? rectDimensions(e.points[0], e.points[1]) : { area: 0 };
      rows.push(`#${idx}=IFCSPACE('${e.id}',#2,'${e.label || 'Piece'} ${roundNum(dims.area, 2)}m2',$,$,$,$,$,$,.INTERNAL.,$);`);
      idx++;
    }
  }
  rows.push('ENDSEC;', 'END-ISO-10303-21;');
  return rows.join('\n');
}
