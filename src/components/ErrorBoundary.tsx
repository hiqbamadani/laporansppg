import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Terjadi kesalahan aplikasi.' };
  }

  componentDidCatch(error: Error): void {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let readable = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string; path?: string };
        if (parsed.error) {
          readable = `${parsed.error}${parsed.path ? ` (${parsed.operationType ?? ''} ${parsed.path})` : ''}`;
        }
      } catch {
        // leave readable as-is
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F6F7F9] p-6">
          <div className="max-w-lg w-full bg-white border border-[#E2E6EC] rounded-xl p-8">
            <h1 className="text-xl font-semibold text-[#0F172A]">Terjadi Gangguan Sistem</h1>
            <p className="mt-2 text-sm text-[#475569] leading-relaxed">
              Aplikasi mengalami kesalahan saat memuat atau menyimpan data ke database.
            </p>
            <div className="mt-4 p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-mono text-[#991B1B] break-all">
              {readable}
            </div>
            <button
              onClick={() => window.location.reload()}
              className="mt-6 px-4 py-2 text-sm font-medium text-white bg-[#0F5C46] rounded-lg hover:bg-[#0B4736] transition-colors cursor-pointer"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
