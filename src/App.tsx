import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  ArrowLeftRight,
  Building2,
  ChevronLeft,
  ChevronRight,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  PieChart,
  Plus,
  ReceiptText,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react';
import { auth, formatAccountLabel } from './lib/firebase';
import { formatMonthLabel, getCurrentMonthKey, shiftMonth } from './lib/format';
import { computeMonthlySummaries, computeSppgCarryoverFromHistory } from './lib/calculations';
import { computeCarryoverFromHistory, computeKoperasiSummary } from './lib/koperasiCalculations';
import { useSppgData } from './hooks/useSppgData';
import { useKoperasiData } from './hooks/useKoperasiData';
import type { NavTab, TransferEntryType, TransferLog } from './types/sppg';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { EmptySetup } from './components/EmptySetup';
import { OverviewView } from './components/OverviewView';
import { DailyLedgerView } from './components/DailyLedgerView';
import { TransfersView } from './components/TransfersView';
import { BgnFundsView } from './components/BgnFundsView';
import { SettingsView } from './components/SettingsView';
import { TransferModal } from './components/TransferModal';
import { KoperasiEmptySetup } from './components/KoperasiEmptySetup';
import { KoperasiOverviewView } from './components/KoperasiOverviewView';
import { KoperasiIncomeView } from './components/KoperasiIncomeView';
import { KoperasiOpsView } from './components/KoperasiOpsView';

type NavItemDef = {
  id: NavTab;
  label: string;
  icon: typeof LayoutDashboard;
  activeClass: string;
  iconColor: string;
};

const SPPG_NAV_ITEMS: NavItemDef[] = [
  {
    id: 'overview',
    label: 'Ringkasan',
    icon: LayoutDashboard,
    activeClass: 'bg-[#DBEAFE] text-[#1D4ED8] border border-[#93C5FD] shadow-xs',
    iconColor: 'text-[#2563EB]',
  },
  {
    id: 'daily',
    label: 'Pendapatan Harian',
    icon: Table2,
    activeClass: 'bg-[#CCFBF1] text-[#0F766E] border border-[#5EEAD4] shadow-xs',
    iconColor: 'text-[#0D9488]',
  },
  {
    id: 'transfers',
    label: 'Jadwal & Transfer',
    icon: ArrowLeftRight,
    activeClass: 'bg-[#D1FAE5] text-[#047857] border border-[#6EE7B7] shadow-xs',
    iconColor: 'text-[#10B981]',
  },
  {
    id: 'bgn_funds',
    label: 'Dana dari BGN',
    icon: Building2,
    activeClass: 'bg-[#E0E7FF] text-[#3730A3] border border-[#A5B4FC] shadow-xs',
    iconColor: 'text-[#4F46E5]',
  },
  {
    id: 'settings',
    label: 'Penerima & Persentase',
    icon: SlidersHorizontal,
    activeClass: 'bg-[#FFEDD5] text-[#C2410C] border border-[#FDBA74] shadow-xs',
    iconColor: 'text-[#F97316]',
  },
];

const KOPERASI_NAV_ITEMS: NavItemDef[] = [
  {
    id: 'koperasi_overview',
    label: 'Ringkasan',
    icon: Landmark,
    activeClass: 'bg-[#E0E7FF] text-[#3730A3] border border-[#A5B4FC] shadow-xs',
    iconColor: 'text-[#4F46E5]',
  },
  {
    id: 'koperasi_income',
    label: 'Pemasukan Bulan',
    icon: Table2,
    activeClass: 'bg-[#DBEAFE] text-[#1D4ED8] border border-[#93C5FD] shadow-xs',
    iconColor: 'text-[#2563EB]',
  },
  {
    id: 'koperasi_ops',
    label: 'Operasional',
    icon: ReceiptText,
    activeClass: 'bg-[#FFE4E6] text-[#BE123C] border border-[#FDA4AF] shadow-xs',
    iconColor: 'text-[#E11D48]',
  },
  {
    id: 'koperasi_transfers',
    label: 'Jadwal & Transfer',
    icon: ArrowLeftRight,
    activeClass: 'bg-[#DCFCE7] text-[#15803D] border border-[#86EFAC] shadow-xs',
    iconColor: 'text-[#16A34A]',
  },
  {
    id: 'koperasi_settings',
    label: 'Penerima & Persentase',
    icon: PieChart,
    activeClass: 'bg-[#FEF3C7] text-[#B45309] border border-[#FCD34D] shadow-xs',
    iconColor: 'text-[#D97706]',
  },
];

const PAGE_TITLES: Record<NavTab, string> = {
  overview: 'Ringkasan Bulanan',
  daily: 'Pendapatan Harian',
  transfers: 'Jadwal & Riwayat Transfer',
  bgn_funds: 'Dana dari BGN · Rekening Yayasan',
  settings: 'Penerima & Persentase',
  koperasi_overview: 'Koperasi · Ringkasan Bulanan',
  koperasi_income: 'Koperasi · Pemasukan Bulan',
  koperasi_ops: 'Koperasi · Operasional',
  koperasi_transfers: 'Koperasi · Jadwal & Transfer',
  koperasi_settings: 'Koperasi · Mitra & Persentase Sharing',
};

function AppShell() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [monthKey, setMonthKey] = useState<string>(getCurrentMonthKey());
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [koperasiVisited, setKoperasiVisited] = useState(false);

  // Transfer modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalDomain, setModalDomain] = useState<'sppg' | 'koperasi'>('sppg');
  const [editingTx, setEditingTx] = useState<TransferLog | null>(null);
  const [defaultRecipientId, setDefaultRecipientId] = useState<string | undefined>(undefined);
  const [defaultEntryType, setDefaultEntryType] = useState<TransferEntryType>('transfer');

  const isKoperasiTab = activeTab.startsWith('koperasi_');

  useEffect(() => {
    if (isKoperasiTab && !koperasiVisited) {
      setKoperasiVisited(true);
    }
  }, [isKoperasiTab, koperasiVisited]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const data = useSppgData(user?.uid, monthKey);
  const koperasi = useKoperasiData(user?.uid, monthKey, koperasiVisited || isKoperasiTab);

  const sppgCarryover = useMemo(
    () =>
      computeSppgCarryoverFromHistory(
        data.kitchens,
        data.recipients,
        monthKey,
        data.historyBeforeMonth,
      ),
    [data.kitchens, data.recipients, monthKey, data.historyBeforeMonth],
  );

  const priorBgnDiff = useMemo(() => {
    const priorBgn = data.historyBeforeMonth.bgnFunds.reduce((acc, item) => acc + item.amount, 0);
    const priorRev = data.historyBeforeMonth.dailyEntries.reduce((acc, item) => acc + item.totalAmount, 0);
    return priorBgn - priorRev;
  }, [data.historyBeforeMonth]);

  // Auto-open November 2026 only when user chooses sample setup
  const summary = useMemo(
    () =>
      computeMonthlySummaries(
        data.kitchens,
        data.recipients,
        data.allocations,
        data.dailyEntries,
        data.transfers,
        sppgCarryover,
      ),
    [data.kitchens, data.recipients, data.allocations, data.dailyEntries, data.transfers, sppgCarryover],
  );

  const koperasiCarryover = useMemo(
    () =>
      computeCarryoverFromHistory(
        data.kitchens,
        koperasi.recipients,
        monthKey,
        koperasi.historyBeforeMonth,
      ),
    [data.kitchens, koperasi.recipients, monthKey, koperasi.historyBeforeMonth],
  );

  const koperasiSummary = useMemo(
    () =>
      computeKoperasiSummary(
        data.kitchens,
        koperasi.recipients,
        koperasi.allocations,
        koperasi.incomes,
        koperasi.opsEntries,
        koperasi.transfers,
        koperasiCarryover,
      ),
    [
      data.kitchens,
      koperasi.recipients,
      koperasi.allocations,
      koperasi.incomes,
      koperasi.opsEntries,
      koperasi.transfers,
      koperasiCarryover,
    ],
  );

  const koperasiTransferRecipients = useMemo(() => {
    const seen = new Set(koperasi.recipients.map((r) => r.id));
    return [
      ...koperasi.recipients,
      ...koperasiSummary.opsIncentiveRecipients.filter((r) => !seen.has(r.id)),
    ];
  }, [koperasi.recipients, koperasiSummary.opsIncentiveRecipients]);

  const koperasiTransferSummaries = useMemo(
    () => [...koperasiSummary.recipientSummaries, ...koperasiSummary.opsIncentiveSummaries],
    [koperasiSummary.recipientSummaries, koperasiSummary.opsIncentiveSummaries],
  );

  const openTransferModal = (opts?: {
    domain?: 'sppg' | 'koperasi';
    recipientId?: string;
    entryType?: TransferEntryType;
    editing?: TransferLog;
  }) => {
    setModalDomain(opts?.domain ?? (isKoperasiTab ? 'koperasi' : 'sppg'));
    setEditingTx(opts?.editing ?? null);
    setDefaultRecipientId(opts?.recipientId);
    setDefaultEntryType(opts?.entryType ?? 'transfer');
    setModalOpen(true);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F7F9]">
        <p className="text-sm text-[#64748B]">Memuat aplikasi...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  const isLoadingInitial = !data.profileLoaded || !data.hasLoadedBase;
  const needsSetup =
    !data.loadError &&
    data.profileLoaded &&
    data.hasLoadedBase &&
    (data.kitchens.length === 0 || data.recipients.length === 0);
  const koperasiLoading = isKoperasiTab && !koperasi.hasLoadedBase;
  const koperasiNeedsSetup =
    !koperasi.loadError && koperasi.hasLoadedBase && koperasi.recipients.length === 0;

  return (
    <div className="min-h-screen bg-[#F1F5FA] flex">
      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/45 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-60 bg-gradient-to-b from-[#ECFEFF] via-[#F0F9FF] to-[#F0FDFA] border-r border-[#CBD5E1]/80 text-[#334155] flex flex-col justify-between transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-14 px-5 border-b border-[#CBE3F6] bg-white/70 flex items-center justify-between">
            <span className="text-base font-bold tracking-tight text-[#0F172A] whitespace-nowrap">
              Laporan <span className="text-[#0D9488]">SPPG</span>
            </span>
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 text-[#475569] hover:text-[#0F172A]"
              aria-label="Tutup menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-5 overflow-y-auto max-h-[calc(100vh-11rem)]">
            <div>
              <p className="px-3 mb-1.5 text-[10px] font-bold tracking-wider uppercase text-[#0F766E]">
                Insentif SPPG
              </p>
              <div className="space-y-1">
                {SPPG_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                        active
                          ? item.activeClass
                          : 'text-[#334155] border border-transparent hover:bg-white/80 hover:text-[#0F172A]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? '' : item.iconColor}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-[#CBE3F6]">
              <p className="px-3 mb-1.5 text-[10px] font-bold tracking-wider uppercase text-[#4338CA]">
                Pendapatan Koperasi
              </p>
              <div className="space-y-1">
                {KOPERASI_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                        active
                          ? item.activeClass
                          : 'text-[#334155] border border-transparent hover:bg-white/80 hover:text-[#0F172A]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? '' : item.iconColor}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </nav>
        </div>

        <div className="p-4 border-t border-[#CBE3F6] bg-white/60">
          <div className="mb-3">
            <p className="text-xs font-semibold text-[#0F172A] truncate">
              {user.displayName || 'Pengelola SPPG'}
            </p>
            <p className="text-[11px] text-[#0F766E] truncate">{formatAccountLabel(user.email)}</p>
          </div>
          <button
            onClick={() => void signOut(auth)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#334155] hover:text-[#BE123C] bg-white hover:bg-[#FFF1F2] border border-[#CBD5E1] hover:border-[#FECDD3] rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 lg:pl-60 min-w-0 flex flex-col">
        {/* Sticky Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur border-b border-[#E2E6EC] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#475569] hover:text-[#0F172A]"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base font-semibold text-[#0F172A] truncate whitespace-nowrap">
              {PAGE_TITLES[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Month Switcher */}
            {!needsSetup && (
              <div className="inline-flex items-center bg-[#F6F7F9] border border-[#E2E6EC] rounded-lg h-9">
                <button
                  onClick={() => setMonthKey((m) => shiftMonth(m, -1))}
                  className="px-2 h-full text-[#475569] hover:text-[#0F172A] cursor-pointer"
                  aria-label="Bulan sebelumnya"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2 text-xs font-semibold text-[#0F172A] whitespace-nowrap min-w-[104px] text-center">
                  {formatMonthLabel(monthKey)}
                </span>
                <button
                  onClick={() => setMonthKey((m) => shiftMonth(m, 1))}
                  className="px-2 h-full text-[#475569] hover:text-[#0F172A] cursor-pointer"
                  aria-label="Bulan berikutnya"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {!needsSetup && !isLoadingInitial && !(isKoperasiTab && (koperasiLoading || koperasiNeedsSetup)) && (
              <button
                onClick={() => openTransferModal({ domain: isKoperasiTab ? 'koperasi' : 'sppg', entryType: 'transfer' })}
                className={`inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs ${
                  isKoperasiTab
                    ? 'bg-[#4F46E5] hover:bg-[#4338CA]'
                    : 'bg-[#0D9488] hover:bg-[#0F766E]'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Catat Transfer</span>
                <span className="sm:hidden">Transfer</span>
              </button>
            )}
          </div>
        </header>

        {/* Viewport Body */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {isLoadingInitial ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-28 bg-white border border-[#E2E6EC] rounded-xl animate-pulse" />
                ))}
              </div>
              <div className="h-72 bg-white border border-[#E2E6EC] rounded-xl animate-pulse" />
            </div>
          ) : data.loadError ? (
            <div className="max-w-lg mx-auto py-12 px-4">
              <div className="bg-white border border-[#FECACA] rounded-2xl p-8">
                <h2 className="text-lg font-semibold text-[#0F172A]">Gagal Memuat Data</h2>
                <p className="mt-2 text-sm text-[#475569] leading-relaxed">
                  Koneksi atau izin akses ke database mengalami kendala. Pastikan Anda sudah masuk dengan username dan password yang benar, lalu coba lagi.
                </p>
                <div className="mt-4 p-3 rounded-lg bg-[#FEF2F2] text-xs font-mono text-[#991B1B] break-all">
                  {data.loadError}
                </div>
                <div className="mt-6 flex items-center gap-3">
                  <button
                    onClick={data.retryLoad}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg cursor-pointer"
                  >
                    Coba Lagi
                  </button>
                  <button
                    onClick={() => void signOut(auth)}
                    className="px-4 py-2 text-xs font-medium text-[#334155] border border-[#CBD5E1] hover:bg-[#F8FAFB] rounded-lg cursor-pointer"
                  >
                    Keluar &amp; Masuk Ulang
                  </button>
                </div>
              </div>
            </div>
          ) : needsSetup ? (
            <EmptySetup
              uid={user.uid}
              displayName={user.displayName || 'Pengelola SPPG'}
              currentMonthKey={monthKey}
              onComplete={(targetMonth) => {
                setMonthKey(targetMonth);
                void data.refreshProfile();
              }}
            />
          ) : (
            <>
              {(data.loadingMonth && !isKoperasiTab) && (
                <p className="mb-3 text-xs text-[#64748B]">Memuat data {formatMonthLabel(monthKey)}...</p>
              )}
              {(koperasi.loadingMonth && isKoperasiTab && !koperasiNeedsSetup) && (
                <p className="mb-3 text-xs text-[#64748B]">Memuat data Koperasi {formatMonthLabel(monthKey)}...</p>
              )}

              {activeTab === 'overview' && (
                <OverviewView
                  monthKey={monthKey}
                  kitchens={data.kitchens}
                  dailyEntries={data.dailyEntries}
                  revenueByKitchen={summary.revenueByKitchen}
                  percentageTotalByKitchen={summary.percentageTotalByKitchen}
                  totalPm={summary.totalPm}
                  totalRevenue={summary.totalRevenue}
                  totalNetEntitlement={summary.totalNetEntitlement}
                  totalTransferred={summary.totalTransferred}
                  totalRemaining={summary.totalRemaining}
                  recipientSummaries={summary.recipientSummaries}
                  bgnFunds={data.bgnFunds}
                  priorBgnDiff={priorBgnDiff}
                  onQuickTransfer={(recId, type) =>
                    openTransferModal({ domain: 'sppg', recipientId: recId, entryType: type })
                  }
                  onGoToDaily={() => setActiveTab('daily')}
                  onGoToSettings={() => setActiveTab('settings')}
                  onGoToBgnFunds={() => setActiveTab('bgn_funds')}
                />
              )}

              {activeTab === 'daily' && (
                <DailyLedgerView
                  monthKey={monthKey}
                  kitchens={data.kitchens}
                  dailyEntries={data.dailyEntries}
                  allocationsByKitchen={summary.allocationsByKitchen}
                  percentageTotalByKitchen={summary.percentageTotalByKitchen}
                  onSaveDailyEntry={data.saveDailyEntry}
                  onCopyPrevAllocations={() => data.copyAllocationsFromPreviousMonth(monthKey)}
                />
              )}

              {activeTab === 'transfers' && (
                <TransfersView
                  monthKey={monthKey}
                  kitchens={data.kitchens}
                  recipients={data.recipients}
                  transfers={data.transfers}
                  onAdd={(type) => openTransferModal({ domain: 'sppg', entryType: type })}
                  onEdit={(tx) => openTransferModal({ domain: 'sppg', editing: tx })}
                  onDelete={data.deleteTransfer}
                />
              )}

              {activeTab === 'bgn_funds' && (
                <BgnFundsView
                  monthKey={monthKey}
                  kitchens={data.kitchens}
                  bgnFunds={data.bgnFunds}
                  onSave={data.saveBgnFund}
                  onDelete={data.deleteBgnFund}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  monthKey={monthKey}
                  kitchens={data.kitchens}
                  recipients={data.recipients}
                  revenueByKitchen={summary.revenueByKitchen}
                  allocationsByKitchen={summary.allocationsByKitchen}
                  onSaveKitchenAllocations={data.saveKitchenAllocations}
                  onCopyPrevAllocations={() => data.copyAllocationsFromPreviousMonth(monthKey)}
                  onSaveRecipient={data.saveRecipient}
                  onDeleteRecipient={data.deleteRecipient}
                  onSaveKitchen={data.saveKitchen}
                />
              )}

              {isKoperasiTab && (
                koperasiLoading ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                      {[0, 1, 2, 3].map((i) => (
                        <div key={i} className="h-28 bg-white border border-[#E2E6EC] rounded-xl animate-pulse" />
                      ))}
                    </div>
                    <div className="h-72 bg-white border border-[#E2E6EC] rounded-xl animate-pulse" />
                  </div>
                ) : koperasi.loadError ? (
                  <div className="max-w-lg mx-auto py-12 px-4">
                    <div className="bg-white border border-[#FECACA] rounded-2xl p-8">
                      <h2 className="text-lg font-semibold text-[#0F172A]">Gagal Memuat Data Koperasi</h2>
                      <p className="mt-2 text-sm text-[#475569] leading-relaxed">
                        Koneksi atau izin akses ke data Koperasi mengalami kendala. Silakan coba lagi.
                      </p>
                      <div className="mt-4 p-3 rounded-lg bg-[#FEF2F2] text-xs font-mono text-[#991B1B] break-all">
                        {koperasi.loadError}
                      </div>
                      <button
                        onClick={koperasi.retryLoad}
                        className="mt-6 px-4 py-2 text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] rounded-lg cursor-pointer"
                      >
                        Coba Lagi
                      </button>
                    </div>
                  </div>
                ) : koperasiNeedsSetup ? (
                  <KoperasiEmptySetup
                    uid={user.uid}
                    kitchenIds={data.kitchens.map((k) => k.id)}
                    currentMonthKey={monthKey}
                    onComplete={(targetMonth) => setMonthKey(targetMonth)}
                  />
                ) : (
                  <>
                    {activeTab === 'koperasi_overview' && (
                      <KoperasiOverviewView
                        monthKey={monthKey}
                        kitchens={data.kitchens}
                        incomeByKitchen={koperasiSummary.incomeByKitchen}
                        opsTotalByKitchen={koperasiSummary.opsTotalByKitchen}
                        netByKitchen={koperasiSummary.netByKitchen}
                        opsRows={koperasiSummary.opsRows}
                        percentageTotalByKitchen={koperasiSummary.percentageTotalByKitchen}
                        totalIncome={koperasiSummary.totalIncome}
                        totalOps={koperasiSummary.totalOps}
                        totalNetAvailable={koperasiSummary.totalNetAvailable}
                        totalNetEntitlement={koperasiSummary.totalNetEntitlement}
                        totalTransferred={koperasiSummary.totalTransferred}
                        recipientSummaries={koperasiSummary.recipientSummaries}
                        opsIncentiveSummaries={koperasiSummary.opsIncentiveSummaries}
                        opsIncentiveTotals={koperasiSummary.opsIncentiveTotals}
                        onQuickTransfer={(recId, type) =>
                          openTransferModal({ domain: 'koperasi', recipientId: recId, entryType: type })
                        }
                        onGoToIncome={() => setActiveTab('koperasi_income')}
                        onGoToOps={() => setActiveTab('koperasi_ops')}
                        onGoToSettings={() => setActiveTab('koperasi_settings')}
                      />
                    )}

                    {activeTab === 'koperasi_income' && (
                      <KoperasiIncomeView
                        monthKey={monthKey}
                        kitchens={data.kitchens}
                        incomes={koperasi.incomes}
                        incomeByKitchen={koperasiSummary.incomeByKitchen}
                        opsTotalByKitchen={koperasiSummary.opsTotalByKitchen}
                        netByKitchen={koperasiSummary.netByKitchen}
                        totalIncome={koperasiSummary.totalIncome}
                        totalOps={koperasiSummary.totalOps}
                        totalNetAvailable={koperasiSummary.totalNetAvailable}
                        onSaveMonthlyIncome={koperasi.saveMonthlyIncome}
                        onCopyPrevIncome={koperasi.copyIncomeFromPreviousMonth}
                        onGoToOps={() => setActiveTab('koperasi_ops')}
                      />
                    )}

                    {activeTab === 'koperasi_ops' && (
                      <KoperasiOpsView
                        monthKey={monthKey}
                        kitchens={data.kitchens}
                        incomeByKitchen={koperasiSummary.incomeByKitchen}
                        opsTotalByKitchen={koperasiSummary.opsTotalByKitchen}
                        netByKitchen={koperasiSummary.netByKitchen}
                        opsRows={koperasiSummary.opsRows}
                        totalIncome={koperasiSummary.totalIncome}
                        totalOps={koperasiSummary.totalOps}
                        totalNetAvailable={koperasiSummary.totalNetAvailable}
                        recipientSummaries={koperasiSummary.recipientSummaries}
                        opsIncentiveSummaries={koperasiSummary.opsIncentiveSummaries}
                        percentageTotalByKitchen={koperasiSummary.percentageTotalByKitchen}
                        maintenanceItems={koperasi.maintenanceItems}
                        onQuickTransfer={(recId, type) =>
                          openTransferModal({ domain: 'koperasi', recipientId: recId, entryType: type })
                        }
                        onSaveOpsCell={koperasi.saveOpsCell}
                        onAddOpsItem={koperasi.addOpsItemRow}
                        onDeleteOpsItem={koperasi.deleteOpsItemRow}
                        onCopyPrevOps={koperasi.copyOpsFromPreviousMonth}
                        onSaveMaintenanceItem={koperasi.saveMaintenanceItem}
                        onDeleteMaintenanceItem={koperasi.deleteMaintenanceItem}
                        onLoadNov2026Maintenance={koperasi.loadNov2026Maintenance}
                        onGoToSettings={() => setActiveTab('koperasi_settings')}
                      />
                    )}

                    {activeTab === 'koperasi_transfers' && (
                      <TransfersView
                        monthKey={monthKey}
                        kitchens={data.kitchens}
                        recipients={koperasiTransferRecipients}
                        transfers={koperasi.transfers}
                        onAdd={(type) => openTransferModal({ domain: 'koperasi', entryType: type })}
                        onEdit={(tx) => openTransferModal({ domain: 'koperasi', editing: tx })}
                        onDelete={koperasi.deleteTransfer}
                      />
                    )}

                    {activeTab === 'koperasi_settings' && (
                      <SettingsView
                        hideKitchenRates
                        monthKey={monthKey}
                        kitchens={data.kitchens}
                        recipients={koperasi.recipients}
                        revenueByKitchen={koperasiSummary.netRevenueAdapter}
                        allocationsByKitchen={koperasiSummary.allocationsByKitchen}
                        onSaveKitchenAllocations={koperasi.saveKitchenAllocations}
                        onCopyPrevAllocations={() => koperasi.copyAllocationsFromPreviousMonth(monthKey)}
                        onSaveRecipient={koperasi.saveRecipient}
                        onDeleteRecipient={koperasi.deleteRecipient}
                        onSaveKitchen={data.saveKitchen}
                      />
                    )}
                  </>
                )
              )}
            </>
          )}
        </main>
      </div>

      {/* Transfer & Adjustment Modal */}
      <TransferModal
        open={modalOpen}
        monthKey={monthKey}
        kitchens={data.kitchens}
        recipients={modalDomain === 'koperasi' ? koperasiTransferRecipients : data.recipients}
        summaries={modalDomain === 'koperasi' ? koperasiTransferSummaries : summary.recipientSummaries}
        editing={editingTx}
        defaultRecipientId={defaultRecipientId}
        defaultEntryType={defaultEntryType}
        onClose={() => setModalOpen(false)}
        onSave={modalDomain === 'koperasi' ? koperasi.saveTransfer : data.saveTransfer}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
