import { useCallback, useEffect, useRef, useState } from 'react';
import { PluggyConnect } from 'pluggy-connect-sdk';
import {
  AlertCircle,
  Check,
  ExternalLink,
  Link2,
  Lock,
  LogIn,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { BankAccount, BankCategory, Transaction } from '../domain/models.ts';
import type { OpenFinanceConnectionRecord, OpenFinanceStatusResponse } from '../integrations/openFinance/types.ts';
import {
  fetchOpenFinanceStatus,
  OpenFinanceClientError,
  requestConnectToken,
  revokeOpenFinanceConnection,
} from '../integrations/openFinance/openFinanceClient.ts';
import { syncSingleOpenFinanceItem } from '../integrations/openFinance/syncAllConnections.ts';
import {
  ACTIVATION_STEPS,
  BENCHMARK_BANKS_OPEN_FINANCE,
  OPEN_FINANCE_PROVIDERS,
  TARGET_BANKS_OPEN_FINANCE,
} from '../integrations/openFinance/providersCatalog.ts';
import { BANK_CATEGORY_LABELS } from '../data/institutions.ts';
import { useFirebaseAuth } from '../lib/firebaseAuthContext.tsx';
import {
  deleteOpenFinanceConnectionDoc,
  loadOpenFinanceConnections,
  saveOpenFinanceConnectionDoc,
} from '../lib/firestoreRepository.ts';
import { formatDateBR } from '../utils/formatters.ts';
import { AdvancedDiagnostics } from './AdvancedDiagnostics.tsx';
import { BankBadge } from './BankBadge.tsx';

interface ConnectionsViewProps {
  ownerId: string;
  onNotify: (message: string) => void;
  onConnectionsChanged?: (connections: OpenFinanceConnectionRecord[]) => void;
  onSyncData?: (payload: {
    accounts: BankAccount[];
    creditCards?: import('../domain/models.ts').CreditCard[];
    cardPurchases?: import('../domain/models.ts').CardPurchase[];
    cardInstallments?: import('../domain/models.ts').CardInstallment[];
    transactions: Transaction[];
  }) => void;
}

export function ConnectionsView({
  ownerId,
  onNotify,
  onConnectionsChanged,
  onSyncData,
}: ConnectionsViewProps) {
  const { authReady, user, authBusy, authError, signInWithGoogle, getIdToken } = useFirebaseAuth();
  const onConnectionsChangedRef = useRef(onConnectionsChanged);
  onConnectionsChangedRef.current = onConnectionsChanged;

  const [status, setStatus] = useState<OpenFinanceStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Real authorized connections only — loaded from Firestore when authenticated.
  const [connections, setConnections] = useState<OpenFinanceConnectionRecord[]>([]);
  const [pendingBankId, setPendingBankId] = useState<string | null>(null);
  const [syncingItemId, setSyncingItemId] = useState<string | null>(null);
  const [importItemId, setImportItemId] = useState('');
  const [bankSearch, setBankSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | Exclude<BankCategory, 'other'>>('all');
  const [showAllBanks, setShowAllBanks] = useState(false);
  const [pluggyError, setPluggyError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    tone: 'info' | 'error';
    title: string;
    detail: string;
  } | null>(null);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    setStatusError(null);
    try {
      const response = await fetchOpenFinanceStatus();
      setStatus(response);
    } catch (err) {
      const message =
        err instanceof OpenFinanceClientError
          ? err.message
          : 'Não foi possível verificar o status do backend Open Finance.';
      setStatusError(message);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (!authReady) return;
    if (!user?.uid) {
      setConnections([]);
      return;
    }
    let active = true;
    void loadOpenFinanceConnections(user.uid)
      .then((records) => {
        if (active) {
          setConnections(records);
          onConnectionsChangedRef.current?.(records);
        }
      })
      .catch(() => {
        if (active) {
          setConnections([]);
          onConnectionsChangedRef.current?.([]);
        }
      });
    return () => {
      active = false;
    };
  }, [authReady, user?.uid]);

  const handleStartConnection = async (institutionId: string, institutionName: string) => {
    setFeedbackBanner(null);
    setPluggyError(null);

    if (!user) {
      setFeedbackBanner({
        tone: 'info',
        title: 'Faça login com Google para conectar seu banco',
        detail:
          'Por segurança, o backend exige sua sessão autenticada antes de gerar o token oficial do Open Finance.',
      });
      return;
    }

    setPendingBankId(institutionId);

    try {
      const idToken = await getIdToken();
      if (!idToken) {
        throw new OpenFinanceClientError(
          'AUTH_REQUIRED',
          'Sessão expirada. Faça login com sua conta Google novamente.',
          401
        );
      }

      const tokenPayload = await requestConnectToken({
        institutionId,
        idToken,
        oauthRedirectUri: window.location.origin,
      });

      const widgetToken = tokenPayload.accessToken ?? tokenPayload.connectToken;
      if (!widgetToken) {
        throw new Error('Token temporário de conexão não retornado pelo servidor.');
      }

      // Launches the official Pluggy Connect widget, which redirects directly to the bank's Open Finance app/site
      const pluggyConnect = new PluggyConnect({
        connectToken: widgetToken,
        language: 'pt',
        countries: ['BR'],
        includeSandbox: true,
        onSuccess: (itemData) => {
          const itemId = itemData?.item?.id;
          if (!itemId) return;
          const record: OpenFinanceConnectionRecord = {
            itemId,
            ownerId: user.uid,
            institutionId,
            provider: 'pluggy',
            status: 'active',
            consentExpiresAt: null,
            lastSyncedAt: new Date().toISOString(),
            authorizedAccountIds: [],
          };
          setConnections((prev) => {
            const exists = prev.some((c) => c.itemId === itemId);
            if (exists) return prev;
            const next = [record, ...prev];
            onConnectionsChangedRef.current?.(next);
            return next;
          });
          void saveOpenFinanceConnectionDoc(user.uid, record).catch(() => {
            // Connection remains visible in memory; user can retry sync on reload
          });
          setFeedbackBanner({
            tone: 'info',
            title: `Autorização concluída para ${institutionName}`,
            detail:
              'A instituição foi autorizada diretamente no ambiente oficial Open Finance. Clique em "Sincronizar" abaixo para importar saldos e movimentações.',
          });
          onNotify(`Conexão autorizada com ${institutionName}.`);
          void handleSyncItem(itemId);
        },
        onError: (err) => {
          const serialized = JSON.stringify(err, null, 2);
          setPluggyError(serialized);
          const isDuplicate = serialized.includes('ITEM_USER_ALREADY_EXISTS');
          setFeedbackBanner({
            tone: isDuplicate ? 'info' : 'error',
            title: isDuplicate
              ? `Esta conta já está conectada na Pluggy (${institutionName})`
              : `Falha no fluxo de autorização (${institutionName})`,
            detail: isDuplicate
              ? 'A Pluggy detectou que você já autorizou essa instituição antes. Role até "Já conectou no MeuPluggy? Sincronize pelo Item ID" logo abaixo e cole o Item ID existente para puxar os saldos sem duplicar conexões.'
              : 'Não foi possível concluir a autorização no ambiente bancário. Veja o detalhe técnico retornado pela Pluggy logo abaixo.',
          });
        },
        onClose: () => {
          setPendingBankId(null);
        },
      });

      await pluggyConnect.init();
    } catch (err) {
      if (
        err instanceof OpenFinanceClientError &&
        (err.code === 'AUTH_PROVIDER_REQUIRED' ||
          err.code === 'AUTH_REQUIRED' ||
          err.code === 'INVALID_SESSION')
      ) {
        setFeedbackBanner({
          tone: 'info',
          title: 'Login necessário para abrir seu banco',
          detail:
            'Entre com sua conta Google no botão acima para validar sua sessão e liberar o redirecionamento oficial ao banco.',
        });
      } else if (err instanceof OpenFinanceClientError && err.code === 'PROVIDER_NOT_CONFIGURED') {
        setFeedbackBanner({
          tone: 'info',
          title: 'Credenciais do provedor ainda não configuradas no servidor',
          detail:
            'Seu login já está ativo, mas o servidor ainda não está configurado para abrir o ambiente oficial do banco.',
        });
      } else {
        const message =
          err instanceof Error
            ? err.message
            : 'Falha ao iniciar fluxo de consentimento Open Finance.';
        setFeedbackBanner({
          tone: 'error',
          title: `Não foi possível iniciar conexão com ${institutionName}`,
          detail: message,
        });
      }
    } finally {
      setPendingBankId(null);
    }
  };

  const handleSyncItem = async (rawItemId: string) => {
    const cleanItemId = rawItemId.trim();
    setFeedbackBanner(null);
    setPluggyError(null);

    if (!user) {
      setFeedbackBanner({
        tone: 'info',
        title: 'Faça login com Google para sincronizar',
        detail: 'Sua sessão autenticada é obrigatória para consultar saldos e movimentações.',
      });
      return;
    }

    if (!/^[a-zA-Z0-9_-]{4,100}$/.test(cleanItemId)) {
      setFeedbackBanner({
        tone: 'error',
        title: 'Item ID inválido',
        detail: 'Cole apenas o identificador UUID retornado pela Pluggy.',
      });
      return;
    }

    setSyncingItemId(cleanItemId);
    try {
      const idToken = await getIdToken();
      if (!idToken) {
        throw new OpenFinanceClientError(
          'AUTH_REQUIRED',
          'Sessão expirada. Faça login com sua conta Google novamente.',
          401
        );
      }

      const result = await syncSingleOpenFinanceItem({
        uid: user.uid,
        itemId: cleanItemId,
        idToken,
      });

      setConnections((prev) => {
        const filtered = prev.filter((c) => c.itemId !== result.connection.itemId);
        const next = [result.connection, ...filtered];
        onConnectionsChanged?.(next);
        return next;
      });
      setImportItemId('');

      onSyncData?.({
        accounts: result.accounts,
        creditCards: result.creditCards,
        cardPurchases: result.cardPurchases,
        cardInstallments: result.cardInstallments,
        transactions: result.transactions,
      });

      setFeedbackBanner({
        tone: 'info',
        title: `Sincronização concluída (${result.connectorName})`,
        detail: `${result.accounts.length} conta(s) e ${result.transactions.length} movimentação(ões) sincronizada(s) com o painel e salvas no Firestore.`,
      });
      onNotify(
        `Sincronização concluída: ${result.accounts.length} conta(s) e ${result.transactions.length} movimentação(ões).`
      );
    } catch (err) {
      const message =
        err instanceof OpenFinanceClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Falha ao sincronizar dados com a Pluggy.';
      setPluggyError(JSON.stringify({ code: err instanceof OpenFinanceClientError ? err.code : 'SYNC_ERROR', message }, null, 2));
      setFeedbackBanner({
        tone: 'error',
        title: 'Não foi possível sincronizar este Item ID',
        detail: message,
      });
    } finally {
      setSyncingItemId(null);
    }
  };

  const handleReconnect = async (conn: OpenFinanceConnectionRecord) => {
    if (!user) {
      setFeedbackBanner({
        tone: 'info',
        title: 'Faça login com Google para reconectar',
        detail: 'A reconexão usa o mesmo fluxo oficial da Pluggy Connect.',
      });
      return;
    }
    setPendingBankId(conn.institutionId);
    setFeedbackBanner(null);
    try {
      const idToken = await getIdToken();
      if (!idToken) {
        throw new OpenFinanceClientError('AUTH_REQUIRED', 'Sessão expirada. Faça login novamente.', 401);
      }
      const tokenPayload = await requestConnectToken({
        institutionId: conn.institutionId,
        itemId: conn.itemId,
        idToken,
        oauthRedirectUri: window.location.origin,
      });
      const widgetToken = tokenPayload.accessToken ?? tokenPayload.connectToken;
      if (!widgetToken) throw new Error('Token temporário de reconexão não retornado.');
      const pluggyConnect = new PluggyConnect({
        connectToken: widgetToken,
        language: 'pt',
        countries: ['BR'],
        includeSandbox: true,
        updateItem: conn.itemId,
        onSuccess: () => {
          setFeedbackBanner({
            tone: 'info',
            title: 'Instituição reconectada',
            detail: 'O consentimento foi renovado. A sincronização vai buscar saldos e o histórico disponível.',
          });
          void handleSyncItem(conn.itemId);
        },
        onError: (err) => {
          setPluggyError(JSON.stringify(err, null, 2));
          setFeedbackBanner({
            tone: 'error',
            title: 'Não foi possível reconectar esta instituição',
            detail: 'Tente novamente no ambiente oficial do banco.',
          });
        },
        onClose: () => setPendingBankId(null),
      });
      await pluggyConnect.init();
    } catch (err) {
      setFeedbackBanner({
        tone: 'error',
        title: 'Falha ao iniciar a reconexão',
        detail: err instanceof Error ? err.message : 'Não foi possível abrir a Pluggy Connect.',
      });
      setPendingBankId(null);
    }
  };

  const handleRevoke = async (itemId: string) => {
    try {
      const idToken = await getIdToken();
      if (!idToken || !user) {
        setFeedbackBanner({
          tone: 'info',
          title: 'Login necessário',
          detail: 'Faça login com Google para revogar esta conexão.',
        });
        return;
      }
      await revokeOpenFinanceConnection(itemId, idToken);
      await deleteOpenFinanceConnectionDoc(user.uid, itemId).catch(() => {});
      setConnections((prev) => {
        const next = prev.filter((item) => item.itemId !== itemId);
        onConnectionsChanged?.(next);
        return next;
      });
      onNotify('Consentimento revogado com sucesso.');
    } catch (err) {
      const message =
        err instanceof OpenFinanceClientError
          ? err.message
          : 'Não foi possível revogar o consentimento.';
      setFeedbackBanner({
        tone: 'error',
        title: 'Falha ao revogar conexão',
        detail: message,
      });
    }
  };

  // Preserve prop usage cleanly when signed out
  void ownerId;

  const normalizedQuery = bankSearch
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const filteredBanks = TARGET_BANKS_OPEN_FINANCE.filter((bank) => {
    if (selectedCategory !== 'all' && bank.category !== selectedCategory) return false;
    if (!normalizedQuery) return true;
    const normalizedName = bank.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return normalizedName.includes(normalizedQuery) || bank.compeCode.includes(normalizedQuery);
  });

  const isDefaultCollapsedView = !normalizedQuery && selectedCategory === 'all';
  const visibleBanks =
    isDefaultCollapsedView && !showAllBanks ? filteredBanks.slice(0, 9) : filteredBanks;

  return (
    <div className="space-y-5 animate-fade-slide">
      {/* Real Backend Readiness Banner */}
      <section className="balance-card-gradient rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-[12.5px] text-[#9BB3AA]">
            <Link2 className="w-4 h-4 text-[#16C784] shrink-0" />
            <span>Open Finance Brasil · Arquitetura oficial</span>
          </div>
          <h2 className="text-[22px] sm:text-[25px] font-bold text-[#F2F7F5] tracking-tight leading-tight">
            {statusLoading
              ? 'Verificando servidor de integração...'
              : !user
                ? 'Faça login para liberar a conexão bancária'
                : status?.configured
                  ? 'Pronto para conectar ao seu banco'
                  : 'Login ativo · Conexão bancária ainda não liberada'}
          </h2>
          <p className="text-[13px] text-[#93ACA3] max-w-2xl leading-relaxed">
            {statusError
              ? statusError
              : !user
                ? 'O banco de dados e o login com Google estão ativos. Entre com sua conta Google para liberar o token seguro do Open Finance.'
                : status?.configured
                  ? `Sessão autenticada (${user.email ?? 'Google'}). Tokens de acesso permanecem exclusivamente no servidor.`
                  : 'Sua sessão Google está autenticada. A conexão com o banco será liberada assim que o servidor estiver configurado.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center shrink-0">
          {!user && (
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
            onClick={() => void loadStatus()}
            disabled={statusLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#182822] hover:bg-[#1E352C] border border-[#28483C] text-[#E6F5EF] text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 text-[#16C784] ${statusLoading ? 'animate-spin' : ''}`} />
            Verificar status
          </button>
        </div>
      </section>

      {authError && (
        <section
          role="alert"
          className="rounded-2xl p-4 border bg-[#211515] border-[#4A2929] text-[#F5DADA] flex items-start gap-3 text-[13px]"
        >
          <AlertCircle className="w-5 h-5 text-[#E67C7C] shrink-0 mt-0.5" />
          <span>{authError}</span>
        </section>
      )}

      {/* Honest Server Feedback Banner */}
      {feedbackBanner && (
        <section
          role="status"
          className={`rounded-2xl p-4 sm:p-5 border flex items-start gap-3 ${
            feedbackBanner.tone === 'error'
              ? 'bg-[#211515] border-[#4A2929] text-[#F5DADA]'
              : 'bg-[#121D1A] border-[#213B32] text-[#DCEEE7]'
          }`}
        >
          <AlertCircle
            className={`w-5 h-5 shrink-0 mt-0.5 ${
              feedbackBanner.tone === 'error' ? 'text-[#E67C7C]' : 'text-[#22B8CF]'
            }`}
          />
          <div className="min-w-0 text-[13px] leading-relaxed">
            <p className="font-semibold text-[#F2F7F5]">{feedbackBanner.title}</p>
            <p className="text-[#A4B8B1] mt-1">{feedbackBanner.detail}</p>
          </div>
        </section>
      )}

      {/* Visible Pluggy Connect Error Diagnostic Box */}
      {pluggyError && (
        <section
          role="alert"
          className="rounded-2xl p-4 sm:p-5 border bg-[#211515] border-[#4A2929] text-[#F5DADA] space-y-2"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[#E67C7C] shrink-0" />
              <p className="text-[13px] font-semibold text-[#F2F7F5]">
                Erro retornado pelo Pluggy Connect
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPluggyError(null)}
              className="text-[12px] text-[#E6A3A3] hover:text-[#FFFFFF] underline cursor-pointer"
            >
              Fechar
            </button>
          </div>
          <pre className="rounded-xl bg-[#140C0C] border border-[#3B2020] p-3 text-[12px] font-mono text-[#F7C7C7] overflow-x-auto whitespace-pre-wrap break-words">
            {pluggyError}
          </pre>
        </section>
      )}

      <section className="bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2.5 mb-2">
          <Lock className="w-4 h-4 text-[#16C784]" />
          <h3 className="text-[15.5px] font-semibold text-[#F2F7F5]">
            Conexão protegida
          </h3>
        </div>
        <p className="text-[13px] text-[#839690] leading-relaxed">
          Suas credenciais bancárias nunca passam pelo MYBALANCE. A autorização acontece no
          aplicativo ou site oficial da instituição, e os tokens ficam somente no servidor.
        </p>
      </section>

      {/* Supported Brazilian Institutions Grid */}
      <section className="bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-[16px] font-semibold text-[#F2F7F5]">
              Instituições compatíveis com Open Finance Brasil
            </h3>
            <p className="text-[12.5px] text-[#7B8E88] mt-0.5">
              Autorização sempre realizada no aplicativo ou site oficial do banco.
            </p>
          </div>
          <span className="text-[12px] text-[#7B8E88] tabular-nums">
            {filteredBanks.length === TARGET_BANKS_OPEN_FINANCE.length
              ? `${TARGET_BANKS_OPEN_FINANCE.length} instituições`
              : `${filteredBanks.length} de ${TARGET_BANKS_OPEN_FINANCE.length} instituições`}
          </span>
        </div>

        <div className="space-y-3 mb-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[#6B7E78] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={bankSearch}
              onChange={(e) => setBankSearch(e.target.value)}
              placeholder="Buscar banco ou código COMPE (ex.: Bradesco, 237, Sicredi)..."
              aria-label="Buscar banco ou código COMPE"
              className="w-full bg-[#101413] border border-[#24302C] rounded-xl pl-10 pr-3.5 py-2.5 text-[13.5px] text-[#F2F7F5] placeholder:text-[#5F726C] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-[#172822] border border-[#234337] text-[#16C784]'
                  : 'bg-[#101413] border border-[#202826] text-[#8FA19B] hover:text-[#F2F7F5]'
              }`}
            >
              Todos ({TARGET_BANKS_OPEN_FINANCE.length})
            </button>
            {(Object.keys(BANK_CATEGORY_LABELS) as Array<Exclude<BankCategory, 'other'>>).map(
              (cat) => {
                const count = TARGET_BANKS_OPEN_FINANCE.filter((b) => b.category === cat).length;
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-lg text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#172822] border border-[#234337] text-[#16C784]'
                        : 'bg-[#101413] border border-[#202826] text-[#8FA19B] hover:text-[#F2F7F5]'
                    }`}
                  >
                    {BANK_CATEGORY_LABELS[cat]} ({count})
                  </button>
                );
              }
            )}
          </div>
        </div>

        {visibleBanks.length === 0 ? (
          <div className="rounded-xl bg-[#101413] border border-[#1E2624] p-6 text-center">
            <p className="text-[13.5px] text-[#B7C8C2]">
              Nenhuma instituição encontrada para &ldquo;{bankSearch}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => {
                setBankSearch('');
                setSelectedCategory('all');
              }}
              className="mt-2 text-[12.5px] text-[#16C784] hover:underline cursor-pointer"
            >
              Limpar filtros
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {visibleBanks.map((bank) => {
              const activeConn = connections.find(
                (c) => c.institutionId === bank.id && c.status === 'active'
              );
              const isLoading = pendingBankId === bank.id;

              return (
                <div
                  key={bank.id}
                  className="rounded-xl bg-[#111615] border border-[#202826] p-4 flex flex-col justify-between gap-3.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <BankBadge institutionId={bank.id} />
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold text-[#F2F7F5] truncate">
                        {bank.name}
                      </p>
                      <p className="text-[12px] text-[#7B8E88] mt-0.5 truncate">
                        {bank.compeCode !== '000'
                          ? `Código ${bank.compeCode}`
                          : 'Instituição de pagamento'}
                        <span aria-hidden="true"> · </span>
                        {activeConn?.lastSyncedAt
                          ? `Atualizado ${formatDateBR(activeConn.lastSyncedAt)}`
                          : 'Sem conexão ativa'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#1D2523]">
                    <span className="text-[12px] text-[#839690]">
                      {activeConn ? 'Consentimento ativo' : 'Não conectado'}
                    </span>

                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => void handleStartConnection(bank.id, bank.name)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#172822] hover:bg-[#1E362D] border border-[#234337] text-[#16C784] text-[12.5px] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {isLoading ? 'Solicitando...' : 'Conectar'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {isDefaultCollapsedView && filteredBanks.length > 9 && (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={() => setShowAllBanks((prev) => !prev)}
              className="px-4 py-2 rounded-xl bg-[#111615] hover:bg-[#18221F] border border-[#24302C] text-[13px] font-medium text-[#CFE0DA] transition-colors cursor-pointer"
            >
              {showAllBanks
                ? 'Mostrar menos bancos'
                : `Ver todos os ${filteredBanks.length} bancos`}
            </button>
          </div>
        )}
      </section>

      {/* Import Existing Authorized Pluggy Item ID (e.g., MeuPluggy) */}
      <section className="bg-[#121D1A] border border-[#224538] rounded-2xl p-5 sm:p-6">
        <h3 className="text-[16px] font-semibold text-[#F2F7F5] mb-1">
          Já conectou no MeuPluggy? Sincronize pelo Item ID
        </h3>
        <p className="text-[12.5px] text-[#93ACA3] mb-4 leading-relaxed">
          Se você já autorizou o banco no MeuPluggy, não precisa reconectar: cole abaixo o
          identificador da conexão já autorizada para importar contas, saldos e movimentações.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSyncItem(importItemId);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            value={importItemId}
            onChange={(e) => setImportItemId(e.target.value)}
            placeholder="Cole o Item ID (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)"
            aria-label="Item ID da conexão Pluggy"
            className="flex-1 bg-[#0D1311] border border-[#263A33] rounded-xl px-3.5 py-2.5 text-[13.5px] font-mono text-[#F2F7F5] placeholder:text-[#5F726C] focus:outline-none focus:ring-2 focus:ring-[#16C784]/50"
          />
          <button
            type="submit"
            disabled={!importItemId.trim() || syncingItemId !== null}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#16C784] hover:bg-[#19D88F] text-[#071510] text-[13px] font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${syncingItemId === importItemId.trim() && syncingItemId ? 'animate-spin' : ''}`} />
            {syncingItemId ? 'Sincronizando...' : 'Importar e sincronizar'}
          </button>
        </form>
      </section>

      {/* Active Consents & Revocation Area */}
      <section className="bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6">
        <h3 className="text-[16px] font-semibold text-[#F2F7F5] mb-1">
          Consentimentos ativos e revogação
        </h3>
        <p className="text-[12.5px] text-[#7B8E88] mb-4">
          Controle de validade, última sincronização e revogação imediata de cada instituição autorizada.
        </p>

        {connections.length === 0 ? (
          <div className="rounded-xl bg-[#101413] border border-[#1E2624] p-6 text-center">
            <p className="text-[14px] text-[#B7C8C2] font-medium">
              Nenhuma conexão Open Finance autorizada até o momento.
            </p>
            <p className="text-[12.5px] text-[#72857F] mt-1">
              Assim que você autorizar um banco ou importar um Item ID acima, os consentimentos,
              botão de sincronização e revogação aparecerão aqui.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#1E2624]">
            {connections.map((conn) => (
              <div
                key={conn.itemId}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <BankBadge institutionId={conn.institutionId} size="sm" />
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-[#F2F7F5] truncate">
                      {conn.institutionId} · {conn.provider}
                    </p>
                    <p className="text-[12px] text-[#7B8E88]">
                      Última atualização:{' '}
                      {conn.lastSyncedAt ? formatDateBR(conn.lastSyncedAt) : 'Pendente'}
                      {conn.consentExpiresAt
                        ? ` · Expira em ${formatDateBR(conn.consentExpiresAt)}`
                        : ''}
                    </p>
                    {(conn.status === 'error' || conn.status === 'expired') && (
                      <p className="text-[12px] text-[#E67C7C] mt-0.5">
                        {conn.status === 'expired'
                          ? 'Consentimento expirado. Reconecte para voltar a sincronizar.'
                          : 'Falha de sincronização ou login no banco. Reconecte esta instituição.'}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={syncingItemId === conn.itemId}
                    onClick={() => void handleSyncItem(conn.itemId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#234337] bg-[#172822] text-[#16C784] text-[12.5px] font-medium hover:bg-[#1E362D] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingItemId === conn.itemId ? 'animate-spin' : ''}`} />
                    {syncingItemId === conn.itemId ? 'Atualizando...' : 'Sincronizar'}
                  </button>
                  {(conn.status === 'error' || conn.status === 'expired') && (
                    <button
                      type="button"
                      onClick={() => void handleReconnect(conn)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#5A4A22] bg-[#2A2414] text-[#F5C451] text-[12.5px] font-medium whitespace-nowrap cursor-pointer"
                    >
                      Reconectar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleRevoke(conn.itemId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#442929] bg-[#211515] text-[#E67C7C] text-[12.5px] font-medium hover:bg-[#2B1B1B] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Revogar consentimento
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Researched Provider Comparison Table */}
      <section className="bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6">
        <div className="mb-4">
          <h3 className="text-[16px] font-semibold text-[#F2F7F5]">
            Comparativo de provedores Open Finance Brasil
          </h3>
          <p className="text-[12.5px] text-[#7B8E88] mt-0.5">
            Análise de cobertura dos 7 bancos, requisitos, custos e limitações para uso pessoal.
          </p>
        </div>

        <div className="space-y-3.5">
          {OPEN_FINANCE_PROVIDERS.map((provider) => (
            <article
              key={provider.id}
              className={`rounded-xl p-4 sm:p-5 border ${
                provider.recommendedForPersonal
                  ? 'bg-[#121E1A] border-[#214538]'
                  : 'bg-[#111615] border-[#202826]'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-[15px] font-semibold text-[#F2F7F5]">{provider.name}</h4>
                    {provider.recommendedForPersonal && (
                      <span className="text-[12px] font-medium text-[#16C784]">
                        Recomendado para uso pessoal
                      </span>
                    )}
                  </div>
                  <p className="text-[12.5px] text-[#8FA19B] mt-0.5">{provider.audience}</p>
                </div>
                <p className="text-[12.5px] font-medium text-[#CFE0DA] sm:text-right">
                  {provider.requiresCnpj ? 'Exige CNPJ' : 'Aceita CPF (Meu Pluggy)'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12.5px] text-[#9EB0AA] mb-3.5">
                <div>
                  <span className="text-[#6F827C] block mb-0.5">Custo estimado</span>
                  <span className="text-[#E6F0EC]">{provider.pricing}</span>
                </div>
                <div>
                  <span className="text-[#6F827C] block mb-0.5">Sandbox</span>
                  <span className="text-[#E6F0EC]">{provider.sandboxInfo}</span>
                </div>
              </div>

              <p className="text-[12.5px] text-[#8D9F99] leading-relaxed mb-3.5">
                <strong className="text-[#CFE0DA] font-medium">Limitações: </strong>
                {provider.limitations}
              </p>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-3 border-t border-[#1E2A26] text-[12px] text-[#A9BCB6]">
                {BENCHMARK_BANKS_OPEN_FINANCE.map((bank) => {
                  const supported =
                    provider.bankCoverage[bank.id as keyof typeof provider.bankCoverage];
                  return (
                    <span key={bank.id} className="inline-flex items-center gap-1">
                      <Check
                        className={`w-3.5 h-3.5 ${
                          supported ? 'text-[#16C784]' : 'text-[#5A6B66]'
                        }`}
                      />
                      <span>{bank.name === 'Caixa Econômica Federal' ? 'Caixa' : bank.name}</span>
                    </span>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      </section>

      <AdvancedDiagnostics description="Nomes de variáveis, rotas internas e notas de ambiente usadas só na configuração do servidor.">
        <section>
          <div className="flex items-center gap-2.5 mb-3">
            <Lock className="w-4 h-4 text-[#16C784]" />
            <h3 className="text-[15.5px] font-semibold text-[#F2F7F5]">
              Credenciais protegidas exclusivamente no backend
            </h3>
          </div>
          <p className="text-[13px] text-[#839690] mb-4 leading-relaxed">
            O navegador nunca acessa chaves de API, tokens de consentimento ou endpoints do provedor
            diretamente. Toda comunicação passa pelas rotas internas{' '}
            <code className="font-mono text-[12px] text-[#CFE0DA]">/api/open-finance/*</code>.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(status?.requiredEnvVars ?? [
              'PLUGGY_CLIENT_ID',
              'PLUGGY_CLIENT_SECRET',
              'PLUGGY_API_BASE_URL',
            ]).map((envName) => (
              <div
                key={envName}
                className="rounded-xl bg-[#101413] border border-[#202826] px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <code className="font-mono text-[12px] text-[#16C784] truncate">{envName}</code>
                <span className="text-[11.5px] text-[#7B8E88] whitespace-nowrap">
                  {status?.configured ? 'Definida' : 'Pendente'}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3 className="text-[15px] font-semibold text-[#F2F7F5] mb-1">Importação por Item ID</h3>
          <p className="text-[12.5px] text-[#93ACA3] leading-relaxed">
            Se o widget do MeuPluggy falhar em prévia incorporada (restrição de OAuth em iframe),
            cole o <code className="font-mono text-[#CFE0DA]">id</code> do item já autorizado com
            status <code className="font-mono text-[#16C784]">UPDATED</code> no campo de sincronização
            acima.
          </p>
        </section>

        <section>
          <h3 className="text-[15px] font-semibold text-[#F2F7F5] mb-2">
            Etapas técnicas de ativação
          </h3>
          <ol className="divide-y divide-[#1E2624]">
            {ACTIVATION_STEPS.filter((item) => item.step !== '01' && item.step !== '02').map((item) => (
              <li key={item.step} className="py-3 first:pt-1 last:pb-1 flex items-start gap-3.5">
                <span className="font-mono text-[12.5px] font-semibold text-[#16C784] mt-0.5 shrink-0">
                  {item.step}.
                </span>
                <div>
                  <p className="text-[14px] font-medium text-[#EEF5F2]">{item.title}</p>
                  <p className="text-[12.5px] text-[#839690] mt-0.5 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </AdvancedDiagnostics>

      {/* Activation Steps */}
      <section className="bg-[#141918] border border-[#202826] rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2.5 mb-4">
          <ShieldCheck className="w-4 h-4 text-[#16C784]" />
          <h3 className="text-[16px] font-semibold text-[#F2F7F5]">
            Como conectar seu banco
          </h3>
        </div>

        <ol className="divide-y divide-[#1E2624]">
          {ACTIVATION_STEPS.filter((item) => item.step === '01' || item.step === '02').map((item) => (
            <li key={item.step} className="py-3.5 first:pt-1 last:pb-1 flex items-start gap-3.5">
              <span className="font-mono text-[12.5px] font-semibold text-[#16C784] mt-0.5 shrink-0">
                {item.step}.
              </span>
              <div>
                <p className="text-[14px] font-medium text-[#EEF5F2]">{item.title}</p>
                <p className="text-[12.5px] text-[#839690] mt-0.5 leading-relaxed">
                  {item.description}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
