import { useState } from 'react';
import { AlertTriangle, ArrowUpRight, Copy, Download, Plus, Trash2, Wrench } from 'lucide-react';
import type {
  Kitchen,
  KoperasiCalcType,
  KoperasiMaintenance,
  MaintenanceCategory,
  RecipientSummary,
  TransferEntryType,
} from '../types/sppg';
import { KOPERASI_OPS_INCENTIVE_KEYS, type KoperasiOpsRow } from '../lib/koperasiCalculations';
import {
  downloadCsv,
  formatMonthLabel,
  formatPercent,
  formatRp,
  parseNumericInput,
} from '../lib/format';
import { getKitchenTheme } from '../lib/theme';
import { DEFAULT_KOPERASI_OPS_ITEMS } from '../lib/koperasiSeed';
import { KoperasiMaintenanceView } from './KoperasiMaintenanceView';

interface KoperasiOpsViewProps {
  monthKey: string;
  kitchens: Kitchen[];
  incomeByKitchen: Record<string, { amountTotal: number; activeDays: number }>;
  opsTotalByKitchen: Record<string, number>;
  netByKitchen: Record<string, number>;
  opsRows: KoperasiOpsRow[];
  totalIncome: number;
  totalOps: number;
  totalNetAvailable: number;
  recipientSummaries: RecipientSummary[];
  opsIncentiveSummaries: RecipientSummary[];
  percentageTotalByKitchen: Record<string, number>;
  maintenanceItems: KoperasiMaintenance[];
  onQuickTransfer: (recipientId: string, entryType?: TransferEntryType) => void;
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
    fixedItemKey?: string,
    fixedSortOrder?: number,
  ) => Promise<void>;
  onDeleteOpsItem: (itemKey: string) => Promise<void>;
  onCopyPrevOps: (monthKey: string, kitchenIds: string[]) => Promise<number>;
  onSaveMaintenanceItem: (payload: {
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
  onDeleteMaintenanceItem: (item: KoperasiMaintenance) => Promise<void>;
  onLoadNov2026Maintenance: (kitchenIds: string[]) => Promise<number>;
  onGoToSettings: () => void;
}

function parsePct(raw: string): number {
  const num = parseFloat(raw.replace(',', '.'));
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num * 100) / 100));
}

export function KoperasiOpsView({
  monthKey,
  kitchens,
  incomeByKitchen,
  opsTotalByKitchen,
  netByKitchen,
  opsRows,
  totalIncome,
  totalOps,
  totalNetAvailable,
  recipientSummaries,
  opsIncentiveSummaries,
  percentageTotalByKitchen,
  maintenanceItems,
  onQuickTransfer,
  onSaveOpsCell,
  onAddOpsItem,
  onDeleteOpsItem,
  onCopyPrevOps,
  onSaveMaintenanceItem,
  onDeleteMaintenanceItem,
  onLoadNov2026Maintenance,
  onGoToSettings,
}: KoperasiOpsViewProps) {
  const [subTab, setSubTab] = useState<'ops' | 'maintenance'>('ops');
  const [editingOps, setEditingOps] = useState<{ itemKey: string; kitchenId: string; value: string } | null>(null);
  const [selectedOpsKey, setSelectedOpsKey] = useState('');
  const [newOpsType, setNewOpsType] = useState<KoperasiCalcType>('percent');
  const [newOpsDefault, setNewOpsDefault] = useState('');
  const [newOpsManualRp, setNewOpsManualRp] = useState('');
  const [addingOps, setAddingOps] = useState(false);
  const [copyMsg, setCopyMsg] = useState('');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const availableOpsItems = DEFAULT_KOPERASI_OPS_ITEMS.filter(
    (item) => !opsRows.some((r) => r.itemKey === item.itemKey || r.name.toLowerCase() === item.name.toLowerCase()),
  );
  const activeOpsKey =
    availableOpsItems.find((i) => i.itemKey === selectedOpsKey)?.itemKey ??
    availableOpsItems[0]?.itemKey ??
    '';
  const activeOpsMeta = DEFAULT_KOPERASI_OPS_ITEMS.find((i) => i.itemKey === activeOpsKey);

  const handleSelectOpsPreset = (itemKey: string) => {
    setSelectedOpsKey(itemKey);
    const preset = DEFAULT_KOPERASI_OPS_ITEMS.find((i) => i.itemKey === itemKey);
    if (!preset) return;
    setNewOpsType(preset.calcType);
    setNewOpsManualRp('');
    setNewOpsDefault(
      preset.defaultValue > 0
        ? preset.calcType === 'percent'
          ? String(preset.defaultValue)
          : formatRp(preset.defaultValue, false)
        : '',
    );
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
    if (!activeOpsMeta) return;
    setAddingOps(true);
    try {
      const manualNominal = parseNumericInput(newOpsManualRp);
      const useManualFixed = activeOpsMeta.calcType === 'percent' && manualNominal > 0;
      const effectiveType: KoperasiCalcType = useManualFixed ? 'fixed' : activeOpsMeta.calcType;
      const effectiveDefault = useManualFixed
        ? manualNominal
        : newOpsDefault.trim() !== ''
          ? effectiveType === 'percent'
            ? parsePct(newOpsDefault)
            : parseNumericInput(newOpsDefault)
          : activeOpsMeta.defaultValue;
      await onAddOpsItem(
        monthKey,
        kitchens.map((k) => k.id),
        activeOpsMeta.name,
        effectiveType,
        effectiveDefault,
        activeOpsMeta.itemKey,
        activeOpsMeta.sortOrder,
      );
      setSelectedOpsKey('');
      setNewOpsDefault('');
      setNewOpsManualRp('');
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
    const sharingHeader = ['SHARING MITRA', 'BULAN', ...kitchens.map((k) => `${k.name} (RP)`), 'TOTAL'];
    const sharingRows = recipientSummaries.map((r) => [
      r.recipient.name,
      formatMonthLabel(monthKey),
      ...kitchens.map((k) => r.byKitchen[k.id]?.share ?? 0),
      r.baseEntitlement,
    ]);
    const sharingTotal = [
      'TOTAL SHARING',
      '',
      ...kitchens.map((k) => recipientSummaries.reduce((acc, r) => acc + (r.byKitchen[k.id]?.share ?? 0), 0)),
      recipientSummaries.reduce((acc, r) => acc + r.baseEntitlement, 0),
    ];
    downloadCsv(`KOPERASI_OPERASIONAL_${monthKey}.csv`, [
      header,
      incomeRow,
      ...body,
      totOpsRow,
      sisaRow,
      [],
      sharingHeader,
      ...sharingRows,
      sharingTotal,
    ]);
  };

  const pctWarnings = kitchens.filter((k) => {
    const sum = percentageTotalByKitchen[k.id] ?? 0;
    return sum > 0 && Math.abs(sum - 100) > 0.01;
  });

  return (
    <div className="space-y-4">
      {/* Sub-tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#E2E8F0] rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('ops')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'ops' ? 'bg-[#E11D48] text-white shadow-xs' : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            Operasional &amp; Sharing
          </button>
          <button
            type="button"
            onClick={() => setSubTab('maintenance')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'maintenance' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-[#334155] hover:text-[#0F172A]'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            Maintenance Sarpras/Gedung ({maintenanceItems.length})
          </button>
        </div>

        {subTab === 'ops' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => void handleCopyPrevOps()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F1F5FA] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              {opsRows.length === 0 ? 'Muat Template Ops' : 'Salin Bulan Lalu'}
            </button>

            <button
              onClick={handleExportOpsCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F1F5FA] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Ekspor CSV
            </button>
          </div>
        )}
      </div>

      {subTab === 'maintenance' ? (
        <KoperasiMaintenanceView
          monthKey={monthKey}
          kitchens={kitchens}
          items={maintenanceItems}
          onSaveItem={onSaveMaintenanceItem}
          onDeleteItem={onDeleteMaintenanceItem}
          onLoadNov2026={onLoadNov2026Maintenance}
        />
      ) : (
        <>
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Operasional dari Pendapatan Koperasi — {formatMonthLabel(monthKey)}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Klik angka untuk mengubah persentase (%) atau nominal tetap (Rp). Pos Maintenance Sarpras &amp; Gedung otomatis mengikuti rincian di sub-tab <strong>Maintenance Sarpras/Gedung</strong>.
            </p>
          </div>

          {copyMsg && (
            <div className="px-4 py-2.5 rounded-lg bg-[#EEF2FF] border border-[#C7D2FE] text-xs font-medium text-[#4338CA]">
              {copyMsg}
            </div>
          )}

      {/* Main Operational Deductions Table */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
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
                    Belum ada pos operasional bulan ini. Klik &ldquo;Muat Template Ops&rdquo; atau tambahkan baris di bawah.
                  </td>
                </tr>
              ) : (
                opsRows.map((row) => (
                  <tr key={row.itemKey} className="hover:bg-[#F8FAFC]">
                    <td className="px-5 py-2.5 font-medium text-[#0F172A]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{row.name}</span>
                        {(row.itemKey === 'maintenance_sarpras' || row.itemKey === 'maintenance_gedung') && (
                          <button
                            type="button"
                            onClick={() => setSubTab('maintenance')}
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#DBEAFE] text-[#1D4ED8] hover:bg-[#BFDBFE] cursor-pointer"
                          >
                            Rincian
                          </button>
                        )}
                        {KOPERASI_OPS_INCENTIVE_KEYS.has(row.itemKey) && (() => {
                          const incSum = opsIncentiveSummaries.find((s) => s.recipient.id === row.itemKey);
                          const stLabel =
                            incSum?.status === 'lunas'
                              ? 'Lunas'
                              : incSum?.status === 'sebagian'
                                ? 'Sebagian'
                                : incSum?.status === 'lebih'
                                  ? 'Lebih'
                                  : incSum?.status === 'belum'
                                    ? 'Belum TF'
                                    : null;
                          const stClass =
                            incSum?.status === 'lunas'
                              ? 'bg-[#ECFDF5] text-[#047857]'
                              : incSum?.status === 'sebagian'
                                ? 'bg-[#FFFBEB] text-[#B45309]'
                                : incSum?.status === 'lebih'
                                  ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                                  : 'bg-[#FFF1F2] text-[#BE123C]';
                          return (
                            <>
                              {stLabel && (
                                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${stClass}`}>
                                  {stLabel}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => onQuickTransfer(row.itemKey, 'transfer')}
                                className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#0284C7] text-white hover:bg-[#0369A1] cursor-pointer whitespace-nowrap"
                              >
                                Catat TF
                              </button>
                            </>
                          );
                        })()}
                      </div>
                    </td>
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

        {/* Add Fixed Operational Item Row */}
        <div className="px-5 py-4 bg-[#F8FAFC] border-t border-[#E2E6EC] flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-semibold text-[#334155]">Tambah Pos Operasional:</span>
          {availableOpsItems.length === 0 ? (
            <span className="text-xs text-[#64748B]">
              Semua 9 pos operasional standar sudah ditambahkan pada bulan ini.
            </span>
          ) : (
            <>
              <select
                value={activeOpsKey}
                onChange={(e) => handleSelectOpsPreset(e.target.value)}
                className="h-9 min-w-[210px] px-3 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg focus:border-[#E11D48] focus:outline-none"
              >
                {availableOpsItems.map((item) => (
                  <option key={item.itemKey} value={item.itemKey}>
                    {item.name} ({item.calcType === 'percent' ? '%' : 'Rp Tetap'})
                  </option>
                ))}
              </select>
              <span
                className={`inline-flex items-center h-9 px-3 text-xs font-medium rounded-lg border ${
                  (activeOpsMeta?.calcType ?? newOpsType) === 'percent' && parseNumericInput(newOpsManualRp) === 0
                    ? 'bg-[#E0F2FE] text-[#0369A1] border-[#BAE6FD]'
                    : 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]'
                }`}
              >
                {(activeOpsMeta?.calcType ?? newOpsType) === 'percent' && parseNumericInput(newOpsManualRp) === 0
                  ? 'Persentase (%)'
                  : 'Nominal Tetap (Rp)'}
              </span>
              <input
                type="text"
                inputMode={(activeOpsMeta?.calcType ?? newOpsType) === 'percent' ? 'decimal' : 'numeric'}
                value={newOpsDefault}
                onChange={(e) => {
                  const val = e.target.value;
                  if ((activeOpsMeta?.calcType ?? newOpsType) === 'percent') {
                    setNewOpsDefault(val);
                    if (val.trim() !== '') setNewOpsManualRp('');
                  } else {
                    const n = parseNumericInput(val);
                    setNewOpsDefault(n > 0 ? formatRp(n, false) : '');
                  }
                }}
                placeholder={
                  (activeOpsMeta?.calcType ?? newOpsType) === 'percent'
                    ? `Default: ${activeOpsMeta?.defaultValue ?? 0}%`
                    : 'Contoh: 500000'
                }
                className="h-9 w-36 px-3 num text-xs bg-white border border-[#CBD5E1] rounded-lg focus:border-[#E11D48] focus:outline-none"
              />
              {(activeOpsMeta?.calcType ?? newOpsType) === 'percent' && (
                <input
                  type="text"
                  inputMode="numeric"
                  value={newOpsManualRp}
                  onChange={(e) => {
                    const n = parseNumericInput(e.target.value);
                    setNewOpsManualRp(n > 0 ? formatRp(n, false) : '');
                    if (n > 0) setNewOpsDefault('');
                  }}
                  placeholder="Nominal manual (Rp)"
                  aria-label="Nominal manual (Rp)"
                  className="h-9 w-44 px-3 num text-xs bg-white border border-[#CBD5E1] rounded-lg focus:border-[#E11D48] focus:outline-none"
                />
              )}
              <button
                onClick={() => void handleAddOpsRow()}
                disabled={!activeOpsMeta || addingOps}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-[#E11D48] hover:bg-[#BE123C] disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {addingOps ? 'Menyimpan...' : 'Tambah Pos'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Detail Sharing Pendapatan Koperasi ke Mitra Table */}
      <div className="bg-white border border-[#DCE3EE] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE3EE] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Detail Sharing Pendapatan Koperasi ke Mitra (berdasarkan besaran saham)
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Otomatis dihitung ulang dari Sisa Pendapatan ({formatRp(totalNetAvailable)}) setiap kali pos operasional berubah.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToSettings}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer whitespace-nowrap"
          >
            Atur mitra &amp; % saham
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {pctWarnings.length > 0 && (
          <div className="mx-5 mt-4 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#FFFBEB] border border-[#FCD34D] rounded-lg text-xs text-[#92400E]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#D97706]" />
              <span>
                Total persentase saham belum 100% pada dapur:{' '}
                <strong>
                  {pctWarnings.map((k) => `${k.name} (${formatPercent(percentageTotalByKitchen[k.id] ?? 0)})`).join(', ')}
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={onGoToSettings}
              className="font-semibold text-[#B45309] hover:underline cursor-pointer whitespace-nowrap"
            >
              Sesuaikan
            </button>
          </div>
        )}

        <div className="overflow-x-auto mt-0">
          <table className="w-full text-sm border-collapse min-w-[700px]">
            <thead>
              <tr className="border-b border-[#CBD5E1] text-xs font-semibold text-[#334155]">
                <th className="text-left px-5 py-3 bg-[#F1F5FA]">SHARING</th>
                <th className="text-left px-3 py-3 bg-[#F1F5FA] w-[130px]">BULAN</th>
                {kitchens.map((k, idx) => {
                  const t = getKitchenTheme(k, idx);
                  return (
                    <th
                      key={k.id}
                      className="text-right px-4 py-3 border-l border-[#CBD5E1] whitespace-nowrap"
                      style={{ backgroundColor: t.headerBg, color: t.text }}
                    >
                      {k.name}
                    </th>
                  );
                })}
                <th className="text-right px-5 py-3 bg-[#E0E7FF] text-[#3730A3] border-l border-[#CBD5E1] whitespace-nowrap">
                  TOTAL
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1F5]">
              {recipientSummaries.length === 0 ? (
                <tr>
                  <td colSpan={kitchens.length + 3} className="px-5 py-8 text-center text-xs text-[#64748B]">
                    Belum ada mitra sharing terdaftar. Tambahkan mitra di menu Penerima &amp; Persentase.
                  </td>
                </tr>
              ) : (
                recipientSummaries.map((row) => (
                  <tr key={row.recipient.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="px-5 py-2.5 font-semibold text-[#0F172A] whitespace-nowrap">
                      {row.recipient.name}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-[#475569] whitespace-nowrap">
                      {formatMonthLabel(monthKey)}
                    </td>
                    {kitchens.map((k, idx) => {
                      const t = getKitchenTheme(k, idx);
                      const part = row.byKitchen[k.id];
                      return (
                        <td
                          key={k.id}
                          className="px-4 py-2.5 text-right border-l border-[#E2E6EC] whitespace-nowrap"
                          style={{ backgroundColor: t.cellTint }}
                        >
                          {part && part.percentage > 0 ? (
                            <div>
                              <span className="num font-medium text-[#0F172A]">{formatRp(part.share, false)}</span>
                              <p className="text-[11px] num font-medium" style={{ color: t.text }}>
                                {formatPercent(part.percentage)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-[#CBD5E1]">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-5 py-2.5 text-right num font-semibold text-[#3730A3] border-l border-[#CBD5E1] bg-[#EEF2FF]/40 whitespace-nowrap">
                      {row.baseEntitlement > 0 ? formatRp(row.baseEntitlement, false) : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {recipientSummaries.length > 0 && (
              <tfoot>
                <tr className="bg-[#CCFBF1] border-t-2 border-[#5EEAD4] font-bold text-[#0F766E]">
                  <td className="px-5 py-3" colSpan={2}>
                    TOTAL SHARING
                  </td>
                  {kitchens.map((k) => {
                    const colSum = recipientSummaries.reduce((acc, r) => acc + (r.byKitchen[k.id]?.share ?? 0), 0);
                    return (
                      <td key={k.id} className="px-4 py-3 text-right num border-l border-[#5EEAD4]/60 whitespace-nowrap">
                        {formatRp(colSum, false)}
                      </td>
                    );
                  })}
                  <td className="px-5 py-3 text-right num border-l border-[#5EEAD4] whitespace-nowrap">
                    {formatRp(
                      recipientSummaries.reduce((acc, r) => acc + r.baseEntitlement, 0),
                      false,
                    )}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
