import { useMemo, useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { Kitchen, Recipient, TransferEntryType, TransferLog } from '../types/sppg';
import { downloadCsv, formatDateLong, formatRp } from '../lib/format';

interface TransfersViewProps {
  monthKey: string;
  kitchens: Kitchen[];
  recipients: Recipient[];
  transfers: TransferLog[];
  onAdd: (defaultType?: TransferEntryType) => void;
  onEdit: (tx: TransferLog) => void;
  onDelete: (transferId: string) => Promise<void>;
}

const TYPE_META: Record<TransferEntryType, { label: string; colorClass: string; bgClass: string; prefix: string }> = {
  transfer: { label: 'Transfer Keluar', colorClass: 'text-[#047857]', bgClass: 'bg-[#ECFDF5]', prefix: '' },
  adjustment_add: { label: 'Tambahan (+)', colorClass: 'text-[#1D4ED8]', bgClass: 'bg-[#EFF6FF]', prefix: '+' },
  adjustment_sub: { label: 'Pengurangan (-)', colorClass: 'text-[#BE123C]', bgClass: 'bg-[#FFF1F2]', prefix: '-' },
};

export function TransfersView({
  monthKey,
  kitchens,
  recipients,
  transfers,
  onAdd,
  onEdit,
  onDelete,
}: TransfersViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransferEntryType>('all');
  const [recipientFilter, setRecipientFilter] = useState('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const kitchenNameMap = useMemo(() => {
    const map: Record<string, string> = { all: 'Gabungan 3 Dapur' };
    for (const k of kitchens) map[k.id] = k.name;
    return map;
  }, [kitchens]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transfers.filter((tx) => {
      if (typeFilter !== 'all' && tx.entryType !== typeFilter) return false;
      if (recipientFilter !== 'all' && tx.recipientId !== recipientFilter) return false;
      if (q) {
        const hay = `${tx.recipientName} ${tx.destinationBank} ${tx.destinationAccount} ${tx.destinationName} ${tx.note}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transfers, typeFilter, recipientFilter, search]);

  const stats = useMemo(() => {
    let totalTransfer = 0;
    let totalAdd = 0;
    let totalSub = 0;
    for (const tx of filtered) {
      if (tx.entryType === 'transfer') totalTransfer += tx.amount;
      else if (tx.entryType === 'adjustment_add') totalAdd += tx.amount;
      else totalSub += tx.amount;
    }
    return { totalTransfer, totalAdd, totalSub };
  }, [filtered]);

  const handleExport = () => {
    const header = [
      'TANGGAL',
      'PENERIMA',
      'JENIS',
      'SUMBER DAPUR',
      'BANK / TUJUAN',
      'NO REKENING',
      'ATAS NAMA',
      'NOMINAL (RP)',
      'CATATAN',
    ];
    const body = filtered.map((tx) => [
      tx.transferDate,
      tx.recipientName,
      TYPE_META[tx.entryType].label,
      kitchenNameMap[tx.kitchenScope] ?? tx.kitchenScope,
      tx.destinationBank,
      tx.destinationAccount,
      tx.destinationName,
      tx.amount,
      tx.note,
    ]);
    downloadCsv(`TRANSFER_SPPG_${monthKey}.csv`, [header, ...body]);
  };

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-[#ECFDF5] to-white border border-[#A7F3D0] rounded-xl p-4">
          <p className="text-xs font-semibold text-[#047857]">Total Transfer Keluar</p>
          <p className="mt-1 num text-xl font-semibold text-[#065F46]">{formatRp(stats.totalTransfer)}</p>
        </div>
        <div className="bg-gradient-to-br from-[#EFF6FF] to-white border border-[#BFDBFE] rounded-xl p-4">
          <p className="text-xs font-semibold text-[#1D4ED8]">Total Tambahan Hak (+)</p>
          <p className="mt-1 num text-xl font-semibold text-[#1E3A8A]">{formatRp(stats.totalAdd)}</p>
        </div>
        <div className="bg-gradient-to-br from-[#FFF1F2] to-white border border-[#FECDD3] rounded-xl p-4">
          <p className="text-xs font-semibold text-[#BE123C]">Total Pengurangan (-)</p>
          <p className="mt-1 num text-xl font-semibold text-[#9F1239]">{formatRp(stats.totalSub)}</p>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari penerima, bank, rekening..."
              className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          <select
            value={recipientFilter}
            onChange={(e) => setRecipientFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium bg-white border border-[#CBD5E1] rounded-lg text-[#334155] focus:border-[#0D9488] focus:outline-none"
          >
            <option value="all">Semua Penerima</option>
            {recipients.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-[#EAECEF] rounded-lg">
            {[
              { id: 'all', label: 'Semua' },
              { id: 'transfer', label: 'Transfer' },
              { id: 'adjustment_add', label: 'Tambahan' },
              { id: 'adjustment_sub', label: 'Potongan' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTypeFilter(t.id as 'all' | TransferEntryType)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  typeFilter === t.id ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFB] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor CSV
          </button>
          <button
            onClick={() => onAdd('transfer')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Catat Transfer
          </button>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-[#334155]">
              {transfers.length === 0
                ? 'Belum ada riwayat transfer atau penyesuaian di bulan ini'
                : 'Tidak ada catatan yang cocok dengan filter'}
            </p>
            <p className="text-xs text-[#64748B] mt-1">
              Catat setiap pencairan beserta rekening tujuan dan tanggal transfer agar pembukuan selalu rapi.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                onClick={() => onAdd('transfer')}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-lg transition-colors cursor-pointer"
              >
                Catat Transfer Pertama
              </button>
              <button
                onClick={() => onAdd('adjustment_add')}
                className="px-4 py-2 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F1F5FA] rounded-lg transition-colors cursor-pointer"
              >
                Tambah Penyesuaian (+ / -)
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[880px]">
              <thead>
                <tr className="bg-[#E0F2FE] border-b border-[#BAE6FD] text-xs font-semibold text-[#0C4A6E]">
                  <th className="text-left px-5 py-3 whitespace-nowrap">Tanggal</th>
                  <th className="text-left px-3 py-3 whitespace-nowrap">Penerima</th>
                  <th className="text-left px-3 py-3 whitespace-nowrap">Jenis</th>
                  <th className="text-left px-3 py-3 whitespace-nowrap">Sumber Dapur</th>
                  <th className="text-left px-3 py-3 whitespace-nowrap">Tujuan Transfer</th>
                  <th className="text-left px-3 py-3">Catatan</th>
                  <th className="text-right px-3 py-3 whitespace-nowrap">Nominal</th>
                  <th className="text-right px-5 py-3 whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F5]">
                {filtered.map((tx) => {
                  const meta = TYPE_META[tx.entryType];
                  const destLine =
                    tx.entryType === 'transfer'
                      ? [tx.destinationBank, tx.destinationAccount].filter(Boolean).join(' · ')
                      : 'Penyesuaian hak';
                  return (
                    <tr key={tx.id} className="hover:bg-[#F8FAFB] transition-colors">
                      <td className="px-5 py-3 text-xs text-[#334155] whitespace-nowrap">
                        {formatDateLong(tx.transferDate)}
                      </td>
                      <td className="px-3 py-3 font-medium text-[#0F172A] whitespace-nowrap">
                        {tx.recipientName}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded ${meta.bgClass} ${meta.colorClass}`}>{meta.label}</span>
                      </td>
                      <td className="px-3 py-3 text-xs text-[#475569] whitespace-nowrap">
                        {kitchenNameMap[tx.kitchenScope] ?? tx.kitchenScope}
                      </td>
                      <td className="px-3 py-3 text-xs text-[#334155]">
                        <p className="num font-medium">{destLine || '—'}</p>
                        {tx.entryType === 'transfer' && tx.destinationName && (
                          <p className="text-[#64748B]">a.n. {tx.destinationName}</p>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs text-[#64748B] max-w-[220px] truncate" title={tx.note}>
                        {tx.note || '—'}
                      </td>
                      <td className={`px-3 py-3 text-right num font-semibold whitespace-nowrap ${meta.colorClass}`}>
                        {meta.prefix}
                        {formatRp(tx.amount, false)}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        {confirmDeleteId === tx.id ? (
                          <div className="inline-flex items-center gap-2 text-xs">
                            <button
                              onClick={async () => {
                                await onDelete(tx.id);
                                setConfirmDeleteId(null);
                              }}
                              className="text-[#B91C1C] font-semibold hover:underline cursor-pointer"
                            >
                              Hapus
                            </button>
                            <button
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-[#64748B] hover:underline cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => onEdit(tx)}
                              className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md transition-colors cursor-pointer"
                              aria-label="Ubah transaksi"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setConfirmDeleteId(tx.id)}
                              className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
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
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
