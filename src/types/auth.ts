export type UserRole =
  | 'super_admin'
  | 'operations'
  | 'accountant'
  | 'worker'
  | 'vip_client'
  | 'visitor';

export type WarehouseCode =
  | 'STORES'
  | 'SUB_ASSEMBLY'
  | 'WIP'
  | 'FINISHED_GOODS'
  | 'R_AND_D'
  | 'SCRAP'
  | 'RMA_REPAIRS';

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
  username: string;
  fullNameFa: string;
  fullNameEn: string;
  email: string;
  role: UserRole;
  departmentFa: string;
  departmentEn: string;
  employeeCode: string;
  phone?: string;
  phoneVerified: boolean;
  customPermissions?: Permission[] | null;
  payType?: 'PIECE_RATE' | 'MONTHLY_SALARY' | 'HYBRID';
  monthlySalaryIrr?: number;
  assignedWorkstations?: string[];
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
  ipAddress?: string | null;
  diffJson?: string | null;
}

// Phase 1: Per-User Smart To-Do Hub
export type TodoSourceType =
  | 'PERSONAL'
  | 'WORK_ORDER'
  | 'PROJECT_TASK'
  | 'LOW_STOCK'
  | 'SLA_ALERT'
  | 'RMA';

export interface TodoItem {
  id: string;
  userId: string;
  title: string;
  description?: string | null;
  sourceType: TodoSourceType;
  sourceRefId?: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  status: 'TODO' | 'IN_PROGRESS' | 'BLOCKED' | 'DONE';
  dueDate?: string | null;
  createdAt: string;
}

// Phase 2: Unified Clockify-Grade Time Tracker & Presence
export type TimeCategory = 'PRODUCTION' | 'R_AND_D' | 'RMA_REPAIR' | 'ADMIN' | 'TODO';

export interface TimeEntryRecord {
  id: string;
  userId: string;
  userName: string;
  category: TimeCategory;
  workOrderId?: string | null;
  projectTaskId?: string | null;
  rmaTicketId?: string | null;
  todoId?: string | null;
  operationCode?: string | null;
  label: string;
  startedAt: string;
  endedAt?: string | null;
  durationSec: number;
  completedQty: number;
  earnedWageIrr: number;
  isOfflineSync: boolean;
}

export interface ActiveTimerPresence {
  id: string;
  userId: string;
  userName: string;
  role: UserRole;
  category: TimeCategory;
  operationCode?: string | null;
  label: string;
  startedAt: string;
}

export interface QualityStrikeRecord {
  id: string;
  workerId: string;
  workerName: string;
  workOrderId: string;
  defectCause: string;
  strikeNumber: number;
  penaltyIrr: number;
  notes: string;
  createdAt: string;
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

// Phase 3: Full 7-Warehouse WMS & Bin Coordinates
export interface StoresPart {
  partCode: string;
  comment: string;
  footprint: string;
  warehouse: WarehouseCode;
  binLocation: string;
  supplierName: string;
  stockQty: number;
  safetyThreshold: number;
  recommendedPackQty: number;
  unitPriceToman: number;
  macIrr: number;
  scrapPct: number;
  substitutePartCode: string | null;
  substituteStockQty?: number | null;
  leadTimeDays: number;
  inTransitQty: number;
  daily30: number;
  daily60: number;
  daily90: number;
  lastMovedDaysAgo: number;
  monthlyPriceGrowthPct: number;
  updatedAt: string;
}

export interface StockLedgerEntry {
  id: string;
  itemId: string;
  warehouse: WarehouseCode;
  binLocation: string | null;
  qtyChange: number;
  balanceAfter: number;
  unitCostIrr: number;
  valueDiffIrr: number;
  refType: string;
  refId: string;
  createdBy: string;
  createdAt: string;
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
  supplierName?: string;
  currentStock: number;
  threshold: number;
  orderPackQty: number;
  estimatedCostToman: number;
  substitutePartCode: string | null;
  substituteStock: number | null;
  status: 'open' | 'ordered' | 'dismissed';
  createdAt: string;
}

// Phase 4: R&D Project Management & Engineering PLM
export interface RdTaskRecord {
  id: string;
  projectId: string;
  phase: string;
  title: string;
  assigneeId: string;
  assigneeName: string;
  status: 'TODO' | 'IN_PROGRESS' | 'REVIEW' | 'DONE';
  estimatedHours: number;
  loggedHours: number;
  dueDate: string;
}

export interface RdProjectRecord {
  id: string;
  code: string;
  titleFa: string;
  titleEn: string;
  clientName: string;
  stage: 'SPEC_FREEZE' | 'SCHEMATIC' | 'PCB_IEC61010' | 'PROTOTYPE' | 'FIRMWARE_SIGN_OFF' | 'GRADUATED';
  budgetIrr: number;
  partsConsumedIrr: number;
  laborLoggedIrr: number;
  graduatedKitId?: string | null;
  createdAt: string;
  tasks: RdTaskRecord[];
}

// Phase 5: MRP Capacity & What-If Simulator
export interface WorkstationCapacity {
  station: string;
  operators: string;
  queuedUnits: number;
  cycleTimeSec: number;
  availableShiftSec: number;
  loadPct: number;
  bottleneck: boolean;
}

export interface MrpSimulationResult {
  kitId: string;
  kitNameEn: string;
  orderQty: number;
  mode: 'MTS_BUFFER' | 'MTO_CASCADE';
  coveredByBuffer: number;
  toManufacture: number;
  estimatedCompletionDays: number;
  estimatedDeliveryDate: string;
  shortages: Array<{
    partCode: string;
    comment: string;
    grossQty: number;
    availableQty: number;
    shortageQty: number;
    substitutePartCode: string | null;
    substituteStock: number | null;
    suggestedPackPo: number;
  }>;
  projectedStations: WorkstationCapacity[];
}

// Phase 6: VIP Orders, Payment SLA & Paid RMA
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
  variantSpec?: string | null;
  totalIrr: number;
  prepaymentPct: number;
  depositPaid: boolean;
  balancePaid: boolean;
  depositDueAt: string;
  deliveryDueAt: string;
  holdExpiresAt?: string | null;
  slaState: 'AWAITING_DEPOSIT' | 'IN_PRODUCTION' | 'DELIVERY_HOLD' | 'SHIPPED' | 'CANCELLED_UNPAID' | 'CONVERTED_STORE_CREDIT';
  storeCreditIrr: number;
  status: string;
  createdAt: string;
}

export interface RmaRepairRecord {
  id: string;
  kitNameFa: string;
  kitNameEn: string;
  clientName: string;
  damageReason?: string;
  repairHours?: number;
  partsUsedJson?: string;
  isWarranty: boolean;
  revenueToman: number;
  reworkCostToman: number;
  status: 'open' | 'repaired' | 'closed';
  createdAt: string;
}

// Phase 7: Double-Entry Accounting & CRC Pricing
export interface AccountSummary {
  code: string;
  nameFa: string;
  nameEn: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  balanceIrr: number;
}

export interface JournalLineRecord {
  id: string;
  accountCode: string;
  accountNameEn: string;
  partyType?: string | null;
  partyId?: string | null;
  debitIrr: number;
  creditIrr: number;
}

export interface JournalEntryRecord {
  id: string;
  postingDate: string;
  voucherType: string;
  referenceNo?: string | null;
  memo: string;
  createdBy: string;
  totalDebitIrr: number;
  totalCreditIrr: number;
  lines: JournalLineRecord[];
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

// Phase 8: Warehouse Predictions
export interface PartForecastRecord {
  partCode: string;
  comment: string;
  supplierName: string;
  binLocation: string;
  stockQty: number;
  inTransitQty: number;
  dailyBurn: number;
  scheduledBurn: number;
  runwayDays: number;
  leadTimeDays: number;
  status: 'RED' | 'AMBER' | 'GREEN';
  suggestedOrderQty: number;
  suggestedPackSize: number;
  estimatedOrderIrr: number;
  lastMovedDaysAgo: number;
  lockedCapitalIrr: number;
  monthlyPriceGrowthPct: number;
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
  payType: string;
  pieceworkUnits: number;
  pieceworkEarnedToman: number;
  openAdvanceToman: number;
  strikes: number;
  penaltiesToman: number;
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

// Phase 11: Dynamic Price Management & Macro-Index Engine
export interface MacroIndexRecord {
  id: string;
  code: 'GOLD_18K' | 'USD_IRR' | 'CUSTOM_FACTOR' | string;
  labelFa: string;
  labelEn: string;
  unit: string;
  baseValue: number;
  currentValue: number;
  crcBufferPct: number;
  updatedAt: string;
}

export interface PartPricingRef {
  partCode: string;
  comment: string;
  supplierName: string;
  stockQty: number;
  unitPriceToman: number;
  referencePriceIrr: number;
  referenceUrl: string | null;
  referenceIndexType: string;
  referenceIndexValue: number;
  scrapPct: number;
  updatedAt: string;
}

export interface ProcurementMarginLog {
  id: string;
  partCode: string;
  qty: number;
  refUnitIrr: number;
  buyUnitIrr: number;
  marginCapturedIrr: number;
  ruleTriggered: 'CHEAPER_BUY_MARGIN_CAPTURED' | 'REF_HIKE_ALERT' | 'OVER_REF_BOARD_CASCADE' | string;
  notes?: string | null;
  createdBy: string;
  createdAt: string;
}

// Phase 8: Industrial OEM CRM & Lead-to-VIP Pipeline
export type CrmStage = 'NEW_CALL' | 'CONSULTATION' | 'SAMPLE_SENT' | 'QUOTE_SENT' | 'WON_VIP';

export interface CrmActivityRecord {
  id: string;
  leadId: string;
  channel: 'CALL' | 'WHATSAPP' | 'EMAIL' | 'MEETING';
  summary: string;
  actorName: string;
  createdAt: string;
}

export interface CrmLeadRecord {
  id: string;
  companyFa: string;
  companyEn: string;
  contactName: string;
  phone: string;
  email?: string | null;
  stage: CrmStage;
  estimatedMonthlyBoards: number;
  targetKitCode?: string | null;
  notes?: string | null;
  nextFollowupAt?: string | null;
  graduatedUserId?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  activities: CrmActivityRecord[];
}

// Phase 7: Headless Bilingual CMS Studio
export interface CmsEntryRecord {
  id: string;
  slug: string;
  entryType: 'page' | 'blog' | 'product_spec';
  titleFa: string;
  titleEn: string;
  excerptFa?: string | null;
  excerptEn?: string | null;
  bodyFa: string;
  bodyEn: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  mediaUrl?: string | null;
  status: 'published' | 'draft';
  updatedBy: string;
  updatedAt: string;
}

// Phase 9: Persistent VIP B2B Shopping Cart
export interface VipCartItemRecord {
  id: string;
  kitId: string;
  kitCode: string;
  kitNameFa: string;
  kitNameEn: string;
  unitPriceToman: number;
  qty: number;
  isCustomBoard: boolean;
  variantSpec: string;
  createdAt: string;
}

// Phase 15: Omnichannel Comms, Threads, Iranian Logistics & Visual SOPs
export interface CommsNotificationRecord {
  id: string;
  channel: 'SMS' | 'BALE' | 'TELEGRAM' | 'WHATSAPP';
  event_type: string;
  recipient: string;
  ref_entity_type?: string | null;
  ref_entity_id?: string | null;
  message_fa: string;
  message_en: string;
  delivery_status: string;
  provider_note?: string | null;
  created_by: string;
  created_at: string;
}

export interface EntityThreadRecord {
  id: string;
  entity_type: 'SALES_ORDER' | 'WORK_ORDER' | 'RMA';
  entity_id: string;
  author_id: string;
  author_name: string;
  mentions_json: string;
  body: string;
  photo_url?: string | null;
  created_at: string;
}

export interface ShipmentRecord {
  id: string;
  order_id: string;
  client_name: string;
  carrier: 'TIPAX' | 'CHAPAR' | 'BARBARI' | 'TEHRAN_PEYK';
  tracking_code: string;
  box_count: number;
  destination_city: string;
  status: 'PACKING' | 'DISPATCHED' | 'IN_TRANSIT' | 'DELIVERED';
  delivery_photo_url?: string | null;
  notes?: string | null;
  dispatched_at: string;
  delivered_at?: string | null;
  created_by: string;
}

export interface VisualSopRecord {
  id: string;
  code: string;
  station: string;
  targetRoles: string[];
  titleFa: string;
  titleEn: string;
  summaryFa: string;
  summaryEn: string;
  steps: Array<{ step: number; titleFa: string; titleEn: string; critical: boolean }>;
  pinouts: Array<{ pin: string; signal: string; color: string; note: string }>;
  safetyParams: Record<string, string>;
  updatedBy: string;
  updatedAt: string;
}

// Phase 16: Supplier Magic-Link RFQs, Equipment Calibration & Shift Attendance
export interface SupplierRfqRecord {
  id: string;
  magic_token: string;
  supplier_name: string;
  part_code: string;
  pack_qty: number;
  reference_unit_irr: number;
  quoted_unit_irr?: number | null;
  lead_time_days?: number | null;
  supplier_notes?: string | null;
  status: 'SENT' | 'QUOTED' | 'ACCEPTED' | 'REJECTED';
  is_below_reference: number;
  savings_irr: number;
  expires_at: string;
  created_by: string;
  created_at: string;
  submitted_at?: string | null;
}

export interface EquipmentCalibrationRecord {
  id: string;
  asset_code: string;
  name_fa: string;
  name_en: string;
  category: string;
  owner_user_id: string;
  owner_name: string;
  interval_days: number;
  last_calibrated_at: string;
  next_due_at: string;
  spec_target: string;
  last_reading: string;
  status: 'CERTIFIED' | 'DUE_SOON' | 'OVERDUE';
  updated_at: string;
}

export interface ShiftAttendanceRecord {
  id: string;
  user_id: string;
  user_name: string;
  shift_date: string;
  check_in_at: string;
  check_out_at?: string | null;
  auth_method: string;
  worked_minutes: number;
  overtime_minutes: number;
  notes?: string | null;
}

export interface LeaveRequestRecord {
  id: string;
  user_id: string;
  user_name: string;
  leave_type: 'ANNUAL' | 'SICK' | 'UNPAID' | 'HOURLY';
  start_date: string;
  end_date: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewed_by?: string | null;
  created_at: string;
}

// Phase 17: USB/Serial Test-Jig Hardware Bridge & Smart Controller IoT Telemetry
export interface TestJigLogRecord {
  id: string;
  work_order_id: string;
  operator_id: string;
  operator_name: string;
  station_port: string;
  hipot_voltage_v: number;
  hipot_leakage_ma: number;
  temp_37c_reading: number;
  temp_100c_reading: number;
  passed: number;
  notes?: string | null;
  logged_at: string;
}

export interface IotTelemetryRecord {
  id: string;
  device_uid: string;
  kit_code: string;
  client_name: string;
  protocol: string;
  relay_cycles: number;
  chamber_temp_c: number;
  setpoint_temp_c: number;
  heatsink_temp_c: number;
  health_status: 'HEALTHY' | 'WARNING' | 'CRITICAL';
  alert_message?: string | null;
  recorded_at: string;
}

// Phase 18 / Zero-Hardcode Upgrade: System Control Center, Accounting v2 & CRM v2
export interface SystemSettingRecord {
  key: string;
  value: string;
  valueType: 'boolean' | 'number' | 'string' | 'url' | 'secret';
  category: 'AUTH' | 'MANUFACTURING' | 'SALES' | 'PRICING' | 'INTEGRATIONS' | 'BACKUPS';
  labelFa: string;
  labelEn: string;
  optional?: boolean;
  isSecret?: boolean;
  hasValue?: boolean;
  maskedPreview?: string | null;
  source?: 'db' | 'env' | 'unset';
  envKey?: string;
  updatedBy?: string | null;
  updatedAt: string;
}

export interface CoaAccountV2Record {
  code: string;
  nameFa: string;
  nameEn: string;
  accountType: string;
  parentCode?: string | null;
  isActive: boolean;
  totalDebitIrr: number;
  totalCreditIrr: number;
  netBalanceIrr: number;
}

export interface BankPettyWalletRecord {
  id: string;
  code: string;
  walletType: 'BANK' | 'SAFE' | 'PETTY_CASH';
  titleFa: string;
  titleEn: string;
  bankName?: string | null;
  shebaIban?: string | null;
  cardNumber?: string | null;
  custodianName?: string | null;
  glAccountCode: string;
  balanceIrr: number;
  updatedAt: string;
}

export interface SayadiCheckRecord {
  id: string;
  direction: 'RECEIVABLE' | 'PAYABLE';
  sayadiId: string;
  bankName: string;
  partyName: string;
  amountIrr: number;
  dueDate: string;
  status: 'IN_SAFE' | 'DEPOSITED' | 'CLEARED' | 'BOUNCED' | 'ENDORSED';
  notes?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface FiscalPeriodLockRecord {
  periodKey: string;
  labelFa: string;
  labelEn: string;
  lockedBy: string;
  lockedAt: string;
}

export interface KitUnitCostRecord {
  kitId: string;
  kitCode: string;
  nameFa: string;
  nameEn: string;
  bomMacIrr: number;
  scrapInflationIrr: number;
  pieceworkLaborIrr: number;
  reworkAllocIrr: number;
  trueUnitCostIrr: number;
  sellingPriceIrr: number;
  grossProfitIrr: number;
  grossMarginPct: number;
  inflationBufferPct: number;
}

export interface PartyStatementLine {
  journalId: string;
  postingDate: string;
  voucherType: string;
  referenceNo?: string | null;
  memo: string;
  accountCode: string;
  accountNameFa?: string | null;
  accountNameEn?: string | null;
  debitIrr: number;
  creditIrr: number;
  runningBalanceIrr: number;
}

export interface CrmContactRecord {
  id: string;
  accountId: string;
  fullName: string;
  roleTitle: string;
  phone?: string | null;
  email?: string | null;
  isPrimary: boolean;
}

export interface CrmMachineFleetRecord {
  id: string;
  accountId: string;
  machineType: string;
  monthlyVolume: number;
  targetKitCode: string;
  customFirmwareNotes?: string | null;
}

export interface CrmAccount360Record {
  id: string;
  companyFa: string;
  companyEn: string;
  factoryCity: string;
  billingTaxPct: number;
  customPrepaymentPct: number;
  normalReorderDays: number;
  lastOrderAt?: string | null;
  status: string;
  notes?: string | null;
  contacts: CrmContactRecord[];
  fleet: CrmMachineFleetRecord[];
  fieldRmas: Array<{
    id: string;
    kitNameEn: string;
    damageReason?: string | null;
    status: string;
    revenueToman: number;
    createdAt: string;
  }>;
  daysSinceLastOrder: number;
  overdueDays: number;
  reorderStatus: 'ON_TRACK' | 'DUE_SOON' | 'OVERDUE';
  healthScore: number;
  monthlyPotentialBoards: number;
}

export interface CrmSampleRecord {
  id: string;
  accountId: string;
  companyFa: string;
  companyEn: string;
  kitCode: string;
  sampleSpecs: string;
  dispatchWaybill?: string | null;
  engineerFeedback?: string | null;
  firmwareRevRequest?: string | null;
  followupDueAt: string;
  status: 'DISPATCHED' | 'EVALUATING' | 'FIRMWARE_TWEAK' | 'APPROVED' | 'REJECTED';
  createdBy: string;
  createdAt: string;
}

export interface CrmQuoteRecord {
  id: string;
  accountId: string;
  companyFa: string;
  companyEn: string;
  kitCode: string;
  qty: number;
  tierLabel: string;
  unitPriceIrr: number;
  prepaymentPct: number;
  taxPct: number;
  totalIrr: number;
  status: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'CONVERTED';
  convertedOrderId?: string | null;
  createdBy: string;
  createdAt: string;
}



