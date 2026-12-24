import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { KoperasiCalcType } from '../types/sppg';

export const DEFAULT_KOPERASI_RECIPIENTS = [
  { id: 'pak_hadi', name: 'PAK HADI', roleLabel: 'Pemegang Saham', sortOrder: 0 },
  { id: 'pak_pipin', name: 'PAK PIPIN', roleLabel: 'Pemegang Saham', sortOrder: 1 },
  { id: 'mitra_lurah', name: 'MITRA/P. LURAH', roleLabel: 'Mitra Lokasi', sortOrder: 2 },
  { id: 'csr', name: 'CSR', roleLabel: 'Dana Sosial', sortOrder: 3 },
];

// Exact share percentages derived from November '26 spreadsheet (sums = 100.00% per kitchen)
export const DEFAULT_KOPERASI_ALLOCATIONS: {
  kitchenId: string;
  recipientId: string;
  recipientName: string;
  percentage: number;
  sortOrder: number;
}[] = [
  // PAGU (Sisa 5.712.960)
  { kitchenId: 'pagu', recipientId: 'pak_hadi', recipientName: 'PAK HADI', percentage: 13.45, sortOrder: 0 },
  { kitchenId: 'pagu', recipientId: 'pak_pipin', recipientName: 'PAK PIPIN', percentage: 49.55, sortOrder: 1 },
  { kitchenId: 'pagu', recipientId: 'mitra_lurah', recipientName: 'MITRA/P. LURAH', percentage: 25, sortOrder: 2 },
  { kitchenId: 'pagu', recipientId: 'csr', recipientName: 'CSR', percentage: 12, sortOrder: 3 },
  // NGASEM (Sisa 15.269.198)
  { kitchenId: 'ngasem', recipientId: 'pak_hadi', recipientName: 'PAK HADI', percentage: 22.16, sortOrder: 0 },
  { kitchenId: 'ngasem', recipientId: 'pak_pipin', recipientName: 'PAK PIPIN', percentage: 40.84, sortOrder: 1 },
  { kitchenId: 'ngasem', recipientId: 'mitra_lurah', recipientName: 'MITRA/P. LURAH', percentage: 25, sortOrder: 2 },
  { kitchenId: 'ngasem', recipientId: 'csr', recipientName: 'CSR', percentage: 12, sortOrder: 3 },
  // TUGUREJO (Sisa 27.764.273)
  { kitchenId: 'tugurejo', recipientId: 'pak_hadi', recipientName: 'PAK HADI', percentage: 19.52, sortOrder: 0 },
  { kitchenId: 'tugurejo', recipientId: 'pak_pipin', recipientName: 'PAK PIPIN', percentage: 43.48, sortOrder: 1 },
  { kitchenId: 'tugurejo', recipientId: 'mitra_lurah', recipientName: 'MITRA/P. LURAH', percentage: 25, sortOrder: 2 },
  { kitchenId: 'tugurejo', recipientId: 'csr', recipientName: 'CSR', percentage: 12, sortOrder: 3 },
];

export const DEFAULT_KOPERASI_OPS_ITEMS: {
  itemKey: string;
  name: string;
  calcType: KoperasiCalcType;
  defaultValue: number;
  novValues: Record<string, number>;
  sortOrder: number;
}[] = [
  { itemKey: 'koperasi', name: 'Koperasi', calcType: 'percent', defaultValue: 10, novValues: { pagu: 10, ngasem: 10, tugurejo: 10 }, sortOrder: 0 },
  { itemKey: 'insentif_ka_sppg', name: 'Insentif KA SPPG', calcType: 'percent', defaultValue: 5, novValues: { pagu: 5, ngasem: 5, tugurejo: 5 }, sortOrder: 1 },
  { itemKey: 'insentif_ag', name: 'Insentif AG', calcType: 'percent', defaultValue: 4, novValues: { pagu: 4, ngasem: 4, tugurejo: 4 }, sortOrder: 2 },
  { itemKey: 'insentif_ak', name: 'Insentif AK', calcType: 'percent', defaultValue: 4, novValues: { pagu: 4, ngasem: 4, tugurejo: 4 }, sortOrder: 3 },
  { itemKey: 'insentif_aslap', name: 'Insentif Aslap', calcType: 'percent', defaultValue: 4, novValues: { pagu: 4, ngasem: 4, tugurejo: 4 }, sortOrder: 4 },
  { itemKey: 'maintenance_sarpras', name: 'Maintenance Sarpras', calcType: 'fixed', defaultValue: 0, novValues: { pagu: 0, ngasem: 350000, tugurejo: 825000 }, sortOrder: 5 },
  { itemKey: 'maintenance_gedung', name: 'Maintenance Gedung', calcType: 'fixed', defaultValue: 0, novValues: { pagu: 13509500, ngasem: 8000000, tugurejo: 1286000 }, sortOrder: 6 },
  { itemKey: 'tim_operasional', name: 'Tim Operasional', calcType: 'percent', defaultValue: 5, novValues: { pagu: 5, ngasem: 5, tugurejo: 5 }, sortOrder: 7 },
  { itemKey: 'ops_lain', name: 'Ops Lain-Lain', calcType: 'fixed', defaultValue: 0, novValues: { pagu: 0, ngasem: 0, tugurejo: 0 }, sortOrder: 8 },
];

// Exact November '26 Pemasukan Koperasi figures from attached image
export const NOV_2026_KOPERASI_INCOME: { kitchenId: string; amount: number }[] = [
  { kitchenId: 'pagu', amount: 28268323 },
  { kitchenId: 'ngasem', amount: 34734115 },
  { kitchenId: 'tugurejo', amount: 43934225 },
];

type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;

async function commitInChunks(ops: BatchOp[], chunkSize = 20): Promise<void> {
  for (let i = 0; i < ops.length; i += chunkSize) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + chunkSize);
    for (const op of slice) op(batch);
    await batch.commit();
  }
}

export async function initializeKoperasiWorkspace(
  uid: string,
  kitchenIds: string[],
  currentMonthKey: string,
  includeNov2026Sample: boolean,
): Promise<void> {
  const ops: BatchOp[] = [];
  const targetKitchens = kitchenIds.length > 0 ? kitchenIds : ['pagu', 'ngasem', 'tugurejo'];

  // 1. Recipients
  for (const r of DEFAULT_KOPERASI_RECIPIENTS) {
    ops.push((batch) => {
      batch.set(doc(db, 'users', uid, 'koperasiRecipients', r.id), {
        ownerId: uid,
        name: r.name,
        roleLabel: r.roleLabel,
        bankName: '',
        accountNumber: '',
        accountHolder: '',
        notes: '',
        sortOrder: r.sortOrder,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  // 2. Allocations for target months
  const monthsToSeed = includeNov2026Sample
    ? Array.from(new Set(['2026-11', currentMonthKey]))
    : [currentMonthKey];

  for (const mKey of monthsToSeed) {
    for (const a of DEFAULT_KOPERASI_ALLOCATIONS) {
      if (!targetKitchens.includes(a.kitchenId)) continue;
      const allocId = `${mKey}_${a.kitchenId}_${a.recipientId}`;
      ops.push((batch) => {
        batch.set(doc(db, 'users', uid, 'koperasiAllocations', allocId), {
          ownerId: uid,
          monthKey: mKey,
          kitchenId: a.kitchenId,
          recipientId: a.recipientId,
          recipientName: a.recipientName,
          percentage: a.percentage,
          sortOrder: a.sortOrder,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }

    // 3. Operational items for target month
    for (const item of DEFAULT_KOPERASI_OPS_ITEMS) {
      for (const kId of targetKitchens) {
        const opsId = `${mKey}_${kId}_${item.itemKey}`;
        const val =
          includeNov2026Sample && mKey === '2026-11'
            ? item.novValues[kId] ?? item.defaultValue
            : item.defaultValue;
        ops.push((batch) => {
          batch.set(doc(db, 'users', uid, 'koperasiOps', opsId), {
            ownerId: uid,
            monthKey: mKey,
            kitchenId: kId,
            itemKey: item.itemKey,
            name: item.name,
            calcType: item.calcType,
            value: val,
            note: '',
            sortOrder: item.sortOrder,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      }
    }
  }

  // 4. Optional November 2026 Pemasukan Koperasi
  if (includeNov2026Sample) {
    for (const inc of NOV_2026_KOPERASI_INCOME) {
      if (!targetKitchens.includes(inc.kitchenId)) continue;
      const entryId = `2026-11-30_${inc.kitchenId}`;
      ops.push((batch) => {
        batch.set(doc(db, 'users', uid, 'koperasiIncomes', entryId), {
          ownerId: uid,
          monthKey: '2026-11',
          date: '2026-11-30',
          kitchenId: inc.kitchenId,
          amount: inc.amount,
          note: 'Rekap Koperasi November 2026',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }
  }

  try {
    await commitInChunks(ops, 20);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/koperasi`);
  }
}

export async function createKoperasiAllocationsForMonth(
  uid: string,
  monthKey: string,
  items: { kitchenId: string; recipientId: string; recipientName: string; percentage: number; sortOrder: number }[],
): Promise<void> {
  const ops: BatchOp[] = items.map((a) => (batch) => {
    const allocId = `${monthKey}_${a.kitchenId}_${a.recipientId}`;
    batch.set(doc(db, 'users', uid, 'koperasiAllocations', allocId), {
      ownerId: uid,
      monthKey,
      kitchenId: a.kitchenId,
      recipientId: a.recipientId,
      recipientName: a.recipientName,
      percentage: a.percentage,
      sortOrder: a.sortOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await commitInChunks(ops, 20);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/koperasiAllocations`);
  }
}

export async function createKoperasiOpsForMonth(
  uid: string,
  monthKey: string,
  items: { kitchenId: string; itemKey: string; name: string; calcType: KoperasiCalcType; value: number; note: string; sortOrder: number }[],
): Promise<void> {
  const ops: BatchOp[] = items.map((it) => (batch) => {
    const opsId = `${monthKey}_${it.kitchenId}_${it.itemKey}`;
    batch.set(doc(db, 'users', uid, 'koperasiOps', opsId), {
      ownerId: uid,
      monthKey,
      kitchenId: it.kitchenId,
      itemKey: it.itemKey,
      name: it.name,
      calcType: it.calcType,
      value: it.value,
      note: it.note,
      sortOrder: it.sortOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await commitInChunks(ops, 20);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/koperasiOps`);
  }
}
