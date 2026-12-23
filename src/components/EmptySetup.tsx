import { useState } from 'react';
import { FileSpreadsheet, PlusCircle } from 'lucide-react';
import { initializeWorkspace } from '../lib/seedData';
import { formatMonthLabel } from '../lib/format';

interface EmptySetupProps {
  uid: string;
  displayName: string;
  currentMonthKey: string;
  onComplete: (targetMonthKey: string) => void;
}

export function EmptySetup({ uid, displayName, currentMonthKey, onComplete }: EmptySetupProps) {
  const [busy, setBusy] = useState<'sample' | 'blank' | null>(null);
  const [error, setError] = useState('');

  const handleInit = async (withSample: boolean) => {
    setBusy(withSample ? 'sample' : 'blank');
    setError('');
    try {
      await initializeWorkspace(uid, displayName, currentMonthKey, withSample);
      onComplete(withSample ? '2026-11' : currentMonthKey);
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Gagal menyiapkan ruang kerja.';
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
    <div className="max-w-3xl mx-auto py-12 px-4">
      <div className="bg-white border border-[#E2E6EC] rounded-2xl p-8 sm:p-10">
        <p className="text-xs font-medium text-[#0F5C46]">Pengaturan Awal</p>
        <h2 className="mt-2 text-2xl font-semibold text-[#0F172A] tracking-tight">
          Siapkan pembukuan 3 dapur Anda
        </h2>
        <p className="mt-2 text-sm text-[#475569] leading-relaxed">
          Pilih salah satu opsi berikut untuk mulai mengelola insentif harian, persentase bagi hasil, dan jadwal transfer untuk PAGU, NGASEM, dan TUGUREJO.
        </p>

        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="border border-[#E2E6EC] rounded-xl p-6 flex flex-col justify-between bg-[#F8FAFB]">
            <div>
              <FileSpreadsheet className="w-5 h-5 text-[#0F5C46]" />
              <h3 className="mt-3 text-base font-semibold text-[#0F172A]">
                Muat Data Nov 2026
              </h3>
              <p className="mt-1.5 text-sm text-[#475569] leading-relaxed">
                Langsung masukkan seluruh angka PM harian, persentase (21,36%, 41,64%, 5%, 2%, 25%, 20%, 5%), dan 3 dapur sesuai contoh laporan November 2026 Anda.
              </p>
            </div>
            <button
              onClick={() => void handleInit(true)}
              disabled={busy !== null}
              className="mt-6 w-full py-2.5 px-4 bg-[#0F5C46] hover:bg-[#0B4736] disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
            >
              {busy === 'sample' ? 'Menyimpan...' : 'Gunakan Data Nov 2026'}
            </button>
          </div>

          <div className="border border-[#E2E6EC] rounded-xl p-6 flex flex-col justify-between bg-white">
            <div>
              <PlusCircle className="w-5 h-5 text-[#475569]" />
              <h3 className="mt-3 text-base font-semibold text-[#0F172A]">
                Mulai Kosong ({formatMonthLabel(currentMonthKey)})
              </h3>
              <p className="mt-1.5 text-sm text-[#475569] leading-relaxed">
                Buat kerangka 3 dapur (PAGU, NGASEM, TUGUREJO) beserta daftar penerima dan persentase standar tanpa angka PM harian.
              </p>
            </div>
            <button
              onClick={() => void handleInit(false)}
              disabled={busy !== null}
              className="mt-6 w-full py-2.5 px-4 bg-white hover:bg-[#F1F5F9] border border-[#CBD5E1] disabled:opacity-60 text-[#0F172A] text-sm font-medium rounded-lg transition-colors cursor-pointer"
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
