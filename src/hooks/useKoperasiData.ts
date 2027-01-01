import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  Allocation,
  KoperasiCalcType,
  KoperasiIncome,
  KoperasiMaintenance,
  KoperasiOps,
  MaintenanceCategory,
  Recipient,
  TransferEntryType,
  TransferLog,
} from '../types/sppg';
import { clampStr, LIMITS, sanitizeId } from '../types/sppg';
import { getDaysInMonth, shiftMonth } from '../lib/format';
import {
  createKoperasiAllocationsForMonth,
  createKoperasiOpsForMonth,
  DEFAULT_KOPERASI_OPS_ITEMS,
  seedNov2026MaintenanceItems,
} from '../lib/koperasiSeed';
import type { KoperasiHistoryData } from '../lib/koperasiCalculations';

const EMPTY_HISTORY: KoperasiHistoryData = {
  incomes: [],
  opsEntries: [],
  allocations: [],
  transfers: [],
};

export function useKoperasiData(uid: string | undefined, monthKey: string, enabled: boolean) {
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [incomes, setIncomes] = useState<KoperasiIncome[]>([]);
  const [opsEntries, setOpsEntries] = useState<KoperasiOps[]>([]);
  const [maintenanceItems, setMaintenanceItems] = useState<KoperasiMaintenance[]>([]);
  const [transfers, setTransfers] = useState<TransferLog[]>([]);
  const [historyBeforeMonth, setHistoryBeforeMonth] = useState<KoperasiHistoryData>(EMPTY_HISTORY);
  const [hasLoadedBase, setHasLoadedBase] = useState(false);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const captureError = useCallback((error: unknown, op: OperationType, path: string) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Firestore Koperasi ${op} error at ${path}:`, message);
    setLoadError(`${message} (${op} ${path})`);
    setHasLoadedBase(true);
    setLoadingMonth(false);
  }, []);

  const retryLoad = useCallback(() => {
    setLoadError(null);
    setHasLoadedBase(false);
    setRetryNonce((n) => n + 1);
  }, []);

  // 1. Real-time listener for Koperasi partner recipients
  useEffect(() => {
    if (!uid || !enabled) return;

    const path = `users/${uid}/koperasiRecipients`;
    const unsub = onSnapshot(
      query(collection(db, path), where('ownerId', '==', uid), limit(60)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Recipient, 'id'>) }))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
        setRecipients(list);
        setHasLoadedBase(true);
      },
      (error) => captureError(error, OperationType.LIST, path),
    );

    return unsub;
  }, [uid, enabled, retryNonce, captureError]);

  // 2. Month-scoped listeners for incomes, ops, allocations, transfers
  useEffect(() => {
    if (!uid || !enabled) return;
    setLoadingMonth(true);

    let gotInc = false;
    let gotOps = false;
    let gotMaint = false;
    let gotA = false;
    let gotT = false;
    const markDone = () => {
      if (gotInc && gotOps && gotMaint && gotA && gotT) setLoadingMonth(false);
    };

    const incPath = `users/${uid}/koperasiIncomes`;
    const unsubInc = onSnapshot(
      query(collection(db, incPath), where('ownerId', '==', uid), where('monthKey', '==', monthKey), limit(200)),
      (snap) => {
        setIncomes(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<KoperasiIncome, 'id'>) })));
        gotInc = true;
        markDone();
      },
      (error) => captureError(error, OperationType.LIST, incPath),
    );

    const opsPath = `users/${uid}/koperasiOps`;
    const unsubOps = onSnapshot(
      query(collection(db, opsPath), where('ownerId', '==', uid), where('monthKey', '==', monthKey), limit(200)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<KoperasiOps, 'id'>) }))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
        setOpsEntries(list);
        gotOps = true;
        markDone();
      },
      (error) => captureError(error, OperationType.LIST, opsPath),
    );

    const maintPath = `users/${uid}/koperasiMaintenance`;
    const unsubMaint = onSnapshot(
      query(collection(db, maintPath), where('ownerId', '==', uid), where('monthKey', '==', monthKey), limit(300)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<KoperasiMaintenance, 'id'>) }))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.date.localeCompare(b.date));
        setMaintenanceItems(list);
        gotMaint = true;
        markDone();
      },
      (error) => captureError(error, OperationType.LIST, maintPath),
    );

    const allocPath = `users/${uid}/koperasiAllocations`;
    const unsubA = onSnapshot(
      query(collection(db, allocPath), where('ownerId', '==', uid), where('monthKey', '==', monthKey), limit(150)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Allocation, 'id'>) }))
          .sort((a, b) => a.sortOrder - b.sortOrder);
        setAllocations(list);
        gotA = true;
        markDone();
      },
      (error) => captureError(error, OperationType.LIST, allocPath),
    );

    const txPath = `users/${uid}/koperasiTransfers`;
    const unsubT = onSnapshot(
      query(collection(db, txPath), where('ownerId', '==', uid), where('monthKey', '==', monthKey), limit(300)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TransferLog, 'id'>) }))
          .sort((a, b) => b.transferDate.localeCompare(a.transferDate) || a.recipientName.localeCompare(b.recipientName));
        setTransfers(list);
        gotT = true;
        markDone();
      },
      (error) => captureError(error, OperationType.LIST, txPath),
    );

    return () => {
      unsubInc();
      unsubOps();
      unsubMaint();
      unsubA();
      unsubT();
    };
  }, [uid, monthKey, enabled, retryNonce, captureError]);

  // 3. Load historical months (< monthKey) for automatic carryover into Tambahan / Kurang
  useEffect(() => {
    if (!uid || !enabled) return;
    let cancelled = false;

    const loadPriorHistory = async () => {
      try {
        const [incSnap, opsSnap, allocSnap, txSnap] = await Promise.all([
          getDocs(query(collection(db, `users/${uid}/koperasiIncomes`), where('ownerId', '==', uid), limit(1000))),
          getDocs(query(collection(db, `users/${uid}/koperasiOps`), where('ownerId', '==', uid), limit(1500))),
          getDocs(query(collection(db, `users/${uid}/koperasiAllocations`), where('ownerId', '==', uid), limit(1000))),
          getDocs(query(collection(db, `users/${uid}/koperasiTransfers`), where('ownerId', '==', uid), limit(1000))),
        ]);
        if (cancelled) return;
        setHistoryBeforeMonth({
          incomes: incSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<KoperasiIncome, 'id'>) }))
            .filter((x) => x.monthKey < monthKey),
          opsEntries: opsSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<KoperasiOps, 'id'>) }))
            .filter((x) => x.monthKey < monthKey),
          allocations: allocSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Allocation, 'id'>) }))
            .filter((x) => x.monthKey < monthKey),
          transfers: txSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<TransferLog, 'id'>) }))
            .filter((x) => x.monthKey < monthKey),
        });
      } catch (error) {
        console.error('Failed to load prior Koperasi history for carryover:', error);
      }
    };

    void loadPriorHistory();
    return () => {
      cancelled = true;
    };
  }, [uid, monthKey, enabled, retryNonce]);

  // Reset when signed out
  useEffect(() => {
    if (!uid) {
      setRecipients([]);
      setAllocations([]);
      setIncomes([]);
      setOpsEntries([]);
      setMaintenanceItems([]);
      setTransfers([]);
      setHistoryBeforeMonth(EMPTY_HISTORY);
      setHasLoadedBase(false);
      setLoadError(null);
    }
  }, [uid]);

  // ---- Mutations ----
  const saveIncome = useCallback(
    async (date: string, kitchenId: string, amount: number, note = '') => {
      if (!uid) return;
      const entryId = `${date}_${kitchenId}`;
      const path = `users/${uid}/koperasiIncomes/${entryId}`;
      const cleanAmt = Math.max(0, Math.min(LIMITS.AMOUNT_MAX, Math.round(amount)));
      const existing = incomes.find((e) => e.id === entryId);
      const entryMonthKey = date.slice(0, 7);

      try {
        if (cleanAmt === 0 && !note.trim() && existing) {
          await deleteDoc(doc(db, 'users', uid, 'koperasiIncomes', entryId));
          return;
        }
        if (cleanAmt === 0 && !note.trim()) return;

        if (existing) {
          await updateDoc(doc(db, 'users', uid, 'koperasiIncomes', entryId), {
            amount: cleanAmt,
            note: clampStr(note, LIMITS.DAILY_NOTE_MAX),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'users', uid, 'koperasiIncomes', entryId), {
            ownerId: uid,
            monthKey: entryMonthKey,
            date,
            kitchenId,
            amount: cleanAmt,
            note: clampStr(note, LIMITS.DAILY_NOTE_MAX),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [uid, incomes],
  );

  const saveMonthlyIncome = useCallback(
    async (targetMonthKey: string, kitchenId: string, amount: number, note = '') => {
      if (!uid) return;
      const cleanAmt = Math.max(0, Math.min(LIMITS.AMOUNT_MAX, Math.round(amount)));
      const cleanNote = clampStr(note, LIMITS.DAILY_NOTE_MAX);
      const matches = incomes.filter((e) => e.monthKey === targetMonthKey && e.kitchenId === kitchenId);
      const monthDays = getDaysInMonth(targetMonthKey);
      const defaultDate = monthDays[monthDays.length - 1] || `${targetMonthKey}-28`;
      const path = `users/${uid}/koperasiIncomes`;

      try {
        if (cleanAmt === 0 && !cleanNote) {
          if (matches.length === 0) return;
          const batch = writeBatch(db);
          for (const m of matches) {
            batch.delete(doc(db, 'users', uid, 'koperasiIncomes', m.id));
          }
          await batch.commit();
          return;
        }

        if (matches.length === 1) {
          await updateDoc(doc(db, 'users', uid, 'koperasiIncomes', matches[0].id), {
            amount: cleanAmt,
            note: cleanNote,
            updatedAt: serverTimestamp(),
          });
          return;
        }

        const primaryId = `${defaultDate}_${kitchenId}`;
        const primaryExists = matches.some((m) => m.id === primaryId);
        const batch = writeBatch(db);
        for (const m of matches) {
          if (m.id !== primaryId) {
            batch.delete(doc(db, 'users', uid, 'koperasiIncomes', m.id));
          }
        }
        if (primaryExists) {
          batch.update(doc(db, 'users', uid, 'koperasiIncomes', primaryId), {
            amount: cleanAmt,
            note: cleanNote,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(doc(db, 'users', uid, 'koperasiIncomes', primaryId), {
            ownerId: uid,
            monthKey: targetMonthKey,
            date: defaultDate,
            kitchenId,
            amount: cleanAmt,
            note: cleanNote,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [uid, incomes],
  );

  const copyIncomeFromPreviousMonth = useCallback(
    async (targetMonthKey: string): Promise<number> => {
      if (!uid) return 0;
      const prevMonth = shiftMonth(targetMonthKey, -1);
      const path = `users/${uid}/koperasiIncomes`;
      try {
        const snap = await getDocs(
          query(collection(db, path), where('ownerId', '==', uid), where('monthKey', '==', prevMonth), limit(200)),
        );
        if (snap.empty) return 0;
        const totals = new Map<string, number>();
        for (const d of snap.docs) {
          const item = d.data() as Omit<KoperasiIncome, 'id'>;
          totals.set(item.kitchenId, (totals.get(item.kitchenId) ?? 0) + (item.amount || 0));
        }
        const monthDays = getDaysInMonth(targetMonthKey);
        const defaultDate = monthDays[monthDays.length - 1] || `${targetMonthKey}-28`;
        const batch = writeBatch(db);
        let count = 0;
        totals.forEach((amount, kitchenId) => {
          if (amount <= 0) return;
          const entryId = `${defaultDate}_${kitchenId}`;
          batch.set(doc(db, 'users', uid, 'koperasiIncomes', entryId), {
            ownerId: uid,
            monthKey: targetMonthKey,
            date: defaultDate,
            kitchenId,
            amount: Math.max(0, Math.min(LIMITS.AMOUNT_MAX, Math.round(amount))),
            note: `Disalin dari ${prevMonth}`,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          count += 1;
        });
        if (count > 0) await batch.commit();
        return count;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
        return 0;
      }
    },
    [uid],
  );

  const saveOpsCell = useCallback(
    async (
      targetMonthKey: string,
      kitchenId: string,
      itemKey: string,
      name: string,
      calcType: KoperasiCalcType,
      value: number,
      sortOrder: number,
      note = '',
    ) => {
      if (!uid) return;
      const opsId = `${targetMonthKey}_${kitchenId}_${itemKey}`;
      const path = `users/${uid}/koperasiOps/${opsId}`;
      const cleanVal =
        calcType === 'percent'
          ? Math.max(0, Math.min(100, Math.round(value * 100) / 100))
          : Math.max(0, Math.min(LIMITS.AMOUNT_MAX, Math.round(value)));
      const existing = opsEntries.find((o) => o.id === opsId);

      try {
        if (existing) {
          await updateDoc(doc(db, 'users', uid, 'koperasiOps', opsId), {
            name: clampStr(name, LIMITS.NAME_MAX),
            calcType,
            value: cleanVal,
            note: clampStr(note, LIMITS.DAILY_NOTE_MAX),
            sortOrder,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'users', uid, 'koperasiOps', opsId), {
            ownerId: uid,
            monthKey: targetMonthKey,
            kitchenId,
            itemKey,
            name: clampStr(name, LIMITS.NAME_MAX),
            calcType,
            value: cleanVal,
            note: clampStr(note, LIMITS.DAILY_NOTE_MAX),
            sortOrder,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [uid, opsEntries],
  );

  const addOpsItemRow = useCallback(
    async (
      targetMonthKey: string,
      kitchenIds: string[],
      name: string,
      calcType: KoperasiCalcType,
      defaultValue: number,
      fixedItemKey?: string,
      fixedSortOrder?: number,
    ) => {
      if (!uid) return;
      const cleanName = clampStr(name, LIMITS.NAME_MAX);
      const itemKey = fixedItemKey || `${sanitizeId(cleanName)}_${Date.now().toString(36).slice(-4)}`;
      const maxSort = opsEntries.reduce((m, o) => Math.max(m, o.sortOrder), -1);
      const nextSort = fixedSortOrder ?? maxSort + 1;

      await createKoperasiOpsForMonth(
        uid,
        targetMonthKey,
        kitchenIds.map((kId) => ({
          kitchenId: kId,
          itemKey,
          name: cleanName,
          calcType,
          value: calcType === 'percent' ? Math.max(0, Math.min(100, defaultValue)) : Math.max(0, Math.round(defaultValue)),
          note: '',
          sortOrder: nextSort,
        })),
      );
    },
    [uid, opsEntries],
  );

  const deleteOpsItemRow = useCallback(
    async (itemKey: string) => {
      if (!uid) return;
      const matches = opsEntries.filter((o) => o.itemKey === itemKey);
      if (matches.length === 0) return;
      try {
        const batch = writeBatch(db);
        for (const m of matches) {
          batch.delete(doc(db, 'users', uid, 'koperasiOps', m.id));
        }
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `users/${uid}/koperasiOps`);
      }
    },
    [uid, opsEntries],
  );

  const copyOpsFromPreviousMonth = useCallback(
    async (targetMonthKey: string, kitchenIds: string[]): Promise<number> => {
      if (!uid) return 0;
      const prevMonth = shiftMonth(targetMonthKey, -1);
      const path = `users/${uid}/koperasiOps`;
      try {
        const snap = await getDocs(
          query(collection(db, path), where('ownerId', '==', uid), where('monthKey', '==', prevMonth), limit(200)),
        );
        if (!snap.empty) {
          const src = snap.docs.map((d) => d.data() as Omit<KoperasiOps, 'id'>);
          await createKoperasiOpsForMonth(
            uid,
            targetMonthKey,
            src.map((it) => ({
              kitchenId: it.kitchenId,
              itemKey: it.itemKey,
              name: it.name,
              calcType: it.calcType,
              value: it.value,
              note: '',
              sortOrder: it.sortOrder,
            })),
          );
          return src.length;
        }
        // Fallback: seed default operational items template
        const fallbackItems = DEFAULT_KOPERASI_OPS_ITEMS.flatMap((it) =>
          kitchenIds.map((kId) => ({
            kitchenId: kId,
            itemKey: it.itemKey,
            name: it.name,
            calcType: it.calcType,
            value: it.defaultValue,
            note: '',
            sortOrder: it.sortOrder,
          })),
        );
        await createKoperasiOpsForMonth(uid, targetMonthKey, fallbackItems);
        return fallbackItems.length;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, path);
        return 0;
      }
    },
    [uid],
  );

  // Helper to sync both Maintenance Sarpras & Maintenance Gedung totals for a kitchen into koperasiOps
  const appendOpsMaintenanceSync = useCallback(
    (
      batch: ReturnType<typeof writeBatch>,
      targetMonthKey: string,
      kitchenId: string,
      nextKitchenItems: { category: MaintenanceCategory; total: number }[],
    ) => {
      if (!uid) return;
      const sarprasTotal = Math.min(
        LIMITS.AMOUNT_MAX,
        Math.round(nextKitchenItems.filter((x) => x.category === 'sarpras').reduce((s, x) => s + x.total, 0)),
      );
      const gedungTotal = Math.min(
        LIMITS.AMOUNT_MAX,
        Math.round(nextKitchenItems.filter((x) => x.category === 'gedung').reduce((s, x) => s + x.total, 0)),
      );

      const syncOne = (itemKey: 'maintenance_sarpras' | 'maintenance_gedung', name: string, value: number, sortOrder: number) => {
        const opsId = `${targetMonthKey}_${kitchenId}_${itemKey}`;
        const existing = opsEntries.find((o) => o.id === opsId);
        if (existing) {
          batch.update(doc(db, 'users', uid, 'koperasiOps', opsId), {
            name,
            calcType: 'fixed',
            value,
            note: 'Otomatis dari rincian Perbaikan',
            sortOrder,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(doc(db, 'users', uid, 'koperasiOps', opsId), {
            ownerId: uid,
            monthKey: targetMonthKey,
            kitchenId,
            itemKey,
            name,
            calcType: 'fixed',
            value,
            note: 'Otomatis dari rincian Perbaikan',
            sortOrder,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      };

      syncOne('maintenance_sarpras', 'Maintenance Sarpras', sarprasTotal, 5);
      syncOne('maintenance_gedung', 'Maintenance Gedung', gedungTotal, 6);
    },
    [uid, opsEntries],
  );

  const saveMaintenanceItem = useCallback(
    async (payload: {
      id?: string;
      monthKey: string;
      kitchenId: string;
      date: string;
      category: MaintenanceCategory;
      description: string;
      qty: number;
      unit: string;
      unitPrice: number;
    }) => {
      if (!uid) return;
      const itemId = payload.id || `mnt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const cleanQty = Math.max(0, Math.min(LIMITS.PM_MAX, Number(payload.qty) || 0));
      const cleanPrice = Math.max(0, Math.min(LIMITS.AMOUNT_MAX, Math.round(payload.unitPrice)));
      const cleanTotal = Math.max(0, Math.min(LIMITS.AMOUNT_MAX, Math.round(cleanQty * cleanPrice)));
      const cleanDesc = clampStr(payload.description, LIMITS.MAINTENANCE_DESC_MAX);
      const cleanUnit = clampStr(payload.unit, LIMITS.MAINTENANCE_UNIT_MAX);
      const cleanDate = payload.date && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(payload.date) ? payload.date : '';

      const existingForKitchen = maintenanceItems.filter(
        (m) => m.monthKey === payload.monthKey && m.kitchenId === payload.kitchenId,
      );
      const nextSort =
        payload.id
          ? existingForKitchen.find((m) => m.id === payload.id)?.sortOrder ?? existingForKitchen.length
          : existingForKitchen.reduce((max, m) => Math.max(max, m.sortOrder), -1) + 1;

      const nextKitchenItems = payload.id
        ? existingForKitchen.map((m) =>
            m.id === payload.id ? { category: payload.category, total: cleanTotal } : { category: m.category, total: m.total },
          )
        : [
            ...existingForKitchen.map((m) => ({ category: m.category, total: m.total })),
            { category: payload.category, total: cleanTotal },
          ];

      try {
        const batch = writeBatch(db);
        if (payload.id) {
          batch.update(doc(db, 'users', uid, 'koperasiMaintenance', itemId), {
            date: cleanDate,
            category: payload.category,
            description: cleanDesc,
            qty: cleanQty,
            unit: cleanUnit,
            unitPrice: cleanPrice,
            total: cleanTotal,
            sortOrder: nextSort,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(doc(db, 'users', uid, 'koperasiMaintenance', itemId), {
            ownerId: uid,
            monthKey: payload.monthKey,
            date: cleanDate,
            kitchenId: payload.kitchenId,
            category: payload.category,
            description: cleanDesc,
            qty: cleanQty,
            unit: cleanUnit,
            unitPrice: cleanPrice,
            total: cleanTotal,
            sortOrder: nextSort,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        appendOpsMaintenanceSync(batch, payload.monthKey, payload.kitchenId, nextKitchenItems);
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}/koperasiMaintenance/${itemId}`);
      }
    },
    [uid, maintenanceItems, appendOpsMaintenanceSync],
  );

  const deleteMaintenanceItem = useCallback(
    async (item: KoperasiMaintenance) => {
      if (!uid) return;
      const nextKitchenItems = maintenanceItems
        .filter((m) => m.monthKey === item.monthKey && m.kitchenId === item.kitchenId && m.id !== item.id)
        .map((m) => ({ category: m.category, total: m.total }));

      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'users', uid, 'koperasiMaintenance', item.id));
        appendOpsMaintenanceSync(batch, item.monthKey, item.kitchenId, nextKitchenItems);
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `users/${uid}/koperasiMaintenance/${item.id}`);
      }
    },
    [uid, maintenanceItems, appendOpsMaintenanceSync],
  );

  const loadNov2026Maintenance = useCallback(
    async (kitchenIds: string[]): Promise<number> => {
      if (!uid) return 0;
      const existingOpsIds = new Set(opsEntries.map((o) => o.id));
      return seedNov2026MaintenanceItems(uid, kitchenIds, existingOpsIds);
    },
    [uid, opsEntries],
  );

  const saveTransfer = useCallback(
    async (payload: {
      id?: string;
      monthKey: string;
      transferDate: string;
      recipientId: string;
      recipientName: string;
      kitchenScope: string;
      entryType: TransferEntryType;
      amount: number;
      destinationBank: string;
      destinationAccount: string;
      destinationName: string;
      note: string;
    }) => {
      if (!uid) return;
      const transferId = payload.id || `koptx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const path = `users/${uid}/koperasiTransfers/${transferId}`;
      const cleanAmount = Math.max(1, Math.min(LIMITS.AMOUNT_MAX, Math.round(payload.amount)));

      try {
        if (payload.id) {
          await updateDoc(doc(db, 'users', uid, 'koperasiTransfers', transferId), {
            monthKey: payload.monthKey,
            transferDate: payload.transferDate,
            recipientId: payload.recipientId,
            recipientName: clampStr(payload.recipientName, LIMITS.NAME_MAX),
            kitchenScope: payload.kitchenScope || 'all',
            entryType: payload.entryType,
            amount: cleanAmount,
            destinationBank: clampStr(payload.destinationBank, LIMITS.BANK_MAX),
            destinationAccount: clampStr(payload.destinationAccount, LIMITS.ACCOUNT_MAX),
            destinationName: clampStr(payload.destinationName, LIMITS.HOLDER_MAX),
            note: clampStr(payload.note, LIMITS.NOTE_MAX),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'users', uid, 'koperasiTransfers', transferId), {
            ownerId: uid,
            monthKey: payload.monthKey,
            transferDate: payload.transferDate,
            recipientId: payload.recipientId,
            recipientName: clampStr(payload.recipientName, LIMITS.NAME_MAX),
            kitchenScope: payload.kitchenScope || 'all',
            entryType: payload.entryType,
            amount: cleanAmount,
            destinationBank: clampStr(payload.destinationBank, LIMITS.BANK_MAX),
            destinationAccount: clampStr(payload.destinationAccount, LIMITS.ACCOUNT_MAX),
            destinationName: clampStr(payload.destinationName, LIMITS.HOLDER_MAX),
            note: clampStr(payload.note, LIMITS.NOTE_MAX),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [uid],
  );

  const deleteTransfer = useCallback(
    async (transferId: string) => {
      if (!uid) return;
      try {
        await deleteDoc(doc(db, 'users', uid, 'koperasiTransfers', transferId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `users/${uid}/koperasiTransfers/${transferId}`);
      }
    },
    [uid],
  );

  const saveRecipient = useCallback(
    async (payload: {
      id?: string;
      name: string;
      roleLabel: string;
      bankName: string;
      accountNumber: string;
      accountHolder: string;
      notes: string;
    }) => {
      if (!uid) return '';
      const cleanName = clampStr(payload.name, LIMITS.NAME_MAX);
      const id = payload.id || `${sanitizeId(cleanName)}_${Date.now().toString(36).slice(-4)}`;
      const path = `users/${uid}/koperasiRecipients/${id}`;
      try {
        if (payload.id) {
          await updateDoc(doc(db, 'users', uid, 'koperasiRecipients', id), {
            name: cleanName,
            roleLabel: clampStr(payload.roleLabel, LIMITS.ROLE_MAX),
            bankName: clampStr(payload.bankName, LIMITS.BANK_MAX),
            accountNumber: clampStr(payload.accountNumber, LIMITS.ACCOUNT_MAX),
            accountHolder: clampStr(payload.accountHolder, LIMITS.HOLDER_MAX),
            notes: clampStr(payload.notes, LIMITS.NOTE_MAX),
            updatedAt: serverTimestamp(),
          });

          const matching = allocations.filter((a) => a.recipientId === id && a.recipientName !== cleanName);
          if (matching.length > 0) {
            const batch = writeBatch(db);
            for (const a of matching) {
              batch.update(doc(db, 'users', uid, 'koperasiAllocations', a.id), {
                recipientName: cleanName,
                updatedAt: serverTimestamp(),
              });
            }
            await batch.commit();
          }
        } else {
          await setDoc(doc(db, 'users', uid, 'koperasiRecipients', id), {
            ownerId: uid,
            name: cleanName,
            roleLabel: clampStr(payload.roleLabel, LIMITS.ROLE_MAX),
            bankName: clampStr(payload.bankName, LIMITS.BANK_MAX),
            accountNumber: clampStr(payload.accountNumber, LIMITS.ACCOUNT_MAX),
            accountHolder: clampStr(payload.accountHolder, LIMITS.HOLDER_MAX),
            notes: clampStr(payload.notes, LIMITS.NOTE_MAX),
            sortOrder: recipients.length,
            isActive: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return id;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
        return '';
      }
    },
    [uid, recipients.length, allocations],
  );

  const deleteRecipient = useCallback(
    async (recipientId: string) => {
      if (!uid) return;
      try {
        const batch = writeBatch(db);
        for (const a of allocations.filter((x) => x.recipientId === recipientId)) {
          batch.delete(doc(db, 'users', uid, 'koperasiAllocations', a.id));
        }
        batch.delete(doc(db, 'users', uid, 'koperasiRecipients', recipientId));
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `users/${uid}/koperasiRecipients/${recipientId}`);
      }
    },
    [uid, allocations],
  );

  const saveKitchenAllocations = useCallback(
    async (
      targetMonthKey: string,
      kitchenId: string,
      drafts: { recipientId: string; recipientName: string; percentage: number }[],
    ) => {
      if (!uid) return;
      try {
        const batch = writeBatch(db);
        const now = serverTimestamp();
        const existingForKitchen = allocations.filter(
          (a) => a.monthKey === targetMonthKey && a.kitchenId === kitchenId,
        );
        const keepIds = new Set<string>();

        drafts.forEach((d, idx) => {
          const allocId = `${targetMonthKey}_${kitchenId}_${d.recipientId}`;
          keepIds.add(allocId);
          const cleanPct = Math.max(0, Math.min(100, Math.round(d.percentage * 1_000_000) / 1_000_000));
          const exists = existingForKitchen.find((e) => e.id === allocId);
          if (exists) {
            batch.update(doc(db, 'users', uid, 'koperasiAllocations', allocId), {
              recipientName: clampStr(d.recipientName, LIMITS.NAME_MAX),
              percentage: cleanPct,
              sortOrder: idx,
              updatedAt: now,
            });
          } else {
            batch.set(doc(db, 'users', uid, 'koperasiAllocations', allocId), {
              ownerId: uid,
              monthKey: targetMonthKey,
              kitchenId,
              recipientId: d.recipientId,
              recipientName: clampStr(d.recipientName, LIMITS.NAME_MAX),
              percentage: cleanPct,
              sortOrder: idx,
              createdAt: now,
              updatedAt: now,
            });
          }
        });

        for (const old of existingForKitchen) {
          if (!keepIds.has(old.id)) {
            batch.delete(doc(db, 'users', uid, 'koperasiAllocations', old.id));
          }
        }

        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${uid}/koperasiAllocations`);
      }
    },
    [uid, allocations],
  );

  const copyAllocationsFromPreviousMonth = useCallback(
    async (targetMonthKey: string): Promise<number> => {
      if (!uid) return 0;
      const prevMonth = shiftMonth(targetMonthKey, -1);
      const allocPath = `users/${uid}/koperasiAllocations`;
      try {
        const snap = await getDocs(
          query(collection(db, allocPath), where('ownerId', '==', uid), where('monthKey', '==', prevMonth), limit(150)),
        );
        if (snap.empty) return 0;
        const src = snap.docs.map((d) => d.data() as Omit<Allocation, 'id'>);
        await createKoperasiAllocationsForMonth(
          uid,
          targetMonthKey,
          src.map((a) => ({
            kitchenId: a.kitchenId,
            recipientId: a.recipientId,
            recipientName: a.recipientName,
            percentage: a.percentage,
            sortOrder: a.sortOrder,
          })),
        );
        return src.length;
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, allocPath);
        return 0;
      }
    },
    [uid],
  );

  return {
    recipients,
    allocations,
    incomes,
    opsEntries,
    maintenanceItems,
    transfers,
    historyBeforeMonth,
    hasLoadedBase,
    loadingMonth,
    loadError,
    retryLoad,
    saveIncome,
    saveMonthlyIncome,
    copyIncomeFromPreviousMonth,
    saveOpsCell,
    addOpsItemRow,
    deleteOpsItemRow,
    copyOpsFromPreviousMonth,
    saveMaintenanceItem,
    deleteMaintenanceItem,
    loadNov2026Maintenance,
    saveTransfer,
    deleteTransfer,
    saveRecipient,
    deleteRecipient,
    saveKitchenAllocations,
    copyAllocationsFromPreviousMonth,
  };
}
