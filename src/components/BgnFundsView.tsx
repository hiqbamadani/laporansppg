import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Building2, Download, Landmark, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { BgnFund, Kitchen } from '../types/sppg';
import { LIMITS } from '../types/sppg';
import {
  downloadCsv,
  formatDateLong,
  formatMonthLabel,
  formatRp,
  getDaysInMonth,
  getTodayStr,
  parseNumericInput,
} from '../lib/format';
import { getKitchenTheme } from '../lib/theme';

interface BgnFundsViewProps {
  monthKey: string;
  kitchens: Kitchen[];
  bgnFunds: BgnFund[];
  onSave: (payload: {
    id?: string;
    date: string;
    kitchenId: string;
    description: string;
    amount: number;
    note: string;
  }) => Promise<void>;
  onDelete: (entryId: string) => Promise<void>;
}

function defaultDateForMonth(monthKey: string): string {
  const today = getTodayStr();
  if (today.startsWith(monthKey)) return today;
  const days = getDaysInMonth(monthKey);
  return days[0] || `${monthKey}-01`;
}

export function BgnFundsView({
  monthKey,
  kitchens,
  bgnFunds,
  onSave,
  onDelete,
}: BgnFundsViewProps) {
  const [search, setSearch] = useState('');
  const [kitchenFilter, setKitchenFilter] = useState('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BgnFund | null>(null);
  const [date, setDate] = useState(() => defaultDateForMonth(monthKey));
  const [kitchenId, setKitchenId] = useState(kitchens[0]?.id ?? '');
  const [description, setDescription] = useState('');
  const [amountRaw, setAmountRaw] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen]);

  const kitchenMap = useMemo(() => {
    const map: Record<string, { kitchen: Kitchen; theme: ReturnType<typeof getKitchenTheme> }> = {};
    kitchens.forEach((k, idx) => {
      map[k.id] = { kitchen: k, theme: getKitchenTheme(k, idx) };
    });
    return map;
  }, [kitchens]);

  const statsByKitchen = useMemo(() => {
    const totals: Record<string, { amount: number; count: number }> = {};
    for (const k of kitchens) totals[k.id] = { amount: 0, count: 0 };
    let grandTotal = 0;
    for (const item of bgnFunds) {
      if (!totals[item.kitchenId]) totals[item.kitchenId] = { amount: 0, count: 0 };
      totals[item.kitchenId].amount += item.amount;
      totals[item.kitchenId].count += 1;
      grandTotal += item.amount;
    }
    return { totals, grandTotal };
  }, [kitchens, bgnFunds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bgnFunds.filter((item) => {
      if (kitchenFilter !== 'all' && item.kitchenId !== kitchenFilter) return false;
      if (q) {
        const kName = kitchenMap[item.kitchenId]?.kitchen.name ?? item.kitchenId;
        const hay = `${kName} ${item.description} ${item.note} ${item.date}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bgnFunds, kitchenFilter, search, kitchenMap]);

  const filteredTotal = useMemo(
    () => filtered.reduce((acc, item) => acc + item.amount, 0),
    [filtered],
  );

  const openAddModal = (presetKitchenId?: string) => {
    setEditing(null);
    setDate(defaultDateForMonth(monthKey));
    setKitchenId(
      presetKitchenId && presetKitchenId !== 'all'
        ? presetKitchenId
        : kitchenFilter !== 'all'
          ? kitchenFilter
          : kitchens[0]?.id ?? '',
    );
    setDescription('');
    setAmountRaw('');
    setNote('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (item: BgnFund) => {
    setEditing(item);
    setDate(item.date);
    setKitchenId(item.kitchenId);
    setDescription(item.description);
    setAmountRaw(formatRp(item.amount, false));
    setNote(item.note);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const amount = parseNumericInput(amountRaw);
    if (!date) {
      setFormError('Pilih tanggal transaksi masuk.');
      return;
    }
    if (!kitchenId) {
      setFormError('Pilih dapur rekening Yayasan.');
      return;
    }
    if (!description.trim()) {
      setFormError('Isi keterangan transaksi yang masuk.');
      return;
    }
    if (amount <= 0) {
      setFormError('Nominal dana masuk harus lebih dari 0.');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      await onSave({
        id: editing?.id,
        date,
        kitchenId,
        description: description.trim(),
        amount,
        note: note.trim(),
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan transaksi.');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    const header = [
      'TANGGAL',
      'DAPUR (REK. YAYASAN)',
      'KETERANGAN TRANSAKSI',
      'NOMINAL MASUK (RP)',
      'CATATAN / REFERENSI',
    ];
    const body = filtered.map((item) => [
      item.date,
      kitchenMap[item.kitchenId]?.kitchen.name ?? item.kitchenId,
      item.description,
      item.amount,
      item.note,
    ]);
    const totalRow = ['TOTAL DANA MASUK', '', '', filteredTotal, ''];
    downloadCsv(`DANA_BGN_${monthKey}.csv`, [header, ...body, totalRow]);
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-[#EEF2FF] to-white border border-[#C7D2FE] rounded-xl p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#4338CA]">Total Dana dari BGN</p>
            <div className="w-8 h-8 rounded-lg bg-[#4F46E5] text-white flex items-center justify-center shrink-0">
              <Landmark className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2 num text-xl font-semibold text-[#0F172A] tracking-tight">
            {formatRp(statsByKitchen.grandTotal)}
          </p>
          <p className="mt-1 text-xs text-[#475569]">
            {bgnFunds.length} transaksi · {formatMonthLabel(monthKey)}
          </p>
        </div>

        {kitchens.map((k, idx) => {
          const t = getKitchenTheme(k, idx);
          const stat = statsByKitchen.totals[k.id] ?? { amount: 0, count: 0 };
          return (
            <div
              key={k.id}
              className="rounded-xl p-4 border"
              style={{ backgroundColor: t.softBg, borderColor: t.border }}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold truncate" style={{ color: t.text }}>
                  Rek. Yayasan {k.name}
                </p>
                <div
                  className="w-8 h-8 rounded-lg text-white flex items-center justify-center shrink-0"
                  style={{ backgroundColor: t.chart }}
                >
                  <Building2 className="w-4 h-4" />
                </div>
              </div>
              <p className="mt-2 num text-xl font-semibold text-[#0F172A] tracking-tight">
                {formatRp(stat.amount)}
              </p>
              <p className="mt-1 text-xs text-[#475569]">
                {stat.count} transaksi masuk
              </p>
            </div>
          );
        })}
      </div>

      {/* Filters & Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari transaksi, catatan, dapur..."
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:border-[#4F46E5] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E2E8F0] rounded-lg">
            <button
              type="button"
              onClick={() => setKitchenFilter('all')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                kitchenFilter === 'all' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Semua Dapur
            </button>
            {kitchens.map((k, idx) => {
              const t = getKitchenTheme(k, idx);
              const active = kitchenFilter === k.id;
              return (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => setKitchenFilter(k.id)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    active ? 'bg-white shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                  style={active ? { color: t.text } : undefined}
                >
                  {k.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFB] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor CSV
          </button>
          <button
            type="button"
            onClick={() => openAddModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Catat Dana Masuk
          </button>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-[#DCE3EE] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE3EE]">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Riwayat Transaksi Masuk Dana BGN — {formatMonthLabel(monthKey)}
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Catatan tanggal dan transaksi dana dari BGN yang masuk ke rekening Yayasan masing-masing dapur.
          </p>
        </div>

        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-[#334155]">
              {bgnFunds.length === 0
                ? 'Belum ada transaksi dana masuk dari BGN di bulan ini'
                : 'Tidak ada transaksi yang cocok dengan filter'}
            </p>
            <p className="text-xs text-[#64748B] mt-1">
              Catat setiap dana yang masuk ke rekening Yayasan per dapur beserta tanggal dan nominalnya.
            </p>
            <button
              type="button"
              onClick={() => openAddModal()}
              className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Catat Transaksi Pertama
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-[#EEF2FF] border-b border-[#C7D2FE] text-xs font-semibold text-[#3730A3]">
                  <th className="text-left px-5 py-3 whitespace-nowrap">Tanggal</th>
                  <th className="text-left px-3 py-3 whitespace-nowrap">Dapur (Rek. Yayasan)</th>
                  <th className="text-left px-3 py-3">Transaksi / Keterangan</th>
                  <th className="text-left px-3 py-3">Catatan / Ref.</th>
                  <th className="text-right px-4 py-3 whitespace-nowrap">Nominal Masuk</th>
                  <th className="text-right px-5 py-3 whitespace-nowrap w-[96px]">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F5]">
                {filtered.map((item) => {
                  const kMeta = kitchenMap[item.kitchenId];
                  return (
                    <tr key={item.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="px-5 py-3 text-xs text-[#334155] whitespace-nowrap">
                        {formatDateLong(item.date)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span
                          className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded border"
                          style={
                            kMeta
                              ? {
                                  backgroundColor: kMeta.theme.softBg,
                                  color: kMeta.theme.text,
                                  borderColor: kMeta.theme.border,
                                }
                              : undefined
                          }
                        >
                          {kMeta?.kitchen.name ?? item.kitchenId}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-medium text-[#0F172A]">
                        {item.description}
                      </td>
                      <td className="px-3 py-3 text-xs text-[#64748B] max-w-[240px] truncate" title={item.note}>
                        {item.note || '—'}
                      </td>
                      <td className="px-4 py-3 text-right num font-semibold text-[#047857] whitespace-nowrap">
                        {formatRp(item.amount, false)}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        {confirmDeleteId === item.id ? (
                          <div className="inline-flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDelete(item.id);
                                setConfirmDeleteId(null);
                              }}
                              className="text-[#BE123C] font-semibold hover:underline cursor-pointer"
                            >
                              Hapus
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
                              onClick={() => openEditModal(item)}
                              className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md transition-colors cursor-pointer"
                              aria-label="Ubah transaksi"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="p-1.5 text-[#64748B] hover:text-[#BE123C] hover:bg-[#FFF1F2] rounded-md transition-colors cursor-pointer"
                              aria-label="Hapus transaksi"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#ECFDF5] border-t-2 border-[#6EE7B7] font-bold text-[#065F46]">
                  <td className="px-5 py-3.5" colSpan={4}>
                    TOTAL DANA MASUK ({filtered.length} transaksi)
                  </td>
                  <td className="px-4 py-3.5 text-right num whitespace-nowrap">
                    {formatRp(filteredTotal, false)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl border border-[#DCE3EE] shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E6EC] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  {editing ? 'Ubah Transaksi Dana dari BGN' : 'Catat Dana Masuk dari BGN'}
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Dana masuk ke rekening Yayasan masing-masing dapur
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
              {formError && (
                <div className="px-3.5 py-2.5 rounded-lg bg-[#FFF1F2] border border-[#FECDD3] text-xs font-medium text-[#BE123C]">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                    Tanggal Masuk
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    required
                    className="w-full h-10 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:border-[#4F46E5] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                    Dapur (Rekening Yayasan)
                  </label>
                  <select
                    value={kitchenId}
                    onChange={(e) => setKitchenId(e.target.value)}
                    required
                    className="w-full h-10 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:border-[#4F46E5] focus:outline-none"
                  >
                    {kitchens.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                  Transaksi / Keterangan
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={LIMITS.BGN_DESC_MAX}
                  placeholder="Contoh: Pencairan Dana BGN Termin 1"
                  required
                  className="w-full h-10 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:border-[#4F46E5] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                  Nominal Masuk (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={amountRaw}
                  onChange={(e) => {
                    const n = parseNumericInput(e.target.value);
                    setAmountRaw(n > 0 ? formatRp(n, false) : '');
                  }}
                  placeholder="Contoh: 50.000.000"
                  required
                  className="w-full h-10 px-3 num text-sm font-semibold bg-white border border-[#CBD5E1] rounded-lg focus:border-[#4F46E5] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                  Catatan / No. Referensi <span className="font-normal text-[#94A3B8]">(opsional)</span>
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={LIMITS.NOTE_MAX}
                  placeholder="Contoh: No. rekening Yayasan / kode referensi bank"
                  className="w-full h-10 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:border-[#4F46E5] focus:outline-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-50 rounded-lg cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Transaksi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
