import { useState } from 'react';
import { FileSpreadsheet, PlusCircle } from 'lucide-react';
import { initializeKoperasiWorkspace } from '../lib/koperasiSeed';
import { formatMonthLabel } from '../lib/format';

interface KoperasiEmptySetupProps {
  uid: string;
  kitchenIds: string[];
  currentMonthKey: string;
  onComplete: (targetMonthKey: string) => void;
}

export function KoperasiEmptySetup({
  uid,
  kitchenIds,
  currentMonthKey,
  onComplete,
}: KoperasiEmptySetupProps) {
  const [busy, setBusy] = useState<'sample' | 'blank' | null>(null);
  const [error, setError] = useState('');

  const handleInit = async (withSample: boolean) => {
    setBusy(withSample ? 'sample' : 'blank');
    setError('');
    try {
      await initializeKoperasiWorkspace(uid, kitchenIds, currentMonthKey, withSample);
      onComplete(withSample ? '2026-11' : currentMonthKey);
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Gagal menyiapkan data Koperasi.';
      try {
        const parsed = JSON.parse(msg) as { error?: string; path?: string };
        if (parsed.error) msg = `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
      } catch {
        // leave msg as-is
      }
      setError(msg);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto py-10 px-4">
      <div className="bg-white border border-[#E2E6EC] rounded-2xl p-8 sm:p-10">
        <p className="text-xs font-semibold text-[#4F46E5]">Pendapatan Koperasi</p>
        <h2 className="mt-2 text-2xl font-semibold text-[#0F172A] tracking-tight">
          Siapkan pembukuan Koperasi 3 dapur
        </h2>
        <p className="mt-2 text-sm text-[#475569] leading-relaxed">
          Catat pemasukan Koperasi, potongan operasional (persentase maupun nominal tetap seperti Maintenance Gedung/Sarpras), serta pembagian hasil (sharing) ke mitra seperti PAK HADI, PAK PIPIN, MITRA/P. LURAH, dan CSR.
        </p>

        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="border border-[#C7D2FE] rounded-xl p-6 flex flex-col justify-between bg-gradient-to-br from-[#EEF2FF] to-white">
            <div>
              <div className="w-10 h-10 rounded-lg bg-[#4F46E5]/15 flex items-center justify-center">
                <FileSpreadsheet className="w-5 h-5 text-[#4338CA]" />
              </div>
              <h3 className="mt-3 text-base font-semibold text-[#0F172A]">
                Muat Data Nov 2026
              </h3>
              <p className="mt-1.5 text-sm text-[#475569] leading-relaxed">
                Langsung masukkan Pemasukan Koperasi (Rp 106.936.663), 9 pos Operasional (Koperasi 10%, Insentif KA SPPG/AG/AK/Aslap, Maintenance, Tim Ops), dan sharing 4 mitra sesuai lampiran Anda.
              </p>
            </div>
            <button
              onClick={() => void handleInit(true)}
              disabled={busy !== null}
              className="mt-6 w-full py-2.5 px-4 bg-[#4F46E5] hover:bg-[#4338CA] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {busy === 'sample' ? 'Menyimpan...' : 'Gunakan Data Nov 2026'}
            </button>
          </div>

          <div className="border border-[#99F6E4] rounded-xl p-6 flex flex-col justify-between bg-gradient-to-br from-[#F0FDFA] to-white">
            <div>
              <div className="w-10 h-10 rounded-lg bg-[#0D9488]/15 flex items-center justify-center">
                <PlusCircle className="w-5 h-5 text-[#0F766E]" />
              </div>
              <h3 className="mt-3 text-base font-semibold text-[#0F172A]">
                Mulai Kosong ({formatMonthLabel(currentMonthKey)})
              </h3>
              <p className="mt-1.5 text-sm text-[#475569] leading-relaxed">
                Buat template 9 pos operasional standar, 4 mitra penerima, dan persentase sharing awal tanpa nominal pemasukan.
              </p>
            </div>
            <button
              onClick={() => void handleInit(false)}
              disabled={busy !== null}
              className="mt-6 w-full py-2.5 px-4 bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {busy === 'blank' ? 'Menyimpan...' : 'Mulai Kosong'}
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-5 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] break-all">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
