import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let readable = 'Ocorreu um erro inesperado ao acessar seus dados.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; path?: string };
      if (parsed?.error) {
        readable = parsed.error.includes('Quota exceeded')
          ? 'Limite diário gratuito do banco de dados atingido. A cota reinicia à meia-noite (horário do Pacífico).'
          : parsed.error.includes('Missing or insufficient permissions')
            ? 'Permissão negada pelas regras de segurança do banco de dados.'
            : parsed.error;
      }
    } catch {
      if (error.message && error.message.length < 180) {
        readable = error.message;
      }
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('MYBALANCE ErrorBoundary:', error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A0D0C] text-[#F2F7F5] flex items-center justify-center p-6">
          <div className="w-full max-w-[420px] rounded-2xl bg-[#141918] border border-[#24302C] p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#251616] border border-[#4A2929] text-[#E67C7C] mx-auto flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-[18px] font-semibold">Não foi possível continuar</h1>
              <p className="text-[13px] text-[#8FA19B] mt-1.5 leading-relaxed">
                {this.state.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#16C784] hover:bg-[#19D88F] text-[#071510] text-[13.5px] font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Tentar novamente
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
