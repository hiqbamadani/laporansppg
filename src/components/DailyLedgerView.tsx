import { useMemo, useState } from 'react';
import { Copy, Download } from 'lucide-react';
import type { Allocation, DailyEntry, Kitchen } from '../types/sppg';
import {
  downloadCsv,
  formatDateShort,
  formatMonthLabel,
  formatNumber,
  formatPercent,
  formatRp,
  getDayName,
  getDaysInMonth,
  isWeekend,
  parseNumericInput,
} from '../lib/format';

interface DailyLedgerViewProps {
  monthKey: string;
  kitchens: Kitchen[];
  dailyEntries: DailyEntry[];
  allocationsByKitchen: Record<string, Allocation[]>;
  percentageTotalByKitchen: Record<string, number>;
  onSaveDailyEntry: (date: string, kitchenId: string, pmCount: number, ratePerPm: number, note?: string) => Promise<void>;
  onCopyPrevAllocations: () => Promise<number>;
}

export function DailyLedgerView({
  monthKey,
  kitchens,
  dailyEntries,
  allocationsByKitchen,
  percentageTotalByKitchen,
  onSaveDailyEntry,
  onCopyPrevAllocations,
}: DailyLedgerViewProps) {
  const [selectedView, setSelectedView] = useState<string>('all');
  const [hideWeekends, setHideWeekends] = useState(false);
  const [editingCell, setEditingCell] = useState<{ date: string; kitchenId: string; value: string } | null>(null);
  const [copyMsg, setCopyMsg] = useState('');
  const [savingCellKey, setSavingCellKey] = useState<string | null>(null);

  const days = useMemo(() => {
    const all = getDaysInMonth(monthKey);
    return hideWeekends ? all.filter((d) => !isWeekend(d)) : all;
  }, [monthKey, hideWeekends]);

  const entryMap = useMemo(() => {
    const map = new Map<string, DailyEntry>();
    for (const e of dailyEntries) {
      map.set(`${e.date}_${e.kitchenId}`, e);
    }
    return map;
  }, [dailyEntries]);

  const activeKitchen = kitchens.find((k) => k.id === selectedView) ?? null;
  const activeKitchenAllocs = activeKitchen ? allocationsByKitchen[activeKitchen.id] ?? [] : [];
  const hasAnyAllocations = Object.values(allocationsByKitchen).some((list) => list.length > 0);

  const commitEdit = async (date: string, kitchen: Kitchen, rawValue: string) => {
    const key = `${date}_${kitchen.id}`;
    const nextPm = parseNumericInput(rawValue);
    const prevEntry = entryMap.get(key);
    const prevPm = prevEntry?.pmCount ?? 0;
    setEditingCell(null);
    if (nextPm === prevPm) return;

    setSavingCellKey(key);
    try {
      await onSaveDailyEntry(date, kitchen.id, nextPm, prevEntry?.ratePerPm || kitchen.ratePerPm, prevEntry?.note || '');
    } finally {
      setSavingCellKey(null);
    }
  };

  const handleCopyPrev = async () => {
    setCopyMsg('Menyalin skema...');
    const count = await onCopyPrevAllocations();
    setCopyMsg(count > 0 ? `Berhasil menyalin ${count} baris persentase dari bulan lalu.` : 'Tidak ada skema di bulan sebelumnya.');
    setTimeout(() => setCopyMsg(''), 4000);
  };

  const handleExportCsv = () => {
    const allDays = getDaysInMonth(monthKey);
    if (activeKitchen) {
      const allocs = allocationsByKitchen[activeKitchen.id] ?? [];
      const header = [
        'HARI',
        'TANGGAL',
        'JUMLAH PM',
        ...allocs.map((a) => `${a.recipientName} (${formatPercent(a.percentage)})`),
        'JUMLAH (RP)',
      ];
      const body = allDays.map((date) => {
        const entry = entryMap.get(`${date}_${activeKitchen.id}`);
        const total = entry?.totalAmount ?? 0;
        const pm = entry?.pmCount ?? 0;
        return [
          getDayName(date).toUpperCase(),
          formatDateShort(date),
          pm || '',
          ...allocs.map((a) => (total > 0 ? Math.round((total * a.percentage) / 100) : '')),
          total || '',
        ];
      });
      const totalPm = allDays.reduce((acc, d) => acc + (entryMap.get(`${d}_${activeKitchen.id}`)?.pmCount ?? 0), 0);
      const totalAmt = allDays.reduce((acc, d) => acc + (entryMap.get(`${d}_${activeKitchen.id}`)?.totalAmount ?? 0), 0);
      const footer = [
        'SUB TOTAL',
        '',
        totalPm,
        ...allocs.map((a) => Math.round((totalAmt * a.percentage) / 100)),
        totalAmt,
      ];
      downloadCsv(`SPPG_${activeKitchen.name}_${monthKey}.csv`, [header, ...body, footer]);
    } else {
      const header = [
        'HARI',
        'TANGGAL',
        ...kitchens.flatMap((k) => [`${k.name} PM`, `${k.name} RP`]),
        'TOTAL PM',
        'TOTAL RP',
      ];
      const body = allDays.map((date) => {
        let rowPm = 0;
        let rowAmt = 0;
        const cols: (string | number)[] = [];
        for (const k of kitchens) {
          const e = entryMap.get(`${date}_${k.id}`);
          const pm = e?.pmCount ?? 0;
          const amt = e?.totalAmount ?? 0;
          rowPm += pm;
          rowAmt += amt;
          cols.push(pm || '', amt || '');
        }
        return [getDayName(date).toUpperCase(), formatDateShort(date), ...cols, rowPm || '', rowAmt || ''];
      });
      let grandPm = 0;
      let grandAmt = 0;
      const totCols: (string | number)[] = [];
      for (const k of kitchens) {
        const kPm = allDays.reduce((acc, d) => acc + (entryMap.get(`${d}_${k.id}`)?.pmCount ?? 0), 0);
        const kAmt = allDays.reduce((acc, d) => acc + (entryMap.get(`${d}_${k.id}`)?.totalAmount ?? 0), 0);
        grandPm += kPm;
        grandAmt += kAmt;
        totCols.push(kPm, kAmt);
      }
      downloadCsv(`SPPG_GABUNGAN_${monthKey}.csv`, [header, ...body, ['SUB TOTAL', '', ...totCols, grandPm, grandAmt]]);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EAECEF] rounded-lg">
          <button
            onClick={() => setSelectedView('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              selectedView === 'all' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Semua Dapur (Input PM)
          </button>
          {kitchens.map((k) => (
            <button
              key={k.id}
              onClick={() => setSelectedView(k.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                selectedView === k.id ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {k.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 text-xs text-[#475569] cursor-pointer select-none px-2 py-1.5">
            <input
              type="checkbox"
              checked={hideWeekends}
              onChange={(e) => setHideWeekends(e.target.checked)}
              className="rounded border-[#CBD5E1] accent-[#0F5C46]"
            />
            Sembunyikan akhir pekan
          </label>

          {!hasAnyAllocations && (
            <button
              onClick={() => void handleCopyPrev()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F5C46] bg-white border border-[#C6E0D7] hover:bg-[#ECF5F2] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              Salin Skema Bulan Lalu
            </button>
          )}

          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFB] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor CSV
          </button>
        </div>
      </div>

      {copyMsg && (
        <div className="px-4 py-2.5 rounded-lg bg-[#ECF5F2] border border-[#C6E0D7] text-xs font-medium text-[#0F5C46]">
          {copyMsg}
        </div>
      )}

      {/* Spreadsheet Ledger */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E6EC] flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              {activeKitchen
                ? `Rincian ${activeKitchen.name} — ${formatMonthLabel(monthKey)}`
                : `Input PM Harian 3 Dapur — ${formatMonthLabel(monthKey)}`}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Klik angka pada kolom PM untuk mengubah langsung, lalu tekan Enter. Tarif standar aktif dihitung per dapur.
            </p>
          </div>
          {activeKitchen && (
            <p className="text-xs text-[#64748B]">
              Tarif: <span className="num font-medium text-[#0F172A]">{formatRp(activeKitchen.ratePerPm)}</span>/PM
              <span className="mx-1.5">·</span>
              Total skema:{' '}
              <span
                className={`num font-medium ${
                  Math.abs((percentageTotalByKitchen[activeKitchen.id] ?? 0) - 100) <= 0.01
                    ? 'text-[#15803D]'
                    : 'text-[#B45309]'
                }`}
              >
                {formatPercent(percentageTotalByKitchen[activeKitchen.id] ?? 0)}
              </span>
            </p>
          )}
        </div>

        <div className="overflow-x-auto">
          {!activeKitchen ? (
            <table className="w-full text-xs border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-[#F8FAFB] border-b border-[#CBD5E1] text-[#334155]">
                  <th className="text-left px-4 py-2.5 font-semibold sticky left-0 bg-[#F8FAFB] z-10 w-[100px]">Hari</th>
                  <th className="text-left px-3 py-2.5 font-semibold w-[96px]">Tanggal</th>
                  {kitchens.map((k) => (
                    <th key={k.id} className="text-right px-3 py-2.5 font-semibold border-l border-[#E2E6EC]" colSpan={2} style={{ color: k.colorHex }}>
                      {k.name} <span className="font-normal text-[#64748B]">({formatRp(k.ratePerPm)}/PM)</span>
                    </th>
                  ))}
                  <th className="text-right px-4 py-2.5 font-semibold border-l border-[#CBD5E1]">Total Harian</th>
                </tr>
                <tr className="bg-[#F8FAFB] border-b border-[#E2E6EC] text-[11px] font-medium text-[#64748B]">
                  <th className="sticky left-0 bg-[#F8FAFB] z-10" />
                  <th />
                  {kitchens.flatMap((k) => [
                    <th key={`${k.id}-pm`} className="text-right px-3 py-1.5 border-l border-[#E2E6EC]">Jumlah PM</th>,
                    <th key={`${k.id}-amt`} className="text-right px-3 py-1.5">Jumlah (Rp)</th>,
                  ])}
                  <th className="text-right px-4 py-1.5 border-l border-[#CBD5E1]">Rp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F5]">
                {days.map((date) => {
                  const weekend = isWeekend(date);
                  let rowTotal = 0;
                  return (
                    <tr
                      key={date}
                      className={weekend ? 'bg-[#FDF4F0]' : 'hover:bg-[#F8FAFB] transition-colors'}
                    >
                      <td className={`px-4 py-2 font-medium sticky left-0 z-10 ${weekend ? 'bg-[#FDF4F0] text-[#9A3412]' : 'bg-white text-[#334155]'}`}>
                        {getDayName(date)}
                      </td>
                      <td className={`px-3 py-2 num whitespace-nowrap ${weekend ? 'text-[#9A3412]' : 'text-[#475569]'}`}>
                        {formatDateShort(date)}
                      </td>
                      {kitchens.flatMap((k) => {
                        const cellKey = `${date}_${k.id}`;
                        const entry = entryMap.get(cellKey);
                        const pm = entry?.pmCount ?? 0;
                        const amt = entry?.totalAmount ?? 0;
                        rowTotal += amt;
                        const isEditing = editingCell?.date === date && editingCell?.kitchenId === k.id;
                        const isSaving = savingCellKey === cellKey;

                        return [
                          <td
                            key={`${cellKey}-pm`}
                            className="px-2 py-1 text-right border-l border-[#E2E6EC] w-[105px]"
                          >
                            {isEditing ? (
                              <input
                                autoFocus
                                type="text"
                                inputMode="numeric"
                                value={editingCell.value}
                                onChange={(e) => setEditingCell({ ...editingCell, value: e.target.value })}
                                onBlur={() => void commitEdit(date, k, editingCell.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    void commitEdit(date, k, editingCell.value);
                                  } else if (e.key === 'Escape') {
                                    setEditingCell(null);
                                  }
                                }}
                                className="w-20 h-7 px-2 text-right num text-xs font-semibold bg-white border border-[#0F5C46] rounded focus:outline-none"
                              />
                            ) : (
                              <button
                                onClick={() =>
                                  setEditingCell({
                                    date,
                                    kitchenId: k.id,
                                    value: pm > 0 ? String(pm) : '',
                                  })
                                }
                                className={`w-full h-7 px-2 text-right num rounded hover:bg-[#ECF5F2] hover:border hover:border-[#9CC8B8] transition-colors cursor-text ${
                                  isSaving
                                    ? 'opacity-50 text-[#0F5C46]'
                                    : pm > 0
                                      ? 'font-semibold text-[#0F172A]'
                                      : 'text-[#94A3B8] border border-dashed border-[#E2E6EC]'
                                }`}
                                title="Klik untuk ubah jumlah PM"
                              >
                                {pm > 0 ? formatNumber(pm) : 'Isi'}
                              </button>
                            )}
                          </td>,
                          <td key={`${cellKey}-amt`} className="px-3 py-2 text-right num text-[#334155] whitespace-nowrap w-[120px]">
                            {amt > 0 ? formatRp(amt, false) : ''}
                          </td>,
                        ];
                      })}
                      <td className="px-4 py-2 text-right num font-semibold text-[#0F172A] border-l border-[#CBD5E1] whitespace-nowrap">
                        {rowTotal > 0 ? formatRp(rowTotal, false) : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#F8FAFB] border-t-2 border-[#CBD5E1] font-semibold text-[#0F172A]">
                  <td className="px-4 py-3 sticky left-0 bg-[#F8FAFB] z-10" colSpan={2}>
                    SUB TOTAL
                  </td>
                  {kitchens.flatMap((k) => {
                    const sumPm = days.reduce((acc, d) => acc + (entryMap.get(`${d}_${k.id}`)?.pmCount ?? 0), 0);
                    const sumAmt = days.reduce((acc, d) => acc + (entryMap.get(`${d}_${k.id}`)?.totalAmount ?? 0), 0);
                    return [
                      <td key={`${k.id}-tot-pm`} className="px-3 py-3 text-right num border-l border-[#E2E6EC]">
                        {formatNumber(sumPm)}
                      </td>,
                      <td key={`${k.id}-tot-amt`} className="px-3 py-3 text-right num whitespace-nowrap">
                        {formatRp(sumAmt, false)}
                      </td>,
                    ];
                  })}
                  <td className="px-4 py-3 text-right num text-[#0F5C46] border-l border-[#CBD5E1] whitespace-nowrap">
                    {formatRp(
                      days.reduce(
                        (acc, d) =>
                          acc + kitchens.reduce((kAcc, k) => kAcc + (entryMap.get(`${d}_${k.id}`)?.totalAmount ?? 0), 0),
                        0,
                      ),
                      false,
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          ) : (
            <table className="w-full text-xs border-collapse min-w-[900px]">
              <thead>
                <tr className="bg-[#F8FAFB] border-b border-[#CBD5E1] text-[#334155]">
                  <th className="text-left px-4 py-2.5 font-semibold sticky left-0 bg-[#F8FAFB] z-10">Hari</th>
                  <th className="text-left px-3 py-2.5 font-semibold">Tanggal</th>
                  <th className="text-right px-3 py-2.5 font-semibold border-l border-[#E2E6EC]">Jumlah PM</th>
                  {activeKitchenAllocs.map((a) => (
                    <th key={a.id} className="text-right px-3 py-2.5 font-semibold border-l border-[#E2E6EC] whitespace-nowrap">
                      <div>{a.recipientName}</div>
                      <div className="num text-[11px] font-medium text-[#64748B] mt-0.5">
                        {formatPercent(a.percentage)}
                      </div>
                    </th>
                  ))}
                  <th className="text-right px-4 py-2.5 font-semibold border-l border-[#CBD5E1]">Jumlah (Rp)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F5]">
                {days.map((date) => {
                  const weekend = isWeekend(date);
                  const cellKey = `${date}_${activeKitchen.id}`;
                  const entry = entryMap.get(cellKey);
                  const pm = entry?.pmCount ?? 0;
                  const amt = entry?.totalAmount ?? 0;
                  const isEditing = editingCell?.date === date && editingCell?.kitchenId === activeKitchen.id;

                  return (
                    <tr key={date} className={weekend ? 'bg-[#FDF4F0]' : 'hover:bg-[#F8FAFB] transition-colors'}>
                      <td className={`px-4 py-2 font-medium sticky left-0 z-10 ${weekend ? 'bg-[#FDF4F0] text-[#9A3412]' : 'bg-white text-[#334155]'}`}>
                        {getDayName(date)}
                      </td>
                      <td className={`px-3 py-2 num whitespace-nowrap ${weekend ? 'text-[#9A3412]' : 'text-[#475569]'}`}>
                        {formatDateShort(date)}
                      </td>
                      <td className="px-2 py-1 text-right border-l border-[#E2E6EC] w-[100px]">
                        {isEditing ? (
                          <input
                            autoFocus
                            type="text"
                            inputMode="numeric"
                            value={editingCell.value}
                            onChange={(e) => setEditingCell({ ...editingCell, value: e.target.value })}
                            onBlur={() => void commitEdit(date, activeKitchen, editingCell.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void commitEdit(date, activeKitchen, editingCell.value);
                              else if (e.key === 'Escape') setEditingCell(null);
                            }}
                            className="w-20 h-7 px-2 text-right num text-xs font-semibold bg-white border border-[#0F5C46] rounded focus:outline-none"
                          />
                        ) : (
                          <button
                            onClick={() =>
                              setEditingCell({
                                date,
                                kitchenId: activeKitchen.id,
                                value: pm > 0 ? String(pm) : '',
                              })
                            }
                            className={`w-full h-7 px-2 text-right num rounded hover:bg-[#ECF5F2] cursor-text ${
                              pm > 0 ? 'font-semibold text-[#0F172A]' : 'text-[#CBD5E1]'
                            }`}
                          >
                            {pm > 0 ? formatNumber(pm) : '—'}
                          </button>
                        )}
                      </td>
                      {activeKitchenAllocs.map((a) => (
                        <td key={a.id} className="px-3 py-2 text-right num text-[#334155] border-l border-[#E2E6EC] whitespace-nowrap">
                          {amt > 0 ? formatRp(Math.round((amt * a.percentage) / 100), false) : ''}
                        </td>
                      ))}
                      <td className="px-4 py-2 text-right num font-semibold text-[#0F172A] border-l border-[#CBD5E1] whitespace-nowrap">
                        {amt > 0 ? formatRp(amt, false) : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                {(() => {
                  const totalPm = days.reduce((acc, d) => acc + (entryMap.get(`${d}_${activeKitchen.id}`)?.pmCount ?? 0), 0);
                  const totalAmt = days.reduce((acc, d) => acc + (entryMap.get(`${d}_${activeKitchen.id}`)?.totalAmount ?? 0), 0);
                  return (
                    <tr className="bg-[#F8FAFB] border-t-2 border-[#CBD5E1] font-semibold text-[#0F172A]">
                      <td className="px-4 py-3 sticky left-0 bg-[#F8FAFB] z-10" colSpan={2}>
                        SUB TOTAL
                      </td>
                      <td className="px-3 py-3 text-right num border-l border-[#E2E6EC]">{formatNumber(totalPm)}</td>
                      {activeKitchenAllocs.map((a) => (
                        <td key={a.id} className="px-3 py-3 text-right num border-l border-[#E2E6EC] whitespace-nowrap">
                          {formatRp(Math.round((totalAmt * a.percentage) / 100), false)}
                        </td>
                      ))}
                      <td className="px-4 py-3 text-right num text-[#0F5C46] border-l border-[#CBD5E1] whitespace-nowrap">
                        {formatRp(totalAmt, false)}
                      </td>
                    </tr>
                  );
                })()}
              </tfoot>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
