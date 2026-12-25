import { BANK_INSTITUTIONS } from '../../data/institutions.ts';
import type { ProviderComparisonEntry } from './types.ts';

/**
 * Researched Open Finance Brasil provider comparison for the 7 target institutions:
 * Santander, Nubank, Caixa Econômica Federal, Banco Inter, Itaú, Banco do Brasil e Mercado Pago.
 */
export const OPEN_FINANCE_PROVIDERS: readonly ProviderComparisonEntry[] = [
  {
    id: 'pluggy',
    name: 'Pluggy (Meu Pluggy / API)',
    recommendedForPersonal: true,
    audience: 'Uso pessoal gratuito (Meu Pluggy) ou empresas (API comercial)',
    pricing: 'Meu Pluggy: gratuito até 5 conexões PF · Comercial (Data): a partir de R$ 2.500/mês',
    requiresCnpj: false,
    sandboxInfo: 'Sandbox gratuito e ilimitado com dados sintéticos; 15 dias de teste em produção.',
    limitations:
      'No plano gratuito pessoal (Meu Pluggy) há limite de até 5 conexões bancárias próprias — para conectar os 7 bancos ao mesmo tempo é necessário plano comercial ou combinar 5 via Open Finance + atualização manual nos demais.',
    bankCoverage: {
      santander: true,
      nubank: true,
      caixa: true,
      inter: true,
      itau: true,
      bb: true,
      mercadopago: true,
    },
  },
  {
    id: 'belvo',
    name: 'Belvo',
    recommendedForPersonal: false,
    audience: 'Exclusivamente B2B (fintechs, crédito e empresas)',
    pricing: 'Sob medida (por volume de chamadas e contas conectadas)',
    requiresCnpj: true,
    sandboxInfo: 'Sandbox gratuito para prototipagem corporativa.',
    limitations:
      'Não atende pessoa física nem projetos de uso estritamente pessoal; exige CNPJ ativo e contrato comercial.',
    bankCoverage: {
      santander: true,
      nubank: true,
      caixa: true,
      inter: true,
      itau: true,
      bb: true,
      mercadopago: true,
    },
  },
  {
    id: 'klavi',
    name: 'Klavi',
    recommendedForPersonal: false,
    audience: 'Exclusivamente B2B (instituições financeiras, crédito e SaaS)',
    pricing: 'Sob medida mediante proposta comercial',
    requiresCnpj: true,
    sandboxInfo: 'Acesso mediante homologação comercial.',
    limitations:
      'Foco corporativo em análise de risco e agregação em escala; exige contrato empresarial e CNPJ.',
    bankCoverage: {
      santander: true,
      nubank: true,
      caixa: true,
      inter: true,
      itau: true,
      bb: true,
      mercadopago: true,
    },
  },
  {
    id: 'direct_bacen',
    name: 'Integração Direta (Diretório Open Finance)',
    recommendedForPersonal: false,
    audience: 'Bancos e Instituições de Pagamento licenciadas pelo Bacen',
    pricing: 'Centenas de milhares/ano em compliance, certificação FAPI e capital regulatório',
    requiresCnpj: true,
    sandboxInfo: 'Diretório técnico exige participante regulado e certificados ICP-Brasil.',
    limitations:
      'Inviável para uso pessoal: exige autorização formal do Banco Central, Ltda./S.A., DPO e prazo de 12 a 24 meses.',
    bankCoverage: {
      santander: true,
      nubank: true,
      caixa: true,
      inter: true,
      itau: true,
      bb: true,
      mercadopago: true,
    },
  },
] as const;

export const ACTIVATION_STEPS = [
  {
    step: '01',
    title: 'Criar conta no Meu Pluggy (uso pessoal)',
    description:
      'Acesse meu.pluggy.ai e cadastre seu e-mail pessoal sem custo e sem precisar de CNPJ (até 5 conexões bancárias gratuitas).',
  },
  {
    step: '02',
    title: 'Autorizar seus bancos no ambiente oficial',
    description:
      'Conecte suas contas no Meu Pluggy. Você será redirecionado ao aplicativo ou site oficial do banco para conceder consentimento via Open Finance — sem informar senhas ao MYBALANCE.',
  },
  {
    step: '03',
    title: 'Obter Client ID e Client Secret',
    description:
      'No painel de desenvolvedor (dashboard.pluggy.ai), crie uma aplicação e copie as duas chaves de acesso da API.',
  },
  {
    step: '04',
    title: 'Configurar segredos exclusivamente no servidor',
    description:
      'Defina PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET nas variáveis de ambiente do backend (nunca no código do navegador nem com prefixo VITE_).',
  },
  {
    step: '05',
    title: 'Ativar autenticação individual e banco persistente',
    description:
      'Antes de usar dados reais em produção, ative o login pessoal e o armazenamento criptografado no PostgreSQL para vincular cada itemId ao seu usuário autenticado.',
  },
] as const;

export const TARGET_BANKS_OPEN_FINANCE = BANK_INSTITUTIONS.filter(
  (bank) => bank.id !== 'other'
).map((bank) => ({
  id: bank.id,
  name: bank.name,
  compeCode: bank.code,
  category: bank.category ?? 'regional',
}));

const BENCHMARK_BANK_IDS = new Set([
  'santander',
  'nubank',
  'caixa',
  'inter',
  'itau',
  'bb',
  'mercadopago',
]);

export const BENCHMARK_BANKS_OPEN_FINANCE = TARGET_BANKS_OPEN_FINANCE.filter((bank) =>
  BENCHMARK_BANK_IDS.has(bank.id)
);
