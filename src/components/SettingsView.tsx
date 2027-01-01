import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import type { Allocation, Kitchen, Recipient } from '../types/sppg';
import { formatMonthLabel, formatPercent, formatRp, parseNumericInput } from '../lib/format';
import { getKitchenTheme, SPLIT_SEGMENT_PALETTE } from '../lib/theme';

interface SettingsViewProps {
  monthKey: string;
  kitchens: Kitchen[];
  recipients: Recipient[];
  revenueByKitchen: Record<string, { pmTotal: number; amountTotal: number; activeDays: number }>;
  allocationsByKitchen: Record<string, Allocation[]>;
  onSaveKitchenAllocations: (
    monthKey: string,
    kitchenId: string,
    drafts: { recipientId: string; recipientName: string; percentage: number }[],
  ) => Promise<void>;
  onCopyPrevAllocations: () => Promise<number>;
  onSaveRecipient: (payload: {
    id?: string;
    name: string;
    roleLabel: string;
    bankName: string;
    accountNumber: string;
    accountHolder: string;
    notes: string;
  }) => Promise<string | undefined>;
  onDeleteRecipient: (recipientId: string) => Promise<void>;
  onSaveKitchen: (kitchenId: string, name: string, ratePerPm: number, colorHex: string) => Promise<void>;
  hideKitchenRates?: boolean;
}

type SplitInputMode = 'percent' | 'nominal';

interface DraftRow {
  recipientId: string;
  recipientName: string;
  percentageStr: string;
  exactPct?: number;
  inputMode?: SplitInputMode;
}

type SubTab = 'split' | 'matrix' | 'recipients';

const SEGMENT_PALETTE = SPLIT_SEGMENT_PALETTE;

function parsePct(raw: string): number {
  const num = parseFloat(raw.replace(',', '.'));
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num * 1_000_000) / 1_000_000));
}

function getRowPct(row: DraftRow): number {
  return row.exactPct !== undefined ? row.exactPct : parsePct(row.percentageStr);
}

function formatPctInput(value: number): string {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return '0';
  const rounded = Math.round(num * 100) / 100;
  return String(rounded);
}

export function SettingsView({
  monthKey,
  kitchens,
  recipients,
  revenueByKitchen,
  allocationsByKitchen,
  onSaveKitchenAllocations,
  onCopyPrevAllocations,
  onSaveRecipient,
  onDeleteRecipient,
  onSaveKitchen,
  hideKitchenRates = false,
}: SettingsViewProps) {
  const [subTab, setSubTab] = useState<SubTab>('split');
  const [selectedKitchenId, setSelectedKitchenId] = useState(kitchens[0]?.id || 'pagu');
  const [drafts, setDrafts] = useState<DraftRow[]>([]);
  const [pickRecipientId, setPickRecipientId] = useState('');
  const [savingPct, setSavingPct] = useState(false);
  const [pctNotice, setPctNotice] = useState('');
  const [quickNewName, setQuickNewName] = useState('');
  const [creatingQuick, setCreatingQuick] = useState(false);
  const [addInputMode, setAddInputMode] = useState<SplitInputMode>('percent');
  const [addInitialValue, setAddInitialValue] = useState('');
  const [editingSimIdx, setEditingSimIdx] = useState<number | null>(null);
  const [editingSimRaw, setEditingSimRaw] = useState('');
  const pendingFocusRef = useRef<{ recipientId: string; mode: SplitInputMode } | null>(null);

  // All-kitchen matrix drafts: key = `${kitchenId}::${recipientId}`
  const [matrixDrafts, setMatrixDrafts] = useState<Record<string, string>>({});
  const [savingMatrix, setSavingMatrix] = useState(false);
  const [matrixNotice, setMatrixNotice] = useState('');

  // Recipient directory state
  const [recipientSearch, setRecipientSearch] = useState('');
  const [editingRec, setEditingRec] = useState<Recipient | null>(null);
  const [recName, setRecName] = useState('');
  const [recRole, setRecRole] = useState('');
  const [recBank, setRecBank] = useState('');
  const [recAccount, setRecAccount] = useState('');
  const [recHolder, setRecHolder] = useState('');
  const [recNotes, setRecNotes] = useState('');
  const [savingRec, setSavingRec] = useState(false);
  const [recNotice, setRecNotice] = useState('');
  const [confirmDeleteRecId, setConfirmDeleteRecId] = useState<string | null>(null);

  // Kitchen rates
  const [kitchenRates, setKitchenRates] = useState<Record<string, string>>({});
  const [savingKitchenId, setSavingKitchenId] = useState<string | null>(null);
  const [rateNotice, setRateNotice] = useState('');

  useEffect(() => {
    if (!kitchens.find((k) => k.id === selectedKitchenId) && kitchens[0]) {
      setSelectedKitchenId(kitchens[0].id);
    }
    const rates: Record<string, string> = {};
    for (const k of kitchens) rates[k.id] = formatRp(k.ratePerPm, false);
    setKitchenRates(rates);
  }, [kitchens, selectedKitchenId]);

  useEffect(() => {
    const existing = allocationsByKitchen[selectedKitchenId] ?? [];
    setDrafts(
      existing.map((a) => ({
        recipientId: a.recipientId,
        recipientName: a.recipientName,
        percentageStr: formatPctInput(a.percentage),
        exactPct: a.percentage,
        inputMode: 'percent',
      })),
    );
    setEditingSimIdx(null);
    setEditingSimRaw('');
    setAddInitialValue('');
    setPctNotice('');
  }, [selectedKitchenId, allocationsByKitchen, monthKey]);

  useEffect(() => {
    const target = pendingFocusRef.current;
    if (!target) return;
    const selector = `input[data-focus-key="${target.recipientId}::${target.mode}"]`;
    const el = document.querySelector<HTMLInputElement>(selector);
    if (el) {
      el.focus();
      requestAnimationFrame(() => el.select());
      pendingFocusRef.current = null;
    }
  }, [drafts]);

  useEffect(() => {
    const map: Record<string, string> = {};
    for (const k of kitchens) {
      const list = allocationsByKitchen[k.id] ?? [];
      for (const r of recipients) {
        const found = list.find((a) => a.recipientId === r.id);
        map[`${k.id}::${r.id}`] = found ? String(found.percentage) : '';
      }
    }
    setMatrixDrafts(map);
    setMatrixNotice('');
  }, [kitchens, recipients, allocationsByKitchen, monthKey]);

  const selectedKitchen = kitchens.find((k) => k.id === selectedKitchenId);
  const selectedRevenue = revenueByKitchen[selectedKitchenId]?.amountTotal ?? 0;

  const rawDraftTotal = drafts.reduce((acc, d) => acc + getRowPct(d), 0);
  const draftTotal = Math.round(rawDraftTotal * 100) / 100;
  const diffPct = Math.round((draftTotal - 100) * 100) / 100;

  const isSplitDirty = useMemo(() => {
    const orig = allocationsByKitchen[selectedKitchenId] ?? [];
    if (orig.length !== drafts.length) return true;
    return drafts.some((d, i) => {
      const o = orig[i];
      return !o || o.recipientId !== d.recipientId || Math.abs(o.percentage - getRowPct(d)) > 0.000001;
    });
  }, [allocationsByKitchen, selectedKitchenId, drafts]);

  const availableRecipients = recipients.filter((r) => !drafts.some((d) => d.recipientId === r.id));

  const kitchenSummaryStats = useMemo(() => {
    return kitchens.map((k) => {
      const list = allocationsByKitchen[k.id] ?? [];
      const totalPct = Math.round(list.reduce((acc, a) => acc + a.percentage, 0) * 100) / 100;
      const rev = revenueByKitchen[k.id]?.amountTotal ?? 0;
      return { kitchen: k, list, totalPct, rev };
    });
  }, [kitchens, allocationsByKitchen, revenueByKitchen]);

  const moveRow = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= drafts.length) return;
    setDrafts((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const resetSplitDrafts = () => {
    const existing = allocationsByKitchen[selectedKitchenId] ?? [];
    setDrafts(
      existing.map((a) => ({
        recipientId: a.recipientId,
        recipientName: a.recipientName,
        percentageStr: formatPctInput(a.percentage),
        exactPct: a.percentage,
        inputMode: 'percent',
      })),
    );
    setEditingSimIdx(null);
    setEditingSimRaw('');
    setAddInitialValue('');
    setPctNotice('');
  };

  const handleAutoBalanceRow = (idx: number) => {
    const currentVal = getRowPct(drafts[idx]);
    const rawDiff = rawDraftTotal - 100;
    const needed = Math.max(0, Math.min(100, Math.round((currentVal - rawDiff) * 1_000_000) / 1_000_000));
    setDrafts((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], percentageStr: formatPctInput(needed), exactPct: needed };
      return next;
    });
  };

  const buildNewDraftRow = (recipientId: string, recipientName: string): { row: DraftRow; focusMode: SplitInputMode } => {
    const mode: SplitInputMode = addInputMode === 'nominal' && selectedRevenue > 0 ? 'nominal' : 'percent';
    const trimmedVal = addInitialValue.trim();

    if (mode === 'nominal') {
      const rawNominal = trimmedVal ? parseNumericInput(trimmedVal) : 0;
      const clampedNominal = trimmedVal
        ? Math.min(rawNominal, selectedRevenue)
        : rawDraftTotal < 100
          ? Math.round(((100 - rawDraftTotal) * selectedRevenue) / 100)
          : 0;
      const nextPct =
        selectedRevenue > 0
          ? Math.max(0, Math.min(100, Math.round((clampedNominal / selectedRevenue) * 100 * 1_000_000) / 1_000_000))
          : 0;
      return {
        row: {
          recipientId,
          recipientName,
          percentageStr: formatPctInput(nextPct),
          exactPct: nextPct,
          inputMode: 'nominal',
        },
        focusMode: 'nominal',
      };
    }

    const defaultPct = trimmedVal
      ? parsePct(trimmedVal)
      : rawDraftTotal < 100
        ? Math.max(0, Math.min(100, Math.round((100 - rawDraftTotal) * 1_000_000) / 1_000_000))
        : 0;
    return {
      row: {
        recipientId,
        recipientName,
        percentageStr: formatPctInput(defaultPct),
        exactPct: defaultPct,
        inputMode: 'percent',
      },
      focusMode: 'percent',
    };
  };

  const handleAddAllocationRow = () => {
    const rec = recipients.find((r) => r.id === pickRecipientId) || availableRecipients[0];
    if (!rec) return;
    const { row, focusMode } = buildNewDraftRow(rec.id, rec.name);
    pendingFocusRef.current = { recipientId: rec.id, mode: focusMode };
    setDrafts((prev) => [...prev, row]);
    setPickRecipientId('');
    setAddInitialValue('');
  };

  const handleQuickCreateAndAdd = async () => {
    const trimmed = quickNewName.trim();
    if (!trimmed) return;
    setCreatingQuick(true);
    try {
      const upperName = trimmed.toUpperCase();
      const newId = await onSaveRecipient({
        name: upperName,
        roleLabel: '',
        bankName: '',
        accountNumber: '',
        accountHolder: '',
        notes: '',
      });
      if (newId) {
        const { row, focusMode } = buildNewDraftRow(newId, upperName);
        pendingFocusRef.current = { recipientId: newId, mode: focusMode };
        setDrafts((prev) => [...prev, row]);
      }
      setQuickNewName('');
      setAddInitialValue('');
    } finally {
      setCreatingQuick(false);
    }
  };

  const handleSavePercentages = async () => {
    setSavingPct(true);
    setPctNotice('');
    try {
      await onSaveKitchenAllocations(
        monthKey,
        selectedKitchenId,
        drafts.map((d) => ({
          recipientId: d.recipientId,
          recipientName: d.recipientName,
          percentage: getRowPct(d),
        })),
      );
      setPctNotice(`Skema ${selectedKitchen?.name ?? ''} tersimpan.`);
      setTimeout(() => setPctNotice(''), 3500);
    } finally {
      setSavingPct(false);
    }
  };

  const handleSaveAllMatrix = async () => {
    setSavingMatrix(true);
    setMatrixNotice('');
    try {
      for (const k of kitchens) {
        const existingOrder = new Map<string, number>();
        (allocationsByKitchen[k.id] ?? []).forEach((a, i) => existingOrder.set(a.recipientId, i));
        const activeRows = recipients
          .map((r) => {
            const raw = matrixDrafts[`${k.id}::${r.id}`] ?? '';
            const pct = parsePct(raw);
            return { recipientId: r.id, recipientName: r.name, percentage: pct, order: existingOrder.get(r.id) ?? 999 };
          })
          .filter((row) => row.percentage > 0)
          .sort((a, b) => a.order - b.order);

        await onSaveKitchenAllocations(
          monthKey,
          k.id,
          activeRows.map(({ recipientId, recipientName, percentage }) => ({
            recipientId,
            recipientName,
            percentage,
          })),
        );
      }
      setMatrixNotice('Seluruh skema persentase 3 dapur berhasil disimpan.');
      setTimeout(() => setMatrixNotice(''), 4000);
    } finally {
      setSavingMatrix(false);
    }
  };

  const handleCopyPrev = async () => {
    const count = await onCopyPrevAllocations();
    const msg = count > 0 ? `Disalin ${count} baris persentase dari bulan lalu.` : 'Tidak ditemukan skema di bulan lalu.';
    setPctNotice(msg);
    setMatrixNotice(msg);
    setTimeout(() => {
      setPctNotice('');
      setMatrixNotice('');
    }, 3500);
  };

  const resetRecForm = () => {
    setEditingRec(null);
    setRecName('');
    setRecRole('');
    setRecBank('');
    setRecAccount('');
    setRecHolder('');
    setRecNotes('');
  };

  const startEditRec = (r: Recipient) => {
    setEditingRec(r);
    setRecName(r.name);
    setRecRole(r.roleLabel);
    setRecBank(r.bankName);
    setRecAccount(r.accountNumber);
    setRecHolder(r.accountHolder);
    setRecNotes(r.notes);
    setRecNotice('');
  };

  const handleSubmitRecipient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recName.trim()) return;
    setSavingRec(true);
    setRecNotice('');
    try {
      await onSaveRecipient({
        id: editingRec?.id,
        name: recName,
        roleLabel: recRole,
        bankName: recBank,
        accountNumber: recAccount,
        accountHolder: recHolder,
        notes: recNotes,
      });
      setRecNotice(editingRec ? 'Data penerima diperbarui.' : 'Penerima baru ditambahkan.');
      resetRecForm();
      setTimeout(() => setRecNotice(''), 3500);
    } finally {
      setSavingRec(false);
    }
  };

  const handleSaveKitchenRate = async (k: Kitchen) => {
    const numeric = parseNumericInput(kitchenRates[k.id] || '2000');
    if (numeric <= 0) return;
    setSavingKitchenId(k.id);
    setRateNotice('');
    try {
      await onSaveKitchen(k.id, k.name, numeric, k.colorHex);
      setRateNotice(`Tarif ${k.name} diperbarui menjadi ${formatRp(numeric)}/PM.`);
      setTimeout(() => setRateNotice(''), 3000);
    } finally {
      setSavingKitchenId(null);
    }
  };

  const filteredRecipients = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return recipients;
    return recipients.filter((r) =>
      `${r.name} ${r.roleLabel} ${r.bankName} ${r.accountNumber} ${r.accountHolder}`.toLowerCase().includes(q),
    );
  }, [recipients, recipientSearch]);

  const recipientKitchenUsage = useMemo(() => {
    const map: Record<string, { kitchenName: string; colorHex: string; pct: number }[]> = {};
    for (const r of recipients) map[r.id] = [];
    for (let i = 0; i < kitchens.length; i++) {
      const k = kitchens[i];
      const t = getKitchenTheme(k, i);
      for (const a of allocationsByKitchen[k.id] ?? []) {
        if (!map[a.recipientId]) map[a.recipientId] = [];
        map[a.recipientId].push({ kitchenName: k.name, colorHex: t.chart, pct: a.percentage });
      }
    }
    return map;
  }, [kitchens, recipients, allocationsByKitchen]);

  return (
    <div className="space-y-6">
      {/* Top 3-Kitchen Status Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {kitchenSummaryStats.map(({ kitchen, list, totalPct, rev }, kIdx) => {
          const t = getKitchenTheme(kitchen, kIdx);
          const isSelected = subTab === 'split' && selectedKitchenId === kitchen.id;
          const isBalanced = Math.abs(totalPct - 100) <= 0.01;
          return (
            <button
              key={kitchen.id}
              type="button"
              onClick={() => {
                setSelectedKitchenId(kitchen.id);
                setSubTab('split');
              }}
              className={`text-left rounded-xl p-4 border-2 transition-all cursor-pointer ${
                isSelected ? 'shadow-sm' : 'hover:opacity-95'
              }`}
              style={{
                backgroundColor: t.softBg,
                borderColor: isSelected ? t.chart : t.border,
              }}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold" style={{ color: t.text }}>
                  {kitchen.name}
                </span>
                <span className={`num text-xs font-semibold ${isBalanced ? 'text-[#047857]' : 'text-[#B45309]'}`}>
                  {formatPercent(totalPct)} {isBalanced ? '· Seimbang' : ''}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#334155]">
                {list.length} penerima · Pendapatan <span className="num font-semibold text-[#0F172A]">{formatRp(rev)}</span>
              </p>

              {/* Mini proportional allocation bar */}
              <div className="mt-3 h-2.5 w-full bg-white/80 rounded-full overflow-hidden flex">
                {list.map((a, idx) => (
                  <div
                    key={a.id}
                    style={{
                      width: `${Math.min(100, a.percentage)}%`,
                      backgroundColor: SEGMENT_PALETTE[idx % SEGMENT_PALETTE.length],
                    }}
                    title={`${a.recipientName}: ${formatPercent(a.percentage)}`}
                  />
                ))}
              </div>
            </button>
          );
        })}
      </div>

      {/* Sub-Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E2E8F0] rounded-lg">
          <button
            onClick={() => setSubTab('split')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'split' ? 'bg-[#0D9488] text-white shadow-xs' : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            Atur per Dapur
          </button>
          <button
            onClick={() => setSubTab('matrix')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'matrix' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            Matriks 3 Dapur
          </button>
          <button
            onClick={() => setSubTab('recipients')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'recipients' ? 'bg-[#F97316] text-white shadow-xs' : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            Daftar Penerima &amp; Rekening ({recipients.length})
          </button>
        </div>

        <button
          onClick={() => void handleCopyPrev()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFB] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          <Copy className="w-3.5 h-3.5" />
          Salin Skema Bulan Lalu
        </button>
      </div>

      {/* TAB 1: Per-Kitchen Interactive Percentage Editor */}
      {subTab === 'split' && (() => {
        const skIdx = Math.max(0, kitchens.findIndex((k) => k.id === selectedKitchenId));
        const skTheme = getKitchenTheme(selectedKitchen ?? { id: selectedKitchenId, name: selectedKitchenId }, skIdx);
        return (
        <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
          <div
            className="px-5 py-4 border-b border-[#E2E6EC] flex flex-wrap items-center justify-between gap-3"
            style={{ backgroundColor: skTheme.softBg }}
          >
            <div>
              <h2 className="text-sm font-bold" style={{ color: skTheme.text }}>
                Skema Persentase {selectedKitchen?.name} — {formatMonthLabel(monthKey)}
              </h2>
              <p className="text-xs text-[#475569] mt-0.5">
                Ubah persentase (%) atau langsung masukkan nominal (Rp) pada kolom Simulasi Bulan Ini. Perubahan hanya berlaku untuk bulan {formatMonthLabel(monthKey)}.
              </p>
            </div>
            <div className="text-xs font-medium">
              <span className="text-[#64748B]">Total Draft: </span>
              <span className={`num font-semibold ${Math.abs(diffPct) <= 0.01 ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                {formatPercent(draftTotal)}
              </span>
              {Math.abs(diffPct) <= 0.01 ? (
                <span className="ml-2 text-[#15803D]">Seimbang</span>
              ) : (
                <span className="ml-2 text-[#B91C1C]">
                  {diffPct > 0 ? `Lebih ${formatPercent(diffPct)}` : `Kurang ${formatPercent(Math.abs(diffPct))}`}
                </span>
              )}
            </div>
          </div>

          <div className="p-5 space-y-5">
            {/* Live Draft Split Bar */}
            <div>
              <div className="h-3.5 w-full bg-[#F1F5F9] rounded-full overflow-hidden flex">
                {drafts.map((row, idx) => {
                  const pct = getRowPct(row);
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={row.recipientId}
                      style={{
                        width: `${Math.min(100, pct)}%`,
                        backgroundColor: SEGMENT_PALETTE[idx % SEGMENT_PALETTE.length],
                      }}
                      title={`${row.recipientName}: ${formatPercent(pct)}`}
                    />
                  );
                })}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-[#475569]">
                {drafts.map((row, idx) => (
                  <span key={row.recipientId} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span
                      className="w-2 h-2 rounded-sm inline-block"
                      style={{ backgroundColor: SEGMENT_PALETTE[idx % SEGMENT_PALETTE.length] }}
                    />
                    {row.recipientName} <span className="num text-[#64748B]">{formatPercent(getRowPct(row))}</span>
                  </span>
                ))}
              </div>
            </div>

            {/* Interactive Table with Live Rupiah Simulation & Reorder */}
            <div className="border border-[#E2E6EC] rounded-lg overflow-x-auto">
              <table className="w-full text-sm border-collapse min-w-[680px]">
                <thead>
                  <tr className="bg-[#F8FAFB] border-b border-[#E2E6EC] text-xs font-medium text-[#475569]">
                    <th className="text-left px-4 py-2.5 w-[72px]">Urutan</th>
                    <th className="text-left px-3 py-2.5">Penerima</th>
                    <th className="text-right px-3 py-2.5 w-[165px]">Persentase (%)</th>
                    <th className="text-right px-3 py-2.5 w-[195px]">Simulasi Bulan Ini</th>
                    <th className="text-right px-4 py-2.5 w-[140px]">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF1F5]">
                  {drafts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-xs text-[#64748B]">
                        Belum ada penerima pada dapur ini untuk bulan {formatMonthLabel(monthKey)}.
                      </td>
                    </tr>
                  ) : (
                    drafts.map((row, idx) => {
                      const pct = getRowPct(row);
                      const simRp = Math.round((selectedRevenue * pct) / 100);
                      const isEditingSim = editingSimIdx === idx;
                      const isNominalMode = row.inputMode === 'nominal' && selectedRevenue > 0;
                      return (
                        <tr key={row.recipientId} className="hover:bg-[#F8FAFB]">
                          <td className="px-4 py-2 whitespace-nowrap">
                            <div className="inline-flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => moveRow(idx, -1)}
                                disabled={idx === 0}
                                className="p-1 text-[#64748B] hover:text-[#0F172A] disabled:opacity-30 cursor-pointer"
                                aria-label="Geser ke atas"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveRow(idx, 1)}
                                disabled={idx === drafts.length - 1}
                                className="p-1 text-[#64748B] hover:text-[#0F172A] disabled:opacity-30 cursor-pointer"
                                aria-label="Geser ke bawah"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 font-medium text-[#0F172A]">
                            <span className="inline-flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-sm shrink-0"
                                style={{ backgroundColor: SEGMENT_PALETTE[idx % SEGMENT_PALETTE.length] }}
                              />
                              {row.recipientName}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="text"
                                inputMode="decimal"
                                data-focus-key={`${row.recipientId}::percent`}
                                value={row.percentageStr}
                                onFocus={() => {
                                  if (row.inputMode !== 'percent') {
                                    setDrafts((prev) => {
                                      const next = [...prev];
                                      next[idx] = { ...next[idx], inputMode: 'percent' };
                                      return next;
                                    });
                                  }
                                }}
                                onChange={(e) => {
                                  const next = [...drafts];
                                  next[idx] = {
                                    ...next[idx],
                                    percentageStr: e.target.value,
                                    exactPct: undefined,
                                    inputMode: 'percent',
                                  };
                                  setDrafts(next);
                                }}
                                aria-label={`Persentase untuk ${row.recipientName}`}
                                className={`w-24 h-8 px-2.5 text-right num text-sm rounded-md border focus:border-[#0D9488] focus:outline-none ${
                                  !isNominalMode
                                    ? 'bg-white border-[#99F6E4] text-[#0F172A]'
                                    : 'bg-[#F8FAFB] border-[#CBD5E1] text-[#475569]'
                                }`}
                              />
                              <span className="text-xs text-[#64748B]">%</span>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            {selectedRevenue > 0 ? (
                              <div className="inline-flex items-center gap-1">
                                <span className="text-xs text-[#64748B]">Rp</span>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  data-focus-key={`${row.recipientId}::nominal`}
                                  value={isEditingSim ? editingSimRaw : formatRp(simRp, false)}
                                  onFocus={(e) => {
                                    setEditingSimIdx(idx);
                                    setEditingSimRaw(simRp > 0 ? formatRp(simRp, false) : '');
                                    if (row.inputMode !== 'nominal') {
                                      setDrafts((prev) => {
                                        const next = [...prev];
                                        next[idx] = { ...next[idx], inputMode: 'nominal' };
                                        return next;
                                      });
                                    }
                                    requestAnimationFrame(() => e.target.select());
                                  }}
                                  onChange={(e) => {
                                    const rawNum = parseNumericInput(e.target.value);
                                    const clamped = Math.min(rawNum, selectedRevenue);
                                    setEditingSimRaw(clamped > 0 ? formatRp(clamped, false) : '');
                                    const nextPct = Math.max(
                                      0,
                                      Math.min(100, Math.round((clamped / selectedRevenue) * 100 * 1_000_000) / 1_000_000),
                                    );
                                    setDrafts((prev) => {
                                      const next = [...prev];
                                      next[idx] = {
                                        ...next[idx],
                                        exactPct: nextPct,
                                        percentageStr: formatPctInput(nextPct),
                                        inputMode: 'nominal',
                                      };
                                      return next;
                                    });
                                  }}
                                  onBlur={() => {
                                    setEditingSimIdx(null);
                                    setEditingSimRaw('');
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  aria-label={`Simulasi nominal untuk ${row.recipientName}`}
                                  className={`w-32 h-8 px-2.5 text-right num text-sm rounded-md border focus:border-[#0D9488] focus:outline-none ${
                                    isNominalMode
                                      ? 'bg-white border-[#0D9488] text-[#0F172A] ring-1 ring-[#99F6E4]'
                                      : 'bg-white border-[#CBD5E1] text-[#0F172A]'
                                  }`}
                                />
                              </div>
                            ) : (
                              <span
                                className="num text-sm text-[#94A3B8]"
                                title="Isi pendapatan bulan ini terlebih dahulu untuk memasukkan nominal simulasi"
                              >
                                —
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {Math.abs(diffPct) > 0.01 && (
                                <button
                                  type="button"
                                  onClick={() => handleAutoBalanceRow(idx)}
                                  className="text-[11px] font-medium text-[#0F766E] hover:underline cursor-pointer"
                                  title="Sesuaikan baris ini agar total tepat 100%"
                                >
                                  Pas-kan 100%
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setDrafts((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
                                aria-label={`Keluarkan ${row.recipientName}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {drafts.length > 0 && (
                  <tfoot>
                    <tr className="bg-[#F8FAFB] border-t border-[#CBD5E1] text-xs font-semibold text-[#0F172A]">
                      <td colSpan={2} className="px-4 py-2.5">
                        TOTAL {selectedKitchen?.name}
                      </td>
                      <td className={`px-3 py-2.5 text-right num ${Math.abs(diffPct) <= 0.01 ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                        {formatPercent(draftTotal)}
                      </td>
                      <td className="px-3 py-2.5 text-right num">
                        {selectedRevenue > 0
                          ? formatRp(
                              drafts.reduce((acc, r) => acc + Math.round((selectedRevenue * getRowPct(r)) / 100), 0),
                              false,
                            )
                          : '—'}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            {/* Add Existing or Quick-Create New Recipient */}
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center gap-2.5 p-3 bg-[#F8FAFB] border border-[#E2E6EC] rounded-lg">
                {/* Input Mode Choice: Persentase (%) vs Nominal (Rp) */}
                <div
                  className="inline-flex items-center p-0.5 bg-[#E2E8F0] rounded-lg shrink-0"
                  role="group"
                  aria-label="Pilih cara input saat menambah penerima"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setAddInputMode('percent');
                      setAddInitialValue('');
                    }}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      addInputMode === 'percent'
                        ? 'bg-white text-[#0F766E] shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    Persentase (%)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddInputMode('nominal');
                      setAddInitialValue('');
                    }}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      addInputMode === 'nominal'
                        ? 'bg-white text-[#0F766E] shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    Nominal (Rp)
                  </button>
                </div>

                {/* Optional Initial Value matching selected mode */}
                <div className="inline-flex items-center gap-1 shrink-0">
                  {addInputMode === 'nominal' && <span className="text-xs text-[#64748B]">Rp</span>}
                  <input
                    type="text"
                    inputMode={addInputMode === 'nominal' ? 'numeric' : 'decimal'}
                    value={addInitialValue}
                    disabled={addInputMode === 'nominal' && selectedRevenue <= 0}
                    onChange={(e) => {
                      if (addInputMode === 'nominal') {
                        const raw = parseNumericInput(e.target.value);
                        const clamped = selectedRevenue > 0 ? Math.min(raw, selectedRevenue) : raw;
                        setAddInitialValue(clamped > 0 ? formatRp(clamped, false) : '');
                      } else {
                        setAddInitialValue(e.target.value);
                      }
                    }}
                    placeholder={
                      addInputMode === 'nominal'
                        ? selectedRevenue > 0
                          ? rawDraftTotal < 100
                            ? `Sisa: ${formatRp(Math.round(((100 - rawDraftTotal) * selectedRevenue) / 100), false)}`
                            : '0'
                          : 'Isi pendapatan dulu'
                        : rawDraftTotal < 100
                          ? `Sisa: ${formatPctInput(100 - rawDraftTotal)}%`
                          : '0'
                    }
                    className="h-9 w-36 px-2.5 text-right num text-xs bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0D9488] focus:outline-none disabled:bg-[#F1F5F9] disabled:text-[#94A3B8]"
                    aria-label={addInputMode === 'nominal' ? 'Nominal awal (Rp)' : 'Persentase awal (%)'}
                  />
                  {addInputMode === 'percent' && <span className="text-xs text-[#64748B]">%</span>}
                </div>

                {availableRecipients.length > 0 && (
                  <div className="inline-flex items-center gap-1.5">
                    <select
                      value={pickRecipientId || availableRecipients[0]?.id || ''}
                      onChange={(e) => setPickRecipientId(e.target.value)}
                      className="h-9 px-3 text-xs bg-white border border-[#CBD5E1] rounded-lg text-[#334155] focus:border-[#0D9488] focus:outline-none"
                    >
                      {availableRecipients.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAddAllocationRow}
                      className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#99F6E4] hover:bg-[#CCFBF1] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah
                    </button>
                  </div>
                )}

                <div className="inline-flex items-center gap-1.5">
                  <input
                    type="text"
                    value={quickNewName}
                    onChange={(e) => setQuickNewName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleQuickCreateAndAdd();
                      }
                    }}
                    placeholder="Nama penerima baru..."
                    maxLength={80}
                    className="h-9 w-44 px-3 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0D9488] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleQuickCreateAndAdd()}
                    disabled={!quickNewName.trim() || creatingQuick}
                    className="h-9 px-3 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFB] disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    {creatingQuick ? '...' : 'Buat & Tambah'}
                  </button>
                </div>

                {addInputMode === 'nominal' && selectedRevenue <= 0 && (
                  <p className="w-full text-[11px] text-[#B45309]">
                    Pendapatan bulan ini masih Rp 0. Isi pemasukan terlebih dahulu atau pilih mode Persentase (%).
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5">
                {pctNotice && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]">
                    <Check className="w-3.5 h-3.5" />
                    {pctNotice}
                  </span>
                )}
                {isSplitDirty && (
                  <button
                    type="button"
                    onClick={resetSplitDrafts}
                    className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Batalkan
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleSavePercentages()}
                  disabled={savingPct}
                  className="h-9 px-4 text-xs font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {savingPct ? 'Menyimpan...' : `Simpan ${selectedKitchen?.name ?? ''}`}
                </button>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* TAB 2: All-3-Kitchen Side-by-Side Matrix */}
      {subTab === 'matrix' && (
        <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E6EC] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Matriks Persentase 3 Dapur — {formatMonthLabel(monthKey)}
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Isi angka 0 atau kosongkan bila penerima tidak ikut pada dapur tersebut. Simpan sekali untuk memperbarui ketiga dapur.
              </p>
            </div>
            <div className="flex items-center gap-3">
              {matrixNotice && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]">
                  <Check className="w-3.5 h-3.5" />
                  {matrixNotice}
                </span>
              )}
              <button
                type="button"
                onClick={() => void handleSaveAllMatrix()}
                disabled={savingMatrix}
                className="h-9 px-4 text-xs font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {savingMatrix ? 'Menyimpan...' : 'Simpan Semua Dapur'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[640px]">
              <thead>
                <tr className="bg-[#E2E8F0] border-b border-[#CBD5E1] text-xs font-semibold text-[#334155]">
                  <th className="text-left px-5 py-3">Penerima</th>
                  {kitchens.map((k, kIdx) => {
                    const t = getKitchenTheme(k, kIdx);
                    return (
                      <th
                        key={k.id}
                        className="text-right px-4 py-3 w-[160px] border-l border-[#CBD5E1]"
                        style={{ backgroundColor: t.headerBg, color: t.text }}
                      >
                        {k.name} (%)
                      </th>
                    );
                  })}
                  <th className="text-right px-5 py-3 w-[180px] bg-[#E0F2FE] text-[#0369A1] border-l border-[#CBD5E1]">
                    Estimasi Total (Rp)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F5]">
                {recipients.map((r) => {
                  let estTotal = 0;
                  for (const k of kitchens) {
                    const pct = parsePct(matrixDrafts[`${k.id}::${r.id}`] ?? '');
                    estTotal += Math.round(((revenueByKitchen[k.id]?.amountTotal ?? 0) * pct) / 100);
                  }
                  return (
                    <tr key={r.id} className="hover:bg-[#F8FAFB]">
                      <td className="px-5 py-2.5">
                        <p className="font-medium text-[#0F172A]">{r.name}</p>
                        {r.roleLabel && <p className="text-[11px] text-[#64748B]">{r.roleLabel}</p>}
                      </td>
                      {kitchens.map((k, kIdx) => {
                        const t = getKitchenTheme(k, kIdx);
                        const cellKey = `${k.id}::${r.id}`;
                        return (
                          <td
                            key={cellKey}
                            className="px-4 py-2 text-right border-l border-[#E2E6EC]"
                            style={{ backgroundColor: t.cellTint }}
                          >
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="0"
                              value={matrixDrafts[cellKey] ?? ''}
                              onChange={(e) =>
                                setMatrixDrafts((prev) => ({
                                  ...prev,
                                  [cellKey]: e.target.value,
                                }))
                              }
                              className="w-24 h-8 px-2.5 text-right num text-sm bg-white border border-[#CBD5E1] rounded-md focus:border-[#0D9488] focus:outline-none"
                            />
                          </td>
                        );
                      })}
                      <td className="px-5 py-2.5 text-right num text-sm font-semibold text-[#0F172A] border-l border-[#CBD5E1] whitespace-nowrap">
                        {estTotal > 0 ? formatRp(estTotal, false) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#E0F2FE] border-t-2 border-[#7DD3FC] text-xs font-semibold text-[#0F172A]">
                  <td className="px-5 py-3 text-[#0C4A6E]">TOTAL PERSENTASE</td>
                  {kitchens.map((k) => {
                    const colTotal = Math.round(
                      recipients.reduce((acc, r) => acc + parsePct(matrixDrafts[`${k.id}::${r.id}`] ?? ''), 0) * 100,
                    ) / 100;
                    const ok = Math.abs(colTotal - 100) <= 0.01;
                    return (
                      <td
                        key={k.id}
                        className={`px-4 py-3 text-right num border-l border-[#BAE6FD] ${ok ? 'text-[#047857]' : 'text-[#BE123C]'}`}
                      >
                        {formatPercent(colTotal)} {ok ? '' : '(!)'}
                      </td>
                    );
                  })}
                  <td className="px-5 py-3 text-right num font-bold text-[#0369A1] border-l border-[#7DD3FC]">
                    {formatRp(
                      kitchens.reduce((acc, k) => acc + (revenueByKitchen[k.id]?.amountTotal ?? 0), 0),
                      false,
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Master Recipients & Bank Directory */}
      {subTab === 'recipients' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-7 bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E6EC] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">Daftar Penerima &amp; Rekening</h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Rekening tersimpan akan otomatis terisi saat mencatat transfer.
                </p>
              </div>
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={recipientSearch}
                  onChange={(e) => setRecipientSearch(e.target.value)}
                  placeholder="Cari nama atau bank..."
                  className="w-full h-8 pl-8 pr-3 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0D9488] focus:outline-none"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse min-w-[540px]">
                <thead>
                  <tr className="bg-[#E2E8F0] border-b border-[#CBD5E1] text-xs font-semibold text-[#334155]">
                    <th className="text-left px-5 py-2.5">Nama &amp; Dapur</th>
                    <th className="text-left px-3 py-2.5">Rekening Tujuan</th>
                    <th className="text-right px-5 py-2.5">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF1F5]">
                  {filteredRecipients.map((r) => {
                    const usage = recipientKitchenUsage[r.id] ?? [];
                    return (
                      <tr key={r.id} className="hover:bg-[#F8FAFB]">
                        <td className="px-5 py-3">
                          <p className="font-medium text-[#0F172A]">{r.name}</p>
                          <p className="text-[11px] text-[#64748B] mt-0.5 flex flex-wrap gap-x-2.5 gap-y-0.5">
                            {usage.length > 0
                              ? usage.map((u) => (
                                  <span key={u.kitchenName} className="inline-flex items-center gap-1">
                                    <span
                                      className="w-2 h-2 rounded-full inline-block"
                                      style={{ backgroundColor: u.colorHex }}
                                    />
                                    {u.kitchenName} <span className="num">{formatPercent(u.pct)}</span>
                                  </span>
                                ))
                              : r.roleLabel || 'Belum masuk skema bulan ini'}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-xs text-[#334155]">
                          {r.bankName || r.accountNumber ? (
                            <>
                              <p className="num font-medium">
                                {[r.bankName, r.accountNumber].filter(Boolean).join(' · ')}
                              </p>
                              {r.accountHolder && <p className="text-[#64748B]">a.n. {r.accountHolder}</p>}
                            </>
                          ) : (
                            <span className="text-[#94A3B8]">Belum diatur</span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          {confirmDeleteRecId === r.id ? (
                            <div className="inline-flex items-center gap-2 text-xs">
                              <button
                                onClick={async () => {
                                  await onDeleteRecipient(r.id);
                                  setConfirmDeleteRecId(null);
                                }}
                                className="text-[#B91C1C] font-semibold hover:underline cursor-pointer"
                              >
                                Hapus
                              </button>
                              <button
                                onClick={() => setConfirmDeleteRecId(null)}
                                className="text-[#64748B] hover:underline cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-3 text-xs">
                              <button
                                onClick={() => startEditRec(r)}
                                className="font-semibold text-[#0F766E] hover:underline cursor-pointer"
                              >
                                Ubah
                              </button>
                              <button
                                onClick={() => setConfirmDeleteRecId(r.id)}
                                className="text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                              >
                                Hapus
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="xl:col-span-5 bg-white border border-[#E2E6EC] rounded-xl p-5">
            <h3 className="text-sm font-semibold text-[#0F172A]">
              {editingRec ? `Ubah Penerima: ${editingRec.name}` : 'Tambah Penerima Baru'}
            </h3>
            <form onSubmit={(e) => void handleSubmitRecipient(e)} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Nama Penerima / Bagian</label>
                <input
                  type="text"
                  value={recName}
                  onChange={(e) => setRecName(e.target.value)}
                  placeholder="Contoh: KOORDINATOR DAPUR"
                  maxLength={80}
                  className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0D9488] focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Peran / Keterangan</label>
                <input
                  type="text"
                  value={recRole}
                  onChange={(e) => setRecRole(e.target.value)}
                  placeholder="Contoh: Mitra Lokasi"
                  maxLength={60}
                  className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0D9488] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">Bank / E-Wallet</label>
                  <input
                    type="text"
                    value={recBank}
                    onChange={(e) => setRecBank(e.target.value)}
                    placeholder="BCA / BRI / BSI"
                    maxLength={60}
                    className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0D9488] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">No. Rekening</label>
                  <input
                    type="text"
                    value={recAccount}
                    onChange={(e) => setRecAccount(e.target.value)}
                    placeholder="1234567890"
                    maxLength={60}
                    className="w-full h-9 px-3 num text-sm bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0D9488] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Atas Nama Rekening</label>
                <input
                  type="text"
                  value={recHolder}
                  onChange={(e) => setRecHolder(e.target.value)}
                  placeholder="Nama sesuai buku tabungan"
                  maxLength={100}
                  className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0D9488] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">Catatan (opsional)</label>
                <input
                  type="text"
                  value={recNotes}
                  onChange={(e) => setRecNotes(e.target.value)}
                  placeholder="Jadwal pencairan atau info tambahan"
                  maxLength={240}
                  className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0D9488] focus:outline-none"
                />
              </div>

              {recNotice && <p className="text-xs font-medium text-[#15803D]">{recNotice}</p>}

              <div className="flex items-center justify-end gap-2 pt-2">
                {editingRec && (
                  <button
                    type="button"
                    onClick={resetRecForm}
                    className="px-3 py-2 text-xs font-medium text-[#475569] hover:bg-[#F1F5F9] rounded-lg cursor-pointer"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingRec}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {savingRec ? 'Menyimpan...' : editingRec ? 'Simpan Perubahan' : 'Tambah Penerima'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Default Kitchen Rates (Always Accessible Below) */}
      {!hideKitchenRates && (
      <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6EC] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">Tarif Insentif per PM (Default)</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Dipakai otomatis saat mencatat angka PM baru di halaman Pendapatan Harian.
            </p>
          </div>
          {rateNotice && <span className="text-xs font-medium text-[#15803D]">{rateNotice}</span>}
        </div>
        <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          {kitchens.map((k, kIdx) => {
            const t = getKitchenTheme(k, kIdx);
            return (
              <div
                key={k.id}
                className="border rounded-xl p-4 flex items-end justify-between gap-3"
                style={{ backgroundColor: t.softBg, borderColor: t.border }}
              >
                <div className="flex-1">
                  <p className="text-xs font-bold mb-1.5" style={{ color: t.text }}>
                    {k.name}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-[#475569]">Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={kitchenRates[k.id] ?? ''}
                      onChange={(e) => {
                        const n = parseNumericInput(e.target.value);
                        setKitchenRates((prev) => ({ ...prev, [k.id]: n > 0 ? formatRp(n, false) : '' }));
                      }}
                      className="w-full h-9 px-2.5 num text-sm bg-white border border-[#CBD5E1] rounded-md focus:border-[#0D9488] focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  onClick={() => void handleSaveKitchenRate(k)}
                  disabled={savingKitchenId === k.id}
                  className="h-9 px-3 text-xs font-semibold text-white rounded-md transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: t.chart }}
                >
                  {savingKitchenId === k.id ? '...' : 'Simpan'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
      )}
    </div>
  );
}
