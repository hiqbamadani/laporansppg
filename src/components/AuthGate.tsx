import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { ArrowRight, BookOpenCheck, Calculator, Layers } from 'lucide-react';

export function AuthGate() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    setLoading(true);
    setError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      setError(msg.includes('popup-closed') ? 'Jendela masuk ditutup sebelum selesai.' : 'Gagal masuk. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col justify-center px-6 py-12">
      <div className="max-w-4xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 bg-white border border-[#E2E6EC] rounded-2xl overflow-hidden">
        <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium tracking-wide text-[#0F5C46]">Laporan SPPG</p>
            <h1 className="mt-3 text-3xl sm:text-4xl font-semibold tracking-tight text-[#0F172A] leading-tight text-balance">
              Catat insentif harian dan transfer 3 dapur dalam satu buku kas
            </h1>
            <p className="mt-4 text-[15px] text-[#475569] leading-relaxed max-w-lg">
              Kelola pendapatan PM harian untuk Pagu, Ngasem, dan Tugurejo, sesuaikan persentase bagi hasil kapan saja, serta pantau siapa saja yang sudah menerima transfer beserta nominal, rekening tujuan, dan tanggalnya.
            </p>

            <div className="mt-8 space-y-4">
              <div className="flex items-start gap-3">
                <Layers className="w-4 h-4 text-[#0F5C46] mt-0.5 shrink-0" />
                <p className="text-sm text-[#334155]">
                  <span className="font-medium text-[#0F172A]">Rekap Harian 3 Dapur</span> — hitung otomatis bagian per penerima sesuai tarif dan porsi masing-masing dapur.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <Calculator className="w-4 h-4 text-[#0F5C46] mt-0.5 shrink-0" />
                <p className="text-sm text-[#334155]">
                  <span className="font-medium text-[#0F172A]">Persentase Fleksibel</span> — ubah persentase, tambah atau hapus penerima, serta catat tambahan dan pengurangan manual.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <BookOpenCheck className="w-4 h-4 text-[#0F5C46] mt-0.5 shrink-0" />
                <p className="text-sm text-[#334155]">
                  <span className="font-medium text-[#0F172A]">Riwayat Transfer Jelas</span> — ketahui sisa hak yang belum dibayar agar tidak ada transfer ganda atau terlewat.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-[#E2E6EC]">
            <button
              onClick={handleLogin}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3 bg-[#0F5C46] hover:bg-[#0B4736] disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>{loading ? 'Menghubungkan...' : 'Masuk dengan Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            {error && <p className="mt-3 text-xs text-[#B91C1C]">{error}</p>}
            <p className="mt-3 text-xs text-[#64748B]">
              Seluruh catatan tersimpan pribadi di akun Google Anda dan dapat diakses dari perangkat mana saja.
            </p>
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#F8FAFB] border-t lg:border-t-0 lg:border-l border-[#E2E6EC] p-8 sm:p-10 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#64748B]">Ilustrasi Struktur Dapur</p>
            <div className="mt-5 divide-y divide-[#E2E6EC]">
              {[
                { name: 'PAGU', split: '6 penerima · Mega Lestari 25%', color: '#0F5C46', sample: 'Rp 91.362.000' },
                { name: 'NGASEM', split: '7 penerima · Pak Lurah 20% · Saving 5%', color: '#1D4E89', sample: 'Rp 100.956.000' },
                { name: 'TUGUREJO', split: '7 penerima · Pak Lurah 20% · Saving 5%', color: '#9A5B13', sample: 'Rp 111.090.000' },
              ].map((k) => (
                <div key={k.name} className="py-4 first:pt-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-semibold" style={{ color: k.color }}>
                      {k.name}
                    </span>
                    <span className="num text-sm font-medium text-[#0F172A]">{k.sample}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#64748B]">{k.split}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-[#E2E6EC]">
            <p className="text-xs text-[#64748B]">Contoh Total 1 Bulan (Nov 2026)</p>
            <p className="mt-1 num text-2xl font-semibold text-[#0F172A]">Rp 303.408.000</p>
            <p className="mt-1 text-xs text-[#475569]">151.704 PM × Rp 2.000 per PM</p>
          </div>
        </div>
      </div>
    </div>
  );
}
