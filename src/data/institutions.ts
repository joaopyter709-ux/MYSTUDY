import type {
  AccountType,
  BankCategory,
  BankInstitution,
  TransactionCategory,
  TransactionType,
} from '../domain/models.ts';

export const BANK_CATEGORY_LABELS: Record<Exclude<BankCategory, 'other'>, string> = {
  major: 'Principais',
  digital: 'Digitais',
  regional: 'Regionais e Tradicionais',
  cooperative: 'Cooperativas',
  investment: 'Corretoras e Investimentos',
  wallet: 'Carteiras e Pagamentos',
};

/**
 * Comprehensive catalog of 60+ real Brazilian financial institutions
 * (with authentic Banco Central COMPE codes where applicable),
 * plus an extensible "other" option.
 */
export const BANK_INSTITUTIONS: readonly BankInstitution[] = [
  // Principais (8)
  { id: 'nubank', code: '260', name: 'Nubank', shortName: 'Nubank', accentHex: '#A78BFA', monogram: 'Nu', category: 'major' },
  { id: 'itau', code: '341', name: 'Itaú Unibanco', shortName: 'Itaú', accentHex: '#FB923C', monogram: 'It', category: 'major' },
  { id: 'bradesco', code: '237', name: 'Bradesco', shortName: 'Bradesco', accentHex: '#F43F5E', monogram: 'Br', category: 'major' },
  { id: 'santander', code: '033', name: 'Santander', shortName: 'Santander', accentHex: '#F87171', monogram: 'St', category: 'major' },
  { id: 'bb', code: '001', name: 'Banco do Brasil', shortName: 'Banco do Brasil', accentHex: '#FACC15', monogram: 'BB', category: 'major' },
  { id: 'caixa', code: '104', name: 'Caixa Econômica Federal', shortName: 'Caixa', accentHex: '#60A5FA', monogram: 'Cx', category: 'major' },
  { id: 'inter', code: '077', name: 'Banco Inter', shortName: 'Inter', accentHex: '#FDBA74', monogram: 'In', category: 'major' },
  { id: 'c6bank', code: '336', name: 'C6 Bank', shortName: 'C6 Bank', accentHex: '#CBD5E1', monogram: 'C6', category: 'major' },

  // Digitais & Fintechs (16)
  { id: 'btg', code: '208', name: 'BTG Pactual', shortName: 'BTG', accentHex: '#38BDF8', monogram: 'BG', category: 'digital' },
  { id: 'neon', code: '735', name: 'Neon', shortName: 'Neon', accentHex: '#22D3EE', monogram: 'Ne', category: 'digital' },
  { id: 'original', code: '212', name: 'Banco Original', shortName: 'Original', accentHex: '#34D399', monogram: 'Or', category: 'digital' },
  { id: 'next', code: '237', name: 'Next', shortName: 'Next', accentHex: '#4ADE80', monogram: 'Nx', category: 'digital' },
  { id: 'digio', code: '335', name: 'Digio', shortName: 'Digio', accentHex: '#818CF8', monogram: 'Dg', category: 'digital' },
  { id: 'willbank', code: '280', name: 'Will Bank', shortName: 'Will', accentHex: '#FDE047', monogram: 'Wi', category: 'digital' },
  { id: 'agibank', code: '121', name: 'Agibank', shortName: 'Agibank', accentHex: '#60A5FA', monogram: 'Ag', category: 'digital' },
  { id: 'pan', code: '623', name: 'Banco Pan', shortName: 'Pan', accentHex: '#38BDF8', monogram: 'Pn', category: 'digital' },
  { id: 'bv', code: '655', name: 'Banco BV', shortName: 'BV', accentHex: '#818CF8', monogram: 'BV', category: 'digital' },
  { id: 'bmg', code: '318', name: 'Banco BMG', shortName: 'BMG', accentHex: '#FB923C', monogram: 'BM', category: 'digital' },
  { id: 'cora', code: '403', name: 'Cora', shortName: 'Cora', accentHex: '#F472B6', monogram: 'Cr', category: 'digital' },
  { id: 'efi', code: '364', name: 'Efí Bank (Gerencianet)', shortName: 'Efí Bank', accentHex: '#FB923C', monogram: 'Ef', category: 'digital' },
  { id: 'bs2', code: '218', name: 'Banco BS2', shortName: 'BS2', accentHex: '#60A5FA', monogram: 'BS', category: 'digital' },
  { id: 'sofisa', code: '637', name: 'Banco Sofisa Direto', shortName: 'Sofisa', accentHex: '#2DD4BF', monogram: 'Sf', category: 'digital' },
  { id: 'daycoval', code: '707', name: 'Banco Daycoval', shortName: 'Daycoval', accentHex: '#93C5FD', monogram: 'Dc', category: 'digital' },
  { id: 'iti', code: '341', name: 'Iti (Itaú)', shortName: 'Iti', accentHex: '#F472B6', monogram: 'it', category: 'digital' },

  // Regionais & Tradicionais (14)
  { id: 'safra', code: '422', name: 'Banco Safra', shortName: 'Safra', accentHex: '#FBBF24', monogram: 'Sa', category: 'regional' },
  { id: 'banrisul', code: '041', name: 'Banrisul', shortName: 'Banrisul', accentHex: '#38BDF8', monogram: 'Bs', category: 'regional' },
  { id: 'bnb', code: '004', name: 'Banco do Nordeste', shortName: 'BNB', accentHex: '#F87171', monogram: 'BN', category: 'regional' },
  { id: 'basa', code: '003', name: 'Banco da Amazônia', shortName: 'BASA', accentHex: '#34D399', monogram: 'BA', category: 'regional' },
  { id: 'brb', code: '070', name: 'BRB - Banco de Brasília', shortName: 'BRB', accentHex: '#60A5FA', monogram: 'RB', category: 'regional' },
  { id: 'banestes', code: '021', name: 'Banestes', shortName: 'Banestes', accentHex: '#93C5FD', monogram: 'Bt', category: 'regional' },
  { id: 'banese', code: '047', name: 'Banese', shortName: 'Banese', accentHex: '#4ADE80', monogram: 'Be', category: 'regional' },
  { id: 'banpara', code: '037', name: 'Banpará', shortName: 'Banpará', accentHex: '#60A5FA', monogram: 'Bp', category: 'regional' },
  { id: 'mercantil', code: '389', name: 'Banco Mercantil', shortName: 'Mercantil', accentHex: '#818CF8', monogram: 'Mc', category: 'regional' },
  { id: 'abcbrasil', code: '246', name: 'Banco ABC Brasil', shortName: 'ABC Brasil', accentHex: '#CBD5E1', monogram: 'AB', category: 'regional' },
  { id: 'citibank', code: '745', name: 'Citibank', shortName: 'Citibank', accentHex: '#38BDF8', monogram: 'Ct', category: 'regional' },
  { id: 'fibra', code: '224', name: 'Banco Fibra', shortName: 'Fibra', accentHex: '#94A3B8', monogram: 'Fb', category: 'regional' },
  { id: 'pine', code: '643', name: 'Banco Pine', shortName: 'Pine', accentHex: '#34D399', monogram: 'Pi', category: 'regional' },
  { id: 'rendimento', code: '633', name: 'Banco Rendimento', shortName: 'Rendimento', accentHex: '#60A5FA', monogram: 'Rd', category: 'regional' },

  // Cooperativas de Crédito (6)
  { id: 'sicoob', code: '756', name: 'Sicoob', shortName: 'Sicoob', accentHex: '#2DD4BF', monogram: 'Sc', category: 'cooperative' },
  { id: 'sicredi', code: '748', name: 'Sicredi', shortName: 'Sicredi', accentHex: '#4ADE80', monogram: 'Sr', category: 'cooperative' },
  { id: 'unicred', code: '136', name: 'Unicred', shortName: 'Unicred', accentHex: '#34D399', monogram: 'Uc', category: 'cooperative' },
  { id: 'cresol', code: '133', name: 'Cresol', shortName: 'Cresol', accentHex: '#FB923C', monogram: 'Cs', category: 'cooperative' },
  { id: 'ailos', code: '085', name: 'Ailos (Viacredi)', shortName: 'Ailos', accentHex: '#38BDF8', monogram: 'Ai', category: 'cooperative' },
  { id: 'uniprime', code: '084', name: 'Uniprime', shortName: 'Uniprime', accentHex: '#60A5FA', monogram: 'Up', category: 'cooperative' },

  // Corretoras & Investimentos (9)
  { id: 'xp', code: '102', name: 'XP Investimentos', shortName: 'XP', accentHex: '#FACC15', monogram: 'XP', category: 'investment' },
  { id: 'rico', code: '380', name: 'Rico Investimentos', shortName: 'Rico', accentHex: '#FB923C', monogram: 'Rc', category: 'investment' },
  { id: 'clear', code: '102', name: 'Clear Corretora', shortName: 'Clear', accentHex: '#38BDF8', monogram: 'Cl', category: 'investment' },
  { id: 'agora', code: '039', name: 'Ágora Investimentos', shortName: 'Ágora', accentHex: '#34D399', monogram: 'Ág', category: 'investment' },
  { id: 'genial', code: '125', name: 'Genial Investimentos', shortName: 'Genial', accentHex: '#60A5FA', monogram: 'Gn', category: 'investment' },
  { id: 'orama', code: '325', name: 'Órama Investimentos', shortName: 'Órama', accentHex: '#2DD4BF', monogram: 'Ór', category: 'investment' },
  { id: 'toro', code: '352', name: 'Toro Investimentos', shortName: 'Toro', accentHex: '#A78BFA', monogram: 'Tr', category: 'investment' },
  { id: 'modalmais', code: '746', name: 'Modalmais', shortName: 'Modalmais', accentHex: '#94A3B8', monogram: 'Md', category: 'investment' },
  { id: 'avenue', code: '000', name: 'Avenue', shortName: 'Avenue', accentHex: '#34D399', monogram: 'Av', category: 'investment' },

  // Carteiras & Pagamentos (9)
  { id: 'mercadopago', code: '323', name: 'Mercado Pago', shortName: 'Mercado Pago', accentHex: '#38BDF8', monogram: 'MP', category: 'wallet' },
  { id: 'picpay', code: '380', name: 'PicPay', shortName: 'PicPay', accentHex: '#4ADE80', monogram: 'PP', category: 'wallet' },
  { id: 'pagbank', code: '290', name: 'PagBank (PagSeguro)', shortName: 'PagBank', accentHex: '#2DD4BF', monogram: 'PB', category: 'wallet' },
  { id: 'stone', code: '197', name: 'Stone', shortName: 'Stone', accentHex: '#34D399', monogram: 'Sn', category: 'wallet' },
  { id: 'asaas', code: '461', name: 'Asaas', shortName: 'Asaas', accentHex: '#60A5FA', monogram: 'As', category: 'wallet' },
  { id: 'recargapay', code: '000', name: 'RecargaPay', shortName: 'RecargaPay', accentHex: '#A78BFA', monogram: 'RP', category: 'wallet' },
  { id: '99pay', code: '000', name: '99Pay', shortName: '99Pay', accentHex: '#FACC15', monogram: '99', category: 'wallet' },
  { id: 'nomad', code: '000', name: 'Nomad', shortName: 'Nomad', accentHex: '#FDE047', monogram: 'Nm', category: 'wallet' },
  { id: 'wise', code: '000', name: 'Wise', shortName: 'Wise', accentHex: '#4ADE80', monogram: 'Ws', category: 'wallet' },

  // Extensível
  {
    id: 'other',
    code: '000',
    name: 'Outro banco / instituição',
    shortName: 'Outro',
    accentHex: '#16C784',
    monogram: 'OB',
    category: 'other',
  },
] as const;

export const getInstitutionById = (id: string): BankInstitution => {
  return (
    BANK_INSTITUTIONS.find((bank) => bank.id === id) ??
    BANK_INSTITUTIONS[BANK_INSTITUTIONS.length - 1]
  );
};

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: 'Conta Corrente',
  savings: 'Poupança',
  investment: 'Investimentos',
  wallet: 'Carteira Digital',
};

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  income: 'Receita',
  expense: 'Despesa',
  saving: 'Economia',
  transfer: 'Transferência',
};

export const CATEGORIES_BY_TYPE: Record<TransactionType, TransactionCategory[]> = {
  income: ['Salário', 'Freelance', 'Rendimentos', 'Reembolso', 'Ajuste de Saldo', 'Outros'],
  expense: [
    'Moradia',
    'Alimentação',
    'Transporte',
    'Saúde',
    'Assinaturas',
    'Lazer',
    'Educação',
    'Compras',
    'Ajuste de Saldo',
    'Outros',
  ],
  saving: ['Reserva de Emergência', 'Investimentos', 'Metas', 'Outros'],
  transfer: ['Outros'],
};

