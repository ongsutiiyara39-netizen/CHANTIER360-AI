export type UserRole = 'dg' | 'chef_chantier';

export type ProjectStatus = 'en_attente' | 'en_cours' | 'en_retard' | 'termine' | 'archive';

export type RecordKind =
  | 'work_item'
  | 'material'
  | 'composition'
  | 'metre'
  | 'employee'
  | 'equipment'
  | 'supplier'
  | 'subcontractor'
  | 'client'
  | 'plan'
  | 'purchase_order'
  | 'purchase_request'
  | 'delivery'
  | 'stock_movement'
  | 'expense'
  | 'revenue'
  | 'cash_entry'
  | 'timesheet'
  | 'daily_log'
  | 'situation'
  | 'task'
  | 'report'
  | 'incident'
  | 'inspection'
  | 'document'
  | 'message'
  | 'notification'
  | 'ai_conversation'
  | 'audit_log';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  companyId: string;
  inviteId?: string;
  assignedProjectIds: string[];
  phone?: string;
}

export interface Company {
  id: string;
  ownerId: string;
  name: string;
  rccm?: string;
  ifu?: string;
  country: string;
  currency: string;
  defaultTvaRate: number;
  defaultRetentionRate: number;
  address?: string;
  phone?: string;
  email?: string;
}

export interface Invite {
  id: string;
  companyId: string;
  email: string;
  displayName?: string;
  role: 'chef_chantier';
  assignedProjectIds: string[];
  status: 'pending' | 'accepted' | 'revoked';
}

export interface Project {
  id: string;
  companyId: string;
  code: string;
  name: string;
  contractRef?: string;
  clientId?: string;
  location?: string;
  workType?: string;
  description?: string;
  contractAmount: number;
  initialBudget: number;
  startDate?: string;
  endDate?: string;
  status: ProjectStatus;
  assignedChefId?: string;
  assignedChefEmail?: string;
  isDemo?: boolean;
  createdBy?: string;
}

export interface BusinessRecord<T = Record<string, unknown>> {
  id: string;
  companyId: string;
  projectId: string;
  kind: RecordKind;
  code: string;
  status: string;
  isDemo?: boolean;
  payload: T;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// === CAD / Plan 2D Types ===
export type CadTool =
  | 'select'
  | 'pan'
  | 'line'
  | 'polyline'
  | 'rect'
  | 'circle'
  | 'arc'
  | 'wall'
  | 'partition'
  | 'door'
  | 'window'
  | 'column'
  | 'stair'
  | 'room'
  | 'dimension'
  | 'text'
  | 'hatch'
  | 'calibrate'
  | 'offset'
  | 'move'
  | 'rotate'
  | 'copy';

export type CadEntityType =
  | 'line'
  | 'polyline'
  | 'rect'
  | 'circle'
  | 'arc'
  | 'wall'
  | 'partition'
  | 'door'
  | 'window'
  | 'column'
  | 'stair'
  | 'room'
  | 'dimension'
  | 'text'
  | 'hatch';

export interface Point2D {
  x: number; // Real world meters
  y: number;
}

export interface CadLayer {
  id: string;
  name: string;
  color: string;
  visible: boolean;
  locked: boolean;
}

export interface CadEntity {
  id: string;
  type: CadEntityType;
  layerId: string;
  points: Point2D[];
  // Dimensional properties (meters)
  thickness?: number;
  height?: number;
  width?: number;
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  label?: string;
  swingDirection?: 'left' | 'right';
  level?: number;
  rotation?: number;
  fillPattern?: 'diagonal' | 'cross' | 'concrete' | 'brick';
  color?: string;
  source?: 'dessin' | 'import_dxf' | 'import_ifc' | 'estime';
}

export interface PlanParameters {
  unit: 'm' | 'cm' | 'mm';
  scaleLabel: string; // e.g., "1:100"
  siteWidth: number;
  siteLength: number;
  wallThickness: number;
  partitionThickness: number;
  ceilingHeight: number;
  wallHeight: number;
  doorWidth: number;
  doorHeight: number;
  windowWidth: number;
  windowHeight: number;
  slabThickness: number;
  columnWidth: number;
  columnDepth: number;
  floors: number;
  wasteFactor: number; // e.g. 0.05 (5%)
}

export interface UnderlayPlan {
  name: string;
  mimeType: string;
  dataUrl: string;
  widthMeters: number;
  heightMeters: number;
  offsetX: number;
  offsetY: number;
  opacity: number;
  calibrated: boolean;
  kind: 'image' | 'pdf';
  warnings: string[];
}

export interface CadPlan {
  id: string;
  name: string;
  version: number;
  updatedAt: string;
  params: PlanParameters;
  layers: CadLayer[];
  entities: CadEntity[];
  underlay?: UnderlayPlan | null;
  ifcSummary?: {
    filename: string;
    walls: number;
    doors: number;
    windows: number;
    columns: number;
    slabs: number;
    spaces: number;
    storeys: number;
    warnings: string[];
  } | null;
}

// === Métré, Compositions, Déboursé Sec & DQE ===
export type MetreMode = 'automatique' | 'semi_automatique' | 'manuel';
export type UnitType = 'm3' | 'm2' | 'ml' | 'u' | 'ff' | 'kg' | 't' | 'sac' | 'j' | 'h';

export interface MetreLine {
  id: string;
  workItemCode: string;
  lot: string;
  designation: string;
  location: string;
  unit: UnitType;
  length?: number;
  width?: number;
  height?: number;
  thickness?: number;
  count: number;
  deductionArea?: number;
  coefficient: number;
  directQty?: number;
  computedQty: number;
  netQty: number;
  formula: string;
  mode: MetreMode;
  status: 'a_verifier' | 'valide' | 'estime';
  sourceNote: string;
  validatedBy?: string;
}

export interface MaterialRef {
  id: string;
  code: string; // MAT-001
  name: string;
  category: string;
  unit: string;
  unitPrice: number;
  wastePct: number;
  supplierId?: string;
  minStock: number;
  initialStock: number;
  priceDate: string;
  priceHistory?: { date: string; price: number }[];
}

export interface CompositionLine {
  materialCode: string;
  materialName: string;
  unit: string;
  qtyPerUnit: number;
  unitPrice: number;
  wastePct: number;
}

export interface WorkItemStudy {
  id: string;
  code: string; // OUV-001
  lot: string;
  designation: string;
  unit: UnitType;
  qty: number;
  materials: CompositionLine[];
  laborCostPerUnit: number; // Main-d'oeuvre directe
  equipmentCostPerUnit: number; // Matériel / engins
  subcontractCostPerUnit: number; // Sous-traitance
  transportCostPerUnit: number; // Transport
  otherDirectPerUnit: number; // Autres charges directes
  siteOverheadPct: number; // Frais de chantier %
  generalOverheadPct: number; // Frais généraux %
  marginPct: number; // Bénéfice / marge %
  manualUnitPrice?: number; // Prix manuel optionnel
  useManualPrice?: boolean;
  source?: string;
}

export interface DqeSummary {
  lines: Array<{
    workItemCode: string;
    lot: string;
    designation: string;
    unit: string;
    qty: number;
    materialCostUnit: number;
    laborCostUnit: number;
    equipmentCostUnit: number;
    subcontractCostUnit: number;
    transportCostUnit: number;
    otherDirectUnit: number;
    debourseSecUnit: number;
    debourseSecTotal: number;
    sellingUnitPrice: number;
    amountHt: number;
    coefficient: number;
  }>;
  lots: Array<{
    lot: string;
    debourseSec: number;
    amountHt: number;
    sharePct: number;
  }>;
  totalDebourseSec: number;
  totalHt: number;
  tvaRate: number;
  tvaAmount: number;
  totalTtc: number;
}

export interface PublicStudySession {
  id: string;
  title: string;
  clientLabel: string;
  location: string;
  tvaRate: number;
  plan: CadPlan;
  materials: MaterialRef[];
  metreLines: MetreLine[];
  workItems: WorkItemStudy[];
  updatedAt: string;
}
