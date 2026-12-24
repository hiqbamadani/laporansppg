import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { KoperasiCalcType, MaintenanceCategory } from '../types/sppg';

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

// Exact November '26 Perbaikan / Maintenance Sarpras & Gedung items from attached image
// Sums match Operasional:
//   PAGU:     Sarpras = 0,       Gedung = 13.509.500 (Total 13.509.500)
//   NGASEM:   Sarpras = 350.000, Gedung = 8.000.000  (Total 8.350.000)
//   TUGUREJO: Sarpras = 825.000, Gedung = 1.286.000  (Total 2.111.000)
export const NOV_2026_KOPERASI_MAINTENANCE: {
  id: string;
  kitchenId: string;
  date: string;
  category: MaintenanceCategory;
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  total: number;
  sortOrder: number;
}[] = [
  // PAGU (8 items -> Gedung 13.509.500)
  { id: 'nov26_pagu_1', kitchenId: 'pagu', date: '2026-11-02', category: 'gedung', description: 'Pintu Ruang Cuci Ompreng', qty: 1, unit: 'paket', unitPrice: 1572000, total: 1572000, sortOrder: 0 },
  { id: 'nov26_pagu_2', kitchenId: 'pagu', date: '', category: 'gedung', description: 'Instalasi Exhaust Fan (1 kabel 2x2,5) 1 Roll', qty: 1, unit: 'Roll', unitPrice: 1000000, total: 1000000, sortOrder: 1 },
  { id: 'nov26_pagu_3', kitchenId: 'pagu', date: '2026-11-07', category: 'gedung', description: 'Kabel Listrik', qty: 1, unit: 'Roll', unitPrice: 1125000, total: 1125000, sortOrder: 2 },
  { id: 'nov26_pagu_4', kitchenId: 'pagu', date: '2026-11-12', category: 'gedung', description: 'Partisi Sink', qty: 1, unit: 'paket', unitPrice: 300000, total: 300000, sortOrder: 3 },
  { id: 'nov26_pagu_5', kitchenId: 'pagu', date: '2026-11-21', category: 'gedung', description: 'Perbaikan Bak Cuci Ompreng Bocor', qty: 1, unit: 'paket', unitPrice: 500000, total: 500000, sortOrder: 4 },
  { id: 'nov26_pagu_6', kitchenId: 'pagu', date: '2026-11-23', category: 'gedung', description: 'Sedot IPAL Pagu', qty: 46, unit: 'garis', unitPrice: 60000, total: 2760000, sortOrder: 5 },
  { id: 'nov26_pagu_7', kitchenId: 'pagu', date: '2026-11-26', category: 'gedung', description: 'Perbaikan Pipa Pagu Luar Bocor', qty: 1, unit: 'paket', unitPrice: 300000, total: 300000, sortOrder: 6 },
  { id: 'nov26_pagu_8', kitchenId: 'pagu', date: '2026-11-28', category: 'gedung', description: 'Pemasangan Blower SPPG Pagu', qty: 1, unit: 'paket', unitPrice: 5952500, total: 5952500, sortOrder: 7 },
  // NGASEM (2 items -> Sarpras 350.000, Gedung 8.000.000)
  { id: 'nov26_ngasem_1', kitchenId: 'ngasem', date: '2026-11-01', category: 'sarpras', description: 'Service Printer Epson L3210 "limit eror"', qty: 1, unit: 'paket', unitPrice: 350000, total: 350000, sortOrder: 0 },
  { id: 'nov26_ngasem_2', kitchenId: 'ngasem', date: '2026-11-08', category: 'gedung', description: 'Epoxy Ruang Pengolahan', qty: 1, unit: 'paket', unitPrice: 8000000, total: 8000000, sortOrder: 1 },
  // TUGUREJO (4 items -> Gedung 1.286.000, Sarpras 825.000)
  { id: 'nov26_tugurejo_1', kitchenId: 'tugurejo', date: '2026-11-05', category: 'gedung', description: 'Perbaikan Lantai Cuci Ompreng', qty: 1, unit: 'paket', unitPrice: 1286000, total: 1286000, sortOrder: 0 },
  { id: 'nov26_tugurejo_2', kitchenId: 'tugurejo', date: '2026-11-12', category: 'sarpras', description: 'Perbaikan Las Keranjang Oven', qty: 1, unit: 'paket', unitPrice: 500000, total: 500000, sortOrder: 1 },
  { id: 'nov26_tugurejo_3', kitchenId: 'tugurejo', date: '2026-11-16', category: 'sarpras', description: 'Perbaikan Kompor Pengolahan + Lem', qty: 2, unit: 'kompor', unitPrice: 87500, total: 175000, sortOrder: 2 },
  { id: 'nov26_tugurejo_4', kitchenId: 'tugurejo', date: '2026-11-21', category: 'sarpras', description: 'Perbaikan Kompor Ompreng', qty: 2, unit: 'paket', unitPrice: 75000, total: 150000, sortOrder: 3 },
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
    // 5. Optional November 2026 itemized Maintenance Sarpras & Gedung
    for (const item of NOV_2026_KOPERASI_MAINTENANCE) {
      if (!targetKitchens.includes(item.kitchenId)) continue;
      ops.push((batch) => {
        batch.set(doc(db, 'users', uid, 'koperasiMaintenance', item.id), {
          ownerId: uid,
          monthKey: '2026-11',
          date: item.date,
          kitchenId: item.kitchenId,
          category: item.category,
          description: item.description,
          qty: item.qty,
          unit: item.unit,
          unitPrice: item.unitPrice,
          total: item.total,
          sortOrder: item.sortOrder,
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

export async function seedNov2026MaintenanceItems(
  uid: string,
  kitchenIds: string[],
  existingOpsIds: Set<string> = new Set(),
): Promise<number> {
  const targetKitchens = kitchenIds.length > 0 ? kitchenIds : ['pagu', 'ngasem', 'tugurejo'];
  const filtered = NOV_2026_KOPERASI_MAINTENANCE.filter((it) => targetKitchens.includes(it.kitchenId));
  const ops: BatchOp[] = filtered.map((item) => (batch) => {
    batch.set(doc(db, 'users', uid, 'koperasiMaintenance', item.id), {
      ownerId: uid,
      monthKey: '2026-11',
      date: item.date,
      kitchenId: item.kitchenId,
      category: item.category,
      description: item.description,
      qty: item.qty,
      unit: item.unit,
      unitPrice: item.unitPrice,
      total: item.total,
      sortOrder: item.sortOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  // Also ensure maintenance_sarpras and maintenance_gedung ops totals match
  for (const kId of targetKitchens) {
    const sarprasTotal = filtered
      .filter((x) => x.kitchenId === kId && x.category === 'sarpras')
      .reduce((sum, x) => sum + x.total, 0);
    const gedungTotal = filtered
      .filter((x) => x.kitchenId === kId && x.category === 'gedung')
      .reduce((sum, x) => sum + x.total, 0);

    const sarprasId = `2026-11_${kId}_maintenance_sarpras`;
    ops.push((batch) => {
      if (existingOpsIds.has(sarprasId)) {
        batch.update(doc(db, 'users', uid, 'koperasiOps', sarprasId), {
          name: 'Maintenance Sarpras',
          calcType: 'fixed',
          value: sarprasTotal,
          note: 'Otomatis dari rincian Perbaikan',
          sortOrder: 5,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'users', uid, 'koperasiOps', sarprasId), {
          ownerId: uid,
          monthKey: '2026-11',
          kitchenId: kId,
          itemKey: 'maintenance_sarpras',
          name: 'Maintenance Sarpras',
          calcType: 'fixed',
          value: sarprasTotal,
          note: 'Otomatis dari rincian Perbaikan',
          sortOrder: 5,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    const gedungId = `2026-11_${kId}_maintenance_gedung`;
    ops.push((batch) => {
      if (existingOpsIds.has(gedungId)) {
        batch.update(doc(db, 'users', uid, 'koperasiOps', gedungId), {
          name: 'Maintenance Gedung',
          calcType: 'fixed',
          value: gedungTotal,
          note: 'Otomatis dari rincian Perbaikan',
          sortOrder: 6,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'users', uid, 'koperasiOps', gedungId), {
          ownerId: uid,
          monthKey: '2026-11',
          kitchenId: kId,
          itemKey: 'maintenance_gedung',
          name: 'Maintenance Gedung',
          calcType: 'fixed',
          value: gedungTotal,
          note: 'Otomatis dari rincian Perbaikan',
          sortOrder: 6,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  }

  try {
    await commitInChunks(ops, 20);
    return filtered.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/koperasiMaintenance`);
    return 0;
  }
}
