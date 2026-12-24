import { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import type { Kitchen, KoperasiMaintenance, MaintenanceCategory } from '../types/sppg';
import {
  downloadCsv,
  formatDateShort,
  formatMonthLabel,
  formatRp,
  parseNumericInput,
} from '../lib/format';
import { getKitchenTheme } from '../lib/theme';

interface KoperasiMaintenanceViewProps {
  monthKey: string;
  kitchens: Kitchen[];
  items: KoperasiMaintenance[];
  onSaveItem: (payload: {
    id?: string;
    monthKey: string;
    kitchenId: string;
    date: string;
    category: MaintenanceCategory;
    description: string;
    qty: number;
    unit: string;
    unitPrice: number;
  }) => Promise<void>;
  onDeleteItem: (item: KoperasiMaintenance) => Promise<void>;
  onLoadNov2026: (kitchenIds: string[]) => Promise<number>;
}

interface RowDraft {
  date: string;
  category: MaintenanceCategory;
  description: string;
  qtyStr: string;
  unit: string;
  priceStr: string;
}

const EMPTY_DRAFT = (defaultDate: string): RowDraft => ({
  date: defaultDate,
  category: 'gedung',
  description: '',
  qtyStr: '1',
  unit: 'paket',
  priceStr: '',
});

function parseQty(raw: string): number {
  const num = parseFloat(raw.replace(',', '.'));
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100) / 100;
}

export function KoperasiMaintenanceView({
  monthKey,
  kitchens,
  items,
  onSaveItem,
  onDeleteItem,
  onLoadNov2026,
}: KoperasiMaintenanceViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<RowDraft | null>(null);
  const [addingKitchenId, setAddingKitchenId] = useState<string | null>(null);
  const [newDrafts, setNewDrafts] = useState<Record<string, RowDraft>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [loadingSeed, setLoadingSeed] = useState(false);
  const [notice, setNotice] = useState('');

  const defaultDate = `${monthKey}-01`;

  const grouped = useMemo(() => {
    const byKitchen: Record<
      string,
      { rows: KoperasiMaintenance[]; sarpras: number; gedung: number; total: number }
    > = {};
    let totalSarpras = 0;
    let totalGedung = 0;

    for (const k of kitchens) {
      const rows = items
        .filter((it) => it.kitchenId === k.id)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.date.localeCompare(b.date));
      const sarpras = rows.filter((r) => r.category === 'sarpras').reduce((s, r) => s + r.total, 0);
      const gedung = rows.filter((r) => r.category === 'gedung').reduce((s, r) => s + r.total, 0);
      byKitchen[k.id] = { rows, sarpras, gedung, total: sarpras + gedung };
      totalSarpras += sarpras;
      totalGedung += gedung;
    }

    return { byKitchen, totalSarpras, totalGedung, grandTotal: totalSarpras + totalGedung };
  }, [kitchens, items]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  const getNewDraft = (kitchenId: string): RowDraft =>
    newDrafts[kitchenId] ?? EMPTY_DRAFT(defaultDate);

  const updateNewDraft = (kitchenId: string, patch: Partial<RowDraft>) => {
    setNewDrafts((prev) => ({
      ...prev,
      [kitchenId]: { ...getNewDraft(kitchenId), ...patch },
    }));
  };

  const handleAddRow = async (kitchenId: string) => {
    const d = getNewDraft(kitchenId);
    const desc = d.description.trim();
    const qty = parseQty(d.qtyStr);
    const unitPrice = parseNumericInput(d.priceStr);
    if (!desc || qty <= 0 || unitPrice <= 0) return;

    setSavingKey(`new_${kitchenId}`);
    try {
      await onSaveItem({
        monthKey,
        kitchenId,
        date: d.date,
        category: d.category,
        description: desc,
        qty,
        unit: d.unit.trim() || 'paket',
        unitPrice,
      });
      setNewDrafts((prev) => ({ ...prev, [kitchenId]: EMPTY_DRAFT(d.date || defaultDate) }));
      setAddingKitchenId(null);
      showNotice('Item perbaikan disimpan & total operasional diperbarui otomatis.');
    } finally {
      setSavingKey(null);
    }
  };

  const startEdit = (row: KoperasiMaintenance) => {
    setEditingId(row.id);
    setEditDraft({
      date: row.date,
      category: row.category,
      description: row.description,
      qtyStr: String(row.qty),
      unit: row.unit,
      priceStr: formatRp(row.unitPrice, false),
    });
  };

  const handleSaveEdit = async (row: KoperasiMaintenance) => {
    if (!editDraft) return;
    const desc = editDraft.description.trim();
    const qty = parseQty(editDraft.qtyStr);
    const unitPrice = parseNumericInput(editDraft.priceStr);
    if (!desc || qty <= 0 || unitPrice <= 0) return;

    setSavingKey(row.id);
    try {
      await onSaveItem({
        id: row.id,
        monthKey: row.monthKey,
        kitchenId: row.kitchenId,
        date: editDraft.date,
        category: editDraft.category,
        description: desc,
        qty,
        unit: editDraft.unit.trim() || 'paket',
        unitPrice,
      });
      setEditingId(null);
      setEditDraft(null);
      showNotice('Perubahan tersimpan & total operasional diperbarui otomatis.');
    } finally {
      setSavingKey(null);
    }
  };

  const handleQuickToggleCategory = async (row: KoperasiMaintenance) => {
    const nextCat: MaintenanceCategory = row.category === 'sarpras' ? 'gedung' : 'sarpras';
    setSavingKey(`cat_${row.id}`);
    try {
      await onSaveItem({
        id: row.id,
        monthKey: row.monthKey,
        kitchenId: row.kitchenId,
        date: row.date,
        category: nextCat,
        description: row.description,
        qty: row.qty,
        unit: row.unit,
        unitPrice: row.unitPrice,
      });
      showNotice(
        `"${row.description}" dipindahkan ke Maintenance ${nextCat === 'sarpras' ? 'Sarpras' : 'Gedung'}.`,
      );
    } finally {
      setSavingKey(null);
    }
  };

  const handleLoadSeed = async () => {
    setLoadingSeed(true);
    try {
      const count = await onLoadNov2026(kitchens.map((k) => k.id));
      showNotice(`Berhasil memuat ${count} rincian perbaikan November 2026.`);
    } finally {
      setLoadingSeed(false);
    }
  };

  const handleExportCsv = () => {
    const rows: (string | number)[][] = [
      ['DAPUR', 'TANGGAL', 'URAIAN PERBAIKAN', 'KATEGORI', 'JUMLAH', 'SATUAN', 'HARGA', 'TOTAL'],
    ];
    for (const k of kitchens) {
      const g = grouped.byKitchen[k.id];
      if (!g) continue;
      for (const r of g.rows) {
        rows.push([
          k.name,
          r.date || '-',
          r.description,
          r.category === 'sarpras' ? 'Maintenance Sarpras' : 'Maintenance Gedung',
          r.qty,
          r.unit,
          r.unitPrice,
          r.total,
        ]);
      }
      rows.push([k.name, '', 'TOTAL PENGELUARAN', '', '', '', '', g.total]);
    }
    rows.push(['SEMUA DAPUR', '', 'TOTAL MAINTENANCE SARPRAS', '', '', '', '', grouped.totalSarpras]);
    rows.push(['SEMUA DAPUR', '', 'TOTAL MAINTENANCE GEDUNG', '', '', '', '', grouped.totalGedung]);
    rows.push(['SEMUA DAPUR', '', 'GRAND TOTAL PERBAIKAN', '', '', '', '', grouped.grandTotal]);
    downloadCsv(`KOPERASI_MAINTENANCE_${monthKey}.csv`, rows);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar & Notice */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Rincian Perbaikan — Maintenance Sarpras &amp; Gedung ({formatMonthLabel(monthKey)})
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Tentukan tiap item sebagai <strong>Sarpras</strong> atau <strong>Gedung</strong>. Total otomatis tersinkron ke tabel <strong>Operasional dari Pendapatan Koperasi</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {monthKey === '2026-11' && items.length === 0 && (
            <button
              type="button"
              onClick={() => void handleLoadSeed()}
              disabled={loadingSeed}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {loadingSeed ? 'Memuat...' : 'Muat Rincian Nov 2026'}
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F1F5FA] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor CSV
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-[#ECFDF5] border border-[#6EE7B7] text-xs font-medium text-[#047857] flex items-center gap-2">
          <Check className="w-3.5 h-3.5 shrink-0" />
          {notice}
        </div>
      )}

      {/* 3 Bright Summary KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-[#FFFBEB] to-white border border-[#FCD34D] rounded-xl p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#B45309]">Total Maintenance Sarpras</p>
            <div className="w-8 h-8 rounded-lg bg-[#F59E0B] text-white flex items-center justify-center shrink-0">
              <Wrench className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2 num text-xl font-bold text-[#92400E] tracking-tight">
            {formatRp(grouped.totalSarpras)}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Otomatis masuk pos <strong>Maintenance Sarpras</strong>
          </p>
        </div>

        <div className="bg-gradient-to-br from-[#EFF6FF] to-white border border-[#93C5FD] rounded-xl p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#1D4ED8]">Total Maintenance Gedung</p>
            <div className="w-8 h-8 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2 num text-xl font-bold text-[#1E3A8A] tracking-tight">
            {formatRp(grouped.totalGedung)}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Otomatis masuk pos <strong>Maintenance Gedung</strong>
          </p>
        </div>

        <div className="bg-gradient-to-br from-[#FFF1F2] to-white border border-[#FECDD3] rounded-xl p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#BE123C]">Total Pengeluaran Perbaikan</p>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#FFE4E6] text-[#9F1239]">
              {items.length} item
            </span>
          </div>
          <p className="mt-2 num text-xl font-bold text-[#9F1239] tracking-tight">
            {formatRp(grouped.grandTotal)}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Gabungan {kitchens.length} dapur · klik kategori di tabel untuk ganti
          </p>
        </div>
      </div>

      {/* Per-Kitchen Repair Tables (mirroring attached spreadsheet) */}
      <div className="space-y-5">
        {kitchens.map((k, kIdx) => {
          const t = getKitchenTheme(k, kIdx);
          const group = grouped.byKitchen[k.id] ?? { rows: [], sarpras: 0, gedung: 0, total: 0 };
          const isAddingHere = addingKitchenId === k.id;
          const draft = getNewDraft(k.id);
          const draftTotal = Math.round(parseQty(draft.qtyStr) * parseNumericInput(draft.priceStr));

          return (
            <div key={k.id} className="bg-white border border-[#DCE3EE] rounded-xl overflow-hidden">
              <div
                className="px-5 py-3 border-b border-[#CBD5E1] flex flex-wrap items-center justify-between gap-3"
                style={{ backgroundColor: t.headerBg }}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-sm font-bold tracking-tight" style={{ color: t.text }}>
                    PERBAIKAN — {k.name}
                  </h3>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-white/80 text-[#92400E] font-semibold num">
                      Sarpras: {formatRp(group.sarpras, false)}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white/80 text-[#1D4ED8] font-semibold num">
                      Gedung: {formatRp(group.gedung, false)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAddingKitchenId(isAddingHere ? null : k.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-md transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: t.chart }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Perbaikan
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse min-w-[820px]">
                  <thead>
                    <tr className="bg-[#F1F5FA] border-b border-[#CBD5E1] text-[#334155] font-semibold">
                      <th className="text-left px-4 py-2.5 w-[112px]">Tanggal</th>
                      <th className="text-left px-3 py-2.5">Uraian Perbaikan</th>
                      <th className="text-center px-3 py-2.5 w-[140px]">Kategori</th>
                      <th className="text-right px-3 py-2.5 w-[76px]">Jumlah</th>
                      <th className="text-center px-3 py-2.5 w-[86px]">Satuan</th>
                      <th className="text-right px-3 py-2.5 w-[124px]">Harga</th>
                      <th className="text-right px-3 py-2.5 w-[130px]">Total</th>
                      <th className="text-right px-4 py-2.5 w-[96px]">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF1F5]">
                    {group.rows.length === 0 && !isAddingHere ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-6 text-center text-[#94A3B8]">
                          Belum ada rincian perbaikan untuk dapur {k.name}.
                        </td>
                      </tr>
                    ) : (
                      group.rows.map((row) => {
                        const isEditing = editingId === row.id && editDraft !== null;
                        if (isEditing && editDraft) {
                          const editTotal = Math.round(
                            parseQty(editDraft.qtyStr) * parseNumericInput(editDraft.priceStr),
                          );
                          return (
                            <tr key={row.id} className="bg-[#EEF2FF]/50">
                              <td className="px-3 py-2">
                                <input
                                  type="date"
                                  value={editDraft.date}
                                  onChange={(e) => setEditDraft({ ...editDraft, date: e.target.value })}
                                  className="w-full h-8 px-1.5 text-xs bg-white border border-[#CBD5E1] rounded focus:border-[#4F46E5] focus:outline-none"
                                />
                              </td>
                              <td className="px-2 py-2">
                                <input
                                  type="text"
                                  value={editDraft.description}
                                  onChange={(e) => setEditDraft({ ...editDraft, description: e.target.value })}
                                  maxLength={160}
                                  className="w-full h-8 px-2 text-xs bg-white border border-[#CBD5E1] rounded focus:border-[#4F46E5] focus:outline-none"
                                />
                              </td>
                              <td className="px-2 py-2">
                                <select
                                  value={editDraft.category}
                                  onChange={(e) =>
                                    setEditDraft({ ...editDraft, category: e.target.value as MaintenanceCategory })
                                  }
                                  className="w-full h-8 px-2 text-xs bg-white border border-[#CBD5E1] rounded focus:border-[#4F46E5] focus:outline-none"
                                >
                                  <option value="sarpras">Sarpras</option>
                                  <option value="gedung">Gedung</option>
                                </select>
                              </td>
                              <td className="px-2 py-2">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={editDraft.qtyStr}
                                  onChange={(e) => setEditDraft({ ...editDraft, qtyStr: e.target.value })}
                                  className="w-full h-8 px-2 text-right num text-xs bg-white border border-[#CBD5E1] rounded focus:border-[#4F46E5] focus:outline-none"
                                />
                              </td>
                              <td className="px-2 py-2">
                                <input
                                  type="text"
                                  value={editDraft.unit}
                                  onChange={(e) => setEditDraft({ ...editDraft, unit: e.target.value })}
                                  maxLength={40}
                                  className="w-full h-8 px-2 text-center text-xs bg-white border border-[#CBD5E1] rounded focus:border-[#4F46E5] focus:outline-none"
                                />
                              </td>
                              <td className="px-2 py-2">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={editDraft.priceStr}
                                  onChange={(e) => {
                                    const n = parseNumericInput(e.target.value);
                                    setEditDraft({ ...editDraft, priceStr: n > 0 ? formatRp(n, false) : '' });
                                  }}
                                  className="w-full h-8 px-2 text-right num text-xs bg-white border border-[#CBD5E1] rounded focus:border-[#4F46E5] focus:outline-none"
                                />
                              </td>
                              <td className="px-3 py-2 text-right num font-semibold text-[#0F172A] whitespace-nowrap">
                                {formatRp(editTotal, false)}
                              </td>
                              <td className="px-3 py-2 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveEdit(row)}
                                    disabled={savingKey === row.id}
                                    className="p-1.5 text-white bg-[#10B981] hover:bg-[#059669] rounded cursor-pointer disabled:opacity-50"
                                    aria-label="Simpan"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingId(null);
                                      setEditDraft(null);
                                    }}
                                    className="p-1.5 text-[#475569] hover:bg-[#E2E8F0] rounded cursor-pointer"
                                    aria-label="Batal"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr key={row.id} className="hover:bg-[#F8FAFC] transition-colors">
                            <td className="px-4 py-2.5 num text-[#475569] whitespace-nowrap">
                              {row.date ? formatDateShort(row.date) : '—'}
                            </td>
                            <td className="px-3 py-2.5 font-medium text-[#0F172A]">{row.description}</td>
                            <td className="px-3 py-2.5 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => void handleQuickToggleCategory(row)}
                                disabled={savingKey === `cat_${row.id}`}
                                title="Klik untuk memindahkan antara Sarpras dan Gedung"
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                                  row.category === 'sarpras'
                                    ? 'bg-[#FFFBEB] text-[#B45309] border-[#FCD34D] hover:bg-[#FEF3C7]'
                                    : 'bg-[#EFF6FF] text-[#1D4ED8] border-[#93C5FD] hover:bg-[#DBEAFE]'
                                }`}
                              >
                                {row.category === 'sarpras' ? (
                                  <Wrench className="w-3 h-3" />
                                ) : (
                                  <Building2 className="w-3 h-3" />
                                )}
                                {row.category === 'sarpras' ? 'Sarpras' : 'Gedung'}
                              </button>
                            </td>
                            <td className="px-3 py-2.5 text-right num text-[#334155] whitespace-nowrap">
                              {row.qty}
                            </td>
                            <td className="px-3 py-2.5 text-center text-[#475569] whitespace-nowrap">
                              {row.unit}
                            </td>
                            <td className="px-3 py-2.5 text-right num text-[#334155] whitespace-nowrap">
                              {formatRp(row.unitPrice, false)}
                            </td>
                            <td className="px-3 py-2.5 text-right num font-semibold text-[#0F172A] whitespace-nowrap">
                              {formatRp(row.total, false)}
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              {confirmDeleteId === row.id ? (
                                <div className="inline-flex items-center gap-1.5 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await onDeleteItem(row);
                                      setConfirmDeleteId(null);
                                      showNotice('Item dihapus & total operasional diperbarui.');
                                    }}
                                    className="text-[#BE123C] font-semibold hover:underline cursor-pointer"
                                  >
                                    Ya
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="text-[#64748B] hover:underline cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => startEdit(row)}
                                    className="p-1 text-[#64748B] hover:text-[#4F46E5] rounded cursor-pointer"
                                    aria-label={`Ubah ${row.description}`}
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(row.id)}
                                    className="p-1 text-[#94A3B8] hover:text-[#BE123C] rounded cursor-pointer"
                                    aria-label={`Hapus ${row.description}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}

                    {/* Quick-Add Row */}
                    {isAddingHere && (
                      <tr className="bg-[#F0FDFA]/80">
                        <td className="px-3 py-2">
                          <input
                            type="date"
                            value={draft.date}
                            onChange={(e) => updateNewDraft(k.id, { date: e.target.value })}
                            className="w-full h-8 px-1.5 text-xs bg-white border border-[#99F6E4] rounded focus:border-[#0D9488] focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            autoFocus
                            type="text"
                            placeholder="Contoh: Perbaikan Keran Air"
                            value={draft.description}
                            onChange={(e) => updateNewDraft(k.id, { description: e.target.value })}
                            maxLength={160}
                            className="w-full h-8 px-2 text-xs bg-white border border-[#99F6E4] rounded focus:border-[#0D9488] focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <select
                            value={draft.category}
                            onChange={(e) =>
                              updateNewDraft(k.id, { category: e.target.value as MaintenanceCategory })
                            }
                            className="w-full h-8 px-2 text-xs bg-white border border-[#99F6E4] rounded focus:border-[#0D9488] focus:outline-none"
                          >
                            <option value="sarpras">Sarpras</option>
                            <option value="gedung">Gedung</option>
                          </select>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="1"
                            value={draft.qtyStr}
                            onChange={(e) => updateNewDraft(k.id, { qtyStr: e.target.value })}
                            className="w-full h-8 px-2 text-right num text-xs bg-white border border-[#99F6E4] rounded focus:border-[#0D9488] focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            placeholder="paket"
                            value={draft.unit}
                            onChange={(e) => updateNewDraft(k.id, { unit: e.target.value })}
                            maxLength={40}
                            className="w-full h-8 px-2 text-center text-xs bg-white border border-[#99F6E4] rounded focus:border-[#0D9488] focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="150.000"
                            value={draft.priceStr}
                            onChange={(e) => {
                              const n = parseNumericInput(e.target.value);
                              updateNewDraft(k.id, { priceStr: n > 0 ? formatRp(n, false) : '' });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleAddRow(k.id);
                            }}
                            className="w-full h-8 px-2 text-right num text-xs bg-white border border-[#99F6E4] rounded focus:border-[#0D9488] focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-2 text-right num font-semibold text-[#0F766E] whitespace-nowrap">
                          {formatRp(draftTotal, false)}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleAddRow(k.id)}
                              disabled={
                                savingKey === `new_${k.id}` ||
                                !draft.description.trim() ||
                                draftTotal <= 0
                              }
                              className="p-1.5 text-white bg-[#0D9488] hover:bg-[#0F766E] rounded cursor-pointer disabled:opacity-50"
                              aria-label="Simpan perbaikan"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setAddingKitchenId(null)}
                              className="p-1.5 text-[#475569] hover:bg-[#E2E8F0] rounded cursor-pointer"
                              aria-label="Batal"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#FFF1F2] border-t-2 border-[#FECDD3] font-bold">
                      <td colSpan={6} className="px-4 py-3 text-right text-[#BE123C] tracking-wide">
                        TOTAL PENGELUARAN
                      </td>
                      <td className="px-3 py-3 text-right num text-[#0F172A] border-l border-[#FECDD3] whitespace-nowrap">
                        {formatRp(group.total, false)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
