import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBomCascadeDelta,
  calculateCashAdvanceRollover,
  calculateDynamicSuggestedPrice,
  computeGrossComponentQty,
  computeNetShortage,
  computePackAlignedOrderQty,
  computeRunwayDays,
  computeStrikePenaltyIrr,
  computeWeightedDailyBurn,
  evaluateAsymmetricPurchase,
  formatMoney,
  getRunwayStatus,
} from '../../packages/shared/oxideMath.ts';

test('3-Strike Quality Policy: Strikes 1-3 incur 0 IRR penalty; Strike 4+ incurs penalty', () => {
  assert.equal(computeStrikePenaltyIrr(1), 0);
  assert.equal(computeStrikePenaltyIrr(2), 0);
  assert.equal(computeStrikePenaltyIrr(3), 0);
  assert.equal(computeStrikePenaltyIrr(4, 150000), 150000);
});

test('IRR & Toman currency formatting respects Non-VAT display', () => {
  assert.equal(formatMoney(124500000, 'TOMAN'), '12,450,000 T');
  assert.equal(formatMoney(124500000, 'IRR'), '124,500,000 IRR');
});

test('MRP scrap-inflated component explosion & 100-500 pack alignment', () => {
  assert.equal(computeGrossComponentQty(100, 2, 3), 206);
  assert.equal(computeNetShortage(206, 50, 20, 10), 146);
  assert.equal(computePackAlignedOrderQty(10, 30, 50, 250), 250);
  assert.equal(computePackAlignedOrderQty(10, 30, 350, 250), 0);
});

test('Exponentially weighted burn rate & runway RAG status', () => {
  const burn = computeWeightedDailyBurn(10, 8, 6);
  assert.equal(burn, 8.6);
  const runway = computeRunwayDays(86, 0, burn, 0);
  assert.equal(runway, 10);
  assert.equal(getRunwayStatus(runway, 7), 'RED');
  assert.equal(getRunwayStatus(18, 7), 'AMBER');
  assert.equal(getRunwayStatus(45, 7), 'GREEN');
});

test('Bidirectional Dynamic Pricing & Asymmetric Procurement Margin (Rules #1 & #3)', () => {
  // Rule #1: P_buy < P_ref books savings to GL 4300 and does NOT drop reference price
  const cheapBuy = evaluateAsymmetricPurchase({ qty: 200, refUnitIrr: 440000, buyUnitIrr: 395000 });
  assert.equal(cheapBuy.rule, 'CHEAPER_BUY_MARGIN_CAPTURED');
  assert.equal(cheapBuy.procurementMarginIrr, 9000000);
  assert.equal(cheapBuy.newReferencePriceIrr, 440000);
  assert.equal(cheapBuy.shouldCascadeUp, false);

  // Rule #3: P_buy > P_ref upgrades reference price and cascades upward
  const expBuy = evaluateAsymmetricPurchase({ qty: 100, refUnitIrr: 4650000, buyUnitIrr: 5200000 });
  assert.equal(expBuy.rule, 'EXPENSIVE_BUY_CASCADE_UP');
  assert.equal(expBuy.procurementMarginIrr, 0);
  assert.equal(expBuy.newReferencePriceIrr, 5200000);
  assert.equal(expBuy.shouldCascadeUp, true);

  // Dynamic USD/Gold index suggestion with +15% CRC buffer
  const dyn = calculateDynamicSuggestedPrice({
    baseCostIrr: 100000000,
    baseIndexValue: 640000,
    currentIndexValue: 960000,
    crcBufferPct: 15,
    marginPct: 30,
  });
  assert.equal(dyn.indexMultiplier, 1.5);
  assert.equal(dyn.indexedCostIrr, 150000000);
  assert.equal(dyn.bufferedCostIrr, 172500000);
  assert.equal(dyn.suggestedPriceIrr, 224250000);

  // BOM upward cascade delta
  const cascade = calculateBomCascadeDelta({
    oldKitBaseCostIrr: 82000000,
    partQtyPerKit: 2,
    oldPartUnitIrr: 380000,
    newPartUnitIrr: 480000,
    crcBufferPct: 15,
    marginPct: 32,
  });
  assert.equal(cascade.deltaCostIrr, 200000);
  assert.equal(cascade.newBaseCostIrr, 82200000);
});

test('Off-BOM Cash-Advance Debt Rollover math (GL 1300)', () => {
  const rollover = calculateCashAdvanceRollover({
    earnedPieceworkIrr: 50000000,
    penaltiesIrr: 0,
    priorDebtIrr: 20000000,
    newAdvanceIrr: 45000000,
  });
  assert.equal(rollover.netPayableIrr, 0);
  assert.equal(rollover.nextDebtRolloverIrr, 15000000);

  const settled = calculateCashAdvanceRollover({
    earnedPieceworkIrr: 50000000,
    penaltiesIrr: 150000,
    priorDebtIrr: 15000000,
    newAdvanceIrr: 0,
  });
  assert.equal(settled.netPayableIrr, 34850000);
  assert.equal(settled.nextDebtRolloverIrr, 0);
});
