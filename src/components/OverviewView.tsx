import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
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
  Plus,
  Scale,
  TrendingUp,
} from 'lucide-react';
import type { BgnFund, DailyEntry, Kitchen, RecipientSummary, TransferEntryType } from '../types/sppg';
import { formatDateShort, formatMonthLabel, formatNumber, formatPercent, formatRp, getDayName } from '../lib/format';
import { CHART_STATUS_COLORS, getKitchenTheme } from '../lib/theme';

interface OverviewViewProps {
  monthKey: string;
  kitchens: Kitchen[];
  dailyEntries: DailyEntry[];
  revenueByKitchen: Record<string, { pmTotal: number; amountTotal: number; activeDays: number }>;
  percentageTotalByKitchen: Record<string, number>;
  totalPm: number;
  totalRevenue: number;
  totalNetEntitlement: number;
  totalTransferred: number;
  totalRemaining: number;
  recipientSummaries: RecipientSummary[];
  bgnFunds: BgnFund[];
  priorBgnDiff?: number;
  onQuickTransfer: (recipientId: string, entryType?: TransferEntryType) => void;
  onGoToDaily: () => void;
  onGoToSettings: () => void;
  onGoToBgnFunds: () => void;
}

type ChartMode = 'stacked' | 'grouped' | 'line';
type MetricMode = 'amount' | 'pm';

const STATUS_META: Record<RecipientSummary['status'], { label: string; colorClass: string; bgClass: string }> = {
  lunas: { label: 'Lunas', colorClass: 'text-[#047857]', bgClass: 'bg-[#ECFDF5]' },
  sebagian: { label: 'Sebagian', colorClass: 'text-[#B45309]', bgClass: 'bg-[#FFFBEB]' },
  belum: { label: 'Belum transfer', colorClass: 'text-[#BE123C]', bgClass: 'bg-[#FFF1F2]' },
  lebih: { label: 'Lebih bayar', colorClass: 'text-[#1D4ED8]', bgClass: 'bg-[#EFF6FF]' },
  kosong: { label: '—', colorClass: 'text-[#94A3B8]', bgClass: 'bg-transparent' },
};

export function OverviewView({
  kitchens,
  dailyEntries,
  revenueByKitchen,
  percentageTotalByKitchen,
  totalPm,
  totalRevenue,
  totalNetEntitlement,
  totalTransferred,
  totalRemaining,
  recipientSummaries,
  bgnFunds,
  priorBgnDiff = 0,
  onQuickTransfer,
  onGoToDaily,
  onGoToSettings,
  onGoToBgnFunds,
}: OverviewViewProps) {
  const [chartMode, setChartMode] = useState<ChartMode>('stacked');
  const [metricMode, setMetricMode] = useState<MetricMode>('amount');

  const kitchenThemeMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof getKitchenTheme>> = {};
    kitchens.forEach((k, idx) => {
      map[k.id] = getKitchenTheme(k, idx);
    });
    return map;
  }, [kitchens]);

  const chartData = useMemo(() => {
    const byDate = new Map<string, Record<string, number | string>>();
    for (const entry of dailyEntries) {
      if (entry.pmCount <= 0) continue;
      if (!byDate.has(entry.date)) {
        const row: Record<string, number | string> = {
          date: entry.date,
          label: entry.date.slice(8, 10),
          totalAmount: 0,
          totalPm: 0,
        };
        for (const k of kitchens) {
          row[k.id] = 0;
          row[`${k.id}_pm`] = 0;
        }
        byDate.set(entry.date, row);
      }
      const row = byDate.get(entry.date)!;
      row[entry.kitchenId] = (Number(row[entry.kitchenId]) || 0) + entry.totalAmount;
      row[`${entry.kitchenId}_pm`] = (Number(row[`${entry.kitchenId}_pm`]) || 0) + entry.pmCount;
      row.totalAmount = (Number(row.totalAmount) || 0) + entry.totalAmount;
      row.totalPm = (Number(row.totalPm) || 0) + entry.pmCount;
    }
    return Array.from(byDate.values()).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }, [dailyEntries, kitchens]);

  const dailyHighlights = useMemo(() => {
    if (chartData.length === 0) return null;
    const key = metricMode === 'amount' ? 'totalAmount' : 'totalPm';
    let sum = 0;
    let maxRow = chartData[0];
    let minRow = chartData[0];
    for (const row of chartData) {
      const val = Number(row[key]) || 0;
      sum += val;
      if (val > (Number(maxRow[key]) || 0)) maxRow = row;
      if (val < (Number(minRow[key]) || 0)) minRow = row;
    }
    return {
      activeDays: chartData.length,
      average: Math.round(sum / chartData.length),
      maxDate: String(maxRow.date),
      maxValue: Number(maxRow[key]) || 0,
      minDate: String(minRow.date),
      minValue: Number(minRow[key]) || 0,
    };
  }, [chartData, metricMode]);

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

    return {
      fulfilled,
      totalUnderpaid,
      totalOverpaid,
      groups,
      donutData,
    };
  }, [recipientSummaries]);

  const transferDonutData = payoutBreakdown.donutData;
  const statusBreakdown = payoutBreakdown.groups;

  const recipientBarData = useMemo(() => {
    return recipientSummaries
      .filter((r) => r.netEntitlement > 0 || r.transferred > 0)
      .sort((a, b) => b.netEntitlement - a.netEntitlement)
      .map((r) => ({
        id: r.recipient.id,
        name: r.recipient.name,
        paid: Math.max(0, r.transferred),
        remaining: Math.max(0, r.remaining),
        net: r.netEntitlement,
        pct: r.netEntitlement > 0 ? Math.min(100, Math.round((r.transferred / r.netEntitlement) * 100)) : 0,
      }));
  }, [recipientSummaries]);

  const pctWarnings = kitchens.filter((k) => {
    const sum = percentageTotalByKitchen[k.id] ?? 0;
    return sum > 0 && Math.abs(sum - 100) > 0.01;
  });

  const activeRecipientsCount = recipientSummaries.filter((r) => r.status !== 'kosong').length;
  const totalBgnFunds = bgnFunds.reduce((acc, item) => acc + item.amount, 0);
  const bgnKitchenCount = new Set(bgnFunds.map((item) => item.kitchenId)).size;
  const currentBgnDiff = totalBgnFunds - totalRevenue;
  const bgnDiff = currentBgnDiff + priorBgnDiff;
  const paidPct = totalNetEntitlement > 0 ? Math.min(100, Math.round((totalTransferred / totalNetEntitlement) * 100)) : 0;
  const fulfilledPct =
    totalNetEntitlement > 0
      ? Math.min(100, Math.round((payoutBreakdown.fulfilled / totalNetEntitlement) * 100))
      : 0;

  const formatYAxis = (v: number) => {
    if (metricMode === 'pm') return v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}rb` : String(v);
    return `${Math.round(v / 1_000_000)}jt`;
  };

  const formatMetric = (v: number) => {
    return metricMode === 'pm' ? `${formatNumber(v)} PM` : formatRp(v);
  };

  return (
    <div className="space-y-6">
      {pctWarnings.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#FFFBEB] border border-[#FCD34D] rounded-xl text-sm text-[#92400E]">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#D97706]" />
            <span>
              Total persentase bulan ini belum 100% pada dapur:{' '}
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

      {/* 4 Vibrant Tinted KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-[#EFF6FF] to-white border border-[#BFDBFE] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#1D4ED8]">Total Pendapatan</p>
            <div className="w-8 h-8 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2.5 num text-2xl font-semibold text-[#0F172A] tracking-tight">
            {formatRp(totalRevenue)}
          </p>
          <p className="mt-1.5 text-xs text-[#475569]">
            <span className="num font-medium">{formatNumber(totalPm)}</span> PM · {chartData.length} hari aktif
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToBgnFunds}
          className="text-left bg-gradient-to-br from-[#F0FDFA] to-white border border-[#99F6E4] hover:border-[#0D9488] rounded-xl p-5 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#0F766E]">Dana dari BGN</p>
            <div className="w-8 h-8 rounded-lg bg-[#0D9488] text-white flex items-center justify-center shrink-0">
              <Landmark className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-2.5 num text-2xl font-semibold text-[#0F172A] tracking-tight">
            {formatRp(totalBgnFunds)}
          </p>
          <p className="mt-1.5 text-xs text-[#475569]">
            {bgnFunds.length > 0 ? (
              <>
                <span className="num font-medium">{bgnFunds.length}</span> transaksi · {bgnKitchenCount} dapur
              </>
            ) : (
              'Belum ada transaksi masuk'
            )}
          </p>
        </button>

        <div className="bg-gradient-to-br from-[#ECFDF5] to-white border border-[#A7F3D0] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#047857]">Sudah Ditransfer</p>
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

        <div className="bg-gradient-to-br from-[#FFF7ED] to-white border border-[#FED7AA] rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#C2410C]">Selisih Dana BGN-Dapur</p>
            <div className="w-8 h-8 rounded-lg bg-[#F97316] text-white flex items-center justify-center shrink-0">
              <Scale className="w-4 h-4" />
            </div>
          </div>
          <p
            className={`mt-2.5 num text-2xl font-semibold tracking-tight ${
              bgnDiff < 0 ? 'text-[#BE123C]' : bgnDiff > 0 ? 'text-[#047857]' : 'text-[#0F172A]'
            }`}
          >
            {formatRp(bgnDiff)}
          </p>
          <p className="mt-1.5 text-[11px] text-[#475569] leading-snug">
            {priorBgnDiff !== 0 ? (
              <>
                Bulan ini{' '}
                <span className="num font-medium">
                  {currentBgnDiff > 0 ? '+' : ''}
                  {formatRp(currentBgnDiff)}
                </span>{' '}
                · Sisa lalu{' '}
                <span className="num font-medium">
                  {priorBgnDiff > 0 ? '+' : ''}
                  {formatRp(priorBgnDiff)}
                </span>
              </>
            ) : bgnDiff === 0 ? (
              'Dana BGN sesuai total pendapatan'
            ) : bgnDiff > 0 ? (
              'Dana BGN lebih besar dari pendapatan'
            ) : (
              'Dana BGN kurang dari pendapatan'
            )}
          </p>
        </div>
      </div>

      {/* Daily Revenue Chart & Kitchen Share Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8 bg-white border border-[#DCE3EE] rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Grafik Pendapatan Harian 3 Dapur</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {metricMode === 'amount'
                  ? 'Perbandingan nilai insentif kotor harian per dapur (Rupiah)'
                  : 'Perbandingan jumlah penerima manfaat (PM) harian per dapur'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-0.5 bg-[#EFF3F9] rounded-lg">
                <button
                  onClick={() => setMetricMode('amount')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    metricMode === 'amount' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  Rupiah
                </button>
                <button
                  onClick={() => setMetricMode('pm')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    metricMode === 'pm' ? 'bg-[#2563EB] text-white shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  PM
                </button>
              </div>

              <div className="inline-flex items-center p-0.5 bg-[#EFF3F9] rounded-lg">
                {(
                  [
                    { id: 'stacked', label: 'Tumpuk' },
                    { id: 'grouped', label: 'Berdampingan' },
                    { id: 'line', label: 'Tren' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    onClick={() => setChartMode(mode.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      chartMode === mode.id ? 'bg-[#0D9488] text-white shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs mb-3">
            {kitchens.map((k, idx) => {
              const t = kitchenThemeMap[k.id] ?? getKitchenTheme(k, idx);
              return (
                <span
                  key={k.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium whitespace-nowrap"
                  style={{ backgroundColor: t.softBg, color: t.text, border: `1px solid ${t.border}` }}
                >
                  <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: t.chart }} />
                  {k.name}
                </span>
              );
            })}
          </div>

          {chartData.length === 0 ? (
            <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center text-center border border-dashed border-[#CBD5E1] rounded-lg p-6 bg-[#F8FAFC]">
              <p className="text-sm font-medium text-[#334155]">Belum ada input PM harian di bulan ini</p>
              <p className="text-xs text-[#64748B] mt-1">Masukkan jumlah PM per hari agar grafik dan bagi hasil terhitung otomatis.</p>
              <button
                onClick={onGoToDaily}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Input PM Harian
              </button>
            </div>
          ) : (
            <>
              <div className="flex-1 min-h-[260px] w-full">
                <ResponsiveContainer width="100%" height={260}>
                  {chartMode === 'line' ? (
                    <LineChart data={chartData} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#475569' }}
                        axisLine={{ stroke: '#CBD5E1' }}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={formatYAxis}
                        tick={{ fontSize: 11, fill: '#475569' }}
                        axisLine={false}
                        tickLine={false}
                        width={46}
                      />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload || !payload.length) return null;
                          const dateStr = String(payload[0]?.payload?.date ?? '');
                          const total = payload.reduce((acc, p) => acc + (Number(p.value) || 0), 0);
                          return (
                            <div className="bg-white border border-[#CBD5E1] rounded-lg p-3 shadow-md text-xs">
                              <p className="font-semibold text-[#0F172A] mb-1.5">
                                {getDayName(dateStr)}, {formatDateShort(dateStr)}
                              </p>
                              <div className="space-y-1">
                                {payload.map((entry) => (
                                  <div key={String(entry.dataKey)} className="flex items-center justify-between gap-5">
                                    <span className="flex items-center gap-1.5 text-[#334155]">
                                      <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: String(entry.color) }} />
                                      {String(entry.name)}
                                    </span>
                                    <span className="num font-medium text-[#0F172A]">
                                      {formatMetric(Number(entry.value) || 0)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                              <div className="mt-2 pt-1.5 border-t border-[#E2E8F0] flex items-center justify-between gap-5">
                                <span className="font-medium text-[#0F172A]">Total</span>
                                <span className="num font-semibold text-[#0D9488]">{formatMetric(total)}</span>
                              </div>
                            </div>
                          );
                        }}
                      />
                      {kitchens.map((k, idx) => {
                        const t = kitchenThemeMap[k.id] ?? getKitchenTheme(k, idx);
                        return (
                          <Line
                            key={k.id}
                            type="monotone"
                            dataKey={metricMode === 'amount' ? k.id : `${k.id}_pm`}
                            name={k.name}
                            stroke={t.chart}
                            strokeWidth={2.5}
                            dot={{ r: 3.5, fill: t.chart, stroke: '#fff', strokeWidth: 1.5 }}
                            activeDot={{ r: 5.5 }}
                          />
                        );
                      })}
                    </LineChart>
                  ) : (
                    <BarChart data={chartData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#475569' }}
                        axisLine={{ stroke: '#CBD5E1' }}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={formatYAxis}
                        tick={{ fontSize: 11, fill: '#475569' }}
                        axisLine={false}
                        tickLine={false}
                        width={46}
                      />
                      <Tooltip
                        cursor={{ fill: '#EFF6FF' }}
                        content={({ active, payload }) => {
                          if (!active || !payload || !payload.length) return null;
                          const dateStr = String(payload[0]?.payload?.date ?? '');
                          const total = payload.reduce((acc, p) => acc + (Number(p.value) || 0), 0);
                          return (
                            <div className="bg-white border border-[#CBD5E1] rounded-lg p-3 shadow-md text-xs">
                              <p className="font-semibold text-[#0F172A] mb-1.5">
                                {getDayName(dateStr)}, {formatDateShort(dateStr)}
                              </p>
                              <div className="space-y-1">
                                {payload.map((entry) => (
                                  <div key={String(entry.dataKey)} className="flex items-center justify-between gap-5">
                                    <span className="flex items-center gap-1.5 text-[#334155]">
                                      <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: String(entry.color) }} />
                                      {String(entry.name)}
                                    </span>
                                    <span className="num font-medium text-[#0F172A]">
                                      {formatMetric(Number(entry.value) || 0)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                              <div className="mt-2 pt-1.5 border-t border-[#E2E8F0] flex items-center justify-between gap-5">
                                <span className="font-medium text-[#0F172A]">Total</span>
                                <span className="num font-semibold text-[#0D9488]">{formatMetric(total)}</span>
                              </div>
                            </div>
                          );
                        }}
                      />
                      {kitchens.map((k, idx) => {
                        const t = kitchenThemeMap[k.id] ?? getKitchenTheme(k, idx);
                        return (
                          <Bar
                            key={k.id}
                            dataKey={metricMode === 'amount' ? k.id : `${k.id}_pm`}
                            name={k.name}
                            stackId={chartMode === 'stacked' ? 'rev' : undefined}
                            fill={t.chart}
                            radius={
                              chartMode === 'grouped'
                                ? [4, 4, 0, 0]
                                : idx === kitchens.length - 1
                                  ? [4, 4, 0, 0]
                                  : [0, 0, 0, 0]
                            }
                          />
                        );
                      })}
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>

              {dailyHighlights && (
                <div className="mt-4 pt-3 border-t border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="px-3 py-2 rounded-lg bg-[#EFF6FF] border border-[#DBEAFE]">
                    <span className="text-[#1D4ED8] font-medium">Rata-rata/hari</span>
                    <p className="num font-semibold text-[#0F172A] mt-0.5">{formatMetric(dailyHighlights.average)}</p>
                  </div>
                  <div className="px-3 py-2 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0]">
                    <span className="text-[#047857] font-medium">Tertinggi · {formatDateShort(dailyHighlights.maxDate)}</span>
                    <p className="num font-semibold text-[#065F46] mt-0.5">{formatMetric(dailyHighlights.maxValue)}</p>
                  </div>
                  <div className="px-3 py-2 rounded-lg bg-[#FFF7ED] border border-[#FED7AA]">
                    <span className="text-[#C2410C] font-medium">Terendah · {formatDateShort(dailyHighlights.minDate)}</span>
                    <p className="num font-semibold text-[#9A3412] mt-0.5">{formatMetric(dailyHighlights.minValue)}</p>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="xl:col-span-4 bg-white border border-[#DCE3EE] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-sm font-semibold text-[#0F172A]">Kontribusi per Dapur</h2>
              <button
                onClick={onGoToDaily}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0D9488] hover:underline cursor-pointer whitespace-nowrap"
              >
                Rincian
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-3">
              {kitchens.map((k, idx) => {
                const t = kitchenThemeMap[k.id] ?? getKitchenTheme(k, idx);
                const stats = revenueByKitchen[k.id] ?? { pmTotal: 0, amountTotal: 0, activeDays: 0 };
                const shareOfTotal = totalRevenue > 0 ? Math.round((stats.amountTotal / totalRevenue) * 100) : 0;
                const avgDaily = stats.activeDays > 0 ? Math.round(stats.amountTotal / stats.activeDays) : 0;
                const pctSum = percentageTotalByKitchen[k.id] ?? 0;
                return (
                  <div
                    key={k.id}
                    className="rounded-xl p-3.5"
                    style={{ backgroundColor: t.softBg, border: `1px solid ${t.border}` }}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-bold" style={{ color: t.text }}>
                        {k.name}
                      </span>
                      <span className="num text-sm font-semibold text-[#0F172A]">
                        {formatRp(stats.amountTotal)}
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 w-full bg-white/80 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${shareOfTotal}%`, backgroundColor: t.chart }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[#334155]">
                      <span>
                        <span className="num font-medium">{formatNumber(stats.pmTotal)}</span> PM · {stats.activeDays} hari
                      </span>
                      <span className="num font-semibold" style={{ color: t.text }}>{shareOfTotal}%</span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-[#475569]">
                      <span>Rata-rata <span className="num">{formatRp(avgDaily)}</span>/hari</span>
                      <span className={Math.abs(pctSum - 100) > 0.01 && pctSum > 0 ? 'text-[#B45309] font-semibold' : ''}>
                        Skema {formatPercent(pctSum)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 px-3.5 py-3 rounded-lg bg-gradient-to-r from-[#CCFBF1] to-[#DBEAFE] border border-[#99F6E4] flex items-center justify-between text-xs">
            <span className="font-semibold text-[#0F172A]">Total Gabungan</span>
            <span className="num text-sm font-bold text-[#0F766E]">{formatRp(totalRevenue)}</span>
          </div>
        </div>
      </div>

      {/* Transfer Status Visual Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-5 bg-white border border-[#DCE3EE] rounded-xl p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">Status Pencairan Bulan Ini</h2>
            <p className="text-xs text-[#64748B] mt-0.5">Proporsi dana yang sudah ditransfer dibanding total hak bersih</p>
          </div>

          {transferDonutData.length === 0 ? (
            <div className="flex-1 min-h-[210px] flex items-center justify-center text-xs text-[#64748B] border border-dashed border-[#CBD5E1] rounded-lg bg-[#F8FAFC]">
              Belum ada hak bagi hasil yang dihitung bulan ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center flex-1">
              <div className="relative h-[200px] w-full">
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie
                      data={transferDonutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={82}
                      startAngle={90}
                      endAngle={-270}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                    >
                      {transferDonutData.map((entry) => (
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
                            <p className="num font-semibold text-[#0D9488] mt-0.5">{formatRp(Number(item.value) || 0)}</p>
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
                {(['lunas', 'sebagian', 'belum', 'lebih'] as const).map((statusKey) => {
                  const info = statusBreakdown[statusKey];
                  if (statusKey === 'lebih' && info.count === 0) return null;
                  const meta = STATUS_META[statusKey];
                  return (
                    <div
                      key={statusKey}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg ${meta.bgClass}`}
                    >
                      <div>
                        <p className={`font-semibold ${meta.colorClass}`}>{meta.label}</p>
                        <p className="text-[11px] text-[#475569]">{info.count} penerima</p>
                      </div>
                      <div className="text-right">
                        <p className="num font-semibold text-[#0F172A]">{formatRp(info.totalAmount, false)}</p>
                        {info.remaining > 0 && (
                          <p className="num text-[11px] font-medium text-[#B45309]">kurang {formatRp(info.remaining, false)}</p>
                        )}
                        {info.overpaid > 0 && (
                          <p className="num text-[11px] font-medium text-[#1D4ED8]">lebih {formatRp(info.overpaid, false)}</p>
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

        <div className="xl:col-span-7 bg-white border border-[#DCE3EE] rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Progres Transfer per Penerima</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Perbandingan dana sudah ditransfer terhadap sisa yang masih harus dibayar
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#ECFDF5] text-[#047857] font-medium whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981] inline-block" />
                Sudah Transfer
              </span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#FFFBEB] text-[#B45309] font-medium whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#FCD34D] inline-block" />
                Sisa Hak
              </span>
            </div>
          </div>

          {recipientBarData.length === 0 ? (
            <div className="flex-1 min-h-[210px] flex items-center justify-center text-xs text-[#64748B] border border-dashed border-[#CBD5E1] rounded-lg bg-[#F8FAFC]">
              Tambahkan pendapatan harian dan skema persentase untuk melihat progres per penerima.
            </div>
          ) : (
            <div className="flex-1 w-full" style={{ minHeight: Math.max(210, recipientBarData.length * 36) }}>
              <ResponsiveContainer width="100%" height={Math.max(210, recipientBarData.length * 36)}>
                <BarChart
                  data={recipientBarData}
                  layout="vertical"
                  margin={{ top: 2, right: 20, left: 6, bottom: 2 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={(v: number) => `${Math.round(v / 1_000_000)}jt`}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={108}
                    tick={{ fontSize: 11, fill: '#1E293B', fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#F1F5FA' }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const d = payload[0]?.payload as {
                        name: string;
                        paid: number;
                        remaining: number;
                        net: number;
                        pct: number;
                      };
                      return (
                        <div className="bg-white border border-[#CBD5E1] rounded-lg p-3 shadow-md text-xs">
                          <p className="font-semibold text-[#0F172A] mb-1.5">
                            {d.name} · {d.pct}%
                          </p>
                          <div className="space-y-1">
                            <div className="flex justify-between gap-5">
                              <span className="text-[#475569]">Hak Bersih</span>
                              <span className="num font-medium text-[#0F172A]">{formatRp(d.net)}</span>
                            </div>
                            <div className="flex justify-between gap-5">
                              <span className="text-[#059669]">Sudah Transfer</span>
                              <span className="num font-medium text-[#047857]">{formatRp(d.paid)}</span>
                            </div>
                            <div className="flex justify-between gap-5 pt-1 border-t border-[#E2E8F0]">
                              <span className="text-[#B45309]">Sisa</span>
                              <span className="num font-semibold text-[#B45309]">{formatRp(d.remaining)}</span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="paid" name="Sudah Transfer" stackId="tf" fill={CHART_STATUS_COLORS.paid} barSize={18} />
                  <Bar dataKey="remaining" name="Sisa Hak" stackId="tf" fill={CHART_STATUS_COLORS.remainingSoft} radius={[0, 4, 4, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Recipient Payout Tracker Table */}
      <div className="bg-white border border-[#DCE3EE] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#DCE3EE] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">Rincian Hak &amp; Status Transfer Penerima</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Akumulasi hak dari seluruh dapur, ditambah atau dikurangi penyesuaian otomatis bulan sebelumnya &amp; manual, dibandingkan total transfer masuk.
            </p>
          </div>
          <button
            onClick={onGoToSettings}
            className="text-xs font-semibold text-[#0D9488] hover:underline cursor-pointer whitespace-nowrap"
          >
            Atur persentase &amp; rekening
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[920px]">
            <thead>
              <tr className="border-b border-[#CBD5E1] text-xs font-semibold text-[#334155]">
                <th className="text-left px-5 py-3 bg-[#F1F5FA]">Penerima</th>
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
                <th className="text-right px-3 py-3 whitespace-nowrap bg-[#E2E8F0] text-[#0F172A]">Hak Bersih</th>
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
                    <td className="px-3 py-3 text-right num font-semibold text-[#0F172A] whitespace-nowrap bg-[#F8FAFC]">
                      {formatRp(row.netEntitlement, false)}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap bg-[#F0FDF4]/60">
                      <span className="num font-medium text-[#065F46]">{formatRp(row.transferred, false)}</span>
                      {row.transferCount > 0 && (
                        <p className="text-[11px] text-[#059669]">{row.transferCount}× transfer</p>
                      )}
                    </td>
                    <td className={`px-3 py-3 text-right num font-semibold whitespace-nowrap bg-[#FFFBEB]/60 ${row.remaining > 0 ? 'text-[#B45309]' : 'text-[#64748B]'}`}>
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
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-md transition-colors cursor-pointer whitespace-nowrap"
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
                <td className="px-5 py-3.5 text-[#0C4A6E]">SUB TOTAL</td>
                {kitchens.map((k) => (
                  <td key={k.id} className="px-3 py-3.5 text-right num whitespace-nowrap">
                    {formatRp(revenueByKitchen[k.id]?.amountTotal ?? 0, false)}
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
                <td className="px-3 py-3.5 text-right num whitespace-nowrap text-[#0369A1]">{formatRp(totalNetEntitlement, false)}</td>
                <td className="px-3 py-3.5 text-right num text-[#047857] whitespace-nowrap">{formatRp(totalTransferred, false)}</td>
                <td className="px-3 py-3.5 text-right num text-[#B45309] whitespace-nowrap">{formatRp(totalRemaining, false)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
