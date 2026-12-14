export type UserRole =
  | 'super_admin'
  | 'operations'
  | 'accountant'
  | 'worker'
  | 'vip_client'
  | 'visitor';

export type Permission =
  | 'users:manage'
  | 'users:view'
  | 'roles:assign'
  | 'audit:view'
  | 'pricing:master'
  | 'analytics:executive'
  | 'ops:inventory'
  | 'ops:bom'
  | 'ops:rma'
  | 'workorders:execute'
  | 'finance:manage'
  | 'finance:view'
  | 'vip:catalog'
  | 'vip:orders'
  | 'quotes:request';

export type AccountStatus = 'active' | 'pending' | 'suspended';

export interface UserAccount {
  id: string;
  fullNameFa: string;
  fullNameEn: string;
  email: string;
  role: UserRole;
  departmentFa: string;
  departmentEn: string;
  employeeCode: string;
  phone?: string;
  status: AccountStatus;
  hasPassword?: boolean;
  passkeyCount?: number;
  createdAt: string;
  lastLoginAt?: string;
}

export interface WebAuthnCredentialSummary {
  id: string;
  label: string;
  deviceType: string;
  backedUp: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  actionFa: string;
  actionEn: string;
  target: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface WorkOrderRecord {
  id: string;
  boardFa: string;
  boardEn: string;
  assigneeFa: string;
  assigneeEn: string;
  stage: 'queued' | 'in_progress' | 'qa_passed';
  batch: string;
  updatedAt: string;
}

export interface WorkshopTimerLog {
  id: string;
  workerId: string;
  workerName: string;
  workOrderId: string;
  action: 'start' | 'pause' | 'complete' | 'scrap';
  durationSec: number;
  unitsCompleted: number;
  notes?: string;
  syncedAt: string;
}

export interface IndustrialKit {
  id: string;
  code: string;
  nameFa: string;
  nameEn: string;
  category: string;
  subAssemblyStock: number;
  monthlyBufferTarget: number;
  bomRevision: string;
  baseCostToman?: number;
  crcMarginPct?: number;
  approvedPriceToman: number;
  updatedAt: string;
}

export interface StoresPart {
  partCode: string;
  comment: string;
  footprint: string;
  stockQty: number;
  safetyThreshold: number;
  recommendedPackQty: number;
  unitPriceToman: number;
  scrapPct: number;
  substitutePartCode: string | null;
  substituteStockQty?: number | null;
  updatedAt: string;
}

export interface BomItem {
  id: string;
  comment: string;
  designator: string;
  footprint: string;
  quantity: number;
  matchedPartCode: string | null;
  storesStock?: number | null;
}

export interface BomRevision {
  id: string;
  kitId: string;
  kitNameEn: string;
  revision: string;
  firmwareNotes: string;
  isActive: boolean;
  importedBy: string;
  createdAt: string;
  items: BomItem[];
}

export interface PurchaseAlert {
  id: string;
  partCode: string;
  partComment: string;
  currentStock: number;
  threshold: number;
  orderPackQty: number;
  estimatedCostToman: number;
  substitutePartCode: string | null;
  substituteStock: number | null;
  status: 'open' | 'ordered' | 'dismissed';
  createdAt: string;
}

export interface ProductionOrderRecord {
  id: string;
  clientName: string;
  kitId: string;
  kitNameFa: string;
  kitNameEn: string;
  qty: number;
  isCustomBoard: boolean;
  mode: 'MTS_BUFFER' | 'MTO_CASCADE';
  scrapAllowancePct: number;
  status: string;
  createdAt: string;
}

export interface RmaRepairRecord {
  id: string;
  kitNameFa: string;
  kitNameEn: string;
  clientName: string;
  isWarranty: boolean;
  revenueToman: number;
  reworkCostToman: number;
  status: 'open' | 'repaired' | 'closed';
  createdAt: string;
}

export interface PriceProposal {
  id: string;
  kitId: string;
  kitNameFa: string;
  kitNameEn: string;
  triggeredByPart: string;
  oldUnitCostToman: number;
  newUnitCostToman: number;
  crcCostWithBufferToman: number;
  proposedPriceToman: number;
  marginPct: number;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface HistoricalBoardCost {
  year: string;
  pcbBareToman: number;
  semiconductorsToman: number;
  assemblyLaborToman: number;
  totalBoardCostToman: number;
  inflationYoYPct: number;
}

export interface MonthlyScrapMetric {
  monthFa: string;
  monthEn: string;
  scrappedBoards: number;
  scrapValueToman: number;
  scrapValueIrr: number;
}

export interface WorkerPerformanceRecord {
  workerId: string;
  nameFa: string;
  nameEn: string;
  email: string;
  pieceworkUnits: number;
  pieceworkEarnedToman: number;
  openAdvanceToman: number;
  strikes: number;
  lastQaNote: string;
}

export interface InvoiceRecord {
  id: string;
  clientUserId?: string;
  clientFa: string;
  clientEn: string;
  projectFa: string;
  projectEn: string;
  amountIrr: string;
  amountUsd: string;
  status: 'paid' | 'pending' | 'proforma';
  date: string;
}

export interface QuoteInquiryRecord {
  id: string;
  submittedByName: string;
  submittedByEmail: string;
  message: string;
  status: 'new' | 'reviewed' | 'quoted';
  createdAt: string;
}

export type AppRoute =
  | 'index'
  | 'login'
  | 'workbench'
  | 'ops'
  | 'executive'
  | 'vip-portal';

export type PortalSection =
  | 'overview'
  | 'users'
  | 'roles'
  | 'workorders'
  | 'finance'
  | 'audit'
  | 'profile';
