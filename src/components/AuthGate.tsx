import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth';
import { auth, FIREBASE_PROJECT_ID, usernameToAuthEmail } from '../lib/firebase';
import { ArrowRight, BookOpenCheck, Calculator, Eye, EyeOff, Layers } from 'lucide-react';

type AuthMode = 'login' | 'register';

const USERNAME_RE = /^[a-z0-9._-]{3,40}$/;

function mapAuthError(code: string): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Username atau password salah.';
    case 'auth/email-already-in-use':
      return 'Username tersebut sudah terdaftar. Silakan masuk atau gunakan username lain.';
    case 'auth/weak-password':
      return 'Password minimal 6 karakter.';
    case 'auth/invalid-email':
      return 'Format username tidak valid. Gunakan huruf kecil, angka, titik, underscore, atau strip (min. 3 karakter).';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan gagal. Tunggu beberapa saat lalu coba lagi.';
    case 'auth/operation-not-allowed':
      return 'Provider Email/Password belum diaktifkan di Firebase Console.';
    default:
      return 'Gagal memproses akses masuk. Periksa koneksi Anda lalu coba lagi.';
  }
}

export function AuthGate() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [needsConsoleEnable, setNeedsConsoleEnable] = useState(false);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setNeedsConsoleEnable(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNeedsConsoleEnable(false);

    const cleanedUser = username.trim().toLowerCase();
    if (!cleanedUser.includes('@') && !USERNAME_RE.test(cleanedUser)) {
      setError('Username minimal 3 karakter (huruf, angka, titik, underscore, atau strip tanpa spasi).');
      return;
    }

    if (password.length < 6) {
      setError('Password minimal 6 karakter.');
      return;
    }

    if (mode === 'register' && password !== confirmPassword) {
      setError('Konfirmasi password tidak sama.');
      return;
    }

    const authEmail = usernameToAuthEmail(cleanedUser);
    setLoading(true);

    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, authEmail, password);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, authEmail, password);
        const label = displayName.trim() || cleanedUser;
        await updateProfile(cred.user, { displayName: label.slice(0, 100) });
      }
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/operation-not-allowed') {
        setNeedsConsoleEnable(true);
      }
      setError(mapAuthError(code));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F1F5FA] flex flex-col justify-center px-6 py-12">
      <div className="max-w-4xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 bg-white border border-[#E2E6EC] rounded-2xl overflow-hidden shadow-sm">
        {/* Left: Username & Password Form */}
        <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-between">
          <div>
            <p className="text-xs font-bold tracking-wide text-[#0D9488]">Laporan SPPG</p>
            <h1 className="mt-2.5 text-2xl sm:text-3xl font-semibold tracking-tight text-[#0F172A] leading-tight text-balance">
              Masuk ke buku kas 3 dapur
            </h1>
            <p className="mt-2 text-sm text-[#475569] leading-relaxed">
              Gunakan username dan password untuk mengelola insentif harian, persentase bagi hasil, serta riwayat transfer.
            </p>

            {/* Segmented Mode Switch */}
            <div className="mt-6 grid grid-cols-2 gap-1 p-1 bg-[#F1F5F9] rounded-lg max-w-xs">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  mode === 'login' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  mode === 'register' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Daftar Akun Baru
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4 max-w-md">
              <div>
                <label htmlFor="auth-username" className="block text-xs font-medium text-[#334155] mb-1.5">
                  Username
                </label>
                <input
                  id="auth-username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Contoh: pengelola_sppg"
                  className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                  required
                />
              </div>

              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-displayname" className="block text-xs font-medium text-[#334155] mb-1.5">
                    Nama Tampilan (opsional)
                  </label>
                  <input
                    id="auth-displayname"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Contoh: Admin Dapur"
                    maxLength={100}
                    className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-[#334155] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'login' ? 'Masukkan password' : 'Minimal 6 karakter'}
                    className="w-full h-10 pl-3 pr-10 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-confirm" className="block text-xs font-medium text-[#334155] mb-1.5">
                    Konfirmasi Password
                  </label>
                  <input
                    id="auth-confirm"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi password"
                    className="w-full h-10 px-3 rounded-lg border border-[#CBD5E1] bg-white text-sm text-[#0F172A] focus:border-[#0D9488] focus:outline-none"
                    required
                  />
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] space-y-2">
                  <p className="font-medium">{error}</p>
                  {needsConsoleEnable && (
                    <ol className="list-decimal list-inside space-y-1 text-[#7F1D1D] leading-relaxed">
                      <li>Buka Firebase Console untuk project <span className="font-mono font-semibold">{FIREBASE_PROJECT_ID}</span>.</li>
                      <li>Masuk ke menu <strong>Authentication</strong> &gt; <strong>Sign-in method</strong>.</li>
                      <li>Pilih <strong>Email/Password</strong>, aktifkan tombol <strong>Enable</strong>, lalu klik <strong>Save</strong>.</li>
                      <li>Kembali ke halaman ini dan klik tombol {mode === 'login' ? 'Masuk' : 'Daftar Akun'}.</li>
                    </ol>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
              >
                <span>
                  {loading
                    ? 'Memproses...'
                    : mode === 'login'
                      ? 'Masuk'
                      : 'Buat Akun'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          <p className="mt-6 pt-5 border-t border-[#E2E6EC] text-xs text-[#64748B]">
            Seluruh catatan dapur tersimpan pribadi pada akun Anda dan dapat dibuka kembali dari perangkat lain.
          </p>
        </div>

        {/* Right: Bright Summary Panel */}
        <div className="lg:col-span-5 bg-gradient-to-br from-[#F0FDFA] via-[#EFF6FF] to-[#FFF7ED] border-t lg:border-t-0 lg:border-l border-[#E2E6EC] text-[#1E293B] p-8 sm:p-10 flex flex-col justify-between">
          <div>
            <p className="text-xs font-bold text-[#0D9488]">Ringkasan Fitur</p>
            <div className="mt-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-[#CCFBF1] flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4 text-[#0F766E]" />
                </div>
                <p className="text-sm text-[#334155]">
                  <span className="font-semibold text-[#0F172A]">Rekap Harian 3 Dapur</span> — hitung otomatis bagian PAGU, NGASEM, dan TUGUREJO.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-[#DBEAFE] flex items-center justify-center shrink-0">
                  <Calculator className="w-4 h-4 text-[#1D4ED8]" />
                </div>
                <p className="text-sm text-[#334155]">
                  <span className="font-semibold text-[#0F172A]">Persentase Fleksibel</span> — ubah persentase, tambah atau hapus penerima kapan saja.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-[#FFEDD5] flex items-center justify-center shrink-0">
                  <BookOpenCheck className="w-4 h-4 text-[#C2410C]" />
                </div>
                <p className="text-sm text-[#334155]">
                  <span className="font-semibold text-[#0F172A]">Pelacakan Transfer</span> — catat tanggal, nominal, bank tujuan, tambahan &amp; potongan.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-[#CBD5E1]/70">
            <p className="text-xs font-medium text-[#475569]">Struktur 3 Dapur Standar</p>
            <div className="mt-3 space-y-2 text-xs">
              <div className="px-3 py-2 rounded-lg bg-white/85 border border-[#99F6E4] flex items-center justify-between">
                <span className="font-bold text-[#0F766E]">PAGU</span>
                <span className="text-[#334155]">6 penerima · Mega Lestari 25%</span>
              </div>
              <div className="px-3 py-2 rounded-lg bg-white/85 border border-[#BFDBFE] flex items-center justify-between">
                <span className="font-bold text-[#1D4ED8]">NGASEM</span>
                <span className="text-[#334155]">7 penerima · Lurah 20% · Saving 5%</span>
              </div>
              <div className="px-3 py-2 rounded-lg bg-white/85 border border-[#FED7AA] flex items-center justify-between">
                <span className="font-bold text-[#C2410C]">TUGUREJO</span>
                <span className="text-[#334155]">7 penerima · Lurah 20% · Saving 5%</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
