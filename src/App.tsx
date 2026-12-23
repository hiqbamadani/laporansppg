import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react';
import { auth, formatAccountLabel } from './lib/firebase';
import { formatMonthLabel, getCurrentMonthKey, shiftMonth } from './lib/format';
import { computeMonthlySummaries } from './lib/calculations';
import { useSppgData } from './hooks/useSppgData';
import type { NavTab, TransferEntryType, TransferLog } from './types/sppg';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { EmptySetup } from './components/EmptySetup';
import { OverviewView } from './components/OverviewView';
import { DailyLedgerView } from './components/DailyLedgerView';
import { TransfersView } from './components/TransfersView';
import { SettingsView } from './components/SettingsView';
import { TransferModal } from './components/TransferModal';

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  icon: typeof LayoutDashboard;
  activeClass: string;
  iconColor: string;
}[] = [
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
    id: 'settings',
    label: 'Penerima & Persentase',
    icon: SlidersHorizontal,
    activeClass: 'bg-[#FFEDD5] text-[#C2410C] border border-[#FDBA74] shadow-xs',
    iconColor: 'text-[#F97316]',
  },
];

const PAGE_TITLES: Record<NavTab, string> = {
  overview: 'Ringkasan Bulanan',
  daily: 'Pendapatan Harian',
  transfers: 'Jadwal & Riwayat Transfer',
  settings: 'Penerima & Persentase',
};

function AppShell() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [monthKey, setMonthKey] = useState<string>(getCurrentMonthKey());
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Transfer modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransferLog | null>(null);
  const [defaultRecipientId, setDefaultRecipientId] = useState<string | undefined>(undefined);
  const [defaultEntryType, setDefaultEntryType] = useState<TransferEntryType>('transfer');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const data = useSppgData(user?.uid, monthKey);

  // Auto-open November 2026 only when user chooses sample setup
  const summary = useMemo(
    () =>
      computeMonthlySummaries(
        data.kitchens,
        data.recipients,
        data.allocations,
        data.dailyEntries,
        data.transfers,
      ),
    [data.kitchens, data.recipients, data.allocations, data.dailyEntries, data.transfers],
  );

  const openTransferModal = (opts?: { recipientId?: string; entryType?: TransferEntryType; editing?: TransferLog }) => {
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

          <nav className="p-3 space-y-1.5">
            {NAV_ITEMS.map((item) => {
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

            {!needsSetup && !isLoadingInitial && (
              <button
                onClick={() => openTransferModal({ entryType: 'transfer' })}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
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
              {data.loadingMonth && (
                <p className="mb-3 text-xs text-[#64748B]">Memuat data {formatMonthLabel(monthKey)}...</p>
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
                  onQuickTransfer={(recId, type) => openTransferModal({ recipientId: recId, entryType: type })}
                  onGoToDaily={() => setActiveTab('daily')}
                  onGoToSettings={() => setActiveTab('settings')}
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
                  onAdd={(type) => openTransferModal({ entryType: type })}
                  onEdit={(tx) => openTransferModal({ editing: tx })}
                  onDelete={data.deleteTransfer}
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
            </>
          )}
        </main>
      </div>

      {/* Transfer & Adjustment Modal */}
      <TransferModal
        open={modalOpen}
        monthKey={monthKey}
        kitchens={data.kitchens}
        recipients={data.recipients}
        summaries={summary.recipientSummaries}
        editing={editingTx}
        defaultRecipientId={defaultRecipientId}
        defaultEntryType={defaultEntryType}
        onClose={() => setModalOpen(false)}
        onSave={data.saveTransfer}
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
