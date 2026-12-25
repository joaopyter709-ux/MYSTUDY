import type { Transaction, TransactionCategory } from '../domain/models.ts';

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

const RULES: Array<{ category: TransactionCategory; keywords: string[] }> = [
  { category: 'Salário', keywords: ['salario', 'folha de pagamento', 'provento', 'pagamento salario'] },
  { category: 'Freelance', keywords: ['freelance', 'honorario', 'prestacao de servico'] },
  { category: 'Rendimentos', keywords: ['rendimento', 'juros', 'dividendo', 'cdb', 'tesouro'] },
  { category: 'Reembolso', keywords: ['reembolso', 'estorno', 'cashback'] },
  {
    category: 'Alimentação',
    keywords: [
      'ifood',
      'rappi',
      'uber eats',
      'mercado',
      'supermercado',
      'padaria',
      'restaurante',
      'lanchonete',
      'acougue',
      'hortifruti',
      'pao de acucar',
      'carrefour',
      'assai',
    ],
  },
  {
    category: 'Transporte',
    keywords: ['uber', '99app', '99 pop', 'combustivel', 'posto', 'estacionamento', 'metro', 'onibus', 'pedagio', 'ipva'],
  },
  {
    category: 'Saúde',
    keywords: ['farmacia', 'drogaria', 'drogasil', 'pacheco', 'hospital', 'clinica', 'laboratorio', 'unimed', 'amil'],
  },
  {
    category: 'Moradia',
    keywords: ['aluguel', 'condominio', 'energia', 'enel', 'light', 'cemig', 'copel', 'sabesp', 'agua', 'gas', 'iptu'],
  },
  {
    category: 'Assinaturas',
    keywords: [
      'netflix',
      'spotify',
      'disney',
      'amazon prime',
      'youtube',
      'icloud',
      'google one',
      'microsoft',
      'vivo',
      'claro',
      'tim ',
      'internet',
      'assinatura',
    ],
  },
  { category: 'Educação', keywords: ['escola', 'faculdade', 'curso', 'udemy', 'alura', 'mensalidade'] },
  { category: 'Lazer', keywords: ['cinema', 'ingresso', 'show', 'teatro', 'steam', 'playstation'] },
  {
    category: 'Compras',
    keywords: ['amazon', 'mercado livre', 'shopee', 'magazine', 'americanas', 'shein', 'aliexpress', 'loja'],
  },
  { category: 'Investimentos', keywords: ['aplicacao', 'investimento', 'corretora', 'xp invest', 'rico'] },
];

export function suggestTransactionCategory(
  description: string,
  rawCategory: string | null | undefined,
  isIncome: boolean
): TransactionCategory {
  const haystack = normalize(`${description} ${rawCategory ?? ''}`);
  for (const rule of RULES) {
    if (rule.keywords.some((keyword) => haystack.includes(keyword))) {
      if (isIncome && !['Salário', 'Freelance', 'Rendimentos', 'Reembolso'].includes(rule.category)) {
        continue;
      }
      if (!isIncome && ['Salário', 'Freelance', 'Rendimentos', 'Reembolso'].includes(rule.category)) {
        continue;
      }
      return rule.category;
    }
  }
  if (isIncome) return 'Outros';
  return 'Outros';
}

/**
 * Improves Open Finance categories that arrived as Outros.
 * User-edited categories other than Outros are preserved.
 */
export function recategorizeOpenFinanceTransactions(transactions: Transaction[]): Transaction[] {
  return transactions.map((tx) => {
    if (tx.source !== 'open_finance' || tx.category !== 'Outros') return tx;
    const suggested = suggestTransactionCategory(tx.description, null, tx.type === 'income');
    return suggested === 'Outros' ? tx : { ...tx, category: suggested };
  });
}
