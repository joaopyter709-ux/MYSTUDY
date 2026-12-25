import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { FinanceDataset } from '../domain/models.ts';
import { useFirebaseAuth } from '../lib/firebaseAuthContext.tsx';
import { AdvancedDiagnostics } from './AdvancedDiagnostics.tsx';

interface SecurityOverviewResponse {
  verifiedActive: Array<{ id: string; label: string; active: boolean }>;
  externalConfiguration: {
    authProviderConfigured: boolean;
    tokenEncryptionKeyConfigured: boolean;
    openFinanceProviderConfigured: boolean;
    rlsMigrationReady: boolean;
    rlsAppliedInCloud: boolean;
    mfaTotpActive: boolean;
    remoteSessionRevocationActive: boolean;
    encryptedCloudBackupsActive: boolean;
  };
  requiredEnvVars: Array<{ name: string; configured: boolean; scope: string }>;
  checkedAt: string;
}

interface SecurityEventItem {
  id: string;
  timestamp: string;
  event: string;
  severity: 'info' | 'warning' | 'high';
  clientRef: string;
  route: string;
  method: string;
  statusCode: number;
  summary: string;
}

interface SettingsArchitectureViewProps {
  dataset: FinanceDataset;
  inactivityMinutes: number;
  focusPrivacy?: boolean;
  onInactivityMinutesChange: (minutes: number) => void;
  onLockScreenNow: () => void;
  onToggleHideBalances: () => void;
  onResetDemoData: () => void;
  onWipeAllData: () => void;
  onExportBackup: () => void;
}

const FIRESTORE_RULES_COLLECTIONS = [
  {
    name: 'users/{userId}',
    policy: 'isVerifiedOwner(userId)',
    note: 'Documento raiz sem PII; atua como Master Gate das subcoleções.',
  },
  {
    name: 'users/{userId}/private/profile',
    policy: 'isOwner(userId) apenas',
    note: 'PII isolada (e-mail e nome), inacessível para outros usuários.',
  },
  {
    name: 'users/{userId}/settings/preferences',
    policy: 'isVerifiedOwner(userId)',
    note: 'Preferências de privacidade e período padrão do painel.',
  },
  {
    name: 'users/{userId}/accounts/{accountId}',
    policy: 'ownerId == auth.uid + schema estrito',
    note: 'Zero senhas, PINs ou credenciais bancárias permitidas.',
  },
  {
    name: 'users/{userId}/transactions/{txId}',
    policy: 'ownerId + exists(accountId)',
    note: 'Impede lançamentos órfãos ou vínculo a contas de terceiros.',
  },
  {
    name: 'users/{userId}/savingsGoals/{goalId}',
    policy: 'ownerId + exists(accountId)',
    note: 'Metas e reservas isoladas por proprietário.',
  },
  {
    name: 'users/{userId}/bills/{billId}',
    policy: 'ownerId + optional exists(accountId)',
    note: 'Contas a pagar e passivos isolados por proprietário.',
  },
  {
    name: 'users/{userId}/history/{snapshotId}',
    policy: 'ownerId == auth.uid',
    note: 'Snapshots mensais de evolução patrimonial.',
  },
  {
    name: 'users/{userId}/openFinanceConnections/{id}',
    policy: 'sem tokens / revoked terminal',
    note: 'Apenas metadados não secretos; tokens ficam só no servidor.',
  },
];

function formatEventTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(d);
}

export function SettingsArchitectureView({
  dataset,
  inactivityMinutes,
  focusPrivacy = false,
  onInactivityMinutesChange,
  onLockScreenNow,
  onToggleHideBalances,
  onResetDemoData,
  onWipeAllData,
  onExportBackup,
}: SettingsArchitectureViewProps) {
  const { authReady, user, authBusy, signInWithGoogle, signOutUser } = useFirebaseAuth();
  const [overview, setOverview] = useState<SecurityOverviewResponse | null>(null);
  const [events, setEvents] = useState<SecurityEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);

  const loadSecurityData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [ovRes, evRes] = await Promise.all([
        fetch('/api/security/overview', { headers: { Accept: 'application/json' } }),
        fetch('/api/security/events?limit=15', { headers: { Accept: 'application/json' } }),
      ]);
      if (!ovRes.ok || !evRes.ok) {
        throw new Error('Não foi possível consultar a postura de segurança do servidor.');
      }
      const ovJson = (await ovRes.json()) as SecurityOverviewResponse;
      const evJson = (await evRes.json()) as { events: SecurityEventItem[] };
      setOverview(ovJson);
      setEvents(evJson.events ?? []);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Erro ao consultar o backend de segurança.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSecurityData();
  }, [loadSecurityData]);

  useEffect(() => {
    if (!focusPrivacy) return;
    document.getElementById('privacy-security')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focusPrivacy]);

  const pendingItems = overview
    ? [
        {
          label: 'Login individual com Google (Firebase Auth)',
          ready: overview.externalConfiguration.authProviderConfigured,
        },
        {
          label: 'Regras de isolamento publicadas no Firestore (firestore.rules)',
          ready: overview.externalConfiguration.rlsAppliedInCloud,
        },
        {
          label: 'Credenciais Pluggy Open Finance no servidor',
          ready: overview.externalConfiguration.openFinanceProviderConfigured,
        },
        {
          label: 'MFA com aplicativo autenticador (TOTP)',
          ready: overview.externalConfiguration.mfaTotpActive,
        },
        {
          label: 'Encerramento remoto de sessões ativas em nuvem',
          ready: overview.externalConfiguration.remoteSessionRevocationActive,
        },
        {
          label: 'Backups automáticos criptografados externos',
          ready: overview.externalConfiguration.encryptedCloudBackupsActive,
        },
      ]
    : [];

  return (
    <div className="space-y-5 animate-fade-slide">
      {/* Live Security Posture Header */}
      <section className="balance-card-gradient rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[12.5px] text-[#9BB3AA]">
            <ShieldCheck className="w-4 h-4 text-[#16C784]" />
            <span>Camada avançada de segurança · Verificação real</span>
          </div>
          <h2 className="text-[22px] sm:text-[25px] font-bold text-[#F2F7F5] tracking-tight mt-1">
            Segurança em várias camadas
          </h2>
          <p className="text-[13px] text-[#93ACA3] mt-1 max-w-2xl leading-relaxed">
            {user
              ? `Sessão autenticada com ${user.email ?? 'Google'}. Seus dados são salvos exclusivamente no seu espaço isolado no Firestore (nunca no localStorage).`
              : 'Você está no modo de visualização em memória com dados fictícios. Entre com sua conta Google para salvar seus registros isoladamente no Firestore.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={() => void signOutUser()}
              disabled={authBusy}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#211515] hover:bg-[#2C1B1B] border border-[#442929] text-[#F5DADA] text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <LogOut className="w-4 h-4 text-[#E67C7C]" />
              Sair da conta
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={authBusy || !authReady}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#16C784] hover:bg-[#19D88F] text-[#071510] text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              {authBusy ? 'Entrando...' : 'Entrar com Google'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadSecurityData()}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#182822] hover:bg-[#1E352C] border border-[#28483C] text-[#E6F5EF] text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 text-[#16C784] ${loading ? 'animate-spin' : ''}`} />
            Reverificar
          </button>
        </div>
      </section>

      {loadError && (
        <div className="rounded-2xl bg-[#211515] border border-[#4A2929] p-4 text-[13px] text-[#F5DADA] flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-[#E67C7C] shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Privacy & Session Lock Controls */}
      <section
        id="privacy-security"
        className="bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6 scroll-mt-24"
      >
        <div className="flex items-center gap-2.5 mb-4">
          <Clock className="w-4 h-4 text-[#16C784]" />
          <h3 className="text-[16px] font-semibold text-[#F2F7F5]">
            Privacidade e bloqueio por inatividade
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={onToggleHideBalances}
            className="flex items-center justify-between gap-3 p-4 rounded-xl bg-[#18201E] border border-[#232F2B] hover:border-[#2F443D] text-left transition-colors cursor-pointer"
          >
            <div>
              <p className="text-[13.5px] font-medium text-[#F2F7F5]">Ocultar valores</p>
              <p className="text-[12px] text-[#7B8E88] mt-0.5">
                {dataset.preferences.hideBalances ? 'Valores protegidos' : 'Valores visíveis'}
              </p>
            </div>
            {dataset.preferences.hideBalances ? (
              <EyeOff className="w-4 h-4 text-[#16C784] shrink-0" />
            ) : (
              <Eye className="w-4 h-4 text-[#8FA19B] shrink-0" />
            )}
          </button>

          <div className="p-4 rounded-xl bg-[#18201E] border border-[#232F2B] flex flex-col justify-between gap-2">
            <label htmlFor="idle-timeout" className="text-[12.5px] text-[#8FA19B]">
              Bloqueio automático da tela
            </label>
            <select
              id="idle-timeout"
              value={inactivityMinutes}
              onChange={(e) => onInactivityMinutesChange(Number(e.target.value))}
              className="bg-[#101413] border border-[#26322E] rounded-lg px-2.5 py-1.5 text-[13px] text-[#F2F7F5] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
            >
              <option value={5}>Após 5 minutos</option>
              <option value={15}>Após 15 minutos</option>
              <option value={30}>Após 30 minutos</option>
            </select>
          </div>

          <button
            type="button"
            onClick={onLockScreenNow}
            className="flex items-center justify-between gap-3 p-4 rounded-xl bg-[#18201E] border border-[#232F2B] hover:border-[#2F443D] text-left transition-colors cursor-pointer"
          >
            <div>
              <p className="text-[13.5px] font-medium text-[#F2F7F5]">Bloquear agora</p>
              <p className="text-[12px] text-[#7B8E88] mt-0.5">Oculta painel imediatamente</p>
            </div>
            <Lock className="w-4 h-4 text-[#16C784] shrink-0" />
          </button>

          <button
            type="button"
            onClick={onExportBackup}
            className="flex items-center justify-between gap-3 p-4 rounded-xl bg-[#18201E] border border-[#232F2B] hover:border-[#2F443D] text-left transition-colors cursor-pointer"
          >
            <div>
              <p className="text-[13.5px] font-medium text-[#F2F7F5]">Exportar JSON</p>
              <p className="text-[12px] text-[#7B8E88] mt-0.5">Cópia manual local</p>
            </div>
            <Download className="w-4 h-4 text-[#16C784] shrink-0" />
          </button>
        </div>

        {/* Reset / Wipe Row */}
        <div className="mt-4 pt-4 border-t border-[#1E2624] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={onResetDemoData}
            className="inline-flex items-center gap-2 text-[13px] font-medium text-[#9BB0A9] hover:text-[#F2F7F5] transition-colors cursor-pointer self-start"
          >
            <RotateCcw className="w-4 h-4" />
            Restaurar dados fictícios iniciais
          </button>

          {!confirmWipe ? (
            <button
              type="button"
              onClick={() => setConfirmWipe(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#442929] bg-[#211515] hover:bg-[#2C1B1B] text-[#E67C7C] text-[12.5px] font-medium transition-colors cursor-pointer self-start sm:self-auto"
            >
              <Trash2 className="w-4 h-4" />
              Excluir todos os dados da sessão
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12.5px] text-[#E67C7C]">Confirmar exclusão?</span>
              <button
                type="button"
                onClick={() => {
                  onWipeAllData();
                  setConfirmWipe(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#C94F4F] text-white text-[12.5px] font-semibold cursor-pointer"
              >
                Sim, apagar
              </button>
              <button
                type="button"
                onClick={() => setConfirmWipe(false)}
                className="px-3 py-1.5 rounded-lg border border-[#2A3632] text-[#B8CAC3] text-[12.5px] cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Active Code Protections vs Pending Cloud Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <section className="xl:col-span-6 bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6">
          <div className="flex items-center gap-2.5 mb-4">
            <CheckCircle2 className="w-4 h-4 text-[#16C784]" />
            <h3 className="text-[16px] font-semibold text-[#F2F7F5]">
              Proteções ativas no código
            </h3>
          </div>

          <ul className="divide-y divide-[#1E2624]">
            {(overview?.verifiedActive ?? []).map((item) => (
              <li key={item.id} className="py-2.5 flex items-start gap-2.5 text-[13px]">
                <CheckCircle2 className="w-4 h-4 text-[#16C784] shrink-0 mt-0.5" />
                <span className="text-[#CFE0DA] leading-snug">{item.label}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="xl:col-span-6 bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6">
          <div className="flex items-center gap-2.5 mb-4">
            <AlertTriangle className="w-4 h-4 text-[#22B8CF]" />
            <h3 className="text-[16px] font-semibold text-[#F2F7F5]">
              Dependente de provedor externo (não simulado)
            </h3>
          </div>

          <ul className="divide-y divide-[#1E2624]">
            {pendingItems.map((item) => (
              <li
                key={item.label}
                className="py-2.5 flex items-center justify-between gap-3 text-[13px]"
              >
                <span className="text-[#C2D2CC]">{item.label}</span>
                <span
                  className={`text-[12px] font-medium whitespace-nowrap ${
                    item.ready ? 'text-[#16C784]' : 'text-[#8FA19B]'
                  }`}
                >
                  {item.ready ? 'Ativo' : 'Pendente'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <AdvancedDiagnostics description="Eventos do servidor, caminhos internos e regras técnicas de isolamento. Nada aqui altera seus saldos ou conexões.">
        <section>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-[16px] font-semibold text-[#F2F7F5]">
                Eventos recentes de segurança (servidor)
              </h3>
              <p className="text-[12.5px] text-[#7B8E88] mt-0.5">
                Registro sanitizado: nunca armazena saldos, contas, senhas, tokens ou IPs brutos.
              </p>
            </div>
          </div>

          {events.length === 0 ? (
            <p className="text-[13px] text-[#7B8E88] py-4">Nenhum evento registrado ainda.</p>
          ) : (
            <div className="divide-y divide-[#1E2624]">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[12.5px]"
                >
                  <div className="min-w-0">
                    <p className="text-[#E6F0EC] font-medium truncate">{ev.summary}</p>
                    <p className="text-[#72857F] font-mono text-[11.5px] mt-0.5">
                      {ev.method} {ev.route} · HTTP {ev.statusCode} · origem #{ev.clientRef}
                    </p>
                  </div>
                  <span className="text-[#8FA19B] tabular-nums shrink-0">
                    {formatEventTime(ev.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="flex items-center gap-2.5 mb-1">
            <Database className="w-4 h-4 text-[#16C784]" />
            <h3 className="text-[16px] font-semibold text-[#F2F7F5]">
              Regras de isolamento no Firestore
            </h3>
          </div>
          <p className="text-[12.5px] text-[#7B8E88] mb-4">
            Publicadas via <code className="font-mono text-[#CFE0DA]">firestore.rules</code> com
            validação estrita de chaves, tempo do servidor e isolamento por usuário.
          </p>

          <div className="divide-y divide-[#1E2624]">
            {FIRESTORE_RULES_COLLECTIONS.map((table) => (
              <div
                key={table.name}
                className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-2"
              >
                <div>
                  <p className="font-mono text-[13px] font-medium text-[#16C784]">{table.name}</p>
                  <p className="text-[12.5px] text-[#8FA19B] mt-0.5">{table.note}</p>
                </div>
                <span className="font-mono text-[11.5px] text-[#B8CAC3] whitespace-nowrap">
                  {table.policy}
                </span>
              </div>
            ))}
          </div>
        </section>

        {overview?.requiredEnvVars && overview.requiredEnvVars.length > 0 && (
          <section>
            <h3 className="text-[15px] font-semibold text-[#F2F7F5] mb-2">Variáveis de ambiente</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {overview.requiredEnvVars.map((item) => (
                <div
                  key={item.name}
                  className="rounded-xl bg-[#101413] border border-[#202826] px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <code className="font-mono text-[12px] text-[#16C784] truncate">{item.name}</code>
                  <span className="text-[11.5px] text-[#7B8E88] whitespace-nowrap">
                    {item.configured ? 'Definida' : 'Pendente'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </AdvancedDiagnostics>

      {/* Encrypted Backup & Recovery Policy */}
      <section className="bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2.5 mb-4">
          <HardDrive className="w-4 h-4 text-[#22B8CF]" />
          <h3 className="text-[16px] font-semibold text-[#F2F7F5]">
            Política de backup criptografado e recuperação
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[12.5px] text-[#8FA19B] leading-relaxed">
          <div className="p-4 rounded-xl bg-[#18201E] border border-[#222E2A]">
            <p className="text-[#F2F7F5] font-semibold mb-1">Criptografia e acesso</p>
            <p>
              Backups do banco em nuvem devem ser criptografados com AES-256 e armazenados em bucket
              isolado, acessível apenas por conta administrativa dedicada com MFA.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#18201E] border border-[#222E2A]">
            <p className="text-[#F2F7F5] font-semibold mb-1">Exclusão vs. retenção</p>
            <p>
              Excluir a conta remove os registros ativos imediatamente em cascata. Backups rotativos
              (30 dias) expiram pela política de retenção e não devem ser confundidos com dados vivos.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[#18201E] border border-[#222E2A]">
            <p className="text-[#F2F7F5] font-semibold mb-1">Procedimento de restauração</p>
            <p>
              Restaurações ocorrem sempre em ambiente isolado de validação, verificando integridade,
              políticas RLS e reaplicando exclusões solicitadas antes de promover para produção.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
