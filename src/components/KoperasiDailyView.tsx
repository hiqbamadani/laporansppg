import { useMemo, useState } from 'react';
import { Copy, Download, Plus, Trash2 } from 'lucide-react';
import type { Kitchen, KoperasiCalcType, KoperasiIncome } from '../types/sppg';
import type { KoperasiOpsRow } from '../lib/koperasiCalculations';
import {
  downloadCsv,
  formatDateShort,
  formatMonthLabel,
  formatPercent,
  formatRp,
  getDayName,
  getDaysInMonth,
  isWeekend,
  parseNumericInput,
} from '../lib/format';
import { getKitchenTheme } from '../lib/theme';

interface KoperasiDailyViewProps {
  monthKey: string;
  kitchens: Kitchen[];
  incomes: KoperasiIncome[];
  incomeByKitchen: Record<string, { amountTotal: number; activeDays: number }>;
  opsTotalByKitchen: Record<string, number>;
  netByKitchen: Record<string, number>;
  opsRows: KoperasiOpsRow[];
  totalIncome: number;
  totalOps: number;
  totalNetAvailable: number;
  initialSubTab?: 'income' | 'ops';
  onSaveIncome: (date: string, kitchenId: string, amount: number, note?: string) => Promise<void>;
  onSaveOpsCell: (
    monthKey: string,
    kitchenId: string,
    itemKey: string,
    name: string,
    calcType: KoperasiCalcType,
    value: number,
    sortOrder: number,
    note?: string,
  ) => Promise<void>;
  onAddOpsItem: (
    monthKey: string,
    kitchenIds: string[],
    name: string,
    calcType: KoperasiCalcType,
    defaultValue: number,
  ) => Promise<void>;
  onDeleteOpsItem: (itemKey: string) => Promise<void>;
  onCopyPrevOps: (monthKey: string, kitchenIds: string[]) => Promise<number>;
}

function parsePct(raw: string): number {
  const num = parseFloat(raw.replace(',', '.'));
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num * 100) / 100));
}

export function KoperasiDailyView({
  monthKey,
  kitchens,
  incomes,
  incomeByKitchen,
  opsTotalByKitchen,
  netByKitchen,
  opsRows,
  totalIncome,
  totalOps,
  totalNetAvailable,
  initialSubTab = 'income',
  onSaveIncome,
  onSaveOpsCell,
  onAddOpsItem,
  onDeleteOpsItem,
  onCopyPrevOps,
}: KoperasiDailyViewProps) {
  const [subTab, setSubTab] = useState<'income' | 'ops'>(initialSubTab);
  const [hideWeekends, setHideWeekends] = useState(false);
  const [editingIncome, setEditingIncome] = useState<{ date: string; kitchenId: string; value: string } | null>(null);
  const [savingCellKey, setSavingCellKey] = useState<string | null>(null);

  // Ops editing state
  const [editingOps, setEditingOps] = useState<{ itemKey: string; kitchenId: string; value: string } | null>(null);
  const [newOpsName, setNewOpsName] = useState('');
  const [newOpsType, setNewOpsType] = useState<KoperasiCalcType>('percent');
  const [newOpsDefault, setNewOpsDefault] = useState('');
  const [addingOps, setAddingOps] = useState(false);
  const [copyMsg, setCopyMsg] = useState('');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const days = useMemo(() => {
    const all = getDaysInMonth(monthKey);
    return hideWeekends ? all.filter((d) => !isWeekend(d)) : all;
  }, [monthKey, hideWeekends]);

  const incomeMap = useMemo(() => {
    const map = new Map<string, KoperasiIncome>();
    for (const e of incomes) {
      map.set(`${e.date}_${e.kitchenId}`, e);
    }
    return map;
  }, [incomes]);

  const commitIncomeEdit = async (date: string, kitchen: Kitchen, rawValue: string) => {
    const key = `${date}_${kitchen.id}`;
    const nextAmt = parseNumericInput(rawValue);
    const prev = incomeMap.get(key);
    setEditingIncome(null);
    if (nextAmt === (prev?.amount ?? 0)) return;

    setSavingCellKey(key);
    try {
      await onSaveIncome(date, kitchen.id, nextAmt, prev?.note || '');
    } finally {
      setSavingCellKey(null);
    }
  };

  const commitOpsEdit = async (row: KoperasiOpsRow, kitchen: Kitchen, rawValue: string) => {
    const currentVal = row.byKitchen[kitchen.id]?.value ?? 0;
    const nextVal = row.calcType === 'percent' ? parsePct(rawValue) : parseNumericInput(rawValue);
    setEditingOps(null);
    if (nextVal === currentVal) return;

    await onSaveOpsCell(
      monthKey,
      kitchen.id,
      row.itemKey,
      row.name,
      row.calcType,
      nextVal,
      row.sortOrder,
      row.byKitchen[kitchen.id]?.note || '',
    );
  };

  const handleAddOpsRow = async () => {
    const trimmed = newOpsName.trim();
    if (!trimmed) return;
    setAddingOps(true);
    try {
      const defNum = newOpsType === 'percent' ? parsePct(newOpsDefault) : parseNumericInput(newOpsDefault);
      await onAddOpsItem(
        monthKey,
        kitchens.map((k) => k.id),
        trimmed,
        newOpsType,
        defNum,
      );
      setNewOpsName('');
      setNewOpsDefault('');
    } finally {
      setAddingOps(false);
    }
  };

  const handleCopyPrevOps = async () => {
    setCopyMsg('Menyalin pos operasional...');
    const count = await onCopyPrevOps(
      monthKey,
      kitchens.map((k) => k.id),
    );
    setCopyMsg(count > 0 ? `Berhasil menyiapkan ${count} sel operasional.` : 'Tidak ada data operasional bulan lalu.');
    setTimeout(() => setCopyMsg(''), 4000);
  };

  const handleExportIncomeCsv = () => {
    const allDays = getDaysInMonth(monthKey);
    const header = ['HARI', 'TANGGAL', ...kitchens.map((k) => `${k.name} (RP)`), 'TOTAL HARIAN'];
    const body = allDays.map((date) => {
      let rowTotal = 0;
      const cols = kitchens.map((k) => {
        const amt = incomeMap.get(`${date}_${k.id}`)?.amount ?? 0;
        rowTotal += amt;
        return amt || '';
      });
      return [getDayName(date).toUpperCase(), formatDateShort(date), ...cols, rowTotal || ''];
    });
    const footer = [
      'TOTAL',
      '',
      ...kitchens.map((k) => incomeByKitchen[k.id]?.amountTotal ?? 0),
      totalIncome,
    ];
    downloadCsv(`KOPERASI_PEMASUKAN_${monthKey}.csv`, [header, ...body, footer]);
  };

  const handleExportOpsCsv = () => {
    const header = ['POS OPERASIONAL', 'TIPE', ...kitchens.map((k) => `${k.name} (RP)`), 'TOTAL'];
    const incomeRow = [
      'PEMASUKAN KOPERASI',
      'Pemasukan',
      ...kitchens.map((k) => incomeByKitchen[k.id]?.amountTotal ?? 0),
      totalIncome,
    ];
    const body = opsRows.map((r) => [
      r.name,
      r.calcType === 'percent' ? 'Persen' : 'Tetap',
      ...kitchens.map((k) => r.byKitchen[k.id]?.computedAmount ?? 0),
      r.totalAmount,
    ]);
    const totOpsRow = ['TOTAL OPERASIONAL', '', ...kitchens.map((k) => opsTotalByKitchen[k.id] ?? 0), totalOps];
    const sisaRow = ['SISA PENDAPATAN', '', ...kitchens.map((k) => netByKitchen[k.id] ?? 0), totalNetAvailable];
    downloadCsv(`KOPERASI_OPERASIONAL_${monthKey}.csv`, [header, incomeRow, ...body, totOpsRow, sisaRow]);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E2E8F0] rounded-lg">
          <button
            onClick={() => setSubTab('income')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'income' ? 'bg-[#4F46E5] text-white shadow-xs' : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            Pemasukan Harian ({formatRp(totalIncome)})
          </button>
          <button
            onClick={() => setSubTab('ops')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'ops' ? 'bg-[#E11D48] text-white shadow-xs' : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            Operasional ({opsRows.length} Pos)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {subTab === 'income' && (
            <label className="inline-flex items-center gap-2 text-xs text-[#475569] cursor-pointer select-none px-2 py-1.5">
              <input
                type="checkbox"
                checked={hideWeekends}
                onChange={(e) => setHideWeekends(e.target.checked)}
                className="rounded border-[#CBD5E1] accent-[#4F46E5]"
              />
              Sembunyikan akhir pekan
            </label>
          )}

          {subTab === 'ops' && opsRows.length === 0 && (
            <button
              onClick={() => void handleCopyPrevOps()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#4338CA] bg-[#EEF2FF] border border-[#C7D2FE] hover:bg-[#E0E7FF] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              Salin / Muat Template Ops
            </button>
          )}

          <button
            onClick={subTab === 'income' ? handleExportIncomeCsv : handleExportOpsCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F1F5FA] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor CSV
          </button>
        </div>
      </div>

      {copyMsg && (
        <div className="px-4 py-2.5 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] text-xs font-medium text-[#4338CA]">
          {copyMsg}
        </div>
      )}

      {/* SUBTAB 1: Daily Koperasi Income Input */}
      {subTab === 'income' && (
        <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E6EC] flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Input Pemasukan Koperasi Harian — {formatMonthLabel(monthKey)}
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Klik sel dapur pada tanggal yang diinginkan untuk mengisi nominal Rupiah (bisa harian atau rekap di akhir bulan), lalu tekan Enter.
              </p>
            </div>
            <p className="text-xs text-[#475569]">
              Total: <span className="num font-bold text-[#4338CA]">{formatRp(totalIncome)}</span>
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[#CBD5E1] text-[#334155]">
                  <th className="text-left px-4 py-2.5 font-semibold sticky left-0 bg-[#E2E8F0] z-10 w-[100px]">Hari</th>
                  <th className="text-left px-3 py-2.5 font-semibold bg-[#E2E8F0] w-[100px]">Tanggal</th>
                  {kitchens.map((k, idx) => {
                    const t = getKitchenTheme(k, idx);
                    return (
                      <th
                        key={k.id}
                        className="text-right px-4 py-2.5 font-bold border-l border-[#CBD5E1]"
                        style={{ backgroundColor: t.headerBg, color: t.text }}
                      >
                        {k.name} (Rp)
                      </th>
                    );
                  })}
                  <th className="text-right px-4 py-2.5 font-bold bg-[#E0E7FF] text-[#3730A3] border-l border-[#CBD5E1]">
                    Total Harian
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F5]">
                {days.map((date) => {
                  const weekend = isWeekend(date);
                  let rowTotal = 0;
                  return (
                    <tr key={date} className={weekend ? 'bg-[#FDF4F0]' : 'hover:bg-[#F8FAFB] transition-colors'}>
                      <td
                        className={`px-4 py-2 font-medium sticky left-0 z-10 ${
                          weekend ? 'bg-[#FDF4F0] text-[#9A3412]' : 'bg-white text-[#334155]'
                        }`}
                      >
                        {getDayName(date)}
                      </td>
                      <td className={`px-3 py-2 num whitespace-nowrap ${weekend ? 'text-[#9A3412]' : 'text-[#475569]'}`}>
                        {formatDateShort(date)}
                      </td>
                      {kitchens.map((k, kIdx) => {
                        const t = getKitchenTheme(k, kIdx);
                        const cellKey = `${date}_${k.id}`;
                        const entry = incomeMap.get(cellKey);
                        const amt = entry?.amount ?? 0;
                        rowTotal += amt;
                        const isEditing = editingIncome?.date === date && editingIncome?.kitchenId === k.id;
                        const isSaving = savingCellKey === cellKey;

                        return (
                          <td
                            key={cellKey}
                            className="px-2 py-1 text-right border-l border-[#E2E6EC] w-[160px]"
                            style={!weekend ? { backgroundColor: t.cellTint } : undefined}
                          >
                            {isEditing ? (
                              <input
                                autoFocus
                                type="text"
                                inputMode="numeric"
                                value={editingIncome.value}
                                onChange={(e) => {
                                  const n = parseNumericInput(e.target.value);
                                  setEditingIncome({
                                    ...editingIncome,
                                    value: n > 0 ? formatRp(n, false) : '',
                                  });
                                }}
                                onBlur={() => void commitIncomeEdit(date, k, editingIncome.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void commitIncomeEdit(date, k, editingIncome.value);
                                  else if (e.key === 'Escape') setEditingIncome(null);
                                }}
                                className="w-32 h-7 px-2 text-right num text-xs font-semibold bg-white border rounded focus:outline-none"
                                style={{ borderColor: t.chart }}
                              />
                            ) : (
                              <button
                                onClick={() =>
                                  setEditingIncome({
                                    date,
                                    kitchenId: k.id,
                                    value: amt > 0 ? formatRp(amt, false) : '',
                                  })
                                }
                                className={`w-full h-7 px-2 text-right num rounded hover:bg-white hover:border hover:border-[#CBD5E1] transition-colors cursor-text ${
                                  isSaving
                                    ? 'opacity-50 text-[#4F46E5]'
                                    : amt > 0
                                      ? 'font-semibold text-[#0F172A]'
                                      : 'text-[#94A3B8] border border-dashed border-[#CBD5E1]/70'
                                }`}
                              >
                                {amt > 0 ? formatRp(amt, false) : 'Isi'}
                              </button>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-4 py-2 text-right num font-semibold text-[#0F172A] border-l border-[#CBD5E1] whitespace-nowrap">
                        {rowTotal > 0 ? formatRp(rowTotal, false) : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#E0E7FF] border-t-2 border-[#A5B4FC] font-bold text-[#0F172A]">
                  <td className="px-4 py-3 sticky left-0 bg-[#E0E7FF] text-[#3730A3] z-10" colSpan={2}>
                    TOTAL
                  </td>
                  {kitchens.map((k) => (
                    <td key={k.id} className="px-4 py-3 text-right num border-l border-[#C7D2FE] whitespace-nowrap">
                      {formatRp(incomeByKitchen[k.id]?.amountTotal ?? 0, false)}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right num text-[#3730A3] border-l border-[#A5B4FC] whitespace-nowrap">
                    {formatRp(totalIncome, false)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 2: Operational Deductions from Koperasi Revenue */}
      {subTab === 'ops' && (
        <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E6EC] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Operasional dari Pendapatan Koperasi — {formatMonthLabel(monthKey)}
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Klik angka untuk mengubah persentase (%) atau nominal tetap (Rp). Sisa pendapatan otomatis diteruskan ke tabel Sharing Mitra.
              </p>
            </div>
            <button
              onClick={() => void handleCopyPrevOps()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F1F5FA] rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              Salin dari Bulan Lalu
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[780px]">
              <thead>
                <tr className="border-b border-[#CBD5E1] text-xs font-semibold text-[#334155]">
                  <th className="text-left px-5 py-3 bg-[#F1F5FA]">Pos Operasional</th>
                  <th className="text-center px-3 py-3 bg-[#F1F5FA] w-[96px]">Tipe</th>
                  {kitchens.map((k, idx) => {
                    const t = getKitchenTheme(k, idx);
                    return (
                      <th
                        key={k.id}
                        className="text-right px-3 py-3 whitespace-nowrap"
                        style={{ backgroundColor: t.headerBg, color: t.text }}
                      >
                        {k.name}
                      </th>
                    );
                  })}
                  <th className="text-right px-4 py-3 bg-[#E0E7FF] text-[#3730A3] whitespace-nowrap">TOTAL</th>
                  <th className="text-right px-4 py-3 bg-[#F1F5FA] w-[76px]">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F5]">
                <tr className="bg-[#EEF2FF]/60 font-semibold text-xs">
                  <td className="px-5 py-3 text-[#3730A3]" colSpan={2}>
                    PEMASUKAN KOPERASI (DASAR %)
                  </td>
                  {kitchens.map((k) => (
                    <td key={k.id} className="px-3 py-3 text-right num text-[#0F172A] whitespace-nowrap">
                      {formatRp(incomeByKitchen[k.id]?.amountTotal ?? 0, false)}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right num text-[#3730A3] whitespace-nowrap">
                    {formatRp(totalIncome, false)}
                  </td>
                  <td />
                </tr>

                {opsRows.length === 0 ? (
                  <tr>
                    <td colSpan={kitchens.length + 4} className="px-5 py-8 text-center text-xs text-[#64748B]">
                      Belum ada pos operasional bulan ini. Klik &ldquo;Salin dari Bulan Lalu&rdquo; atau tambahkan baris di bawah.
                    </td>
                  </tr>
                ) : (
                  opsRows.map((row) => (
                    <tr key={row.itemKey} className="hover:bg-[#F8FAFC]">
                      <td className="px-5 py-2.5 font-medium text-[#0F172A]">{row.name}</td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded ${
                            row.calcType === 'percent'
                              ? 'bg-[#E0F2FE] text-[#0369A1]'
                              : 'bg-[#F1F5F9] text-[#475569]'
                          }`}
                        >
                          {row.calcType === 'percent' ? '%' : 'Rp Tetap'}
                        </span>
                      </td>
                      {kitchens.map((k, kIdx) => {
                        const t = getKitchenTheme(k, kIdx);
                        const cell = row.byKitchen[k.id];
                        const isEditing = editingOps?.itemKey === row.itemKey && editingOps?.kitchenId === k.id;
                        return (
                          <td
                            key={k.id}
                            className="px-2 py-1.5 text-right border-l border-[#E2E6EC] w-[155px]"
                            style={{ backgroundColor: t.cellTint }}
                          >
                            {isEditing ? (
                              <input
                                autoFocus
                                type="text"
                                inputMode={row.calcType === 'percent' ? 'decimal' : 'numeric'}
                                value={editingOps.value}
                                onChange={(e) => {
                                  if (row.calcType === 'percent') {
                                    setEditingOps({ ...editingOps, value: e.target.value });
                                  } else {
                                    const n = parseNumericInput(e.target.value);
                                    setEditingOps({
                                      ...editingOps,
                                      value: n > 0 ? formatRp(n, false) : '',
                                    });
                                  }
                                }}
                                onBlur={() => void commitOpsEdit(row, k, editingOps.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void commitOpsEdit(row, k, editingOps.value);
                                  else if (e.key === 'Escape') setEditingOps(null);
                                }}
                                className="w-28 h-8 px-2 text-right num text-xs font-semibold bg-white border rounded focus:outline-none"
                                style={{ borderColor: t.chart }}
                              />
                            ) : (
                              <button
                                onClick={() =>
                                  setEditingOps({
                                    itemKey: row.itemKey,
                                    kitchenId: k.id,
                                    value:
                                      row.calcType === 'percent'
                                        ? String(cell?.value ?? 0)
                                        : cell?.value
                                          ? formatRp(cell.value, false)
                                          : '',
                                  })
                                }
                                className="w-full px-2 py-1 text-right rounded hover:bg-white hover:border hover:border-[#CBD5E1] transition-colors cursor-text"
                              >
                                <span className="num text-xs font-semibold text-[#0F172A] block">
                                  {cell && cell.computedAmount > 0 ? formatRp(cell.computedAmount, false) : '—'}
                                </span>
                                {row.calcType === 'percent' && (
                                  <span className="num text-[11px] font-medium block" style={{ color: t.text }}>
                                    {formatPercent(cell?.value ?? 0)}
                                  </span>
                                )}
                              </button>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-4 py-2.5 text-right num font-semibold text-[#0F172A] border-l border-[#CBD5E1] whitespace-nowrap">
                        {row.totalAmount > 0 ? formatRp(row.totalAmount, false) : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        {confirmDeleteKey === row.itemKey ? (
                          <div className="inline-flex items-center gap-1.5 text-[11px]">
                            <button
                              onClick={async () => {
                                await onDeleteOpsItem(row.itemKey);
                                setConfirmDeleteKey(null);
                              }}
                              className="text-[#BE123C] font-semibold hover:underline cursor-pointer"
                            >
                              Ya
                            </button>
                            <button
                              onClick={() => setConfirmDeleteKey(null)}
                              className="text-[#64748B] hover:underline cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteKey(row.itemKey)}
                            className="p-1 text-[#94A3B8] hover:text-[#BE123C] rounded cursor-pointer"
                            aria-label={`Hapus ${row.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="bg-[#FFF1F2] border-t border-[#FECDD3] font-semibold text-[#9F1239]">
                  <td className="px-5 py-3" colSpan={2}>
                    TOTAL OPERASIONAL
                  </td>
                  {kitchens.map((k) => (
                    <td key={k.id} className="px-3 py-3 text-right num whitespace-nowrap">
                      {formatRp(opsTotalByKitchen[k.id] ?? 0, false)}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right num whitespace-nowrap">{formatRp(totalOps, false)}</td>
                  <td />
                </tr>
                <tr className="bg-[#CCFBF1] border-t-2 border-[#5EEAD4] font-bold text-[#0F172A]">
                  <td className="px-5 py-3.5 text-[#0F766E]" colSpan={2}>
                    SISA PEND. (SIAP SHARING MITRA)
                  </td>
                  {kitchens.map((k) => (
                    <td key={k.id} className="px-3 py-3.5 text-right num text-[#0F766E] whitespace-nowrap">
                      {formatRp(netByKitchen[k.id] ?? 0, false)}
                    </td>
                  ))}
                  <td className="px-4 py-3.5 text-right num text-[#0F766E] whitespace-nowrap">
                    {formatRp(totalNetAvailable, false)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Add New Operational Item Row */}
          <div className="px-5 py-4 bg-[#F8FAFC] border-t border-[#E2E6EC] flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold text-[#334155]">Tambah Pos Operasional:</span>
            <input
              type="text"
              value={newOpsName}
              onChange={(e) => setNewOpsName(e.target.value)}
              placeholder="Contoh: Biaya Listrik / Gas"
              maxLength={80}
              className="h-9 w-56 px-3 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:border-[#4F46E5] focus:outline-none"
            />
            <select
              value={newOpsType}
              onChange={(e) => setNewOpsType(e.target.value as KoperasiCalcType)}
              className="h-9 px-3 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:border-[#4F46E5] focus:outline-none"
            >
              <option value="percent">Persentase (%)</option>
              <option value="fixed">Nominal Tetap (Rp)</option>
            </select>
            <input
              type="text"
              inputMode={newOpsType === 'percent' ? 'decimal' : 'numeric'}
              value={newOpsDefault}
              onChange={(e) => setNewOpsDefault(e.target.value)}
              placeholder={newOpsType === 'percent' ? 'Contoh: 5' : 'Contoh: 500000'}
              className="h-9 w-36 px-3 num text-xs bg-white border border-[#CBD5E1] rounded-lg focus:border-[#4F46E5] focus:outline-none"
            />
            <button
              onClick={() => void handleAddOpsRow()}
              disabled={!newOpsName.trim() || addingOps}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {addingOps ? 'Menyimpan...' : 'Tambah Pos'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
