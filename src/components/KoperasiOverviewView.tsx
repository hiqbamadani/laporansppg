import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Landmark,
  Receipt,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { Kitchen, RecipientSummary, TransferEntryType } from '../types/sppg';
import type { KoperasiOpsRow } from '../lib/koperasiCalculations';
import { formatMonthLabel, formatPercent, formatRp } from '../lib/format';
import { CHART_STATUS_COLORS, getKitchenTheme } from '../lib/theme';

interface KoperasiOverviewViewProps {
  monthKey: string;
  kitchens: Kitchen[];
  incomeByKitchen: Record<string, { amountTotal: number; activeDays: number }>;
  opsTotalByKitchen: Record<string, number>;
  netByKitchen: Record<string, number>;
  opsRows: KoperasiOpsRow[];
  percentageTotalByKitchen: Record<string, number>;
  totalIncome: number;
  totalOps: number;
  totalNetAvailable: number;
  totalNetEntitlement: number;
  totalTransferred: number;
  recipientSummaries: RecipientSummary[];
  opsIncentiveSummaries: RecipientSummary[];
  opsIncentiveTotals: {
    totalBase: number;
    totalNetEntitlement: number;
    totalTransferred: number;
    totalRemaining: number;
  };
  onQuickTransfer: (recipientId: string, entryType?: TransferEntryType) => void;
  onGoToIncome: () => void;
  onGoToOps: () => void;
  onGoToSettings: () => void;
}

const STATUS_META: Record<RecipientSummary['status'], { label: string; colorClass: string; bgClass: string }> = {
  lunas: { label: 'Lunas', colorClass: 'text-[#047857]', bgClass: 'bg-[#ECFDF5]' },
  sebagian: { label: 'Sebagian', colorClass: 'text-[#B45309]', bgClass: 'bg-[#FFFBEB]' },
  belum: { label: 'Belum transfer', colorClass: 'text-[#BE123C]', bgClass: 'bg-[#FFF1F2]' },
  lebih: { label: 'Lebih bayar', colorClass: 'text-[#1D4ED8]', bgClass: 'bg-[#EFF6FF]' },
  kosong: { label: '—', colorClass: 'text-[#94A3B8]', bgClass: 'bg-transparent' },
};

export function KoperasiOverviewView({
  monthKey,
  kitchens,
  incomeByKitchen,
  opsTotalByKitchen,
  netByKitchen,
  opsRows,
  percentageTotalByKitchen,
  totalIncome,
  totalOps,
  totalNetAvailable,
  totalNetEntitlement,
  totalTransferred,
  recipientSummaries,
  opsIncentiveSummaries,
  opsIncentiveTotals,
  onQuickTransfer,
  onGoToIncome,
  onGoToOps,
  onGoToSettings,
}: KoperasiOverviewViewProps) {
  const kitchenThemeMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof getKitchenTheme>> = {};
    kitchens.forEach((k, idx) => {
      map[k.id] = getKitchenTheme(k, idx);
    });
    return map;
  }, [kitchens]);

  const compareChartData = useMemo(
    () =>
      kitchens.map((k) => ({
        name: k.name,
        pemasukan: incomeByKitchen[k.id]?.amountTotal ?? 0,
        operasional: opsTotalByKitchen[k.id] ?? 0,
        sisa: Math.max(0, netByKitchen[k.id] ?? 0),
      })),
    [kitchens, incomeByKitchen, opsTotalByKitchen, netByKitchen],
  );

  const payoutBreakdown = useMemo(() => {
    let fulfilled = 0;
    let totalUnderpaid = 0;
    let totalOverpaid = 0;

    const groups: Record<
      Exclude<RecipientSummary['status'], 'kosong'>,
      { count: number; totalAmount: number; remaining: number; overpaid: number }
    > = {
      lunas: { count: 0, totalAmount: 0, remaining: 0, overpaid: 0 },
      sebagian: { count: 0, totalAmount: 0, remaining: 0, overpaid: 0 },
      belum: { count: 0, totalAmount: 0, remaining: 0, overpaid: 0 },
      lebih: { count: 0, totalAmount: 0, remaining: 0, overpaid: 0 },
    };

    for (const r of recipientSummaries) {
      const ent = Math.max(0, r.netEntitlement);
      const tf = Math.max(0, r.transferred);
      fulfilled += Math.min(tf, ent);
      if (r.remaining > 0) totalUnderpaid += r.remaining;
      if (r.remaining < 0) totalOverpaid += Math.abs(r.remaining);

      if (r.status === 'kosong') continue;
      groups[r.status].count += 1;
      groups[r.status].totalAmount += r.netEntitlement;
      if (r.remaining > 0) groups[r.status].remaining += r.remaining;
      if (r.remaining < 0) groups[r.status].overpaid += Math.abs(r.remaining);
    }

    const donutData: { name: string; value: number; color: string }[] = [];
    if (fulfilled > 0) {
      donutData.push({ name: 'Sudah Ditransfer', value: fulfilled, color: CHART_STATUS_COLORS.paid });
    }
    if (totalUnderpaid > 0) {
      donutData.push({ name: 'Kurang Bayar', value: totalUnderpaid, color: CHART_STATUS_COLORS.remaining });
    }
    if (totalOverpaid > 0) {
      donutData.push({ name: 'Lebih Bayar', value: totalOverpaid, color: '#2563EB' });
    }

    return { fulfilled, totalUnderpaid, totalOverpaid, groups, donutData };
  }, [recipientSummaries]);

  const pctWarnings = kitchens.filter((k) => {
    const sum = percentageTotalByKitchen[k.id] ?? 0;
    return sum > 0 && Math.abs(sum - 100) > 0.01;
  });

  const paidPct =
    totalNetEntitlement > 0 ? Math.min(100, Math.round((totalTransferred / totalNetEntitlement) * 100)) : 0;
  const fulfilledPct =
    totalNetEntitlement > 0
      ? Math.min(100, Math.round((payoutBreakdown.fulfilled / totalNetEntitlement) * 100))
      : 0;
  const opsRatio = totalIncome > 0 ? Math.round((totalOps / totalIncome) * 100) : 0;
  const netRatio = totalIncome > 0 ? Math.round((Math.max(0, totalNetAvailable) / totalIncome) * 100) : 0;

  return (
    <div className="space-y-6">
      {pctWarnings.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#FFFBEB] border border-[#FCD34D] rounded-xl text-sm text-[#92400E]">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#D97706]" />
            <span>
              Total persentase sharing mitra belum 100% pada dapur:{' '}
              <strong>
                {pctWarnings.map((k) => `${k.name} (${formatPercent(percentageTotalByKitchen[k.id] ?? 0)})`).join(', ')}
              </strong>
            </span>
          </div>
          <button
            onClick={onGoToSettings}
            className="text-xs font-semibold text-[#B45309] hover:underline cursor-pointer whitespace-nowrap"
          >
            Sesuaikan persentase
          </button>
        </div>
      )}

      {/* 4 Bright KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-[#EEF2FF] to-white border border-[#C7D2FE] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#4338CA]">Pemasukan Koperasi</p>
            <div className="w-8 h-8 rounded-lg bg-[#4F46E5] text-white flex items-center justify-center shrink-0">
              <Landmark className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2.5 num text-2xl font-semibold text-[#0F172A] tracking-tight">
            {formatRp(totalIncome)}
          </p>
          <p className="mt-1.5 text-xs text-[#475569]">
            Gabungan {kitchens.length} dapur · {formatMonthLabel(monthKey)}
          </p>
        </div>

        <div className="bg-gradient-to-br from-[#FFF1F2] to-white border border-[#FECDD3] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#BE123C]">Total Operasional</p>
            <div className="w-8 h-8 rounded-lg bg-[#E11D48] text-white flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2.5 num text-2xl font-semibold text-[#9F1239] tracking-tight">
            {formatRp(totalOps)}
          </p>
          <p className="mt-1.5 text-xs text-[#475569]">
            {opsRows.length} pos biaya · {opsRatio}% dari pemasukan
          </p>
        </div>

        <div className="bg-gradient-to-br from-[#F0FDFA] to-white border border-[#99F6E4] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#0F766E]">Sisa Siap Sharing</p>
            <div className="w-8 h-8 rounded-lg bg-[#0D9488] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2.5 num text-2xl font-semibold text-[#0F172A] tracking-tight">
            {formatRp(totalNetAvailable)}
          </p>
          <p className="mt-1.5 text-xs text-[#475569]">
            {netRatio}% bersih dibagi ke mitra
          </p>
        </div>

        <div className="bg-gradient-to-br from-[#ECFDF5] to-white border border-[#A7F3D0] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#047857]">Sharing Ditransfer</p>
            <div className="w-8 h-8 rounded-lg bg-[#10B981] text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2.5 num text-2xl font-semibold text-[#065F46] tracking-tight">
            {formatRp(totalTransferred)}
          </p>
          <div className="mt-2.5 flex items-center gap-2.5">
            <div className="flex-1 h-2 bg-[#D1FAE5] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#10B981] rounded-full transition-all"
                style={{ width: `${paidPct}%` }}
              />
            </div>
            <span className="num text-xs font-semibold text-[#047857]">{paidPct}%</span>
          </div>
        </div>
      </div>

      {/* Comparison Chart & Status Donut */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-7 bg-white border border-[#DCE3EE] rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Perbandingan Pemasukan, Operasional &amp; Sisa per Dapur
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Alur bersih pendapatan koperasi setelah dikurangi biaya operasional
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#EEF2FF] text-[#4338CA] font-medium">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#6366F1] inline-block" />
                Pemasukan
              </span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#FFF1F2] text-[#BE123C] font-medium">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#FB7185] inline-block" />
                Operasional
              </span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#ECFDF5] text-[#047857] font-medium">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981] inline-block" />
                Sisa Sharing
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-[250px] w-full">
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={compareChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: '#1E293B', fontWeight: 600 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v: number) => `${Math.round(v / 1_000_000)}jt`}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Tooltip
                  cursor={{ fill: '#F1F5FA' }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload || !payload.length) return null;
                    return (
                      <div className="bg-white border border-[#CBD5E1] rounded-lg p-3 shadow-md text-xs">
                        <p className="font-semibold text-[#0F172A] mb-1.5">{String(label)}</p>
                        <div className="space-y-1">
                          {payload.map((entry) => (
                            <div key={String(entry.dataKey)} className="flex items-center justify-between gap-5">
                              <span className="flex items-center gap-1.5 text-[#334155]">
                                <span
                                  className="w-2.5 h-2.5 rounded-sm"
                                  style={{ backgroundColor: String(entry.color) }}
                                />
                                {String(entry.name)}
                              </span>
                              <span className="num font-semibold text-[#0F172A]">
                                {formatRp(Number(entry.value) || 0)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="pemasukan" name="Pemasukan" fill="#6366F1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="operasional" name="Operasional" fill="#FB7185" radius={[4, 4, 0, 0]} />
                <Bar dataKey="sisa" name="Sisa Sharing" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-[#DCE3EE] rounded-xl p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">Status Pencairan Sharing Mitra</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Realisasi transfer dibanding hak sharing bersih bulan ini
            </p>
          </div>

          {payoutBreakdown.donutData.length === 0 ? (
            <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center text-xs text-[#64748B] border border-dashed border-[#CBD5E1] rounded-lg bg-[#F8FAFC] p-4 text-center">
              <Wallet className="w-5 h-5 text-[#94A3B8] mb-2" />
              Belum ada sisa pendapatan koperasi yang dapat dibagikan di bulan ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center flex-1">
              <div className="relative h-[200px] w-full">
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie
                      data={payoutBreakdown.donutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={80}
                      startAngle={90}
                      endAngle={-270}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    >
                      {payoutBreakdown.donutData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const item = payload[0];
                        return (
                          <div className="bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 shadow-md text-xs">
                            <p className="font-medium text-[#0F172A]">{String(item.name)}</p>
                            <p className="num font-semibold text-[#0D9488] mt-0.5">
                              {formatRp(Number(item.value) || 0)}
                            </p>
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="num text-2xl font-bold text-[#0F766E]">{fulfilledPct}%</span>
                  <span className="text-[11px] font-medium text-[#059669]">Tersalurkan</span>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                {(['lunas', 'sebagian', 'belum'] as const).map((statusKey) => {
                  const info = payoutBreakdown.groups[statusKey];
                  const meta = STATUS_META[statusKey];
                  return (
                    <div
                      key={statusKey}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg ${meta.bgClass}`}
                    >
                      <div>
                        <p className={`font-semibold ${meta.colorClass}`}>{meta.label}</p>
                        <p className="text-[11px] text-[#475569]">{info.count} mitra</p>
                      </div>
                      <div className="text-right">
                        <p className="num font-semibold text-[#0F172A]">{formatRp(info.totalAmount, false)}</p>
                        {info.remaining > 0 && (
                          <p className="num text-[11px] font-medium text-[#B45309]">
                            kurang {formatRp(info.remaining, false)}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}

                <div className="pt-2 mt-2 border-t border-[#E2E8F0] grid grid-cols-2 gap-2">
                  <div className="px-2.5 py-2 rounded-lg bg-[#FFFBEB] border border-[#FCD34D]">
                    <p className="text-[10px] font-semibold text-[#B45309]">Kurang Bayar</p>
                    <p className="num text-xs font-bold text-[#92400E] mt-0.5">
                      {formatRp(payoutBreakdown.totalUnderpaid, false)}
                    </p>
                  </div>
                  <div className="px-2.5 py-2 rounded-lg bg-[#EFF6FF] border border-[#93C5FD]">
                    <p className="text-[10px] font-semibold text-[#1D4ED8]">Lebih Bayar</p>
                    <p className="num text-xs font-bold text-[#1E3A8A] mt-0.5">
                      {formatRp(payoutBreakdown.totalOverpaid, false)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Operasional dari Pendapatan Koperasi Table */}
      <div className="bg-white border border-[#DCE3EE] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE3EE] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">Operasional dari Pendapatan Koperasi</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Rincian pemasukan, pos biaya operasional (% maupun nominal tetap), dan sisa siap dibagi
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              onClick={onGoToIncome}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer whitespace-nowrap"
            >
              Ubah Pemasukan
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onGoToOps}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#E11D48] hover:underline cursor-pointer whitespace-nowrap"
            >
              Ubah Operasional
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[720px]">
            <thead>
              <tr className="border-b border-[#CBD5E1] text-xs font-semibold text-[#334155]">
                <th className="text-left px-5 py-3 bg-[#F1F5FA]">Pos Pemasukan / Operasional</th>
                <th className="text-center px-3 py-3 bg-[#F1F5FA] w-[110px]">Dasar Hitung</th>
                {kitchens.map((k, idx) => {
                  const t = kitchenThemeMap[k.id] ?? getKitchenTheme(k, idx);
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
                <th className="text-right px-5 py-3 bg-[#E0E7FF] text-[#3730A3] whitespace-nowrap">TOTAL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1F5]">
              {/* Pemasukan Koperasi Highlight Row */}
              <tr className="bg-[#EEF2FF]/60 font-semibold">
                <td className="px-5 py-3 text-[#3730A3]">PEMASUKAN KOPERASI</td>
                <td className="px-3 py-3 text-center text-[11px] text-[#4F46E5]">Pemasukan</td>
                {kitchens.map((k) => (
                  <td key={k.id} className="px-3 py-3 text-right num text-[#0F172A] whitespace-nowrap">
                    {formatRp(incomeByKitchen[k.id]?.amountTotal ?? 0, false)}
                  </td>
                ))}
                <td className="px-5 py-3 text-right num text-[#3730A3] whitespace-nowrap">
                  {formatRp(totalIncome, false)}
                </td>
              </tr>

              {opsRows.map((row) => (
                <tr key={row.itemKey} className="hover:bg-[#F8FAFC] transition-colors">
                  <td className="px-5 py-2.5 font-medium text-[#0F172A]">{row.name}</td>
                  <td className="px-3 py-2.5 text-center">
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded whitespace-nowrap ${
                        row.isMixed
                          ? 'bg-[#FEF3C7] text-[#B45309]'
                          : row.calcType === 'percent'
                            ? 'bg-[#E0F2FE] text-[#0369A1]'
                            : 'bg-[#F1F5F9] text-[#475569]'
                      }`}
                    >
                      {row.isMixed ? 'Rp / %' : row.calcType === 'percent' ? 'Persen' : 'Tetap'}
                    </span>
                  </td>
                  {kitchens.map((k, idx) => {
                    const t = kitchenThemeMap[k.id] ?? getKitchenTheme(k, idx);
                    const cell = row.byKitchen[k.id];
                    return (
                      <td
                        key={k.id}
                        className="px-3 py-2.5 text-right whitespace-nowrap"
                        style={{ backgroundColor: t.cellTint }}
                      >
                        {cell && cell.computedAmount > 0 ? (
                          <div>
                            <span className="num text-[#0F172A]">{formatRp(cell.computedAmount, false)}</span>
                            {cell.calcType === 'percent' && (
                              <p className="text-[11px] num font-medium" style={{ color: t.text }}>
                                {formatPercent(cell.value)}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-[#CBD5E1]">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-5 py-2.5 text-right num font-medium text-[#0F172A] whitespace-nowrap">
                    {row.totalAmount > 0 ? formatRp(row.totalAmount, false) : '—'}
                  </td>
                </tr>
              ))}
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
                <td className="px-5 py-3 text-right num whitespace-nowrap">{formatRp(totalOps, false)}</td>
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
                <td className="px-5 py-3.5 text-right num text-[#0F766E] whitespace-nowrap">
                  {formatRp(totalNetAvailable, false)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Sharing Pendapatan Koperasi ke Mitra Table */}
      <div className="bg-white border border-[#DCE3EE] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE3EE] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Detail Sharing Pendapatan Koperasi ke Mitra
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Dihitung berdasarkan besaran saham dari Sisa Pendapatan setiap dapur
            </p>
          </div>
          <button
            onClick={onGoToSettings}
            className="text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer whitespace-nowrap"
          >
            Atur mitra &amp; persentase saham
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[900px]">
            <thead>
              <tr className="border-b border-[#CBD5E1] text-xs font-semibold text-[#334155]">
                <th className="text-left px-5 py-3 bg-[#F1F5FA]">Mitra Sharing</th>
                {kitchens.map((k, idx) => {
                  const t = kitchenThemeMap[k.id] ?? getKitchenTheme(k, idx);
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
                <th className="text-right px-3 py-3 whitespace-nowrap bg-[#F1F5FA]">Tambahan / Kurang</th>
                <th className="text-right px-3 py-3 whitespace-nowrap bg-[#E0E7FF] text-[#3730A3]">Hak Bersih</th>
                <th className="text-right px-3 py-3 whitespace-nowrap bg-[#D1FAE5] text-[#065F46]">Sudah Transfer</th>
                <th className="text-right px-3 py-3 whitespace-nowrap bg-[#FEF3C7] text-[#92400E]">Sisa</th>
                <th className="text-left px-3 py-3 whitespace-nowrap bg-[#F1F5FA]">Status</th>
                <th className="text-right px-5 py-3 whitespace-nowrap bg-[#F1F5FA]">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1F5]">
              {recipientSummaries.map((row) => {
                const adjNet = row.adjustmentAdd - row.adjustmentSub;
                const st = STATUS_META[row.status];
                return (
                  <tr key={row.recipient.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-[#0F172A] whitespace-nowrap">{row.recipient.name}</p>
                      <p className="text-xs text-[#64748B] whitespace-nowrap">
                        {row.recipient.bankName && row.recipient.accountNumber
                          ? `${row.recipient.bankName} · ${row.recipient.accountNumber}`
                          : row.recipient.roleLabel || 'Rekening belum diisi'}
                      </p>
                    </td>
                    {kitchens.map((k, idx) => {
                      const t = kitchenThemeMap[k.id] ?? getKitchenTheme(k, idx);
                      const part = row.byKitchen[k.id];
                      return (
                        <td
                          key={k.id}
                          className="px-3 py-3 text-right whitespace-nowrap"
                          style={{ backgroundColor: t.cellTint }}
                        >
                          {part && part.percentage > 0 ? (
                            <div>
                              <span className="num text-[#0F172A]">{formatRp(part.share, false)}</span>
                              <p className="text-[11px] font-medium num" style={{ color: t.text }}>
                                {formatPercent(part.percentage)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-[#CBD5E1]">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      {adjNet !== 0 ? (
                        <div>
                          <span className={`num text-xs font-semibold ${adjNet > 0 ? 'text-[#059669]' : 'text-[#E11D48]'}`}>
                            {adjNet > 0 ? '+' : ''}
                            {formatRp(adjNet, false)}
                          </span>
                          {row.carryover !== undefined && row.carryover !== 0 && (
                            <p className="text-[10px] text-[#64748B]">
                              {row.carryover > 0 ? 'kurang' : 'lebih'}{' '}
                              {row.carryoverSourceMonth ? formatMonthLabel(row.carryoverSourceMonth) : 'bln lalu'}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-[#CBD5E1]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right num font-semibold text-[#3730A3] whitespace-nowrap bg-[#EEF2FF]/50">
                      {formatRp(row.netEntitlement, false)}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap bg-[#F0FDF4]/60">
                      <span className="num font-medium text-[#065F46]">{formatRp(row.transferred, false)}</span>
                      {row.transferCount > 0 && (
                        <p className="text-[11px] text-[#059669]">{row.transferCount}× transfer</p>
                      )}
                    </td>
                    <td
                      className={`px-3 py-3 text-right num font-semibold whitespace-nowrap bg-[#FFFBEB]/60 ${
                        row.remaining > 0 ? 'text-[#B45309]' : 'text-[#64748B]'
                      }`}
                    >
                      {formatRp(row.remaining, false)}
                    </td>
                    <td className="px-3 py-3 text-left whitespace-nowrap">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded ${st.bgClass} ${st.colorClass}`}>
                        {st.label}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => onQuickTransfer(row.recipient.id, 'transfer')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Catat TF
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[#E0E7FF] border-t-2 border-[#A5B4FC] text-sm font-semibold text-[#0F172A]">
                <td className="px-5 py-3.5 text-[#3730A3]">SUB TOTAL</td>
                {kitchens.map((k) => (
                  <td key={k.id} className="px-3 py-3.5 text-right num whitespace-nowrap">
                    {formatRp(netByKitchen[k.id] ?? 0, false)}
                  </td>
                ))}
                <td className="px-3 py-3.5 text-right num whitespace-nowrap">
                  {(() => {
                    const netAdj = recipientSummaries.reduce(
                      (acc, r) => acc + (r.adjustmentAdd - r.adjustmentSub),
                      0,
                    );
                    if (netAdj === 0) return '—';
                    return `${netAdj > 0 ? '+' : ''}${formatRp(netAdj, false)}`;
                  })()}
                </td>
                <td className="px-3 py-3.5 text-right num text-[#3730A3] whitespace-nowrap">
                  {formatRp(totalNetEntitlement, false)}
                </td>
                <td className="px-3 py-3.5 text-right num text-[#047857] whitespace-nowrap">
                  {formatRp(totalTransferred, false)}
                </td>
                <td className="px-3 py-3.5 text-right num text-[#B45309] whitespace-nowrap">
                  {formatRp(totalNetEntitlement - totalTransferred, false)}
                </td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Transfer Insentif & Tim Operasional Table */}
      <div className="bg-white border border-[#DCE3EE] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE3EE] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Detail Transfer Insentif &amp; Tim Operasional (KA SPPG, AG, AK, Aslap, Tim Ops)
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Dihitung dari persentase Pemasukan Koperasi dan dapat dicatat transfernya seperti Mitra Sharing
            </p>
          </div>
          <button
            onClick={onGoToOps}
            className="text-xs font-semibold text-[#E11D48] hover:underline cursor-pointer whitespace-nowrap"
          >
            Ubah persentase di Operasional
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[900px]">
            <thead>
              <tr className="border-b border-[#CBD5E1] text-xs font-semibold text-[#334155]">
                <th className="text-left px-5 py-3 bg-[#F1F5FA]">Penerima Insentif</th>
                {kitchens.map((k, idx) => {
                  const t = kitchenThemeMap[k.id] ?? getKitchenTheme(k, idx);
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
                <th className="text-right px-3 py-3 whitespace-nowrap bg-[#F1F5FA]">Tambahan / Kurang</th>
                <th className="text-right px-3 py-3 whitespace-nowrap bg-[#E0F2FE] text-[#0369A1]">Hak Bersih</th>
                <th className="text-right px-3 py-3 whitespace-nowrap bg-[#D1FAE5] text-[#065F46]">Sudah Transfer</th>
                <th className="text-right px-3 py-3 whitespace-nowrap bg-[#FEF3C7] text-[#92400E]">Sisa</th>
                <th className="text-left px-3 py-3 whitespace-nowrap bg-[#F1F5FA]">Status</th>
                <th className="text-right px-5 py-3 whitespace-nowrap bg-[#F1F5FA]">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1F5]">
              {opsIncentiveSummaries.map((row) => {
                const adjNet = row.adjustmentAdd - row.adjustmentSub;
                const st = STATUS_META[row.status];
                return (
                  <tr key={row.recipient.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-[#0F172A] whitespace-nowrap">{row.recipient.name}</p>
                      <p className="text-xs text-[#64748B] whitespace-nowrap">
                        {row.recipient.bankName && row.recipient.accountNumber
                          ? `${row.recipient.bankName} · ${row.recipient.accountNumber}`
                          : 'Insentif Operasional Koperasi'}
                      </p>
                    </td>
                    {kitchens.map((k, idx) => {
                      const t = kitchenThemeMap[k.id] ?? getKitchenTheme(k, idx);
                      const part = row.byKitchen[k.id];
                      return (
                        <td
                          key={k.id}
                          className="px-3 py-3 text-right whitespace-nowrap"
                          style={{ backgroundColor: t.cellTint }}
                        >
                          {part && part.share > 0 ? (
                            <div>
                              <span className="num text-[#0F172A]">{formatRp(part.share, false)}</span>
                              {part.percentage > 0 && (
                                <p className="text-[11px] font-medium num" style={{ color: t.text }}>
                                  {formatPercent(part.percentage)}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-[#CBD5E1]">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      {adjNet !== 0 ? (
                        <div>
                          <span className={`num text-xs font-semibold ${adjNet > 0 ? 'text-[#059669]' : 'text-[#E11D48]'}`}>
                            {adjNet > 0 ? '+' : ''}
                            {formatRp(adjNet, false)}
                          </span>
                          {row.carryover !== undefined && row.carryover !== 0 && (
                            <p className="text-[10px] text-[#64748B]">
                              {row.carryover > 0 ? 'kurang' : 'lebih'}{' '}
                              {row.carryoverSourceMonth ? formatMonthLabel(row.carryoverSourceMonth) : 'bln lalu'}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-[#CBD5E1]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right num font-semibold text-[#0369A1] whitespace-nowrap bg-[#F0F9FF]/60">
                      {formatRp(row.netEntitlement, false)}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap bg-[#F0FDF4]/60">
                      <span className="num font-medium text-[#065F46]">{formatRp(row.transferred, false)}</span>
                      {row.transferCount > 0 && (
                        <p className="text-[11px] text-[#059669]">{row.transferCount}× transfer</p>
                      )}
                    </td>
                    <td
                      className={`px-3 py-3 text-right num font-semibold whitespace-nowrap bg-[#FFFBEB]/60 ${
                        row.remaining > 0 ? 'text-[#B45309]' : 'text-[#64748B]'
                      }`}
                    >
                      {formatRp(row.remaining, false)}
                    </td>
                    <td className="px-3 py-3 text-left whitespace-nowrap">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded ${st.bgClass} ${st.colorClass}`}>
                        {st.label}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => onQuickTransfer(row.recipient.id, 'transfer')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Catat TF
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[#E0F2FE] border-t-2 border-[#7DD3FC] text-sm font-semibold text-[#0F172A]">
                <td className="px-5 py-3.5 text-[#0369A1]">SUB TOTAL</td>
                {kitchens.map((k) => (
                  <td key={k.id} className="px-3 py-3.5 text-right num whitespace-nowrap">
                    {formatRp(
                      opsIncentiveSummaries.reduce((acc, r) => acc + (r.byKitchen[k.id]?.share ?? 0), 0),
                      false,
                    )}
                  </td>
                ))}
                <td className="px-3 py-3.5 text-right num whitespace-nowrap">
                  {(() => {
                    const netAdj = opsIncentiveSummaries.reduce(
                      (acc, r) => acc + (r.adjustmentAdd - r.adjustmentSub),
                      0,
                    );
                    if (netAdj === 0) return '—';
                    return `${netAdj > 0 ? '+' : ''}${formatRp(netAdj, false)}`;
                  })()}
                </td>
                <td className="px-3 py-3.5 text-right num text-[#0369A1] whitespace-nowrap">
                  {formatRp(opsIncentiveTotals.totalNetEntitlement, false)}
                </td>
                <td className="px-3 py-3.5 text-right num text-[#047857] whitespace-nowrap">
                  {formatRp(opsIncentiveTotals.totalTransferred, false)}
                </td>
                <td className="px-3 py-3.5 text-right num text-[#B45309] whitespace-nowrap">
                  {formatRp(opsIncentiveTotals.totalRemaining, false)}
                </td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
