import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { Kitchen, Recipient, RecipientSummary, TransferEntryType, TransferLog } from '../types/sppg';
import { formatMonthLabel, formatRp, getTodayStr, parseNumericInput } from '../lib/format';

interface TransferModalProps {
  open: boolean;
  monthKey: string;
  kitchens: Kitchen[];
  recipients: Recipient[];
  summaries: RecipientSummary[];
  editing?: TransferLog | null;
  defaultRecipientId?: string;
  defaultEntryType?: TransferEntryType;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    monthKey: string;
    transferDate: string;
    recipientId: string;
    recipientName: string;
    kitchenScope: string;
    entryType: TransferEntryType;
    amount: number;
    destinationBank: string;
    destinationAccount: string;
    destinationName: string;
    note: string;
  }) => Promise<void>;
}

const ENTRY_TYPE_OPTIONS: { value: TransferEntryType; label: string; desc: string }[] = [
  { value: 'transfer', label: 'Transfer Keluar', desc: 'Pencairan dana yang sudah ditransfer' },
  { value: 'adjustment_add', label: 'Tambahan Hak (+)', desc: 'Bonus, reimburse, atau koreksi tambah' },
  { value: 'adjustment_sub', label: 'Pengurangan (-)', desc: 'Potongan kasbon atau koreksi kurang' },
];

export function TransferModal({
  open,
  monthKey,
  kitchens,
  recipients,
  summaries,
  editing,
  defaultRecipientId,
  defaultEntryType = 'transfer',
  onClose,
  onSave,
}: TransferModalProps) {
  const [entryType, setEntryType] = useState<TransferEntryType>(defaultEntryType);
  const [recipientId, setRecipientId] = useState('');
  const [kitchenScope, setKitchenScope] = useState('all');
  const [transferDate, setTransferDate] = useState(getTodayStr());
  const [amountInput, setAmountInput] = useState('');
  const [destinationBank, setDestinationBank] = useState('');
  const [destinationAccount, setDestinationAccount] = useState('');
  const [destinationName, setDestinationName] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editing) {
      setEntryType(editing.entryType);
      setRecipientId(editing.recipientId);
      setKitchenScope(editing.kitchenScope);
      setTransferDate(editing.transferDate);
      setAmountInput(formatRp(editing.amount, false));
      setDestinationBank(editing.destinationBank);
      setDestinationAccount(editing.destinationAccount);
      setDestinationName(editing.destinationName);
      setNote(editing.note);
    } else {
      const targetRecId = defaultRecipientId || recipients[0]?.id || '';
      const rec = recipients.find((r) => r.id === targetRecId);
      setEntryType(defaultEntryType);
      setRecipientId(targetRecId);
      setKitchenScope('all');
      setTransferDate(getTodayStr());
      setDestinationBank(rec?.bankName ?? '');
      setDestinationAccount(rec?.accountNumber ?? '');
      setDestinationName(rec?.accountHolder || rec?.name || '');
      setNote('');

      const sum = summaries.find((s) => s.recipient.id === targetRecId);
      if (defaultEntryType === 'transfer' && sum && sum.remaining > 0) {
        setAmountInput(formatRp(sum.remaining, false));
      } else {
        setAmountInput('');
      }
    }
  }, [open, editing, defaultRecipientId, defaultEntryType, recipients, summaries]);

  const getScopedStats = (sum: RecipientSummary | undefined, scope: string) => {
    if (!sum) {
      return { net: 0, transferred: 0, remaining: 0 };
    }
    if (scope === 'all') {
      return {
        net: sum.netEntitlement,
        transferred: sum.transferred,
        remaining: sum.remaining,
      };
    }
    const part = sum.byKitchen[scope];
    if (!part) {
      return { net: 0, transferred: 0, remaining: 0 };
    }
    const net = part.share + part.adjustmentAdd - part.adjustmentSub;
    return {
      net,
      transferred: part.transferred,
      remaining: part.remaining,
    };
  };

  const applyAutoAmount = (targetRecId: string, scope: string, type: TransferEntryType) => {
    if (type !== 'transfer') return;
    const sum = summaries.find((s) => s.recipient.id === targetRecId);
    const { remaining } = getScopedStats(sum, scope);
    setAmountInput(remaining > 0 ? formatRp(remaining, false) : '');
  };

  const selectedSummary = useMemo(
    () => summaries.find((s) => s.recipient.id === recipientId),
    [summaries, recipientId],
  );

  const scopedStats = useMemo(
    () => getScopedStats(selectedSummary, kitchenScope),
    [selectedSummary, kitchenScope],
  );

  const selectedScopeLabel =
    kitchenScope === 'all'
      ? 'Semua Dapur'
      : kitchens.find((k) => k.id === kitchenScope)?.name ?? kitchenScope;

  const handleEntryTypeChange = (newType: TransferEntryType) => {
    setEntryType(newType);
    if (!editing && newType === 'transfer') {
      applyAutoAmount(recipientId, kitchenScope, newType);
    }
  };

  const handleRecipientChange = (newId: string) => {
    setRecipientId(newId);
    const rec = recipients.find((r) => r.id === newId);
    if (rec && !editing) {
      setDestinationBank(rec.bankName || '');
      setDestinationAccount(rec.accountNumber || '');
      setDestinationName(rec.accountHolder || rec.name || '');
      applyAutoAmount(newId, kitchenScope, entryType);
    }
  };

  const handleKitchenScopeChange = (newScope: string) => {
    setKitchenScope(newScope);
    if (!editing) {
      applyAutoAmount(recipientId, newScope, entryType);
    }
  };

  const handleFillRemaining = () => {
    if (scopedStats.remaining > 0) {
      setAmountInput(formatRp(scopedStats.remaining, false));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseNumericInput(amountInput);
    const rec = recipients.find((r) => r.id === recipientId);
    if (!rec) {
      setError('Pilih penerima terlebih dahulu.');
      return;
    }
    if (numericAmount <= 0) {
      setError('Nominal harus lebih dari Rp 0.');
      return;
    }
    if (!transferDate) {
      setError('Tanggal wajib diisi.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSave({
        id: editing?.id,
        monthKey: editing?.monthKey || monthKey,
        transferDate,
        recipientId: rec.id,
        recipientName: rec.name,
        kitchenScope,
        entryType,
        amount: numericAmount,
        destinationBank: entryType === 'transfer' ? destinationBank : '',
        destinationAccount: entryType === 'transfer' ? destinationAccount : '',
        destinationName: entryType === 'transfer' ? destinationName : '',
        note,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan transaksi.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 overflow-y-auto">
      <div
        className="w-full max-w-xl bg-white border border-[#E2E6EC] rounded-2xl overflow-hidden my-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="transfer-modal-title"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2E6EC]">
          <div>
            <h2 id="transfer-modal-title" className="text-lg font-semibold text-[#0F172A]">
              {editing ? 'Ubah Catatan Transaksi' : 'Catat Transfer / Penyesuaian'}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Periode laporan: {formatMonthLabel(editing?.monthKey || monthKey)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-5">
          {/* Entry Type Segmented Control */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#F1F5F9] rounded-lg">
            {ENTRY_TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleEntryTypeChange(opt.value)}
                className={`px-2 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  entryType === opt.value
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1.5">Penerima</label>
              <select
                value={recipientId}
                onChange={(e) => handleRecipientChange(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                required
              >
                {recipients.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1.5">Tanggal</label>
              <input
                type="date"
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                required
              />
            </div>
          </div>

          {/* Remaining entitlement quick info scoped to selected kitchen */}
          {selectedSummary && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#F0F9FF] border border-[#BAE6FD] text-xs">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[#334155]">
                <span className="font-semibold text-[#0369A1]">{selectedScopeLabel}:</span>
                <span>Hak bersih <strong className="num text-[#0F172A]">{formatRp(scopedStats.net)}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Sudah TF <strong className="num text-[#0F172A]">{formatRp(scopedStats.transferred)}</strong></span>
                <span aria-hidden="true">·</span>
                <span>
                  Sisa{' '}
                  <strong className={`num ${scopedStats.remaining > 0 ? 'text-[#B45309]' : 'text-[#047857]'}`}>
                    {formatRp(scopedStats.remaining)}
                  </strong>
                </span>
              </div>
              {entryType === 'transfer' && scopedStats.remaining > 0 && (
                <button
                  type="button"
                  onClick={handleFillRemaining}
                  className="text-xs font-semibold text-[#0F766E] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Isi sisa
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1.5">Nominal (Rp)</label>
              <input
                type="text"
                inputMode="numeric"
                value={amountInput}
                onChange={(e) => {
                  const n = parseNumericInput(e.target.value);
                  setAmountInput(n > 0 ? formatRp(n, false) : '');
                }}
                placeholder="Contoh: 5.000.000"
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white num text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1.5">Sumber Dapur</label>
              <select
                value={kitchenScope}
                onChange={(e) => handleKitchenScopeChange(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
              >
                <option value="all">Gabungan Semua Dapur</option>
                {kitchens.map((k) => (
                  <option key={k.id} value={k.id}>
                    Khusus Dapur {k.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {entryType === 'transfer' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1.5">Bank / Tujuan</label>
                <input
                  type="text"
                  value={destinationBank}
                  onChange={(e) => setDestinationBank(e.target.value)}
                  placeholder="BCA / BRI / Tunai"
                  maxLength={60}
                  className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1.5">No. Rekening</label>
                <input
                  type="text"
                  value={destinationAccount}
                  onChange={(e) => setDestinationAccount(e.target.value)}
                  placeholder="1234567890"
                  maxLength={60}
                  className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white num text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1.5">Atas Nama</label>
                <input
                  type="text"
                  value={destinationName}
                  onChange={(e) => setDestinationName(e.target.value)}
                  placeholder="Nama pemilik rek"
                  maxLength={100}
                  className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#334155] mb-1.5">
              Catatan {entryType === 'transfer' ? '(opsional)' : '(alasan tambahan / potongan)'}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                entryType === 'transfer'
                  ? 'Contoh: Pencairan tahap 1 (tgl 2-13 Nov)'
                  : entryType === 'adjustment_add'
                    ? 'Contoh: Tambahan transport / lembur'
                    : 'Contoh: Potongan kasbon sebelumnya'
              }
              maxLength={240}
              className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E2E6EC]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Catatan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
