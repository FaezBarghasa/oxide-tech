import fs from 'node:fs';
import {
  tomanToIrr,
  irrToToman,
  computeStrikePenaltyIrr,
  computeGrossComponentQty,
  computeNetShortage,
  computeStationLoadPct,
  computeWeightedDailyBurn,
  computeRunwayDays,
  getRunwayStatus,
  computePackAlignedOrderQty,
  calculateDynamicSuggestedPrice,
  evaluateAsymmetricPurchase,
  calculateBomCascadeDelta,
  calculateCashAdvanceRollover,
} from '../packages/shared/oxideMath.ts';

// Deterministic Mulberry32 PRNG for reproducible 500-vector cross-language parity fixture
let seed = 0x051d1405;
function rand(): number {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rint = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;

const vectors = [];
for (let i = 0; i < 500; i++) {
  const toman = i === 0 ? 0 : i === 1 ? 1 : rint(100, 50_000_000);
  const irrSample = toman * 10 + (i % 10 === 0 ? 5 : rint(0, 9));
  const strikeNum = (i % 6) + 1;
  const strikeBase = i % 3 === 0 ? 0 : rint(50_000, 300_000);

  const orderQty = rint(1, 500);
  const bomQty = rint(1, 24);
  const scrapPct = Number((rint(0, 50) / 10).toFixed(1));
  const grossQty = computeGrossComponentQty(orderQty, bomQty, scrapPct);
  const onHand = rint(0, grossQty + 200);
  const incomingPo = rint(0, 300);
  const reserved = rint(0, Math.min(onHand + incomingPo, 200));
  const shiftSec = i === 0 ? 0 : rint(3600, 28800);
  const cycleSec = rint(30, 960);

  const u30 = rint(0, 80);
  const u60 = rint(0, 80);
  const u90 = rint(0, 80);
  const dailyBurn = computeWeightedDailyBurn(u30, u60, u90);
  const schedBurn = rint(0, 20);
  const leadDays = rint(1, 30);
  const runwayDays = computeRunwayDays(onHand, incomingPo, dailyBurn, schedBurn);
  const packSize = rint(50, 600);

  const baseCost = rint(1_000_000, 90_000_000);
  const baseIdx = rint(50, 1000) * 1000;
  const curIdx = rint(40, 1600) * 1000;
  const crcPct = rint(0, 35);
  const marginPct = rint(5, 50);

  const qty = rint(1, 500);
  const refUnit = rint(50_000, 5_000_000);
  const buyUnit =
    i % 3 === 0
      ? refUnit
      : i % 3 === 1
        ? Math.max(1000, refUnit - rint(1000, 40000))
        : refUnit + rint(1000, 40000);

  const earned = rint(1_000_000, 40_000_000);
  const penalties = rint(0, 1_500_000);
  const priorDebt = rint(0, 15_000_000);
  const newAdv = rint(0, 20_000_000);

  vectors.push({
    id: i + 1,
    toman,
    expectedTomanToIrr: tomanToIrr(toman),
    irrSample,
    expectedIrrToToman: irrToToman(irrSample),
    strikeNum,
    strikeBase,
    expectedStrikePenaltyIrr: computeStrikePenaltyIrr(strikeNum, strikeBase),
    mrp: {
      orderQty,
      bomQty,
      scrapPct,
      onHand,
      incomingPo,
      reserved,
      shiftSec,
      cycleSec,
      expectedGrossQty: grossQty,
      expectedNetShortage: computeNetShortage(grossQty, onHand, incomingPo, reserved),
      expectedStationLoadPct: computeStationLoadPct(orderQty, cycleSec, shiftSec),
    },
    forecast: {
      u30,
      u60,
      u90,
      onHand,
      incomingPo,
      schedBurn,
      leadDays,
      packSize,
      expectedWeightedBurn: dailyBurn,
      expectedRunwayDays: runwayDays,
      expectedRunwayStatus: getRunwayStatus(runwayDays, leadDays),
      expectedPackOrderQty: computePackAlignedOrderQty(dailyBurn, 30, onHand + incomingPo, packSize),
    },
    dynamicPrice: {
      baseCost,
      baseIdx,
      curIdx,
      crcPct,
      marginPct,
      expected: calculateDynamicSuggestedPrice({
        baseCostIrr: baseCost,
        baseIndexValue: baseIdx,
        currentIndexValue: curIdx,
        crcBufferPct: crcPct,
        marginPct,
      }),
    },
    asymmetric: {
      qty,
      refUnit,
      buyUnit,
      expected: evaluateAsymmetricPurchase({
        qty,
        refUnitIrr: refUnit,
        buyUnitIrr: buyUnit,
      }),
    },
    bomCascade: {
      oldKitBaseCost: baseCost,
      partQtyPerKit: bomQty,
      oldPartUnit: refUnit,
      newPartUnit: buyUnit,
      crcPct,
      marginPct,
      expected: calculateBomCascadeDelta({
        oldKitBaseCostIrr: baseCost,
        partQtyPerKit: bomQty,
        oldPartUnitIrr: refUnit,
        newPartUnitIrr: buyUnit,
        crcBufferPct: crcPct,
        marginPct,
      }),
    },
    cashAdvance: {
      earned,
      penalties,
      priorDebt,
      newAdv,
      expected: calculateCashAdvanceRollover({
        earnedPieceworkIrr: earned,
        penaltiesIrr: penalties,
        priorDebtIrr: priorDebt,
        newAdvanceIrr: newAdv,
      }),
    },
  });
}

const outPath = 'crates/oxide-shared/tests/golden_math_vectors.json';
fs.mkdirSync('crates/oxide-shared/tests', { recursive: true });
fs.writeFileSync(
  outPath,
  JSON.stringify({ generatedFrom: 'packages/shared/oxideMath.ts', count: vectors.length, vectors })
);
const stats = fs.statSync(outPath);
console.log(`Exported ${vectors.length} compact golden math parity vectors (${(stats.size / 1024).toFixed(1)} KB) -> ${outPath}`);
