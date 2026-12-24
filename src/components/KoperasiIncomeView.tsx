import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Check, Copy, Download, RotateCcw } from 'lucide-react';
import type { Kitchen, KoperasiIncome } from '../types/sppg';
import {
  downloadCsv,
  formatMonthLabel,
  formatRp,
  parseNumericInput,
} from '../lib/format';
import { getKitchenTheme } from '../lib/theme';

interface KoperasiIncomeViewProps {
  monthKey: string;
  kitchens: Kitchen[];
  incomes: KoperasiIncome[];
  incomeByKitchen: Record<string, { amountTotal: number; activeDays: number }>;
  opsTotalByKitchen: Record<string, number>;
  netByKitchen: Record<string, number>;
  totalIncome: number;
  totalOps: number;
  totalNetAvailable: number;
  onSaveMonthlyIncome: (
    monthKey: string,
    kitchenId: string,
    amount: number,
    note?: string,
  ) => Promise<void>;
  onCopyPrevIncome: (monthKey: string) => Promise<number>;
  onGoToOps: () => void;
}

export function KoperasiIncomeView({
  monthKey,
  kitchens,
  incomes,
  incomeByKitchen,
  opsTotalByKitchen,
  netByKitchen,
  totalIncome,
  totalOps,
  totalNetAvailable,
  onSaveMonthlyIncome,
  onCopyPrevIncome,
  onGoToOps,
}: KoperasiIncomeViewProps) {
  const [draftAmounts, setDraftAmounts] = useState<Record<string, string>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savingAll, setSavingAll] = useState(false);
  const [notice, setNotice] = useState('');

  // Track existing entry count & merged note per kitchen for this month
  const existingMetaByKitchen = useMemo(() => {
    const map: Record<string, { count: number; total: number; note: string }> = {};
    for (const k of kitchens) {
      const list = incomes.filter((e) => e.monthKey === monthKey && e.kitchenId === k.id);
      const total = list.reduce((sum, e) => sum + (e.amount || 0), 0);
      const note = list.find((e) => e.note?.trim())?.note?.trim() ?? '';
      map[k.id] = { count: list.length, total, note };
    }
    return map;
  }, [kitchens, incomes, monthKey]);

  useEffect(() => {
    const amounts: Record<string, string> = {};
    const notes: Record<string, string> = {};
    for (const k of kitchens) {
      const meta = existingMetaByKitchen[k.id];
      amounts[k.id] = meta && meta.total > 0 ? formatRp(meta.total, false) : '';
      notes[k.id] = meta?.note ?? '';
    }
    setDraftAmounts(amounts);
    setDraftNotes(notes);
    setNotice('');
  }, [monthKey, kitchens, existingMetaByKitchen]);

  const draftTotal = useMemo(() => {
    return kitchens.reduce((sum, k) => sum + parseNumericInput(draftAmounts[k.id] ?? ''), 0);
  }, [kitchens, draftAmounts]);

  const isDirty = useMemo(() => {
    return kitchens.some((k) => {
      const meta = existingMetaByKitchen[k.id] ?? { total: 0, note: '' };
      const nextAmt = parseNumericInput(draftAmounts[k.id] ?? '');
      const nextNote = (draftNotes[k.id] ?? '').trim();
      return nextAmt !== meta.total || nextNote !== meta.note;
    });
  }, [kitchens, existingMetaByKitchen, draftAmounts, draftNotes]);

  const hasMultipleEntries = kitchens.some((k) => (existingMetaByKitchen[k.id]?.count ?? 0) > 1);

  const handleReset = () => {
    const amounts: Record<string, string> = {};
    const notes: Record<string, string> = {};
    for (const k of kitchens) {
      const meta = existingMetaByKitchen[k.id];
      amounts[k.id] = meta && meta.total > 0 ? formatRp(meta.total, false) : '';
      notes[k.id] = meta?.note ?? '';
    }
    setDraftAmounts(amounts);
    setDraftNotes(notes);
    setNotice('');
  };

  const handleSaveAll = async () => {
    setSavingAll(true);
    setNotice('');
    try {
      for (const k of kitchens) {
        const meta = existingMetaByKitchen[k.id] ?? { total: 0, note: '' };
        const nextAmt = parseNumericInput(draftAmounts[k.id] ?? '');
        const nextNote = (draftNotes[k.id] ?? '').trim();
        if (nextAmt !== meta.total || nextNote !== meta.note || meta.count > 1) {
          await onSaveMonthlyIncome(monthKey, k.id, nextAmt, nextNote);
        }
      }
      setNotice(`Pemasukan bulan ${formatMonthLabel(monthKey)} tersimpan.`);
      setTimeout(() => setNotice(''), 3500);
    } finally {
      setSavingAll(false);
    }
  };

  const handleCopyPrev = async () => {
    setNotice('');
    const count = await onCopyPrevIncome(monthKey);
    setNotice(
      count > 0
        ? `Disalin pemasukan ${count} dapur dari bulan lalu.`
        : 'Tidak ada data pemasukan koperasi di bulan lalu.',
    );
    setTimeout(() => setNotice(''), 3500);
  };

  const handleExportCsv = () => {
    const header = [
      'SUMBER PEMASUKAN',
      'BULAN',
      ...kitchens.map((k) => `${k.name} (RP)`),
      'TOTAL (RP)',
    ];
    const incomeRow = [
      'Koperasi',
      formatMonthLabel(monthKey),
      ...kitchens.map((k) => incomeByKitchen[k.id]?.amountTotal ?? 0),
      totalIncome,
    ];
    const opsRow = [
      'Total Operasional',
      formatMonthLabel(monthKey),
      ...kitchens.map((k) => opsTotalByKitchen[k.id] ?? 0),
      totalOps,
    ];
    const netRow = [
      'Sisa Pendapatan (Siap Sharing)',
      formatMonthLabel(monthKey),
      ...kitchens.map((k) => netByKitchen[k.id] ?? 0),
      totalNetAvailable,
    ];
    downloadCsv(`KOPERASI_PEMASUKAN_BULAN_${monthKey}.csv`, [header, incomeRow, opsRow, netRow]);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Pemasukan Koperasi — {formatMonthLabel(monthKey)}
          </h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Masukkan total pemasukan koperasi per dapur untuk bulan {formatMonthLabel(monthKey)}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyPrev()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F1F5FA] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            Salin Bulan Lalu
          </button>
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

      {/* Per-Kitchen Summary Cards + Total */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kitchens.map((k, idx) => {
          const t = getKitchenTheme(k, idx);
          const inc = parseNumericInput(draftAmounts[k.id] ?? '');
          const ops = opsTotalByKitchen[k.id] ?? 0;
          const net = inc - ops;
          return (
            <div
              key={k.id}
              className="rounded-xl p-4 border"
              style={{ backgroundColor: t.softBg, borderColor: t.border }}
            >
              <p className="text-xs font-bold" style={{ color: t.text }}>
                {k.name}
              </p>
              <p className="mt-2 num text-xl font-bold text-[#0F172A] tracking-tight">
                {formatRp(inc)}
              </p>
              <div className="mt-2 pt-2 border-t border-black/5 flex items-center justify-between text-[11px] text-[#475569]">
                <span>Operasional</span>
                <span className="num font-semibold text-[#9F1239]">{formatRp(ops, false)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-[#475569]">
                <span>Sisa Sharing</span>
                <span className="num font-semibold text-[#0F766E]">{formatRp(net, false)}</span>
              </div>
            </div>
          );
        })}

        <div className="bg-gradient-to-br from-[#EEF2FF] to-white border border-[#C7D2FE] rounded-xl p-4">
          <p className="text-xs font-bold text-[#4338CA]">TOTAL GABUNGAN</p>
          <p className="mt-2 num text-xl font-bold text-[#3730A3] tracking-tight">
            {formatRp(draftTotal)}
          </p>
          <div className="mt-2 pt-2 border-t border-[#C7D2FE]/60 flex items-center justify-between text-[11px] text-[#475569]">
            <span>Operasional</span>
            <span className="num font-semibold text-[#9F1239]">{formatRp(totalOps, false)}</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-[#475569]">
            <span>Sisa Sharing</span>
            <span className="num font-semibold text-[#0F766E]">{formatRp(draftTotal - totalOps, false)}</span>
          </div>
        </div>
      </div>

      {hasMultipleEntries && (
        <div className="px-4 py-2.5 rounded-lg bg-[#FFFBEB] border border-[#FCD34D] text-xs text-[#92400E]">
          Terdapat beberapa catatan harian sebelumnya di bulan ini. Angka di bawah sudah dijumlahkan otomatis dan akan dirapikan menjadi satu rekap bulanan saat disimpan.
        </div>
      )}

      {/* Spreadsheet-style Monthly Input Table */}
      <div className="bg-white border border-[#DCE3EE] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE3EE] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Input Pemasukan Koperasi Bulanan
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Ubah nominal per dapur lalu klik Simpan Pemasukan. Perubahan otomatis memengaruhi perhitungan Operasional &amp; Sharing Mitra.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToOps}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#E11D48] hover:underline cursor-pointer whitespace-nowrap"
          >
            Buka Operasional
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-[#CBD5E1] text-xs font-semibold text-[#334155]">
                <th className="text-left px-5 py-3 bg-[#F1F5FA] w-[200px]">PEMASUKAN</th>
                <th className="text-left px-3 py-3 bg-[#F1F5FA] w-[140px]">BULAN</th>
                {kitchens.map((k, idx) => {
                  const t = getKitchenTheme(k, idx);
                  return (
                    <th
                      key={k.id}
                      className="text-right px-4 py-3 border-l border-[#CBD5E1] whitespace-nowrap"
                      style={{ backgroundColor: t.headerBg, color: t.text }}
                    >
                      {k.name} (Rp)
                    </th>
                  );
                })}
                <th className="text-right px-5 py-3 bg-[#E0E7FF] text-[#3730A3] border-l border-[#CBD5E1] whitespace-nowrap">
                  TOTAL (Rp)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1F5]">
              {/* Editable Koperasi Monthly Income Row */}
              <tr className="bg-[#EEF2FF]/35">
                <td className="px-5 py-4 font-bold text-[#3730A3]">Koperasi</td>
                <td className="px-3 py-4 text-xs font-medium text-[#475569] whitespace-nowrap">
                  {formatMonthLabel(monthKey)}
                </td>
                {kitchens.map((k, idx) => {
                  const t = getKitchenTheme(k, idx);
                  return (
                    <td
                      key={k.id}
                      className="px-3 py-3 text-right border-l border-[#E2E6EC]"
                      style={{ backgroundColor: t.cellTint }}
                    >
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="0"
                        value={draftAmounts[k.id] ?? ''}
                        onChange={(e) => {
                          const n = parseNumericInput(e.target.value);
                          setDraftAmounts((prev) => ({
                            ...prev,
                            [k.id]: n > 0 ? formatRp(n, false) : '',
                          }));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && isDirty) {
                            void handleSaveAll();
                          }
                        }}
                        className="w-full min-w-[130px] h-10 px-3 text-right num text-sm font-semibold bg-white border border-[#CBD5E1] rounded-lg focus:border-[#4F46E5] focus:outline-none"
                      />
                    </td>
                  );
                })}
                <td className="px-5 py-4 text-right num text-sm font-bold text-[#3730A3] border-l border-[#CBD5E1] whitespace-nowrap">
                  {formatRp(draftTotal, false)}
                </td>
              </tr>

              {/* Optional Per-Kitchen Notes Row */}
              <tr>
                <td className="px-5 py-3 text-xs font-medium text-[#64748B]">Keterangan</td>
                <td className="px-3 py-3 text-[11px] text-[#94A3B8]">Opsional</td>
                {kitchens.map((k) => (
                  <td key={k.id} className="px-3 py-2.5 border-l border-[#E2E6EC]">
                    <input
                      type="text"
                      value={draftNotes[k.id] ?? ''}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({
                          ...prev,
                          [k.id]: e.target.value,
                        }))
                      }
                      placeholder="Catatan bulan ini..."
                      maxLength={200}
                      className="w-full h-8 px-2.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-md focus:bg-white focus:border-[#4F46E5] focus:outline-none"
                    />
                  </td>
                ))}
                <td className="border-l border-[#CBD5E1]" />
              </tr>
            </tbody>
            <tfoot>
              <tr className="bg-[#FFF1F2] border-t border-[#FECDD3] text-xs font-semibold text-[#9F1239]">
                <td className="px-5 py-3" colSpan={2}>
                  TOTAL OPERASIONAL (SAAT INI)
                </td>
                {kitchens.map((k) => (
                  <td key={k.id} className="px-4 py-3 text-right num border-l border-[#FECDD3]/60 whitespace-nowrap">
                    {formatRp(opsTotalByKitchen[k.id] ?? 0, false)}
                  </td>
                ))}
                <td className="px-5 py-3 text-right num border-l border-[#FECDD3] whitespace-nowrap">
                  {formatRp(totalOps, false)}
                </td>
              </tr>
              <tr className="bg-[#CCFBF1] border-t-2 border-[#5EEAD4] text-sm font-bold text-[#0F766E]">
                <td className="px-5 py-3.5" colSpan={2}>
                  SISA PEND. (SIAP SHARING MITRA)
                </td>
                {kitchens.map((k) => {
                  const inc = parseNumericInput(draftAmounts[k.id] ?? '');
                  const ops = opsTotalByKitchen[k.id] ?? 0;
                  return (
                    <td key={k.id} className="px-4 py-3.5 text-right num border-l border-[#5EEAD4]/60 whitespace-nowrap">
                      {formatRp(inc - ops, false)}
                    </td>
                  );
                })}
                <td className="px-5 py-3.5 text-right num border-l border-[#5EEAD4] whitespace-nowrap">
                  {formatRp(draftTotal - totalOps, false)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Save Action Bar */}
        <div className="px-5 py-4 bg-[#F8FAFC] border-t border-[#E2E6EC] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs">
            {notice ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#15803D]">
                <Check className="w-3.5 h-3.5" />
                {notice}
              </span>
            ) : isDirty ? (
              <span className="font-medium text-[#B45309]">Ada perubahan belum disimpan.</span>
            ) : (
              <span className="text-[#64748B]">Semua pemasukan bulan ini sudah tersimpan.</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isDirty && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#E2E8F0] rounded-lg cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Batalkan
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleSaveAll()}
              disabled={savingAll || (!isDirty && !hasMultipleEntries)}
              className="h-9 px-4 text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {savingAll ? 'Menyimpan...' : 'Simpan Pemasukan'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
