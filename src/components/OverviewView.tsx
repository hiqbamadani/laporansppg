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
import { AlertTriangle, ArrowUpRight, Plus } from 'lucide-react';
import type { DailyEntry, Kitchen, RecipientSummary, TransferEntryType } from '../types/sppg';
import { formatDateShort, formatNumber, formatPercent, formatRp, getDayName } from '../lib/format';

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
  onQuickTransfer: (recipientId: string, entryType?: TransferEntryType) => void;
  onGoToDaily: () => void;
  onGoToSettings: () => void;
}

type ChartMode = 'stacked' | 'grouped' | 'line';
type MetricMode = 'amount' | 'pm';

const STATUS_META: Record<RecipientSummary['status'], { label: string; colorClass: string; dotColor: string }> = {
  lunas: { label: 'Lunas', colorClass: 'text-[#15803D]', dotColor: '#15803D' },
  sebagian: { label: 'Sebagian', colorClass: 'text-[#B45309]', dotColor: '#D97706' },
  belum: { label: 'Belum transfer', colorClass: 'text-[#B91C1C]', dotColor: '#DC2626' },
  lebih: { label: 'Lebih bayar', colorClass: 'text-[#1D4E89]', dotColor: '#1D4E89' },
  kosong: { label: '—', colorClass: 'text-[#94A3B8]', dotColor: '#CBD5E1' },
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
  onQuickTransfer,
  onGoToDaily,
  onGoToSettings,
}: OverviewViewProps) {
  const [chartMode, setChartMode] = useState<ChartMode>('stacked');
  const [metricMode, setMetricMode] = useState<MetricMode>('amount');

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

  const transferDonutData = useMemo(() => {
    const paid = Math.max(0, totalTransferred);
    const unpaid = Math.max(0, totalRemaining);
    if (paid === 0 && unpaid === 0) return [];
    return [
      { name: 'Sudah Ditransfer', value: paid, color: '#0F5C46' },
      { name: 'Sisa Belum Transfer', value: unpaid, color: '#E2E6EC' },
    ];
  }, [totalTransferred, totalRemaining]);

  const statusBreakdown = useMemo(() => {
    const groups: Record<Exclude<RecipientSummary['status'], 'kosong'>, { count: number; totalAmount: number; remaining: number }> = {
      lunas: { count: 0, totalAmount: 0, remaining: 0 },
      sebagian: { count: 0, totalAmount: 0, remaining: 0 },
      belum: { count: 0, totalAmount: 0, remaining: 0 },
      lebih: { count: 0, totalAmount: 0, remaining: 0 },
    };
    for (const r of recipientSummaries) {
      if (r.status === 'kosong') continue;
      groups[r.status].count += 1;
      groups[r.status].totalAmount += r.netEntitlement;
      groups[r.status].remaining += Math.max(0, r.remaining);
    }
    return groups;
  }, [recipientSummaries]);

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
  const settledRecipientsCount = statusBreakdown.lunas.count + statusBreakdown.lebih.count;
  const paidPct = totalNetEntitlement > 0 ? Math.min(100, Math.round((totalTransferred / totalNetEntitlement) * 100)) : 0;

  const formatYAxis = (v: number) => {
    if (metricMode === 'pm') return v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}rb` : String(v);
    return `${Math.round(v / 1_000_000)}jt`;
  };

  const formatMetric = (v: number) => {
    return metricMode === 'pm' ? `${formatNumber(v)} PM` : formatRp(v);
  };

  return (
    <div className="space-y-6">
      {/* Warning banner only when kitchen percentages don't total 100% */}
      {pctWarnings.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl text-sm text-[#92400E]">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Total persentase bulan ini belum 100% pada dapur:{' '}
              <strong>
                {pctWarnings.map((k) => `${k.name} (${formatPercent(percentageTotalByKitchen[k.id] ?? 0)})`).join(', ')}
              </strong>
            </span>
          </div>
          <button
            onClick={onGoToSettings}
            className="text-xs font-semibold text-[#92400E] hover:underline cursor-pointer whitespace-nowrap"
          >
            Sesuaikan persentase
          </button>
        </div>
      )}

      {/* 4 Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E6EC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#64748B]">Total Pendapatan</p>
          <p className="mt-2 num text-2xl font-semibold text-[#0F172A] tracking-tight">
            {formatRp(totalRevenue)}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B]">
            <span className="num">{formatNumber(totalPm)}</span> PM · {chartData.length} hari operasional
          </p>
        </div>

        <div className="bg-white border border-[#E2E6EC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#64748B]">Total Hak Bersih</p>
          <p className="mt-2 num text-2xl font-semibold text-[#0F172A] tracking-tight">
            {formatRp(totalNetEntitlement)}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B]">
            Dibagi ke {activeRecipientsCount} penerima aktif
          </p>
        </div>

        <div className="bg-white border border-[#E2E6EC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#64748B]">Sudah Ditransfer</p>
          <p className="mt-2 num text-2xl font-semibold text-[#15803D] tracking-tight">
            {formatRp(totalTransferred)}
          </p>
          <div className="mt-2.5 flex items-center gap-2.5">
            <div className="flex-1 h-1.5 bg-[#E2E6EC] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0F5C46] rounded-full transition-all"
                style={{ width: `${paidPct}%` }}
              />
            </div>
            <span className="num text-xs font-medium text-[#475569]">{paidPct}%</span>
          </div>
        </div>

        <div className="bg-white border border-[#E2E6EC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#64748B]">Sisa Belum Transfer</p>
          <p className={`mt-2 num text-2xl font-semibold tracking-tight ${totalRemaining > 0 ? 'text-[#B45309]' : 'text-[#0F172A]'}`}>
            {formatRp(totalRemaining)}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B]">
            {settledRecipientsCount} dari {activeRecipientsCount} penerima lunas
          </p>
        </div>
      </div>

      {/* Daily Revenue Chart & Kitchen Share Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8 bg-white border border-[#E2E6EC] rounded-xl p-5 flex flex-col">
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
              {/* Metric Switch */}
              <div className="inline-flex items-center p-0.5 bg-[#F1F5F9] rounded-lg">
                <button
                  onClick={() => setMetricMode('amount')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    metricMode === 'amount' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  Rupiah
                </button>
                <button
                  onClick={() => setMetricMode('pm')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    metricMode === 'pm' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  PM
                </button>
              </div>

              {/* Chart Type Switch */}
              <div className="inline-flex items-center p-0.5 bg-[#F1F5F9] rounded-lg">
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
                      chartMode === mode.id ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#475569] mb-3">
            {kitchens.map((k) => (
              <span key={k.id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: k.colorHex }} />
                {k.name}
              </span>
            ))}
          </div>

          {chartData.length === 0 ? (
            <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center text-center border border-dashed border-[#E2E6EC] rounded-lg p-6">
              <p className="text-sm font-medium text-[#334155]">Belum ada input PM harian di bulan ini</p>
              <p className="text-xs text-[#64748B] mt-1">Masukkan jumlah PM per hari agar grafik dan bagi hasil terhitung otomatis.</p>
              <button
                onClick={onGoToDaily}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F5C46] hover:bg-[#0B4736] rounded-lg transition-colors cursor-pointer"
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
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EC" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={{ stroke: '#E2E6EC' }}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={formatYAxis}
                        tick={{ fontSize: 11, fill: '#64748B' }}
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
                            <div className="bg-white border border-[#CBD5E1] rounded-lg p-3 shadow-sm text-xs">
                              <p className="font-semibold text-[#0F172A] mb-1.5">
                                {getDayName(dateStr)}, {formatDateShort(dateStr)}
                              </p>
                              <div className="space-y-1">
                                {payload.map((entry) => (
                                  <div key={String(entry.dataKey)} className="flex items-center justify-between gap-5">
                                    <span className="flex items-center gap-1.5 text-[#475569]">
                                      <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: String(entry.color) }} />
                                      {String(entry.name)}
                                    </span>
                                    <span className="num font-medium text-[#0F172A]">
                                      {formatMetric(Number(entry.value) || 0)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                              <div className="mt-2 pt-1.5 border-t border-[#E2E6EC] flex items-center justify-between gap-5">
                                <span className="font-medium text-[#0F172A]">Total</span>
                                <span className="num font-semibold text-[#0F5C46]">{formatMetric(total)}</span>
                              </div>
                            </div>
                          );
                        }}
                      />
                      {kitchens.map((k) => (
                        <Line
                          key={k.id}
                          type="monotone"
                          dataKey={metricMode === 'amount' ? k.id : `${k.id}_pm`}
                          name={k.name}
                          stroke={k.colorHex}
                          strokeWidth={2}
                          dot={{ r: 3, fill: k.colorHex }}
                          activeDot={{ r: 5 }}
                        />
                      ))}
                    </LineChart>
                  ) : (
                    <BarChart data={chartData} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EC" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={{ stroke: '#E2E6EC' }}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={formatYAxis}
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                        width={46}
                      />
                      <Tooltip
                        cursor={{ fill: '#F1F5F9' }}
                        content={({ active, payload }) => {
                          if (!active || !payload || !payload.length) return null;
                          const dateStr = String(payload[0]?.payload?.date ?? '');
                          const total = payload.reduce((acc, p) => acc + (Number(p.value) || 0), 0);
                          return (
                            <div className="bg-white border border-[#CBD5E1] rounded-lg p-3 shadow-sm text-xs">
                              <p className="font-semibold text-[#0F172A] mb-1.5">
                                {getDayName(dateStr)}, {formatDateShort(dateStr)}
                              </p>
                              <div className="space-y-1">
                                {payload.map((entry) => (
                                  <div key={String(entry.dataKey)} className="flex items-center justify-between gap-5">
                                    <span className="flex items-center gap-1.5 text-[#475569]">
                                      <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: String(entry.color) }} />
                                      {String(entry.name)}
                                    </span>
                                    <span className="num font-medium text-[#0F172A]">
                                      {formatMetric(Number(entry.value) || 0)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                              <div className="mt-2 pt-1.5 border-t border-[#E2E6EC] flex items-center justify-between gap-5">
                                <span className="font-medium text-[#0F172A]">Total</span>
                                <span className="num font-semibold text-[#0F5C46]">{formatMetric(total)}</span>
                              </div>
                            </div>
                          );
                        }}
                      />
                      {kitchens.map((k, idx) => (
                        <Bar
                          key={k.id}
                          dataKey={metricMode === 'amount' ? k.id : `${k.id}_pm`}
                          name={k.name}
                          stackId={chartMode === 'stacked' ? 'rev' : undefined}
                          fill={k.colorHex}
                          radius={
                            chartMode === 'grouped'
                              ? [3, 3, 0, 0]
                              : idx === kitchens.length - 1
                                ? [3, 3, 0, 0]
                                : [0, 0, 0, 0]
                          }
                        />
                      ))}
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>

              {dailyHighlights && (
                <div className="mt-4 pt-3 border-t border-[#EEF1F5] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#475569]">
                  <span>
                    Rata-rata/hari: <strong className="num text-[#0F172A]">{formatMetric(dailyHighlights.average)}</strong>
                  </span>
                  <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                  <span>
                    Tertinggi: <strong className="text-[#0F172A]">{formatDateShort(dailyHighlights.maxDate)}</strong>{' '}
                    <span className="num text-[#15803D]">({formatMetric(dailyHighlights.maxValue)})</span>
                  </span>
                  <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                  <span>
                    Terendah: <strong className="text-[#0F172A]">{formatDateShort(dailyHighlights.minDate)}</strong>{' '}
                    <span className="num text-[#B45309]">({formatMetric(dailyHighlights.minValue)})</span>
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="xl:col-span-4 bg-white border border-[#E2E6EC] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-sm font-semibold text-[#0F172A]">Kontribusi per Dapur</h2>
              <button
                onClick={onGoToDaily}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C46] hover:underline cursor-pointer whitespace-nowrap"
              >
                Rincian
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-4">
              {kitchens.map((k) => {
                const stats = revenueByKitchen[k.id] ?? { pmTotal: 0, amountTotal: 0, activeDays: 0 };
                const shareOfTotal = totalRevenue > 0 ? Math.round((stats.amountTotal / totalRevenue) * 100) : 0;
                const avgDaily = stats.activeDays > 0 ? Math.round(stats.amountTotal / stats.activeDays) : 0;
                const pctSum = percentageTotalByKitchen[k.id] ?? 0;
                return (
                  <div key={k.id} className="pb-4 border-b border-[#EEF1F5] last:border-b-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold" style={{ color: k.colorHex }}>
                        {k.name}
                      </span>
                      <span className="num text-sm font-semibold text-[#0F172A]">
                        {formatRp(stats.amountTotal)}
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${shareOfTotal}%`, backgroundColor: k.colorHex }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[#64748B]">
                      <span>
                        <span className="num">{formatNumber(stats.pmTotal)}</span> PM · {stats.activeDays} hari
                      </span>
                      <span className="num">{shareOfTotal}% porsi</span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                      <span>Rata-rata <span className="num">{formatRp(avgDaily)}</span>/hari</span>
                      <span className={Math.abs(pctSum - 100) > 0.01 && pctSum > 0 ? 'text-[#B45309] font-medium' : ''}>
                        Skema {formatPercent(pctSum)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[#E2E6EC] flex items-center justify-between text-xs">
            <span className="font-medium text-[#475569]">Total Gabungan</span>
            <span className="num text-sm font-semibold text-[#0F172A]">{formatRp(totalRevenue)}</span>
          </div>
        </div>
      </div>

      {/* Transfer Status Visual Row: Donut + Horizontal Per-Recipient Bars */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-5 bg-white border border-[#E2E6EC] rounded-xl p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#0F172A]">Status Pencairan Bulan Ini</h2>
            <p className="text-xs text-[#64748B] mt-0.5">Proporsi dana yang sudah ditransfer dibanding total hak bersih</p>
          </div>

          {transferDonutData.length === 0 ? (
            <div className="flex-1 min-h-[210px] flex items-center justify-center text-xs text-[#64748B] border border-dashed border-[#E2E6EC] rounded-lg">
              Belum ada hak bagi hasil yang dihitung bulan ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center flex-1">
              <div className="relative h-[196px] w-full">
                <ResponsiveContainer width="100%" height={196}>
                  <PieChart>
                    <Pie
                      data={transferDonutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={80}
                      startAngle={90}
                      endAngle={-270}
                      stroke="none"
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
                          <div className="bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 shadow-sm text-xs">
                            <p className="font-medium text-[#0F172A]">{String(item.name)}</p>
                            <p className="num font-semibold text-[#0F5C46] mt-0.5">{formatRp(Number(item.value) || 0)}</p>
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="num text-2xl font-semibold text-[#0F172A]">{paidPct}%</span>
                  <span className="text-[11px] text-[#64748B]">Tersalurkan</span>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                {(['lunas', 'sebagian', 'belum', 'lebih'] as const).map((statusKey) => {
                  const info = statusBreakdown[statusKey];
                  if (statusKey === 'lebih' && info.count === 0) return null;
                  const meta = STATUS_META[statusKey];
                  return (
                    <div key={statusKey} className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EEF1F5] last:border-b-0 last:pb-0">
                      <div>
                        <p className={`font-medium ${meta.colorClass}`}>{meta.label}</p>
                        <p className="text-[11px] text-[#64748B]">{info.count} penerima</p>
                      </div>
                      <div className="text-right">
                        <p className="num font-semibold text-[#0F172A]">{formatRp(info.totalAmount, false)}</p>
                        {info.remaining > 0 && statusKey !== 'lunas' && (
                          <p className="num text-[11px] text-[#B45309]">sisa {formatRp(info.remaining, false)}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="xl:col-span-7 bg-white border border-[#E2E6EC] rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Progres Transfer per Penerima</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Perbandingan dana sudah ditransfer terhadap sisa yang masih harus dibayar
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#475569]">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#0F5C46] inline-block" />
                Sudah Transfer
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#E2E6EC] inline-block" />
                Sisa Hak
              </span>
            </div>
          </div>

          {recipientBarData.length === 0 ? (
            <div className="flex-1 min-h-[210px] flex items-center justify-center text-xs text-[#64748B] border border-dashed border-[#E2E6EC] rounded-lg">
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EC" horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={(v: number) => `${Math.round(v / 1_000_000)}jt`}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#E2E6EC' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={108}
                    tick={{ fontSize: 11, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: '#F8FAFB' }}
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
                        <div className="bg-white border border-[#CBD5E1] rounded-lg p-3 shadow-sm text-xs">
                          <p className="font-semibold text-[#0F172A] mb-1.5">
                            {d.name} · {d.pct}%
                          </p>
                          <div className="space-y-1">
                            <div className="flex justify-between gap-5">
                              <span className="text-[#475569]">Hak Bersih</span>
                              <span className="num font-medium text-[#0F172A]">{formatRp(d.net)}</span>
                            </div>
                            <div className="flex justify-between gap-5">
                              <span className="text-[#0F5C46]">Sudah Transfer</span>
                              <span className="num font-medium text-[#0F5C46]">{formatRp(d.paid)}</span>
                            </div>
                            <div className="flex justify-between gap-5 pt-1 border-t border-[#E2E6EC]">
                              <span className="text-[#B45309]">Sisa</span>
                              <span className="num font-semibold text-[#B45309]">{formatRp(d.remaining)}</span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="paid" name="Sudah Transfer" stackId="tf" fill="#0F5C46" radius={[0, 0, 0, 0]} barSize={18} />
                  <Bar dataKey="remaining" name="Sisa Hak" stackId="tf" fill="#E2E6EC" radius={[0, 3, 3, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Recipient Payout Tracker Table */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6EC] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">Rincian Hak &amp; Status Transfer Penerima</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Akumulasi hak dari seluruh dapur, ditambah atau dikurangi penyesuaian manual, dibandingkan total transfer masuk.
            </p>
          </div>
          <button
            onClick={onGoToSettings}
            className="text-xs font-medium text-[#0F5C46] hover:underline cursor-pointer whitespace-nowrap"
          >
            Atur persentase &amp; rekening
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[920px]">
            <thead>
              <tr className="bg-[#F8FAFB] border-b border-[#E2E6EC] text-xs font-medium text-[#475569]">
                <th className="text-left px-5 py-3">Penerima</th>
                {kitchens.map((k) => (
                  <th key={k.id} className="text-right px-3 py-3 whitespace-nowrap" style={{ color: k.colorHex }}>
                    {k.name}
                  </th>
                ))}
                <th className="text-right px-3 py-3 whitespace-nowrap">Tambahan / Kurang</th>
                <th className="text-right px-3 py-3 whitespace-nowrap">Hak Bersih</th>
                <th className="text-right px-3 py-3 whitespace-nowrap">Sudah Transfer</th>
                <th className="text-right px-3 py-3 whitespace-nowrap">Sisa</th>
                <th className="text-left px-3 py-3 whitespace-nowrap">Status</th>
                <th className="text-right px-5 py-3 whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1F5]">
              {recipientSummaries.map((row) => {
                const adjNet = row.adjustmentAdd - row.adjustmentSub;
                const st = STATUS_META[row.status];
                return (
                  <tr key={row.recipient.id} className="hover:bg-[#F8FAFB] transition-colors">
                    <td className="px-5 py-3">
                      <p className="font-medium text-[#0F172A] whitespace-nowrap">{row.recipient.name}</p>
                      <p className="text-xs text-[#64748B] whitespace-nowrap">
                        {row.recipient.bankName && row.recipient.accountNumber
                          ? `${row.recipient.bankName} · ${row.recipient.accountNumber}`
                          : row.recipient.roleLabel || 'Rekening belum diisi'}
                      </p>
                    </td>
                    {kitchens.map((k) => {
                      const part = row.byKitchen[k.id];
                      return (
                        <td key={k.id} className="px-3 py-3 text-right whitespace-nowrap">
                          {part && part.percentage > 0 ? (
                            <div>
                              <span className="num text-[#0F172A]">{formatRp(part.share, false)}</span>
                              <p className="text-[11px] text-[#64748B] num">{formatPercent(part.percentage)}</p>
                            </div>
                          ) : (
                            <span className="text-[#CBD5E1]">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      {adjNet !== 0 ? (
                        <span className={`num text-xs font-medium ${adjNet > 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                          {adjNet > 0 ? '+' : ''}
                          {formatRp(adjNet, false)}
                        </span>
                      ) : (
                        <span className="text-[#CBD5E1]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right num font-semibold text-[#0F172A] whitespace-nowrap">
                      {formatRp(row.netEntitlement, false)}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <span className="num text-[#0F172A]">{formatRp(row.transferred, false)}</span>
                      {row.transferCount > 0 && (
                        <p className="text-[11px] text-[#64748B]">{row.transferCount}× transfer</p>
                      )}
                    </td>
                    <td className={`px-3 py-3 text-right num font-semibold whitespace-nowrap ${row.remaining > 0 ? 'text-[#B45309]' : 'text-[#64748B]'}`}>
                      {formatRp(row.remaining, false)}
                    </td>
                    <td className="px-3 py-3 text-left whitespace-nowrap">
                      <span className={`text-xs font-medium ${st.colorClass}`}>{st.label}</span>
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => onQuickTransfer(row.recipient.id, 'transfer')}
                        className="px-3 py-1.5 text-xs font-medium text-[#0F5C46] hover:bg-[#ECF5F2] border border-[#C6E0D7] rounded-md transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Catat TF
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[#F8FAFB] border-t border-[#CBD5E1] text-sm font-semibold text-[#0F172A]">
                <td className="px-5 py-3.5">SUB TOTAL</td>
                {kitchens.map((k) => (
                  <td key={k.id} className="px-3 py-3.5 text-right num whitespace-nowrap">
                    {formatRp(revenueByKitchen[k.id]?.amountTotal ?? 0, false)}
                  </td>
                ))}
                <td className="px-3 py-3.5 text-right num whitespace-nowrap">
                  {(() => {
                    const netAdj = totalNetEntitlement - totalRevenue;
                    if (netAdj === 0) return '—';
                    return `${netAdj > 0 ? '+' : ''}${formatRp(netAdj, false)}`;
                  })()}
                </td>
                <td className="px-3 py-3.5 text-right num whitespace-nowrap">{formatRp(totalNetEntitlement, false)}</td>
                <td className="px-3 py-3.5 text-right num text-[#15803D] whitespace-nowrap">{formatRp(totalTransferred, false)}</td>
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
