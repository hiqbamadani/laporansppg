import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  limit,
  writeBatch,
  getDocs,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  Allocation,
  BgnFund,
  DailyEntry,
  Kitchen,
  Recipient,
  TransferEntryType,
  TransferLog,
  UserProfile,
} from '../types/sppg';
import { clampStr, LIMITS, sanitizeId } from '../types/sppg';
import { shiftMonth } from '../lib/format';
import { createDefaultAllocationsForMonth } from '../lib/seedData';
import type { SppgHistoryData } from '../lib/calculations';

const EMPTY_HISTORY: SppgHistoryData = {
  allocations: [],
  dailyEntries: [],
  transfers: [],
  bgnFunds: [],
};

export function useSppgData(uid: string | undefined, monthKey: string) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [kitchens, setKitchens] = useState<Kitchen[]>([]);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [dailyEntries, setDailyEntries] = useState<DailyEntry[]>([]);
  const [transfers, setTransfers] = useState<TransferLog[]>([]);
  const [bgnFunds, setBgnFunds] = useState<BgnFund[]>([]);
  const [historyBeforeMonth, setHistoryBeforeMonth] = useState<SppgHistoryData>(EMPTY_HISTORY);
  const [loadingMonth, setLoadingMonth] = useState(true);
  const [hasLoadedBase, setHasLoadedBase] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const captureError = useCallback((error: unknown, op: OperationType, path: string) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Firestore ${op} error at ${path}:`, message);
    setLoadError(`${message} (${op} ${path})`);
    setProfileLoaded(true);
    setHasLoadedBase(true);
    setLoadingMonth(false);
  }, []);

  const retryLoad = useCallback(() => {
    setLoadError(null);
    setProfileLoaded(false);
    setHasLoadedBase(false);
    setRetryNonce((n) => n + 1);
  }, []);

  // 1. Load user profile sentinel
  useEffect(() => {
    if (!uid) {
      setProfile(null);
      setProfileLoaded(false);
      setKitchens([]);
      setRecipients([]);
      setAllocations([]);
      setDailyEntries([]);
      setTransfers([]);
      setBgnFunds([]);
      setHistoryBeforeMonth(EMPTY_HISTORY);
      setHasLoadedBase(false);
      setLoadError(null);
      return;
    }

    let active = true;
    const loadProfile = async () => {
      try {
        const snap = await getDoc(doc(db, 'users', uid));
        if (!active) return;
        setProfile(snap.exists() ? (snap.data() as UserProfile) : null);
        setProfileLoaded(true);
      } catch (error) {
        if (!active) return;
        captureError(error, OperationType.GET, `users/${uid}`);
      }
    };
    void loadProfile();
    return () => {
      active = false;
    };
  }, [uid, retryNonce, captureError]);

  // 2. Real-time listeners for base catalogs (kitchens & recipients)
  useEffect(() => {
    if (!uid) return;

    const kitchensPath = `users/${uid}/kitchens`;
    const recipientsPath = `users/${uid}/recipients`;
    let gotK = false;
    let gotR = false;

    const unsubK = onSnapshot(
      query(collection(db, kitchensPath), where('ownerId', '==', uid), limit(30)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Kitchen, 'id'>) }))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
        setKitchens(list);
        gotK = true;
        if (gotK && gotR) setHasLoadedBase(true);
      },
      (error) => captureError(error, OperationType.LIST, kitchensPath),
    );

    const unsubR = onSnapshot(
      query(collection(db, recipientsPath), where('ownerId', '==', uid), limit(60)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Recipient, 'id'>) }))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
        setRecipients(list);
        gotR = true;
        if (gotK && gotR) setHasLoadedBase(true);
      },
      (error) => captureError(error, OperationType.LIST, recipientsPath),
    );

    return () => {
      unsubK();
      unsubR();
    };
  }, [uid, retryNonce, captureError]);

  // 3. Real-time listeners scoped to selected monthKey (allocations, dailyEntries, transfers)
  useEffect(() => {
    if (!uid) return;
    setLoadingMonth(true);

    let gotA = false;
    let gotD = false;
    let gotT = false;
    let gotB = false;
    const markDone = () => {
      if (gotA && gotD && gotT && gotB) setLoadingMonth(false);
    };

    const allocPath = `users/${uid}/allocations`;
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

    const dailyPath = `users/${uid}/dailyEntries`;
    const unsubD = onSnapshot(
      query(collection(db, dailyPath), where('ownerId', '==', uid), where('monthKey', '==', monthKey), limit(200)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DailyEntry, 'id'>) }));
        setDailyEntries(list);
        gotD = true;
        markDone();
      },
      (error) => captureError(error, OperationType.LIST, dailyPath),
    );

    const txPath = `users/${uid}/transfers`;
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

    const bgnPath = `users/${uid}/bgnFunds`;
    const unsubB = onSnapshot(
      query(collection(db, bgnPath), where('ownerId', '==', uid), where('monthKey', '==', monthKey), limit(300)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<BgnFund, 'id'>) }))
          .sort((a, b) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description));
        setBgnFunds(list);
        gotB = true;
        markDone();
      },
      (error) => captureError(error, OperationType.LIST, bgnPath),
    );

    return () => {
      unsubA();
      unsubD();
      unsubT();
      unsubB();
    };
  }, [uid, monthKey, retryNonce, captureError]);

  // 4. Load historical months (< monthKey) for automatic carryover into Tambahan / Kurang
  useEffect(() => {
    if (!uid) return;
    let cancelled = false;

    const loadPriorHistory = async () => {
      try {
        const [allocSnap, dailySnap, txSnap, bgnSnap] = await Promise.all([
          getDocs(query(collection(db, `users/${uid}/allocations`), where('ownerId', '==', uid), limit(1000))),
          getDocs(query(collection(db, `users/${uid}/dailyEntries`), where('ownerId', '==', uid), limit(1500))),
          getDocs(query(collection(db, `users/${uid}/transfers`), where('ownerId', '==', uid), limit(1000))),
          getDocs(query(collection(db, `users/${uid}/bgnFunds`), where('ownerId', '==', uid), limit(1000))),
        ]);
        if (cancelled) return;
        setHistoryBeforeMonth({
          allocations: allocSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Allocation, 'id'>) }))
            .filter((x) => x.monthKey < monthKey),
          dailyEntries: dailySnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<DailyEntry, 'id'>) }))
            .filter((x) => x.monthKey < monthKey),
          transfers: txSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<TransferLog, 'id'>) }))
            .filter((x) => x.monthKey < monthKey),
          bgnFunds: bgnSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<BgnFund, 'id'>) }))
            .filter((x) => x.monthKey < monthKey),
        });
      } catch (error) {
        console.error('Failed to load prior SPPG history for carryover:', error);
      }
    };

    void loadPriorHistory();
    return () => {
      cancelled = true;
    };
  }, [uid, monthKey, retryNonce]);

  const refreshProfile = useCallback(async () => {
    if (!uid) return;
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      setProfile(snap.exists() ? (snap.data() as UserProfile) : null);
      setProfileLoaded(true);
      setLoadError(null);
    } catch (error) {
      captureError(error, OperationType.GET, `users/${uid}`);
    }
  }, [uid, captureError]);

  // ---- Mutations ----
  const saveDailyEntry = useCallback(
    async (date: string, kitchenId: string, pmCount: number, ratePerPm: number, note = '') => {
      if (!uid) return;
      const entryId = `${date}_${kitchenId}`;
      const path = `users/${uid}/dailyEntries/${entryId}`;
      const cleanPm = Math.max(0, Math.min(LIMITS.PM_MAX, Math.round(pmCount)));
      const cleanRate = Math.max(1, Math.min(LIMITS.RATE_MAX, Math.round(ratePerPm)));
      const existing = dailyEntries.find((e) => e.id === entryId);
      const entryMonthKey = date.slice(0, 7);

      try {
        if (cleanPm === 0 && !note.trim() && existing) {
          await deleteDoc(doc(db, 'users', uid, 'dailyEntries', entryId));
          return;
        }
        if (cleanPm === 0 && !note.trim()) return;

        if (existing) {
          await updateDoc(doc(db, 'users', uid, 'dailyEntries', entryId), {
            pmCount: cleanPm,
            ratePerPm: cleanRate,
            totalAmount: cleanPm * cleanRate,
            note: clampStr(note, LIMITS.DAILY_NOTE_MAX),
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'users', uid, 'dailyEntries', entryId), {
            ownerId: uid,
            monthKey: entryMonthKey,
            date,
            kitchenId,
            pmCount: cleanPm,
            ratePerPm: cleanRate,
            totalAmount: cleanPm * cleanRate,
            note: clampStr(note, LIMITS.DAILY_NOTE_MAX),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [uid, dailyEntries],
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
      const transferId = payload.id || `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const path = `users/${uid}/transfers/${transferId}`;
      const cleanAmount = Math.max(1, Math.min(LIMITS.AMOUNT_MAX, Math.round(payload.amount)));

      try {
        if (payload.id) {
          await updateDoc(doc(db, 'users', uid, 'transfers', transferId), {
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
          await setDoc(doc(db, 'users', uid, 'transfers', transferId), {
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
      const path = `users/${uid}/transfers/${transferId}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'transfers', transferId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [uid],
  );

  const saveBgnFund = useCallback(
    async (payload: {
      id?: string;
      date: string;
      kitchenId: string;
      description: string;
      amount: number;
      note: string;
    }) => {
      if (!uid) return;
      const entryId = payload.id || `bgn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const path = `users/${uid}/bgnFunds/${entryId}`;
      const cleanMonthKey = payload.date.slice(0, 7);
      const cleanAmount = Math.max(1, Math.min(LIMITS.AMOUNT_MAX, Math.round(payload.amount)));
      const cleanDesc = clampStr(payload.description, LIMITS.BGN_DESC_MAX);
      const cleanNote = clampStr(payload.note, LIMITS.NOTE_MAX);

      try {
        if (payload.id) {
          await updateDoc(doc(db, 'users', uid, 'bgnFunds', entryId), {
            monthKey: cleanMonthKey,
            date: payload.date,
            kitchenId: payload.kitchenId,
            description: cleanDesc,
            amount: cleanAmount,
            note: cleanNote,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'users', uid, 'bgnFunds', entryId), {
            ownerId: uid,
            monthKey: cleanMonthKey,
            date: payload.date,
            kitchenId: payload.kitchenId,
            description: cleanDesc,
            amount: cleanAmount,
            note: cleanNote,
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

  const deleteBgnFund = useCallback(
    async (entryId: string) => {
      if (!uid) return;
      const path = `users/${uid}/bgnFunds/${entryId}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'bgnFunds', entryId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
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
      const path = `users/${uid}/recipients/${id}`;
      try {
        if (payload.id) {
          await updateDoc(doc(db, 'users', uid, 'recipients', id), {
            name: cleanName,
            roleLabel: clampStr(payload.roleLabel, LIMITS.ROLE_MAX),
            bankName: clampStr(payload.bankName, LIMITS.BANK_MAX),
            accountNumber: clampStr(payload.accountNumber, LIMITS.ACCOUNT_MAX),
            accountHolder: clampStr(payload.accountHolder, LIMITS.HOLDER_MAX),
            notes: clampStr(payload.notes, LIMITS.NOTE_MAX),
            updatedAt: serverTimestamp(),
          });

          // Keep recipientName synced inside current month's allocations if renamed
          const matching = allocations.filter((a) => a.recipientId === id && a.recipientName !== cleanName);
          if (matching.length > 0) {
            const batch = writeBatch(db);
            for (const a of matching) {
              batch.update(doc(db, 'users', uid, 'allocations', a.id), {
                recipientName: cleanName,
                updatedAt: serverTimestamp(),
              });
            }
            await batch.commit();
          }
        } else {
          await setDoc(doc(db, 'users', uid, 'recipients', id), {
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
      }
    },
    [uid, recipients.length, allocations],
  );

  const deleteRecipient = useCallback(
    async (recipientId: string) => {
      if (!uid) return;
      const path = `users/${uid}/recipients/${recipientId}`;
      try {
        const batch = writeBatch(db);
        const relatedAllocs = allocations.filter((a) => a.recipientId === recipientId);
        for (const a of relatedAllocs) {
          batch.delete(doc(db, 'users', uid, 'allocations', a.id));
        }
        batch.delete(doc(db, 'users', uid, 'recipients', recipientId));
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [uid, allocations],
  );

  const saveKitchen = useCallback(
    async (kitchenId: string, name: string, ratePerPm: number, colorHex: string) => {
      if (!uid) return;
      const path = `users/${uid}/kitchens/${kitchenId}`;
      const existing = kitchens.find((k) => k.id === kitchenId);
      const cleanRate = Math.max(1, Math.min(LIMITS.RATE_MAX, Math.round(ratePerPm)));
      try {
        if (existing) {
          await updateDoc(doc(db, 'users', uid, 'kitchens', kitchenId), {
            name: clampStr(name, LIMITS.KITCHEN_NAME_MAX),
            ratePerPm: cleanRate,
            colorHex,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'users', uid, 'kitchens', kitchenId), {
            ownerId: uid,
            name: clampStr(name, LIMITS.KITCHEN_NAME_MAX),
            ratePerPm: cleanRate,
            colorHex,
            sortOrder: kitchens.length,
            isActive: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [uid, kitchens],
  );

  const upsertAllocation = useCallback(
    async (targetMonthKey: string, kitchenId: string, recipient: Recipient, percentage: number, sortOrder?: number) => {
      if (!uid) return;
      const allocId = `${targetMonthKey}_${kitchenId}_${recipient.id}`;
      const path = `users/${uid}/allocations/${allocId}`;
      const cleanPct = Math.max(0, Math.min(100, Math.round(percentage * 100) / 100));
      const existing = allocations.find((a) => a.id === allocId);

      try {
        if (existing) {
          await updateDoc(doc(db, 'users', uid, 'allocations', allocId), {
            recipientName: clampStr(recipient.name, LIMITS.NAME_MAX),
            percentage: cleanPct,
            sortOrder: sortOrder ?? existing.sortOrder,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'users', uid, 'allocations', allocId), {
            ownerId: uid,
            monthKey: targetMonthKey,
            kitchenId,
            recipientId: recipient.id,
            recipientName: clampStr(recipient.name, LIMITS.NAME_MAX),
            percentage: cleanPct,
            sortOrder: sortOrder ?? allocations.filter((a) => a.kitchenId === kitchenId).length,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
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
      const path = `users/${uid}/allocations`;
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
            batch.update(doc(db, 'users', uid, 'allocations', allocId), {
              recipientName: clampStr(d.recipientName, LIMITS.NAME_MAX),
              percentage: cleanPct,
              sortOrder: idx,
              updatedAt: now,
            });
          } else {
            batch.set(doc(db, 'users', uid, 'allocations', allocId), {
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
            batch.delete(doc(db, 'users', uid, 'allocations', old.id));
          }
        }

        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [uid, allocations],
  );

  const deleteAllocation = useCallback(
    async (allocationId: string) => {
      if (!uid) return;
      const path = `users/${uid}/allocations/${allocationId}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'allocations', allocationId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [uid],
  );

  const copyAllocationsFromPreviousMonth = useCallback(
    async (targetMonthKey: string): Promise<number> => {
      if (!uid) return 0;
      const prevMonth = shiftMonth(targetMonthKey, -1);
      const allocPath = `users/${uid}/allocations`;
      try {
        const snap = await getDocs(
          query(collection(db, allocPath), where('ownerId', '==', uid), where('monthKey', '==', prevMonth), limit(150)),
        );
        if (snap.empty) return 0;
        const src = snap.docs.map((d) => d.data() as Omit<Allocation, 'id'>);
        await createDefaultAllocationsForMonth(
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
      }
    },
    [uid],
  );

  return {
    profile,
    profileLoaded,
    hasLoadedBase,
    loadingMonth,
    loadError,
    retryLoad,
    kitchens,
    recipients,
    allocations,
    dailyEntries,
    transfers,
    bgnFunds,
    historyBeforeMonth,
    refreshProfile,
    saveDailyEntry,
    saveTransfer,
    deleteTransfer,
    saveBgnFund,
    deleteBgnFund,
    saveRecipient,
    deleteRecipient,
    saveKitchen,
    upsertAllocation,
    saveKitchenAllocations,
    deleteAllocation,
    copyAllocationsFromPreviousMonth,
  };
}
