import express from 'express';
import {
  db,
  getSystemSettingNum,
  insertAuditLog,
  postBalancedJournalEntry,
} from '../db.ts';
import { recordImmutableDiffAudit } from '../kernel/auditLogger.ts';
import { oxideEventBus } from '../kernel/eventBus.ts';
import type { AuthedRequest, RequireAuthMiddleware, RequirePermissionMiddleware } from './types.ts';

const VALID_ACCOUNT_TYPES = new Set(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'COGS', 'EXPENSE']);
const VALID_CHECK_STATUSES = new Set(['IN_SAFE', 'DEPOSITED', 'CLEARED', 'BOUNCED', 'ENDORSED']);

export function mountAccountingV2Routes(
  router: express.Router,
  requireAuth: RequireAuthMiddleware,
  requirePermission: RequirePermissionMiddleware
) {
  // Overview: Dynamic CoA Tree, Wallets, Sayadi Checks, True Kit Unit Costing, Fiscal Locks, Parties
  router.get(
    '/accounting/v2/overview',
    requireAuth,
    requirePermission('finance:view'),
    (_req, res) => {
      const coaTree = db
        .prepare(
          `SELECT a.code, a.name_fa AS nameFa, a.name_en AS nameEn,
                  a.type AS accountType, a.parent_code AS parentCode,
                  COALESCE(a.is_active, 1) AS isActive,
                  COALESCE(SUM(jl.debit_irr), 0) AS totalDebitIrr,
                  COALESCE(SUM(jl.credit_irr), 0) AS totalCreditIrr
           FROM accounts a
           LEFT JOIN journal_lines jl ON jl.account_code = a.code
           GROUP BY a.code
           ORDER BY a.code ASC`
        )
        .all() as unknown as Array<{
        code: string;
        nameFa: string;
        nameEn: string;
        accountType: string;
        parentCode: string | null;
        isActive: number;
        totalDebitIrr: number;
        totalCreditIrr: number;
      }>;

      const wallets = db
        .prepare(
          `SELECT id, code, wallet_type AS walletType, title_fa AS titleFa, title_en AS titleEn,
                  bank_name AS bankName, sheba_iban AS shebaIban, card_number AS cardNumber,
                  custodian_name AS custodianName, gl_account_code AS glAccountCode,
                  balance_irr AS balanceIrr, updated_at AS updatedAt
           FROM bank_petty_wallets
           ORDER BY wallet_type ASC, code ASC`
        )
        .all();

      const sayadiChecks = db
        .prepare(
          `SELECT id, direction, sayadi_id AS sayadiId, bank_name AS bankName,
                  party_name AS partyName, amount_irr AS amountIrr, due_date AS dueDate,
                  status, notes, created_by AS createdBy, created_at AS createdAt,
                  updated_at AS updatedAt
           FROM sayadi_checks
           ORDER BY due_date ASC`
        )
        .all();

      const fiscalLocks = db
        .prepare(
          `SELECT period_key AS periodKey, label_fa AS labelFa, label_en AS labelEn,
                  locked_by AS lockedBy, locked_at AS lockedAt
           FROM fiscal_period_locks
           ORDER BY period_key DESC`
        )
        .all();

      // True Kit Unit Costing & OEM Profitability Engine (MAC + Scrap + Piecework Labor + Rework vs Selling Price)
      const kits = db
        .prepare(
          `SELECT id, code, name_fa AS nameFa, name_en AS nameEn,
                  base_cost_toman AS baseCostToman, approved_price_toman AS approvedPriceToman
           FROM kits ORDER BY code ASC`
        )
        .all() as unknown as Array<{
        id: string;
        code: string;
        nameFa: string;
        nameEn: string;
        baseCostToman: number;
        approvedPriceToman: number;
      }>;

      const bomParts = db
        .prepare(
          `SELECT b.kit_id AS kitId, b.qty_per_board AS qtyPerBoard,
                  COALESCE(NULLIF(p.mac_irr, 0), p.unit_price_toman * 10) AS partMacIrr
           FROM kit_bom b
           JOIN stores_parts p ON p.part_code = b.part_code`
        )
        .all() as unknown as Array<{ kitId: string; qtyPerBoard: number; partMacIrr: number }>;

      const bomMacByKit = new Map<string, number>();
      for (const b of bomParts) {
        bomMacByKit.set(b.kitId, (bomMacByKit.get(b.kitId) || 0) + b.qtyPerBoard * b.partMacIrr);
      }

      // Average piecework labor per board from worker_metrics
      const laborAgg = db
        .prepare(
          `SELECT COALESCE(SUM(piecework_earned_toman), 0) AS earnedToman,
                  COALESCE(SUM(piecework_units), 0) AS units
           FROM worker_metrics`
        )
        .get() as { earnedToman: number; units: number };
      const avgPieceworkLaborIrr =
        laborAgg.units > 0 ? Math.round((laborAgg.earnedToman * 10) / laborAgg.units) : 2000000;

      // Average RMA rework overhead allocated per kit
      const rmaAgg = db
        .prepare(
          `SELECT kit_name_en AS kitNameEn, COALESCE(SUM(rework_cost_toman), 0) AS reworkToman, COUNT(*) AS cnt
           FROM rma_repairs GROUP BY kit_name_en`
        )
        .all() as unknown as Array<{ kitNameEn: string; reworkToman: number; cnt: number }>;

      const scrapBufferPct = getSystemSettingNum('default_inflation_buffer_pct', 15);
      const scrapRate = 0.03; // 3% workshop solder/ESD scrap inflation

      const kitCosting = kits.map((k) => {
        const bomMacIrr = Math.round(bomMacByKit.get(k.id) || k.baseCostToman * 10 * 0.72);
        const scrapInflationIrr = Math.round(bomMacIrr * scrapRate);
        const rmaMatch = rmaAgg.find((r) =>
          r.kitNameEn.toLowerCase().includes(k.code.split('-')[1]?.toLowerCase() || 'xxx')
        );
        const reworkAllocIrr = rmaMatch ? Math.round((rmaMatch.reworkToman * 10) / Math.max(25, rmaMatch.cnt * 10)) : 350000;
        const trueUnitCostIrr = bomMacIrr + scrapInflationIrr + avgPieceworkLaborIrr + reworkAllocIrr;
        const sellingPriceIrr = k.approvedPriceToman * 10;
        const grossProfitIrr = sellingPriceIrr - trueUnitCostIrr;
        const grossMarginPct =
          sellingPriceIrr > 0 ? Number(((grossProfitIrr / sellingPriceIrr) * 100).toFixed(1)) : 0;

        return {
          kitId: k.id,
          kitCode: k.code,
          nameFa: k.nameFa,
          nameEn: k.nameEn,
          bomMacIrr,
          scrapInflationIrr,
          pieceworkLaborIrr: avgPieceworkLaborIrr,
          reworkAllocIrr,
          trueUnitCostIrr,
          sellingPriceIrr,
          grossProfitIrr,
          grossMarginPct,
          inflationBufferPct: scrapBufferPct,
        };
      });

      const parties = db
        .prepare(
          `SELECT DISTINCT party_id AS partyId, COALESCE(party_type, 'PARTY') AS partyType
           FROM journal_lines
           WHERE party_id IS NOT NULL AND trim(party_id) != ''
           ORDER BY party_id ASC`
        )
        .all();

      res.json({
        coaTree: coaTree.map((a) => ({
          ...a,
          isActive: Boolean(a.isActive),
          netBalanceIrr:
            a.accountType === 'ASSET' || a.accountType === 'COGS' || a.accountType === 'EXPENSE'
              ? a.totalDebitIrr - a.totalCreditIrr
              : a.totalCreditIrr - a.totalDebitIrr,
        })),
        wallets,
        sayadiChecks,
        fiscalLocks,
        kitCosting,
        parties,
      });
    }
  );

  // Dynamic CoA: Add new account
  router.post(
    '/accounting/v2/accounts',
    requireAuth,
    requirePermission('finance:manage'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
      const nameFa = typeof req.body?.nameFa === 'string' ? req.body.nameFa.trim() : '';
      const nameEn = typeof req.body?.nameEn === 'string' ? req.body.nameEn.trim() : '';
      const accountType = typeof req.body?.accountType === 'string' ? req.body.accountType.toUpperCase() : '';
      const parentCode =
        typeof req.body?.parentCode === 'string' && req.body.parentCode.trim()
          ? req.body.parentCode.trim()
          : null;

      if (!/^[0-9]{4,6}$/.test(code) || !nameFa || !nameEn || !VALID_ACCOUNT_TYPES.has(accountType)) {
        res.status(400).json({
          errorFa: 'کد حساب ۴ تا ۶ رقمی، نام فارسی/انگلیسی و نوع حساب الزامی است.',
          errorEn: '4-6 digit code, bilingual name, and valid account type are required.',
        });
        return;
      }

      const dup = db.prepare('SELECT code FROM accounts WHERE code = ?').get(code);
      if (dup) {
        res.status(409).json({
          errorFa: 'این کد حساب قبلاً در کدینگ ثبت شده است.',
          errorEn: 'Account code already exists in Chart of Accounts.',
        });
        return;
      }

      const dbType = accountType === 'COGS' ? 'EXPENSE' : accountType;
      db.prepare(
        `INSERT INTO accounts (code, name_fa, name_en, type, parent_code, is_active)
         VALUES (?, ?, ?, ?, ?, 1)`
      ).run(code, nameFa, nameEn, dbType, parentCode);

      recordImmutableDiffAudit({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `افزودن حساب جدید به کدینگ: ${code} — ${nameFa}`,
        actionEn: `Added GL Account ${code} (${nameEn})`,
        target: `accounts/${code}`,
        severity: 'info',
        ipAddress: req.ip,
        after: { code, nameFa, nameEn, accountType, parentCode },
      });

      res.status(201).json({ ok: true, code });
    }
  );

  // Dynamic CoA: Toggle active/archive or rename
  router.patch(
    '/accounting/v2/accounts/:code',
    requireAuth,
    requirePermission('finance:manage'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const code = String(req.params.code);
      const existing = db.prepare('SELECT * FROM accounts WHERE code = ?').get(code) as
        | { code: string; name_fa: string; name_en: string; is_active: number }
        | undefined;
      if (!existing) {
        res.status(404).json({ errorFa: 'حساب یافت نشد.', errorEn: 'Account not found.' });
        return;
      }

      const nextActive =
        typeof req.body?.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : existing.is_active;
      const nextNameFa =
        typeof req.body?.nameFa === 'string' && req.body.nameFa.trim()
          ? req.body.nameFa.trim()
          : existing.name_fa;
      const nextNameEn =
        typeof req.body?.nameEn === 'string' && req.body.nameEn.trim()
          ? req.body.nameEn.trim()
          : existing.name_en;

      db.prepare('UPDATE accounts SET name_fa = ?, name_en = ?, is_active = ? WHERE code = ?').run(
        nextNameFa,
        nextNameEn,
        nextActive,
        code
      );

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `به‌روزرسانی حساب ${code} (${nextActive ? 'فعال' : 'بایگانی'})`,
        actionEn: `Updated GL Account ${code} (active=${Boolean(nextActive)})`,
        target: `accounts/${code}`,
        severity: 'info',
      });

      res.json({ ok: true });
    }
  );

  // Wallets: Create Bank / Safe / Petty Cash wallet
  router.post(
    '/accounting/v2/wallets',
    requireAuth,
    requirePermission('finance:manage'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const walletType = String(req.body?.walletType || 'PETTY_CASH').toUpperCase();
      const titleFa = typeof req.body?.titleFa === 'string' ? req.body.titleFa.trim() : '';
      const titleEn = typeof req.body?.titleEn === 'string' ? req.body.titleEn.trim() : '';
      const bankName = typeof req.body?.bankName === 'string' ? req.body.bankName.trim() : null;
      const shebaIban = typeof req.body?.shebaIban === 'string' ? req.body.shebaIban.trim() : null;
      const cardNumber = typeof req.body?.cardNumber === 'string' ? req.body.cardNumber.trim() : null;
      const custodianName = typeof req.body?.custodianName === 'string' ? req.body.custodianName.trim() : auth.user.fullNameEn;
      const balanceIrr = Math.max(0, Math.round(Number(req.body?.balanceIrr) || 0));

      if (!['BANK', 'SAFE', 'PETTY_CASH'].includes(walletType) || !titleFa || !titleEn) {
        res.status(400).json({ errorFa: 'اطلاعات کیف‌پول / حساب بانکی ناقص است.', errorEn: 'Invalid wallet payload.' });
        return;
      }

      const id = `WAL-${Date.now().toString().slice(-5)}`;
      const code = `${walletType.slice(0, 3)}-${Date.now().toString().slice(-4)}`;
      const glAccountCode = walletType === 'BANK' ? '1010' : walletType === 'SAFE' ? '1020' : '1030';

      db.prepare(
        `INSERT INTO bank_petty_wallets (
          id, code, wallet_type, title_fa, title_en, bank_name, sheba_iban, card_number,
          custodian_name, gl_account_code, balance_irr, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        code,
        walletType,
        titleFa,
        titleEn,
        bankName,
        shebaIban,
        cardNumber,
        custodianName,
        glAccountCode,
        balanceIrr,
        new Date().toISOString()
      );

      res.status(201).json({ ok: true, id, code });
    }
  );

  // Wallets: 1-Click Petty Cash / Safe Replenishment Voucher (Dr Target GL 1030/1020, Cr Primary Bank 1010)
  router.post(
    '/accounting/v2/wallets/:id/replenish',
    requireAuth,
    requirePermission('finance:manage'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const walletId = String(req.params.id);
      const amountIrr = Math.round(Number(req.body?.amountIrr) || 0);
      const memo =
        typeof req.body?.memo === 'string' && req.body.memo.trim()
          ? req.body.memo.trim().slice(0, 180)
          : 'Petty Cash Replenishment Voucher';

      if (amountIrr <= 0) {
        res.status(400).json({ errorFa: 'مبلغ شارژ تنخواه باید مثبت باشد.', errorEn: 'Replenishment amount must be positive.' });
        return;
      }

      const target = db.prepare('SELECT * FROM bank_petty_wallets WHERE id = ?').get(walletId) as
        | { id: string; title_en: string; custodian_name: string | null; gl_account_code: string; balance_irr: number }
        | undefined;
      if (!target) {
        res.status(404).json({ errorFa: 'حساب تنخواه یافت نشد.', errorEn: 'Wallet not found.' });
        return;
      }

      const sourceBank = db
        .prepare("SELECT id, balance_irr FROM bank_petty_wallets WHERE wallet_type = 'BANK' ORDER BY balance_irr DESC LIMIT 1")
        .get() as { id: string; balance_irr: number } | undefined;

      try {
        const jeId = postBalancedJournalEntry({
          voucherType: 'PETTY_CASH_REPLENISH',
          referenceNo: target.id,
          memo: `${memo} -> ${target.title_en}`,
          createdBy: auth.user.fullNameEn,
          lines: [
            {
              accountCode: target.gl_account_code || '1030',
              partyType: 'CUSTODIAN',
              partyId: target.custodian_name || target.title_en,
              debitIrr: amountIrr,
              creditIrr: 0,
            },
            {
              accountCode: '1010',
              partyType: 'BANK',
              partyId: sourceBank?.id || 'Primary Bank',
              debitIrr: 0,
              creditIrr: amountIrr,
            },
          ],
        });

        const now = new Date().toISOString();
        db.prepare('UPDATE bank_petty_wallets SET balance_irr = balance_irr + ?, updated_at = ? WHERE id = ?').run(
          amountIrr,
          now,
          target.id
        );
        if (sourceBank && sourceBank.id !== target.id) {
          db.prepare('UPDATE bank_petty_wallets SET balance_irr = balance_irr - ?, updated_at = ? WHERE id = ?').run(
            amountIrr,
            now,
            sourceBank.id
          );
        }

        res.json({ ok: true, journalEntryId: jeId });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Replenishment failed';
        const status = msg.startsWith('FISCAL_PERIOD_LOCKED') ? 423 : 400;
        res.status(status).json({
          errorFa: status === 423 ? 'دوره مالی جاری قفل شده است.' : 'خطا در صدور سند شارژ تنخواه.',
          errorEn: msg,
        });
      }
    }
  );

  // Sayadi Checks: Register Iranian Post-Dated Check
  router.post(
    '/accounting/v2/checks',
    requireAuth,
    requirePermission('finance:manage'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const direction = String(req.body?.direction || 'RECEIVABLE').toUpperCase();
      const sayadiId = typeof req.body?.sayadiId === 'string' ? req.body.sayadiId.replace(/\D/g, '') : '';
      const bankName = typeof req.body?.bankName === 'string' ? req.body.bankName.trim() : '';
      const partyName = typeof req.body?.partyName === 'string' ? req.body.partyName.trim() : '';
      const amountIrr = Math.round(Number(req.body?.amountIrr) || 0);
      const dueDate = typeof req.body?.dueDate === 'string' ? req.body.dueDate.trim() : '';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 240) : null;

      if (
        !['RECEIVABLE', 'PAYABLE'].includes(direction) ||
        sayadiId.length !== 16 ||
        !bankName ||
        !partyName ||
        amountIrr <= 0 ||
        !dueDate
      ) {
        res.status(400).json({
          errorFa: 'شناسه ۱۶ رقمی صیادی، بانک، طرف‌حساب، مبلغ و سررسید الزامی است.',
          errorEn: '16-digit Sayadi ID, bank, party, positive amount (IRR), and due date are required.',
        });
        return;
      }

      const dup = db.prepare('SELECT id FROM sayadi_checks WHERE sayadi_id = ?').get(sayadiId);
      if (dup) {
        res.status(409).json({ errorFa: 'این شناسه صیادی قبلاً ثبت شده است.', errorEn: 'Duplicate Sayadi ID.' });
        return;
      }

      const id = `CHK-${Date.now().toString().slice(-5)}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO sayadi_checks (
          id, direction, sayadi_id, bank_name, party_name, amount_irr, due_date, status, notes, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'IN_SAFE', ?, ?, ?, ?)`
      ).run(id, direction, sayadiId, bankName, partyName, amountIrr, dueDate, notes, auth.user.fullNameEn, now, now);

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `ثبت چک صیادی ${direction === 'RECEIVABLE' ? 'دریافتنی' : 'پرداختنی'} (${sayadiId}) — ${partyName}`,
        actionEn: `Registered ${direction} Sayadi check ${sayadiId} (${partyName})`,
        target: `checks/${id}`,
        severity: 'info',
      });

      res.status(201).json({ ok: true, id });
    }
  );

  // Sayadi Checks: Update status (Posts balanced GL settlement when marked CLEARED)
  router.patch(
    '/accounting/v2/checks/:id/status',
    requireAuth,
    requirePermission('finance:manage'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const id = String(req.params.id);
      const nextStatus = String(req.body?.status || '').toUpperCase();

      if (!VALID_CHECK_STATUSES.has(nextStatus)) {
        res.status(400).json({ errorFa: 'وضعیت چک نامعتبر است.', errorEn: 'Invalid Sayadi check status.' });
        return;
      }

      const chk = db.prepare('SELECT * FROM sayadi_checks WHERE id = ?').get(id) as
        | {
            id: string;
            direction: 'RECEIVABLE' | 'PAYABLE';
            sayadi_id: string;
            party_name: string;
            amount_irr: number;
            status: string;
          }
        | undefined;
      if (!chk) {
        res.status(404).json({ errorFa: 'چک یافت نشد.', errorEn: 'Sayadi check not found.' });
        return;
      }

      let journalEntryId: string | null = null;
      if (nextStatus === 'CLEARED' && chk.status !== 'CLEARED') {
        try {
          journalEntryId = postBalancedJournalEntry({
            voucherType: 'SAYADI_CLEAR',
            referenceNo: chk.sayadi_id,
            memo: `Sayadi Check Cleared (${chk.direction}) — ${chk.party_name}`,
            createdBy: auth.user.fullNameEn,
            lines:
              chk.direction === 'RECEIVABLE'
                ? [
                    { accountCode: '1010', partyType: 'VIP_CLIENT', partyId: chk.party_name, debitIrr: chk.amount_irr, creditIrr: 0 },
                    { accountCode: '1150', partyType: 'VIP_CLIENT', partyId: chk.party_name, debitIrr: 0, creditIrr: chk.amount_irr },
                  ]
                : [
                    { accountCode: '2050', partyType: 'SUPPLIER', partyId: chk.party_name, debitIrr: chk.amount_irr, creditIrr: 0 },
                    { accountCode: '1010', partyType: 'SUPPLIER', partyId: chk.party_name, debitIrr: 0, creditIrr: chk.amount_irr },
                  ],
          });

          const primaryBank = db
            .prepare("SELECT id FROM bank_petty_wallets WHERE wallet_type = 'BANK' ORDER BY id ASC LIMIT 1")
            .get() as { id: string } | undefined;
          if (primaryBank) {
            const delta = chk.direction === 'RECEIVABLE' ? chk.amount_irr : -chk.amount_irr;
            db.prepare('UPDATE bank_petty_wallets SET balance_irr = balance_irr + ?, updated_at = ? WHERE id = ?').run(
              delta,
              new Date().toISOString(),
              primaryBank.id
            );
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'GL posting error';
          const code = msg.startsWith('FISCAL_PERIOD_LOCKED') ? 423 : 400;
          res.status(code).json({
            errorFa: code === 423 ? 'دوره مالی قفل شده است.' : 'خطا در ثبت سند پاس شدن چک.',
            errorEn: msg,
          });
          return;
        }
      }

      db.prepare('UPDATE sayadi_checks SET status = ?, updated_at = ? WHERE id = ?').run(
        nextStatus,
        new Date().toISOString(),
        id
      );

      oxideEventBus.emit('accounting:check_updated', {
        entityId: id,
        actor: auth.user.fullNameEn,
        summary: `${chk.sayadi_id} -> ${nextStatus}`,
      });

      res.json({ ok: true, status: nextStatus, journalEntryId });
    }
  );

  // Detailed Party Statement (گردش حساب تفصیلی اشخاص) with running balance
  router.get(
    '/accounting/v2/party-statement',
    requireAuth,
    requirePermission('finance:view'),
    (req, res) => {
      const partyId = typeof req.query.partyId === 'string' ? req.query.partyId.trim() : '';
      if (!partyId) {
        res.status(400).json({ errorFa: 'نام شخص / طرف‌حساب را انتخاب کنید.', errorEn: 'partyId query parameter is required.' });
        return;
      }

      const rows = db
        .prepare(
          `SELECT je.id AS journalId, je.posting_date AS postingDate, je.voucher_type AS voucherType,
                  je.reference_no AS referenceNo, je.memo,
                  jl.account_code AS accountCode, a.name_fa AS accountNameFa, a.name_en AS accountNameEn,
                  jl.debit_irr AS debitIrr, jl.credit_irr AS creditIrr
           FROM journal_lines jl
           JOIN journal_entries je ON je.id = jl.journal_entry_id
           LEFT JOIN accounts a ON a.code = jl.account_code
           WHERE lower(jl.party_id) = lower(?)
           ORDER BY je.posting_date ASC, jl.id ASC`
        )
        .all(partyId) as unknown as Array<{
        journalId: string;
        postingDate: string;
        voucherType: string;
        referenceNo: string | null;
        memo: string;
        accountCode: string;
        accountNameFa: string | null;
        accountNameEn: string | null;
        debitIrr: number;
        creditIrr: number;
      }>;

      let runningBalanceIrr = 0;
      let totalDebitIrr = 0;
      let totalCreditIrr = 0;
      const lines = rows.map((r) => {
        totalDebitIrr += r.debitIrr;
        totalCreditIrr += r.creditIrr;
        runningBalanceIrr += r.debitIrr - r.creditIrr;
        return { ...r, runningBalanceIrr };
      });

      res.json({
        partyId,
        totalDebitIrr,
        totalCreditIrr,
        closingBalanceIrr: runningBalanceIrr,
        lines,
      });
    }
  );

  // Fiscal Period Lock / Unlock (prevents backdated journal postings)
  router.post(
    '/accounting/v2/periods/lock',
    requireAuth,
    requirePermission('finance:manage'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const periodKey = typeof req.body?.periodKey === 'string' ? req.body.periodKey.trim() : '';
      if (!/^\d{4}-\d{2}$/.test(periodKey)) {
        res.status(400).json({ errorFa: 'فرمت دوره باید YYYY-MM باشد.', errorEn: 'periodKey must be YYYY-MM.' });
        return;
      }
      const labelFa = typeof req.body?.labelFa === 'string' && req.body.labelFa.trim() ? req.body.labelFa.trim() : `دوره مالی ${periodKey}`;
      const labelEn = typeof req.body?.labelEn === 'string' && req.body.labelEn.trim() ? req.body.labelEn.trim() : `Fiscal Month ${periodKey}`;

      db.prepare(
        `INSERT OR REPLACE INTO fiscal_period_locks (period_key, label_fa, label_en, locked_by, locked_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(periodKey, labelFa, labelEn, auth.user.fullNameEn, new Date().toISOString());

      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `بستن و قفل دوره مالی ${periodKey}`,
        actionEn: `Locked fiscal period ${periodKey}`,
        target: `fiscal/${periodKey}`,
        severity: 'warning',
      });

      res.status(201).json({ ok: true, periodKey });
    }
  );

  router.delete(
    '/accounting/v2/periods/:periodKey',
    requireAuth,
    requirePermission('finance:manage'),
    (req: AuthedRequest, res) => {
      const auth = req.auth!;
      const periodKey = String(req.params.periodKey);
      db.prepare('DELETE FROM fiscal_period_locks WHERE period_key = ?').run(periodKey);
      insertAuditLog({
        actorName: auth.user.fullNameEn,
        actorRole: auth.effectiveRole,
        actionFa: `بازگشایی دوره مالی ${periodKey}`,
        actionEn: `Unlocked fiscal period ${periodKey}`,
        target: `fiscal/${periodKey}`,
        severity: 'warning',
      });
      res.json({ ok: true });
    }
  );
}
