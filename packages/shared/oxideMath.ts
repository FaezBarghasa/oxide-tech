// Shared Oxide-OS Industrial Math, IRR/Toman Formatting, MRP, Forecasting & 3-Strike QC Rules

export type CurrencyDisplay = 'IRR' | 'TOMAN';

export function formatMoney(amountIrr: number, display: CurrencyDisplay = 'TOMAN'): string {
  const safe = Number.isFinite(amountIrr) ? Math.round(amountIrr) : 0;
  if (display === 'IRR') {
    return `${safe.toLocaleString()} IRR`;
  }
  return `${Math.round(safe / 10).toLocaleString()} T`;
}

export function tomanToIrr(toman: number): number {
  return Math.round(toman * 10);
}

export function irrToToman(irr: number): number {
  return Math.round(irr / 10);
}

// Deterministic Piecework Operation Rates (in IRR)
export interface OperationRate {
  code: string;
  station: 'WS-PICK-PLACE' | 'WS-SENSOR-PREP' | 'WS-BOARD-SOLDER' | 'WS-FINAL-TEST';
  labelFa: string;
  labelEn: string;
  rateIrr: number;
  cycleTimeSec: number;
  assignedRoles: string[];
}

export const OPERATION_RATES: OperationRate[] = [
  {
    code: 'OP-PP-SMD',
    station: 'WS-PICK-PLACE',
    labelFa: 'مونتاژ دستی SMD (برد استاندارد)',
    labelEn: 'Hand SMD Assembly (Standard Board)',
    rateIrr: 55000,
    cycleTimeSec: 420,
    assignedRoles: ['fatemeh@oxide-tech.com', 'marjan@oxide-tech.com'],
  },
  {
    code: 'OP-PP-CENTRIFUGE',
    station: 'WS-PICK-PLACE',
    labelFa: 'مونتاژ برد سانتریفیوژ',
    labelEn: 'Centrifuge Controller SMD Assembly',
    rateIrr: 180000,
    cycleTimeSec: 960,
    assignedRoles: ['fatemeh@oxide-tech.com', 'marjan@oxide-tech.com'],
  },
  {
    code: 'OP-SENSOR-NTC75',
    station: 'WS-SENSOR-PREP',
    labelFa: 'آماده‌سازی پراب NTC 75cm',
    labelEn: 'NTC 75cm Probe Assembly',
    rateIrr: 45000,
    cycleTimeSec: 210,
    assignedRoles: ['fatemeh@oxide-tech.com', 'marjan@oxide-tech.com'],
  },
  {
    code: 'OP-SENSOR-HALL',
    station: 'WS-SENSOR-PREP',
    labelFa: 'آماده‌سازی سنسور هال',
    labelEn: 'Hall Effect Sensor Harness',
    rateIrr: 50000,
    cycleTimeSec: 240,
    assignedRoles: ['fatemeh@oxide-tech.com', 'marjan@oxide-tech.com'],
  },
  {
    code: 'OP-SOLDER-POT',
    station: 'WS-BOARD-SOLDER',
    labelFa: 'وان قلع فلت (مستقل از تعداد پایه)',
    labelEn: 'Solder Pot Flat Dip',
    rateIrr: 25000,
    cycleTimeSec: 150,
    assignedRoles: ['karen@oxide-tech.com'],
  },
  {
    code: 'OP-BACK-PICK',
    station: 'WS-BOARD-SOLDER',
    labelFa: 'بک‌پیکینگ و لحیم قطعات پشت برد',
    labelEn: 'Back-Picking & DIP Touchup',
    rateIrr: 20000,
    cycleTimeSec: 180,
    assignedRoles: ['karen@oxide-tech.com'],
  },
  {
    code: 'OP-TEST-HIPOT',
    station: 'WS-FINAL-TEST',
    labelFa: 'تست Hipot و کالیبراسیون نهایی',
    labelEn: 'Hipot & Thermal Calibration Test',
    rateIrr: 80000,
    cycleTimeSec: 360,
    assignedRoles: ['karen@oxide-tech.com'],
  },
  {
    code: 'OP-MCU-CFG',
    station: 'WS-FINAL-TEST',
    labelFa: 'پروگرام و پیکربندی MCU',
    labelEn: 'MCU Firmware Flash & Config',
    rateIrr: 20000,
    cycleTimeSec: 120,
    assignedRoles: ['karen@oxide-tech.com'],
  },
];

export function getOperationRate(code?: string | null): OperationRate {
  return OPERATION_RATES.find((op) => op.code === code) || OPERATION_RATES[0];
}

// Phase 2: 3-Strike Quality Policy Math
// Strikes 1-3 -> Training notice & warning only (0 IRR deduction)
// Strike 4+   -> Automatic penalty posted to worker payroll ledger
export function computeStrikePenaltyIrr(nextStrikeNumber: number, baseBoardLaborIrr = 150000): number {
  if (nextStrikeNumber <= 3) return 0;
  return baseBoardLaborIrr;
}

// Phase 5: MRP Scrap-Inflated Component Explosion & Net Shortage
export function computeGrossComponentQty(orderQty: number, bomQty: number, scrapPct: number): number {
  return Math.ceil(orderQty * bomQty * (1 + Math.max(0, scrapPct) / 100));
}

export function computeNetShortage(
  grossQty: number,
  onHandStores: number,
  incomingPoQty: number,
  reservedQty: number
): number {
  return Math.max(0, grossQty - (onHandStores + incomingPoQty - reservedQty));
}

// Phase 5: Workstation Load %
export function computeStationLoadPct(
  queuedUnits: number,
  cycleTimeSecPerUnit: number,
  availableShiftSec: number
): number {
  if (availableShiftSec <= 0) return 0;
  return Math.round(((queuedUnits * cycleTimeSecPerUnit) / availableShiftSec) * 100);
}

// Phase 8: Exponentially Weighted Burn Rate, Runway Countdown & Pack-Aligned Reorder
export function computeWeightedDailyBurn(u30: number, u60: number, u90: number): number {
  return Number((0.5 * u30 + 0.3 * u60 + 0.2 * u90).toFixed(2));
}

export function computeRunwayDays(
  availableStock: number,
  inTransitPoQty: number,
  dailyBurn: number,
  scheduledOrdersDailyBurn: number
): number {
  const denom = dailyBurn + scheduledOrdersDailyBurn;
  if (denom <= 0.01) return 999;
  return Math.round((availableStock + inTransitPoQty) / denom);
}

export function getRunwayStatus(
  runwayDays: number,
  supplierLeadTimeDays: number
): 'RED' | 'AMBER' | 'GREEN' {
  if (runwayDays <= supplierLeadTimeDays + 5) return 'RED';
  if (runwayDays <= 21) return 'AMBER';
  return 'GREEN';
}

export function computePackAlignedOrderQty(
  dailyBurn: number,
  targetCoverageDays: number,
  netStock: number,
  packSize: number
): number {
  const clampedPack = Math.max(100, Math.min(500, packSize || 100));
  const rawNeeded = dailyBurn * targetCoverageDays - netStock;
  if (rawNeeded <= 0) return 0;
  return Math.ceil(rawNeeded / clampedPack) * clampedPack;
}
