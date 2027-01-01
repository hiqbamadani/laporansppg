import type {
  Allocation,
  Kitchen,
  KoperasiCalcType,
  KoperasiIncome,
  KoperasiOps,
  Recipient,
  RecipientSummary,
  TransferLog,
} from '../types/sppg';

export const KOPERASI_OPS_INCENTIVE_DEFS: {
  id: string;
  name: string;
  roleLabel: string;
  sortOrder: number;
}[] = [
  { id: 'insentif_ka_sppg', name: 'Insentif KA SPPG', roleLabel: 'Insentif Operasional', sortOrder: 101 },
  { id: 'insentif_ag', name: 'Insentif AG', roleLabel: 'Insentif Operasional', sortOrder: 102 },
  { id: 'insentif_ak', name: 'Insentif AK', roleLabel: 'Insentif Operasional', sortOrder: 103 },
  { id: 'insentif_aslap', name: 'Insentif Aslap', roleLabel: 'Insentif Operasional', sortOrder: 104 },
  { id: 'tim_operasional', name: 'Tim Operasional', roleLabel: 'Tim Operasional', sortOrder: 105 },
];

export const KOPERASI_OPS_INCENTIVE_KEYS = new Set(KOPERASI_OPS_INCENTIVE_DEFS.map((d) => d.id));

export interface KoperasiOpsRow {
  itemKey: string;
  name: string;
  calcType: KoperasiCalcType;
  isMixed?: boolean;
  sortOrder: number;
  note: string;
  byKitchen: Record<
    string,
    {
      docId?: string;
      calcType: KoperasiCalcType;
      value: number; // percent or fixed Rp
      computedAmount: number;
      note: string;
    }
  >;
  totalAmount: number;
}

export interface KoperasiHistoryData {
  incomes: KoperasiIncome[];
  opsEntries: KoperasiOps[];
  allocations: Allocation[];
  transfers: TransferLog[];
}

export interface CarryoverEntry {
  total: number; // + = kurang bayar (menambah hak bulan berikutnya), - = lebih bayar (mengurangi hak bulan berikutnya)
  byKitchen: Record<string, number>;
  sourceMonth: string;
}

export interface KoperasiCarryoverMap {
  partner: Record<string, CarryoverEntry>;
  ops: Record<string, CarryoverEntry>;
}

export function computeKoperasiSummary(
  kitchens: Kitchen[],
  recipients: Recipient[],
  allocations: Allocation[],
  incomes: KoperasiIncome[],
  opsEntries: KoperasiOps[],
  transfers: TransferLog[],
  carryover?: KoperasiCarryoverMap,
): {
  incomeByKitchen: Record<string, { amountTotal: number; activeDays: number }>;
  opsTotalByKitchen: Record<string, number>;
  netByKitchen: Record<string, number>;
  netRevenueAdapter: Record<string, { pmTotal: number; amountTotal: number; activeDays: number }>;
  opsRows: KoperasiOpsRow[];
  totalIncome: number;
  totalOps: number;
  totalNetAvailable: number;
  totalNetEntitlement: number;
  totalTransferred: number;
  totalRemaining: number;
  recipientSummaries: RecipientSummary[];
  opsIncentiveRecipients: Recipient[];
  opsIncentiveSummaries: RecipientSummary[];
  opsIncentiveTotals: {
    totalBase: number;
    totalNetEntitlement: number;
    totalTransferred: number;
    totalRemaining: number;
  };
  allocationsByKitchen: Record<string, Allocation[]>;
  percentageTotalByKitchen: Record<string, number>;
} {
  // 1. Aggregate gross Koperasi income per kitchen
  const incomeByKitchen: Record<string, { amountTotal: number; activeDays: number }> = {};
  for (const k of kitchens) {
    incomeByKitchen[k.id] = { amountTotal: 0, activeDays: 0 };
  }

  let totalIncome = 0;
  for (const inc of incomes) {
    if (!incomeByKitchen[inc.kitchenId]) {
      incomeByKitchen[inc.kitchenId] = { amountTotal: 0, activeDays: 0 };
    }
    incomeByKitchen[inc.kitchenId].amountTotal += inc.amount;
    if (inc.amount > 0) {
      incomeByKitchen[inc.kitchenId].activeDays += 1;
    }
    totalIncome += inc.amount;
  }

  // 2. Group operational deduction rows across kitchens
  const opsMap = new Map<string, KoperasiOpsRow>();
  for (const op of opsEntries) {
    if (!opsMap.has(op.itemKey)) {
      opsMap.set(op.itemKey, {
        itemKey: op.itemKey,
        name: op.name,
        calcType: op.calcType,
        sortOrder: op.sortOrder,
        note: op.note,
        byKitchen: {},
        totalAmount: 0,
      });
    }
    const row = opsMap.get(op.itemKey)!;
    if (op.sortOrder < row.sortOrder) row.sortOrder = op.sortOrder;
    const baseIncome = incomeByKitchen[op.kitchenId]?.amountTotal ?? 0;
    const computedAmount =
      op.calcType === 'percent' ? Math.round((baseIncome * op.value) / 100) : Math.round(op.value);
    row.byKitchen[op.kitchenId] = {
      docId: op.id,
      calcType: op.calcType,
      value: op.value,
      computedAmount,
      note: op.note,
    };
  }

  const opsRows = Array.from(opsMap.values()).sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
  );

  const opsTotalByKitchen: Record<string, number> = {};
  const netByKitchen: Record<string, number> = {};
  const netRevenueAdapter: Record<string, { pmTotal: number; amountTotal: number; activeDays: number }> = {};

  for (const k of kitchens) {
    opsTotalByKitchen[k.id] = 0;
  }

  let totalOps = 0;
  for (const row of opsRows) {
    let rowSum = 0;
    let hasPercent = false;
    let hasFixed = false;
    for (const k of kitchens) {
      const cell = row.byKitchen[k.id];
      const amt = cell?.computedAmount ?? 0;
      if (cell) {
        if (cell.calcType === 'percent') hasPercent = true;
        else hasFixed = true;
      }
      rowSum += amt;
      opsTotalByKitchen[k.id] = (opsTotalByKitchen[k.id] ?? 0) + amt;
    }
    row.isMixed = hasPercent && hasFixed;
    if (hasFixed && !hasPercent) row.calcType = 'fixed';
    else if (hasPercent && !hasFixed) row.calcType = 'percent';
    row.totalAmount = rowSum;
    totalOps += rowSum;
  }

  let totalNetAvailable = 0;
  for (const k of kitchens) {
    const inc = incomeByKitchen[k.id]?.amountTotal ?? 0;
    const ops = opsTotalByKitchen[k.id] ?? 0;
    const net = inc - ops;
    netByKitchen[k.id] = net;
    netRevenueAdapter[k.id] = {
      pmTotal: 0,
      amountTotal: Math.max(0, net),
      activeDays: incomeByKitchen[k.id]?.activeDays ?? 0,
    };
    totalNetAvailable += net;
  }

  // 3. Allocations & profit-sharing per partner based on SISA PEND. (netByKitchen)
  const allocationsByKitchen: Record<string, Allocation[]> = {};
  const percentageTotalByKitchen: Record<string, number> = {};
  for (const k of kitchens) {
    allocationsByKitchen[k.id] = [];
    percentageTotalByKitchen[k.id] = 0;
  }

  for (const alloc of allocations) {
    if (!allocationsByKitchen[alloc.kitchenId]) {
      allocationsByKitchen[alloc.kitchenId] = [];
      percentageTotalByKitchen[alloc.kitchenId] = 0;
    }
    allocationsByKitchen[alloc.kitchenId].push(alloc);
    percentageTotalByKitchen[alloc.kitchenId] += Number(alloc.percentage) || 0;
  }

  for (const key of Object.keys(allocationsByKitchen)) {
    allocationsByKitchen[key].sort(
      (a, b) => a.sortOrder - b.sortOrder || a.recipientName.localeCompare(b.recipientName),
    );
    percentageTotalByKitchen[key] = Math.round(percentageTotalByKitchen[key] * 100) / 100;
  }

  const summaryMap = new Map<string, RecipientSummary>();
  for (const r of recipients) {
    summaryMap.set(r.id, {
      recipient: r,
      byKitchen: {},
      baseEntitlement: 0,
      adjustmentAdd: 0,
      adjustmentSub: 0,
      netEntitlement: 0,
      transferred: 0,
      remaining: 0,
      transferCount: 0,
      status: 'kosong',
    });
  }

  for (const alloc of allocations) {
    const recSummary = summaryMap.get(alloc.recipientId);
    if (!recSummary) continue;
    const netBase = Math.max(0, netByKitchen[alloc.kitchenId] ?? 0);
    const share = Math.round((netBase * alloc.percentage) / 100);
    recSummary.byKitchen[alloc.kitchenId] = {
      percentage: alloc.percentage,
      share,
      adjustmentAdd: 0,
      adjustmentSub: 0,
      transferred: 0,
      remaining: share,
    };
    recSummary.baseEntitlement += share;
  }

  for (const tx of transfers) {
    const recSummary = summaryMap.get(tx.recipientId);
    if (!recSummary) continue;
    const scopedKitchen =
      tx.kitchenScope && tx.kitchenScope !== 'all' ? tx.kitchenScope : null;
    if (scopedKitchen && !recSummary.byKitchen[scopedKitchen]) {
      recSummary.byKitchen[scopedKitchen] = {
        percentage: 0,
        share: 0,
        adjustmentAdd: 0,
        adjustmentSub: 0,
        transferred: 0,
        remaining: 0,
      };
    }

    if (tx.entryType === 'adjustment_add') {
      recSummary.adjustmentAdd += tx.amount;
      if (scopedKitchen) recSummary.byKitchen[scopedKitchen].adjustmentAdd += tx.amount;
    } else if (tx.entryType === 'adjustment_sub') {
      recSummary.adjustmentSub += tx.amount;
      if (scopedKitchen) recSummary.byKitchen[scopedKitchen].adjustmentSub += tx.amount;
    } else {
      recSummary.transferred += tx.amount;
      recSummary.transferCount += 1;
      if (scopedKitchen) recSummary.byKitchen[scopedKitchen].transferred += tx.amount;
    }
  }

  // Apply automatic carryover from previous months into Tambahan / Kurang
  const applyCarryover = (
    map: Map<string, RecipientSummary>,
    entries: Record<string, CarryoverEntry> | undefined,
  ) => {
    if (!entries) return;
    for (const [recId, c] of Object.entries(entries)) {
      const recSummary = map.get(recId);
      if (!recSummary || c.total === 0) continue;
      recSummary.carryover = c.total;
      recSummary.carryoverSourceMonth = c.sourceMonth;
      if (c.total > 0) {
        recSummary.adjustmentAdd += c.total;
      } else {
        recSummary.adjustmentSub += Math.abs(c.total);
      }
      for (const [kId, kAmt] of Object.entries(c.byKitchen)) {
        if (kAmt === 0) continue;
        if (!recSummary.byKitchen[kId]) {
          recSummary.byKitchen[kId] = {
            percentage: 0,
            share: 0,
            adjustmentAdd: 0,
            adjustmentSub: 0,
            transferred: 0,
            remaining: 0,
          };
        }
        if (kAmt > 0) {
          recSummary.byKitchen[kId].adjustmentAdd += kAmt;
        } else {
          recSummary.byKitchen[kId].adjustmentSub += Math.abs(kAmt);
        }
      }
    }
  };

  applyCarryover(summaryMap, carryover?.partner);

  const finalizeSummaries = (map: Map<string, RecipientSummary>) => {
    let sumBase = 0;
    let sumNet = 0;
    let sumTf = 0;
    let sumRem = 0;

    const list = Array.from(map.values()).map((s) => {
      for (const kId of Object.keys(s.byKitchen)) {
        const part = s.byKitchen[kId];
        part.remaining = part.share + part.adjustmentAdd - part.adjustmentSub - part.transferred;
      }
      const netEntitlement = s.baseEntitlement + s.adjustmentAdd - s.adjustmentSub;
      const remaining = netEntitlement - s.transferred;
      let status: RecipientSummary['status'] = 'kosong';
      if (remaining < 0) {
        status = 'lebih';
      } else if (netEntitlement <= 0 && s.transferred <= 0) {
        status = 'kosong';
      } else if (remaining === 0 && netEntitlement > 0) {
        status = 'lunas';
      } else if (s.transferred > 0) {
        status = 'sebagian';
      } else {
        status = 'belum';
      }

      sumBase += s.baseEntitlement;
      sumNet += netEntitlement;
      sumTf += s.transferred;
      sumRem += remaining;

      return {
        ...s,
        netEntitlement,
        remaining,
        status,
      };
    });

    list.sort(
      (a, b) => a.recipient.sortOrder - b.recipient.sortOrder || a.recipient.name.localeCompare(b.recipient.name),
    );

    return { list, sumBase, sumNet, sumTf, sumRem };
  };

  const partnerFinal = finalizeSummaries(summaryMap);

  // 4. Operational Incentives transferable summaries (KA SPPG, AG, AK, Aslap)
  const opsIncentiveRecipients: Recipient[] = KOPERASI_OPS_INCENTIVE_DEFS.map((def) => {
    const matchedRow = opsRows.find((r) => r.itemKey === def.id);
    const existingRec = recipients.find((r) => r.id === def.id);
    return (
      existingRec ?? {
        id: def.id,
        ownerId: '',
        name: matchedRow?.name || def.name,
        roleLabel: def.roleLabel,
        bankName: '',
        accountNumber: '',
        accountHolder: '',
        notes: 'Insentif dari Pendapatan Koperasi',
        sortOrder: def.sortOrder,
        isActive: true,
      }
    );
  });

  const opsSummaryMap = new Map<string, RecipientSummary>();
  for (const r of opsIncentiveRecipients) {
    const row = opsRows.find((o) => o.itemKey === r.id);
    const byKitchen: RecipientSummary['byKitchen'] = {};
    let baseEntitlement = 0;

    for (const k of kitchens) {
      const cell = row?.byKitchen[k.id];
      const share = cell?.computedAmount ?? 0;
      const pct = cell?.calcType === 'percent' ? cell?.value ?? 0 : 0;
      byKitchen[k.id] = {
        percentage: pct,
        share,
        adjustmentAdd: 0,
        adjustmentSub: 0,
        transferred: 0,
        remaining: share,
      };
      baseEntitlement += share;
    }

    opsSummaryMap.set(r.id, {
      recipient: r,
      byKitchen,
      baseEntitlement,
      adjustmentAdd: 0,
      adjustmentSub: 0,
      netEntitlement: baseEntitlement,
      transferred: 0,
      remaining: baseEntitlement,
      transferCount: 0,
      status: 'kosong',
    });
  }

  for (const tx of transfers) {
    const recSummary = opsSummaryMap.get(tx.recipientId);
    if (!recSummary) continue;
    const scopedKitchen =
      tx.kitchenScope && tx.kitchenScope !== 'all' ? tx.kitchenScope : null;
    if (scopedKitchen && !recSummary.byKitchen[scopedKitchen]) {
      recSummary.byKitchen[scopedKitchen] = {
        percentage: 0,
        share: 0,
        adjustmentAdd: 0,
        adjustmentSub: 0,
        transferred: 0,
        remaining: 0,
      };
    }

    if (tx.entryType === 'adjustment_add') {
      recSummary.adjustmentAdd += tx.amount;
      if (scopedKitchen) recSummary.byKitchen[scopedKitchen].adjustmentAdd += tx.amount;
    } else if (tx.entryType === 'adjustment_sub') {
      recSummary.adjustmentSub += tx.amount;
      if (scopedKitchen) recSummary.byKitchen[scopedKitchen].adjustmentSub += tx.amount;
    } else {
      recSummary.transferred += tx.amount;
      recSummary.transferCount += 1;
      if (scopedKitchen) recSummary.byKitchen[scopedKitchen].transferred += tx.amount;
    }
  }

  applyCarryover(opsSummaryMap, carryover?.ops);

  const opsFinal = finalizeSummaries(opsSummaryMap);

  return {
    incomeByKitchen,
    opsTotalByKitchen,
    netByKitchen,
    netRevenueAdapter,
    opsRows,
    totalIncome,
    totalOps,
    totalNetAvailable,
    totalNetEntitlement: partnerFinal.sumNet,
    totalTransferred: partnerFinal.sumTf,
    totalRemaining: partnerFinal.sumRem,
    recipientSummaries: partnerFinal.list,
    opsIncentiveRecipients,
    opsIncentiveSummaries: opsFinal.list,
    opsIncentiveTotals: {
      totalBase: opsFinal.sumBase,
      totalNetEntitlement: opsFinal.sumNet,
      totalTransferred: opsFinal.sumTf,
      totalRemaining: opsFinal.sumRem,
    },
    allocationsByKitchen,
    percentageTotalByKitchen,
  };
}

export function computeCarryoverFromHistory(
  kitchens: Kitchen[],
  recipients: Recipient[],
  targetMonthKey: string,
  history: KoperasiHistoryData,
): KoperasiCarryoverMap {
  const monthSet = new Set<string>();
  for (const item of history.incomes) if (item.monthKey < targetMonthKey) monthSet.add(item.monthKey);
  for (const item of history.opsEntries) if (item.monthKey < targetMonthKey) monthSet.add(item.monthKey);
  for (const item of history.allocations) if (item.monthKey < targetMonthKey) monthSet.add(item.monthKey);
  for (const item of history.transfers) if (item.monthKey < targetMonthKey) monthSet.add(item.monthKey);

  const months = Array.from(monthSet).sort();
  if (months.length === 0) {
    return { partner: {}, ops: {} };
  }

  const partnerCarry: Record<string, CarryoverEntry> = {};
  const opsCarry: Record<string, CarryoverEntry> = {};

  const buildNextCarry = (
    summaries: RecipientSummary[],
    monthTransfers: TransferLog[],
    prevCarry: Record<string, CarryoverEntry>,
    mKey: string,
  ): Record<string, CarryoverEntry> => {
    const next: Record<string, CarryoverEntry> = {};
    for (const s of summaries) {
      if (s.remaining === 0) continue;
      const recId = s.recipient.id;
      const prev = prevCarry[recId];
      const recTxs = monthTransfers.filter((tx) => tx.recipientId === recId);
      const hasAllScopeTx = recTxs.some((tx) => !tx.kitchenScope || tx.kitchenScope === 'all');
      const prevKitchenSum = prev
        ? Object.values(prev.byKitchen).reduce((acc, v) => acc + v, 0)
        : 0;
      const prevKitchenClean = !prev || prevKitchenSum === prev.total;

      const byKitchen: Record<string, number> = {};
      if (!hasAllScopeTx && prevKitchenClean) {
        let sum = 0;
        for (const [kId, part] of Object.entries(s.byKitchen)) {
          if (part.remaining !== 0) {
            byKitchen[kId] = part.remaining;
            sum += part.remaining;
          }
        }
        // Keep kitchen attribution only if exact sum matches recipient total
        if (sum !== s.remaining) {
          for (const kId of Object.keys(byKitchen)) delete byKitchen[kId];
        }
      }

      const hadActivity = s.baseEntitlement > 0 || s.transferred > 0 || recTxs.length > 0;
      next[recId] = {
        total: s.remaining,
        byKitchen,
        sourceMonth: hadActivity ? mKey : prev?.sourceMonth || mKey,
      };
    }
    return next;
  };

  for (const mKey of months) {
    const mIncomes = history.incomes.filter((i) => i.monthKey === mKey);
    const mOps = history.opsEntries.filter((o) => o.monthKey === mKey);
    const mAllocs = history.allocations.filter((a) => a.monthKey === mKey);
    const mTxs = history.transfers.filter((t) => t.monthKey === mKey);

    const mSummary = computeKoperasiSummary(kitchens, recipients, mAllocs, mIncomes, mOps, mTxs, {
      partner: partnerCarry,
      ops: opsCarry,
    });

    const nextPartner = buildNextCarry(mSummary.recipientSummaries, mTxs, partnerCarry, mKey);
    const nextOps = buildNextCarry(mSummary.opsIncentiveSummaries, mTxs, opsCarry, mKey);

    for (const k of Object.keys(partnerCarry)) delete partnerCarry[k];
    Object.assign(partnerCarry, nextPartner);

    for (const k of Object.keys(opsCarry)) delete opsCarry[k];
    Object.assign(opsCarry, nextOps);
  }

  return { partner: partnerCarry, ops: opsCarry };
}
