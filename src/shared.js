/**
 * Regras compartilhadas entre as telas (src) e o servidor (api):
 * papéis e permissões, validações, formatação pt-BR e categorias padrão.
 */
import { z } from "zod";

/* ------------------------------------------------------------------ */
/* Papéis e permissões                                                 */
/* ------------------------------------------------------------------ */

export const ROLES = ["proprietario", "gerente", "financeiro", "estoque"];

export const ROLE_LABELS = {
  proprietario: "Proprietário",
  gerente: "Gerente",
  financeiro: "Financeiro",
  estoque: "Estoque",
};

export const ROLE_DESCRIPTIONS = {
  proprietario: "Acesso total, inclusive usuários e configurações da empresa.",
  gerente: "Operação e financeiro completos, sem administrar usuários e dados da empresa.",
  financeiro: "Financeiro, compras, fornecedores e relatórios. Estoque só para consulta.",
  estoque: "Produtos e estoque. Fornecedores e compras só para consulta, sem financeiro.",
};

export const MODULES = [
  "painel_financeiro",
  "fornecedores",
  "financeiro",
  "calendario",
  "compras",
  "produtos",
  "estoque",
  "relatorios",
  "categorias",
  "empresa",
  "usuarios",
];

const ALL_WRITE = Object.fromEntries(MODULES.map((m) => [m, "write"]));

/** Fonte única de permissões: menu, telas e servidor usam esta tabela. */
export const PERMISSIONS = {
  proprietario: ALL_WRITE,
  gerente: { ...ALL_WRITE, empresa: "read", usuarios: "none" },
  financeiro: {
    painel_financeiro: "write",
    fornecedores: "write",
    financeiro: "write",
    calendario: "write",
    compras: "write",
    produtos: "read",
    estoque: "read",
    relatorios: "write",
    categorias: "read",
    empresa: "read",
    usuarios: "none",
  },
  estoque: {
    painel_financeiro: "none",
    fornecedores: "read",
    financeiro: "none",
    calendario: "read",
    compras: "read",
    produtos: "write",
    estoque: "write",
    relatorios: "none",
    categorias: "read",
    empresa: "read",
    usuarios: "none",
  },
};

export function can(role, module, level = "read") {
  if (!role) return false;
  const granted = PERMISSIONS[role]?.[module] ?? "none";
  if (level === "read") return granted === "read" || granted === "write";
  return granted === "write";
}

export const isRole = (value) => ROLES.includes(value);

/* ------------------------------------------------------------------ */
/* Formatação (datas sempre dd/mm/aaaa)                                */
/* ------------------------------------------------------------------ */

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const formatMoney = (value) => brl.format(Number(value ?? 0));

export function formatDate(value, timeZone = "America/Sao_Paulo") {
  if (!value) return "";
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).format(new Date(value));
}

export function formatDateTime(value, timeZone = "America/Sao_Paulo") {
  if (!value) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(value));
}

export const onlyDigits = (value) => String(value ?? "").replace(/\D/g, "");

export function formatDocument(value) {
  const d = onlyDigits(value);
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return value ?? "";
}

export function formatPhone(value) {
  const d = onlyDigits(value);
  if (d.length === 11) return d.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3");
  if (d.length === 10) return d.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3");
  return value ?? "";
}

export function formatPostalCode(value) {
  const d = onlyDigits(value);
  return d.length === 8 ? d.replace(/(\d{5})(\d{3})/, "$1-$2") : (value ?? "");
}

/** Máscaras enquanto digita. */
export const mask = {
  document(v) {
    const d = onlyDigits(v).slice(0, 14);
    if (d.length <= 11)
      return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
    return d
      .replace(/(\d{2})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1/$2")
      .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
  },
  phone(v) {
    const d = onlyDigits(v).slice(0, 11);
    if (d.length <= 2) return d;
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  },
  postalCode(v) {
    const d = onlyDigits(v).slice(0, 8);
    return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
  },
};

export function initials(name) {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/* ------------------------------------------------------------------ */
/* Validação                                                           */
/* ------------------------------------------------------------------ */

export function isValidCpf(value) {
  const d = onlyDigits(value);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const calc = (len) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

export function isValidCnpj(value) {
  const d = onlyDigits(value);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (len) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((acc, w, i) => acc + Number(d[i]) * w, 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max, `Máximo de ${max} caracteres`)
    .nullish()
    .transform((v) => (v ? v : null));

const optionalDigits = (min, max, message) =>
  z
    .string()
    .nullish()
    .transform((v) => onlyDigits(v))
    .refine((v) => v === "" || (v.length >= min && v.length <= max), message)
    .transform((v) => (v === "" ? null : v));

export const phoneSchema = optionalDigits(10, 11, "Telefone com DDD, 10 ou 11 dígitos");

export const SEGMENTS = [
  "Bar",
  "Restaurante",
  "Bar e restaurante",
  "Cafeteria",
  "Padaria e confeitaria",
  "Pizzaria",
  "Hamburgueria e lanchonete",
  "Delivery e dark kitchen",
  "Loja e varejo",
  "Outro",
];

export const TAX_REGIMES = ["Simples Nacional", "MEI", "Lucro Presumido", "Lucro Real"];

export const BR_STATES = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
];

export const companySchema = z.object({
  tradeName: z.string({ message: "Informe o nome fantasia" }).trim().min(2, "Informe o nome fantasia").max(120),
  legalName: optionalText(160),
  document: z
    .string()
    .nullish()
    .transform((v) => onlyDigits(v))
    .refine((v) => v === "" || isValidCnpj(v) || isValidCpf(v), "CNPJ ou CPF inválido")
    .transform((v) => (v === "" ? null : v)),
  stateRegistration: optionalText(30),
  segment: z.enum(SEGMENTS, { message: "Escolha o segmento" }),
  email: z
    .string()
    .trim()
    .nullish()
    .transform((v) => (v ? v.toLowerCase() : null))
    .refine((v) => v === null || z.email().safeParse(v).success, "E-mail inválido"),
  phone: phoneSchema,
  whatsapp: phoneSchema,
  postalCode: optionalDigits(8, 8, "CEP com 8 dígitos"),
  street: optionalText(160),
  number: optionalText(20),
  complement: optionalText(80),
  district: optionalText(80),
  city: optionalText(80),
  state: z
    .string()
    .nullish()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || BR_STATES.includes(v), "UF inválida"),
  taxRegime: z
    .string()
    .nullish()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || TAX_REGIMES.includes(v), "Regime inválido"),
});

export const CATEGORY_KINDS = ["despesa", "receita", "fornecedor", "produto"];

export const categorySchema = z.object({
  kind: z.enum(CATEGORY_KINDS, { message: "Tipo inválido" }),
  name: z.string({ message: "Informe o nome" }).trim().min(2, "Informe o nome").max(80),
  parentId: z
    .string()
    .nullish()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || /^[0-9a-f-]{36}$/i.test(v), "Categoria pai inválida"),
  dreLine: z
    .string()
    .nullish()
    .transform((v) => (v ? v : null)),
});

export const emailSchema = z.email("E-mail inválido").trim().toLowerCase();

export function fieldErrors(error) {
  const out = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* DRE e categorias sugeridas                                          */
/* ------------------------------------------------------------------ */

export const DRE_LINES = [
  { id: "receita_bruta", label: "Receita bruta", kind: "receita" },
  { id: "deducoes", label: "Deduções e tributos sobre vendas", kind: "despesa" },
  { id: "cmv", label: "CMV (custo das mercadorias vendidas)", kind: "despesa" },
  { id: "pessoal", label: "Despesas com pessoal", kind: "despesa" },
  { id: "custos_fixos", label: "Custos fixos operacionais", kind: "despesa" },
  { id: "despesas_variaveis", label: "Despesas variáveis", kind: "despesa" },
  { id: "marketing", label: "Marketing", kind: "despesa" },
  { id: "administrativo", label: "Administrativo", kind: "despesa" },
  { id: "depreciacao", label: "Depreciação e amortização", kind: "despesa" },
  { id: "resultado_financeiro", label: "Resultado financeiro", kind: "ambos" },
  { id: "tributos_lucro", label: "Tributos sobre o lucro", kind: "despesa" },
];

export const DRE_LINE_LABEL = Object.fromEntries(DRE_LINES.map((l) => [l.id, l.label]));

export function dreLinesFor(kind) {
  if (kind !== "despesa" && kind !== "receita") return [];
  return DRE_LINES.filter((l) => l.kind === kind || l.kind === "ambos");
}

export const CATEGORY_KIND_LABELS = {
  despesa: "Despesas",
  receita: "Receitas",
  fornecedor: "Fornecedores",
  produto: "Produtos",
};

/**
 * Categorias sugeridas no onboarding (editáveis depois).
 * Compra de mercadoria para estoque não é despesa: vira estoque e entra na DRE pelo CMV.
 */
export const DEFAULT_CATEGORIES = {
  despesa: [
    { name: "Impostos sobre vendas", dreLine: "deducoes" },
    { name: "Folha e encargos", dreLine: "pessoal", children: ["Salários", "Encargos e benefícios", "Freelancers e extras"] },
    { name: "Pró-labore", dreLine: "pessoal" },
    { name: "Aluguel e condomínio", dreLine: "custos_fixos" },
    { name: "Energia elétrica", dreLine: "custos_fixos" },
    { name: "Água e gás", dreLine: "custos_fixos" },
    { name: "Internet e telefone", dreLine: "custos_fixos" },
    { name: "Manutenção", dreLine: "custos_fixos" },
    { name: "Taxas de cartão e plataformas", dreLine: "despesas_variaveis" },
    { name: "Comissões e gorjetas", dreLine: "despesas_variaveis" },
    { name: "Embalagens e descartáveis", dreLine: "despesas_variaveis" },
    { name: "Marketing e publicidade", dreLine: "marketing" },
    { name: "Contabilidade", dreLine: "administrativo" },
    { name: "Sistemas e software", dreLine: "administrativo" },
    { name: "Material de escritório", dreLine: "administrativo" },
    { name: "Juros e tarifas bancárias", dreLine: "resultado_financeiro" },
    { name: "IRPJ e CSLL", dreLine: "tributos_lucro" },
  ],
  receita: [
    { name: "Vendas no salão", dreLine: "receita_bruta" },
    { name: "Delivery", dreLine: "receita_bruta" },
    { name: "Eventos", dreLine: "receita_bruta" },
    { name: "Outras receitas", dreLine: "receita_bruta" },
    { name: "Rendimentos financeiros", dreLine: "resultado_financeiro" },
  ],
  fornecedor: [
    { name: "Carnes e proteínas" },
    { name: "Peixes e frutos do mar" },
    { name: "Hortifruti" },
    { name: "Bebidas alcoólicas" },
    { name: "Bebidas não alcoólicas" },
    { name: "Ingredientes secos" },
    { name: "Laticínios" },
    { name: "Limpeza e higiene" },
    { name: "Embalagens" },
    { name: "Equipamentos" },
    { name: "Manutenção" },
    { name: "Marketing" },
    { name: "Tecnologia e software" },
    { name: "Serviços terceirizados" },
    { name: "Contabilidade" },
    { name: "Outros" },
  ],
  produto: [
    { name: "Bebidas alcoólicas", children: ["Destilados", "Vinhos", "Cervejas", "Licores e vermutes"] },
    { name: "Bebidas não alcoólicas" },
    { name: "Insumos de bar" },
    { name: "Insumos de cozinha" },
    { name: "Hortifruti" },
    { name: "Laticínios" },
    { name: "Limpeza e higiene" },
    { name: "Embalagens e descartáveis" },
    { name: "Material de consumo" },
  ],
};

/* ------------------------------------------------------------------ */
/* Navegação                                                           */
/* ------------------------------------------------------------------ */

export const NAV_ITEMS = [
  { key: "inicio", label: "Visão geral", short: "Início", href: "/inicio", phase: 1, description: "Indicadores e primeiros passos." },
  { key: "fornecedores", label: "Fornecedores", href: "/fornecedores", module: "fornecedores", phase: 2, description: "Cadastro, contatos, dias de entrega, condições comerciais e histórico de compras e preços." },
  { key: "financeiro", label: "Financeiro", href: "/financeiro", module: "financeiro", phase: 2, description: "Receitas, despesas, contas a pagar e receber, parcelas, recorrências e fluxo de caixa." },
  { key: "calendario", label: "Calendário", short: "Agenda", href: "/calendario", module: "calendario", phase: 2, description: "Vencimentos, recebimentos, entregas, pedidos e lembretes em visão diária, semanal e mensal." },
  { key: "compras", label: "Compras", href: "/compras", module: "compras", phase: 3, description: "Pedidos, recebimento total ou parcial, entrada no estoque e geração das contas a pagar." },
  { key: "produtos", label: "Produtos", href: "/produtos", module: "produtos", phase: 3, description: "Produtos, insumos, códigos de barras, fornecedores, unidades e custo médio." },
  { key: "estoque", label: "Estoque", href: "/estoque", module: "estoque", phase: 3, description: "Movimentações, inventário, lotes, validade, alertas de mínimo e leitor pela câmera." },
  { key: "relatorios", label: "DRE e relatórios", short: "Relatórios", href: "/relatorios", module: "relatorios", phase: 4, description: "DRE gerencial, CMV, margens, fluxo de caixa e exportação em PDF e CSV." },
  { key: "configuracoes", label: "Configurações", href: "/configuracoes", phase: 1, description: "Empresa, usuários e categorias." },
];

export const PHASE_LABELS = {
  1: "Fundação",
  2: "Fornecedores e financeiro",
  3: "Produtos, compras e estoque",
  4: "DRE, painel e relatórios",
  5: "Qualidade e lançamento",
};
