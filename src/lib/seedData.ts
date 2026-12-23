import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export const DEFAULT_KITCHENS = [
  { id: 'pagu', name: 'PAGU', colorHex: '#0D9488', ratePerPm: 2000, sortOrder: 0 },
  { id: 'ngasem', name: 'NGASEM', colorHex: '#2563EB', ratePerPm: 2000, sortOrder: 1 },
  { id: 'tugurejo', name: 'TUGUREJO', colorHex: '#F97316', ratePerPm: 2000, sortOrder: 2 },
] as const;

export const DEFAULT_RECIPIENTS = [
  { id: 'pak_hadi', name: 'PAK HADI', roleLabel: 'Mitra Utama', sortOrder: 0 },
  { id: 'pak_pipin', name: 'PAK PIPIN', roleLabel: 'Pengelola', sortOrder: 1 },
  { id: 'team_p_hadi', name: 'TEAM P. HADI', roleLabel: 'Tim Lapangan', sortOrder: 2 },
  { id: 'yayasan', name: 'YAYASAN', roleLabel: 'Lembaga', sortOrder: 3 },
  { id: 'mega_lestari', name: 'MEGA LESTARI', roleLabel: 'Mitra Lokasi Pagu', sortOrder: 4 },
  { id: 'pak_lurah', name: 'PAK LURAH', roleLabel: 'Mitra Lokasi', sortOrder: 5 },
  { id: 'team_ops', name: 'TEAM OPS', roleLabel: 'Operasional', sortOrder: 6 },
  { id: 'saving', name: 'SAVING', roleLabel: 'Dana Cadangan', sortOrder: 7 },
] as const;

// Exact percentages from LAPORAN SPPG NOVEMBER 2026
// Note: 21.36% displays as 21,4% and 41.64% displays as 41,6% in Excel (total = 100.00%)
export const DEFAULT_ALLOCATIONS: Record<string, { recipientId: string; percentage: number; sortOrder: number }[]> = {
  pagu: [
    { recipientId: 'pak_hadi', percentage: 21.36, sortOrder: 0 },
    { recipientId: 'pak_pipin', percentage: 41.64, sortOrder: 1 },
    { recipientId: 'team_p_hadi', percentage: 5, sortOrder: 2 },
    { recipientId: 'yayasan', percentage: 2, sortOrder: 3 },
    { recipientId: 'mega_lestari', percentage: 25, sortOrder: 4 },
    { recipientId: 'team_ops', percentage: 5, sortOrder: 5 },
  ],
  ngasem: [
    { recipientId: 'pak_hadi', percentage: 21.36, sortOrder: 0 },
    { recipientId: 'pak_pipin', percentage: 41.64, sortOrder: 1 },
    { recipientId: 'team_p_hadi', percentage: 5, sortOrder: 2 },
    { recipientId: 'yayasan', percentage: 2, sortOrder: 3 },
    { recipientId: 'pak_lurah', percentage: 20, sortOrder: 4 },
    { recipientId: 'team_ops', percentage: 5, sortOrder: 5 },
    { recipientId: 'saving', percentage: 5, sortOrder: 6 },
  ],
  tugurejo: [
    { recipientId: 'pak_hadi', percentage: 21.36, sortOrder: 0 },
    { recipientId: 'pak_pipin', percentage: 41.64, sortOrder: 1 },
    { recipientId: 'team_p_hadi', percentage: 5, sortOrder: 2 },
    { recipientId: 'yayasan', percentage: 2, sortOrder: 3 },
    { recipientId: 'pak_lurah', percentage: 20, sortOrder: 4 },
    { recipientId: 'team_ops', percentage: 5, sortOrder: 5 },
    { recipientId: 'saving', percentage: 5, sortOrder: 6 },
  ],
};

// Exact PM numbers transcribed from attached image: LAPORAN SPPG NOVEMBER 2026
// Subtotals: PAGU Rp 91.362.000 | NGASEM Rp 100.956.000 | TUGUREJO Rp 111.090.000
const NOV_2026_PM: Record<string, Record<string, number>> = {
  '2026-11-02': { ngasem: 2396, tugurejo: 2744 },
  '2026-11-03': { ngasem: 2396, tugurejo: 2156 },
  '2026-11-04': { ngasem: 2396, tugurejo: 2157 },
  '2026-11-05': { pagu: 2565, ngasem: 2396, tugurejo: 2744 },
  '2026-11-06': { pagu: 2565, ngasem: 2396, tugurejo: 2745 },
  '2026-11-09': { pagu: 2567, ngasem: 2608, tugurejo: 2742 },
  '2026-11-10': { pagu: 2567, ngasem: 2608, tugurejo: 2742 },
  '2026-11-11': { pagu: 2565, ngasem: 2608, tugurejo: 2746 },
  '2026-11-12': { pagu: 2565, ngasem: 2600, tugurejo: 2743 },
  '2026-11-13': { pagu: 2565, ngasem: 2600, tugurejo: 2743 },
  '2026-11-16': { pagu: 2565, ngasem: 2600, tugurejo: 2744 },
  '2026-11-17': { pagu: 2565, ngasem: 2600, tugurejo: 2636 },
  '2026-11-18': { pagu: 2449, ngasem: 2600, tugurejo: 2746 },
  '2026-11-19': { pagu: 2565, ngasem: 2600, tugurejo: 2746 },
  '2026-11-20': { pagu: 2565, ngasem: 2600, tugurejo: 2746 },
  '2026-11-23': { pagu: 2558, ngasem: 2079, tugurejo: 2745 },
  '2026-11-24': { pagu: 2558, ngasem: 2079, tugurejo: 2724 },
  '2026-11-25': { pagu: 2223, ngasem: 2079, tugurejo: 2001 },
  '2026-11-26': { pagu: 2558, ngasem: 2079, tugurejo: 2699 },
  '2026-11-27': { pagu: 2558, ngasem: 2079, tugurejo: 2747 },
  '2026-11-30': { pagu: 2558, ngasem: 2079, tugurejo: 2749 },
};

type BatchOp = {
  ref: ReturnType<typeof doc>;
  data: Record<string, unknown>;
  mode?: 'set' | 'update';
};

async function commitInChunks(ops: BatchOp[], chunkSize = 20): Promise<void> {
  for (let i = 0; i < ops.length; i += chunkSize) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + chunkSize);
    for (const op of slice) {
      if (op.mode === 'update') {
        batch.update(op.ref, op.data);
      } else {
        batch.set(op.ref, op.data);
      }
    }
    await batch.commit();
  }
}

export async function initializeWorkspace(
  uid: string,
  displayName: string,
  monthKey: string,
  includeNov2026Sample: boolean,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const now = serverTimestamp();
    const profileRef = doc(db, 'users', uid);
    const profileSnap = await getDoc(profileRef);

    // 1. Base catalog: profile + 3 kitchens + 8 recipients
    const baseOps: BatchOp[] = [
      profileSnap.exists()
        ? {
            ref: profileRef,
            mode: 'update',
            data: {
              displayName: (displayName || 'Pengelola SPPG').slice(0, 100),
              initialized: true,
              updatedAt: now,
            },
          }
        : {
            ref: profileRef,
            mode: 'set',
            data: {
              ownerId: uid,
              displayName: (displayName || 'Pengelola SPPG').slice(0, 100),
              defaultRatePerPm: 2000,
              initialized: true,
              createdAt: now,
              updatedAt: now,
            },
          },
    ];

    for (const k of DEFAULT_KITCHENS) {
      baseOps.push({
        ref: doc(db, 'users', uid, 'kitchens', k.id),
        data: {
          ownerId: uid,
          name: k.name,
          colorHex: k.colorHex,
          ratePerPm: k.ratePerPm,
          sortOrder: k.sortOrder,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
      });
    }

    const recipientNameById: Record<string, string> = {};
    for (const r of DEFAULT_RECIPIENTS) {
      recipientNameById[r.id] = r.name;
      baseOps.push({
        ref: doc(db, 'users', uid, 'recipients', r.id),
        data: {
          ownerId: uid,
          name: r.name,
          roleLabel: r.roleLabel,
          bankName: '',
          accountNumber: '',
          accountHolder: '',
          notes: '',
          sortOrder: r.sortOrder,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
      });
    }

    await commitInChunks(baseOps, 20);

    // 2. Allocations (seed both 2026-11 and current monthKey when sample is chosen so both months are ready)
    const monthsToSeed = includeNov2026Sample
      ? Array.from(new Set(['2026-11', monthKey]))
      : [monthKey];

    const allocOps: { ref: ReturnType<typeof doc>; data: Record<string, unknown> }[] = [];
    for (const targetMonth of monthsToSeed) {
      for (const [kitchenId, items] of Object.entries(DEFAULT_ALLOCATIONS)) {
        for (const item of items) {
          const allocId = `${targetMonth}_${kitchenId}_${item.recipientId}`;
          allocOps.push({
            ref: doc(db, 'users', uid, 'allocations', allocId),
            data: {
              ownerId: uid,
              monthKey: targetMonth,
              kitchenId,
              recipientId: item.recipientId,
              recipientName: recipientNameById[item.recipientId] ?? item.recipientId,
              percentage: item.percentage,
              sortOrder: item.sortOrder,
              createdAt: now,
              updatedAt: now,
            },
          });
        }
      }
    }
    await commitInChunks(allocOps, 20);

    // 3. Daily entries for November 2026 sample
    if (includeNov2026Sample) {
      const dailyOps: { ref: ReturnType<typeof doc>; data: Record<string, unknown> }[] = [];
      for (const [date, kitchens] of Object.entries(NOV_2026_PM)) {
        for (const [kitchenId, pmCount] of Object.entries(kitchens)) {
          const entryId = `${date}_${kitchenId}`;
          dailyOps.push({
            ref: doc(db, 'users', uid, 'dailyEntries', entryId),
            data: {
              ownerId: uid,
              monthKey: '2026-11',
              date,
              kitchenId,
              pmCount,
              ratePerPm: 2000,
              totalAmount: pmCount * 2000,
              note: '',
              createdAt: now,
              updatedAt: now,
            },
          });
        }
      }
      await commitInChunks(dailyOps, 20);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createDefaultAllocationsForMonth(
  uid: string,
  monthKey: string,
  sourceAllocations: {
    kitchenId: string;
    recipientId: string;
    recipientName: string;
    percentage: number;
    sortOrder: number;
  }[],
): Promise<void> {
  const path = `users/${uid}/allocations`;
  try {
    const now = serverTimestamp();
    const ops = sourceAllocations.map((item) => {
      const allocId = `${monthKey}_${item.kitchenId}_${item.recipientId}`;
      return {
        ref: doc(db, 'users', uid, 'allocations', allocId),
        data: {
          ownerId: uid,
          monthKey,
          kitchenId: item.kitchenId,
          recipientId: item.recipientId,
          recipientName: item.recipientName.slice(0, 80),
          percentage: item.percentage,
          sortOrder: item.sortOrder,
          createdAt: now,
          updatedAt: now,
        },
      };
    });
    await commitInChunks(ops, 20);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
