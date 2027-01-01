import type {
  Allocation,
  BgnFund,
  DailyEntry,
  Kitchen,
  Recipient,
  RecipientSummary,
  TransferLog,
} from '../types/sppg';

export interface SppgHistoryData {
  allocations: Allocation[];
  dailyEntries: DailyEntry[];
  transfers: TransferLog[];
  bgnFunds: BgnFund[];
}

export interface SppgCarryoverEntry {
  total: number; // + = kurang bayar (ditambahkan ke bulan berikutnya), - = lebih bayar (dikurangi di bulan berikutnya)
  byKitchen: Record<string, number>;
  sourceMonth: string;
}

export function computeMonthlySummaries(
  kitchens: Kitchen[],
  recipients: Recipient[],
  allocations: Allocation[],
  dailyEntries: DailyEntry[],
  transfers: TransferLog[],
  carryover?: Record<string, SppgCarryoverEntry>,
): {
  revenueByKitchen: Record<string, { pmTotal: number; amountTotal: number; activeDays: number }>;
  totalPm: number;
  totalRevenue: number;
  totalNetEntitlement: number;
  totalTransferred: number;
  totalRemaining: number;
  recipientSummaries: RecipientSummary[];
  allocationsByKitchen: Record<string, Allocation[]>;
  percentageTotalByKitchen: Record<string, number>;
} {
  const revenueByKitchen: Record<string, { pmTotal: number; amountTotal: number; activeDays: number }> = {};
  for (const k of kitchens) {
    revenueByKitchen[k.id] = { pmTotal: 0, amountTotal: 0, activeDays: 0 };
  }

  let totalPm = 0;
  let totalRevenue = 0;
  for (const entry of dailyEntries) {
    if (!revenueByKitchen[entry.kitchenId]) {
      revenueByKitchen[entry.kitchenId] = { pmTotal: 0, amountTotal: 0, activeDays: 0 };
    }
    revenueByKitchen[entry.kitchenId].pmTotal += entry.pmCount;
    revenueByKitchen[entry.kitchenId].amountTotal += entry.totalAmount;
    if (entry.pmCount > 0) {
      revenueByKitchen[entry.kitchenId].activeDays += 1;
    }
    totalPm += entry.pmCount;
    totalRevenue += entry.totalAmount;
  }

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
    allocationsByKitchen[key].sort((a, b) => a.sortOrder - b.sortOrder || a.recipientName.localeCompare(b.recipientName));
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

  // Compute each recipient's entitlement per kitchen using exact subtotal * percentage / 100
  for (const alloc of allocations) {
    const recSummary = summaryMap.get(alloc.recipientId);
    if (!recSummary) continue;
    const kitchenRev = revenueByKitchen[alloc.kitchenId]?.amountTotal ?? 0;
    const share = Math.round((kitchenRev * alloc.percentage) / 100);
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
  if (carryover) {
    for (const [recId, c] of Object.entries(carryover)) {
      const recSummary = summaryMap.get(recId);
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
  }

  let totalNetEntitlement = 0;
  let totalTransferred = 0;
  let totalRemaining = 0;

  const recipientSummaries = Array.from(summaryMap.values()).map((s) => {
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

    totalNetEntitlement += netEntitlement;
    totalTransferred += s.transferred;
    totalRemaining += remaining;

    return {
      ...s,
      netEntitlement,
      remaining,
      status,
    };
  });

  recipientSummaries.sort((a, b) => a.recipient.sortOrder - b.recipient.sortOrder || a.recipient.name.localeCompare(b.recipient.name));

  return {
    revenueByKitchen,
    totalPm,
    totalRevenue,
    totalNetEntitlement,
    totalTransferred,
    totalRemaining,
    recipientSummaries,
    allocationsByKitchen,
    percentageTotalByKitchen,
  };
}

export function computeSppgCarryoverFromHistory(
  kitchens: Kitchen[],
  recipients: Recipient[],
  targetMonthKey: string,
  history: SppgHistoryData,
): Record<string, SppgCarryoverEntry> {
  const monthSet = new Set<string>();
  for (const item of history.allocations) if (item.monthKey < targetMonthKey) monthSet.add(item.monthKey);
  for (const item of history.dailyEntries) if (item.monthKey < targetMonthKey) monthSet.add(item.monthKey);
  for (const item of history.transfers) if (item.monthKey < targetMonthKey) monthSet.add(item.monthKey);

  const months = Array.from(monthSet).sort();
  if (months.length === 0) return {};

  const carry: Record<string, SppgCarryoverEntry> = {};

  for (const mKey of months) {
    const mAllocs = history.allocations.filter((a) => a.monthKey === mKey);
    const mDaily = history.dailyEntries.filter((d) => d.monthKey === mKey);
    const mTxs = history.transfers.filter((t) => t.monthKey === mKey);

    const mSummary = computeMonthlySummaries(kitchens, recipients, mAllocs, mDaily, mTxs, carry);
    const nextCarry: Record<string, SppgCarryoverEntry> = {};

    for (const s of mSummary.recipientSummaries) {
      if (s.remaining === 0) continue;
      const recId = s.recipient.id;
      const prev = carry[recId];
      const recTxs = mTxs.filter((tx) => tx.recipientId === recId);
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
        if (sum !== s.remaining) {
          for (const kId of Object.keys(byKitchen)) delete byKitchen[kId];
        }
      }

      const hadActivity = s.baseEntitlement > 0 || s.transferred > 0 || recTxs.length > 0;
      nextCarry[recId] = {
        total: s.remaining,
        byKitchen,
        sourceMonth: hadActivity ? mKey : prev?.sourceMonth || mKey,
      };
    }

    for (const k of Object.keys(carry)) delete carry[k];
    Object.assign(carry, nextCarry);
  }

  return carry;
}
