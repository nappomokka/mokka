// Conta de demonstração: um bar e cozinha fictício com ~6 meses de operação simulada.
// Tudo é calculado de forma coerente (estoque pelas movimentações, custo médio, contas e baixas)
// e gravado em lote numa transação. Os nomes são fictícios.
import { randomUUID } from "node:crypto";
import { addDays, DEFAULT_CATEGORIES, monthEnd, recurrenceDates, round2, round4, weekdayOf } from "../../src/shared.js";
import { hashPassword } from "./auth.js";

export const DEMO_DOMAIN = "demo.casamare.com.br";
export const DEMO_PASSWORD = "casamare2026";
export const DEMO_USERS = [
  { key: "dono", name: "Mariana Costa", role: "proprietario" },
  { key: "gerente", name: "Rafael Lima", role: "gerente" },
  { key: "financeiro", name: "Patrícia Souza", role: "financeiro" },
  { key: "estoque", name: "Diego Alves", role: "estoque" },
];
const DAYS = 176;
const SCALE = 0.62; // volume de um bar e cozinha de ~120 lugares

/* ---------- aleatório reprodutível ---------- */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const R = rng(20261208);
const between = (a, b) => a + (b - a) * R();
const chance = (p) => R() < p;
const pick = (list) => list[Math.floor(R() * list.length)];
const ean = (n) => {
  const base = `789${String(1000000000 + n * 7919).slice(-9)}`;
  const sum = base.split("").reduce((acc, d, i) => acc + Number(d) * (i % 2 ? 3 : 1), 0);
  return base + ((10 - (sum % 10)) % 10);
};

/* ---------- cadastro fictício ---------- */
const SUPPLIERS = [
  { key: "bebidas", name: "Litoral Bebidas", legal: "Litoral Distribuidora de Bebidas Ltda", doc: "45123987000180", cat: "Bebidas alcoólicas", contact: "Renato Farias", order: [1, 4], delivery: [2, 5], terms: "28", methods: ["boleto"], cutoff: "15:00", window: "8h às 11h", min: "R$ 600,00", rating: [5, 4, 4] },
  { key: "cervejaria", name: "Maré Alta Cervejas", legal: "Maré Alta Comércio de Bebidas Ltda", doc: "38214766000105", cat: "Bebidas alcoólicas", contact: "Juliana Prado", order: [1, 3, 5], delivery: [2, 4, 6], terms: "21", methods: ["boleto"], cutoff: "16:00", window: "9h às 12h", min: "5 caixas", rating: [4, 4, 5] },
  { key: "artesanal", name: "Brassagem Santista", legal: "Brassagem Santista Cervejaria Artesanal Ltda", doc: "29481537000150", cat: "Bebidas alcoólicas", contact: "Tiago Neves", order: [2], delivery: [4], terms: "14", methods: ["pix", "boleto"], cutoff: "12:00", window: "14h às 17h", min: "2 caixas", rating: [5, 3, 4] },
  { key: "vinhos", name: "Adega Porto Vinhos", legal: "Adega Porto Importadora de Vinhos Ltda", doc: "17362845000143", cat: "Bebidas alcoólicas", contact: "Camila Rocha", order: [2], delivery: [3], terms: "30/60", methods: ["boleto"], cutoff: "17:00", window: "10h às 16h", min: "R$ 1.200,00", rating: [5, 4, 4] },
  { key: "gelo", name: "Gelo Polar Santos", legal: "Gelo Polar Indústria e Comércio Ltda", doc: "52741963000172", cat: "Bebidas não alcoólicas", contact: "Seu Antônio", order: [2, 3, 4, 5, 6, 0], delivery: [2, 3, 4, 5, 6, 0], terms: "7", methods: ["pix"], cutoff: "11:00", window: "16h às 18h", min: "10 pacotes", lead: 1, rating: [4, 5, 5] },
  { key: "hortifruti", name: "Hortifruti Vale Verde", legal: "Vale Verde Hortifrutigranjeiros Ltda", doc: "33589214000196", cat: "Hortifruti", contact: "Dona Cida", order: [1, 3, 5], delivery: [2, 4, 6], terms: "7", methods: ["pix"], cutoff: "18:00", window: "7h às 9h", min: "R$ 250,00", rating: [4, 4, 3] },
  { key: "carnes", name: "Frigorífico Boi Bom", legal: "Boi Bom Comércio de Carnes Ltda", doc: "41827365000102", cat: "Carnes e proteínas", contact: "Marcelo Duarte", order: [1, 4], delivery: [2, 5], terms: "14", methods: ["boleto"], cutoff: "14:00", window: "7h às 10h", min: "R$ 800,00", rating: [5, 3, 4] },
  { key: "peixaria", name: "Peixaria Ponta da Praia", legal: "Ponta da Praia Pescados Ltda", doc: "26413598000134", cat: "Peixes e frutos do mar", contact: "Zé do Mar", order: [1, 3, 5], delivery: [2, 4, 6], terms: "7", methods: ["pix"], cutoff: "13:00", window: "6h às 9h", min: "R$ 400,00", rating: [5, 4, 3] },
  { key: "laticinios", name: "Laticínios Serra Azul", legal: "Serra Azul Laticínios Ltda", doc: "19456273000118", cat: "Laticínios", contact: "Fernanda Luz", order: [1, 4], delivery: [3, 6], terms: "21", methods: ["boleto"], cutoff: "12:00", window: "8h às 12h", min: "R$ 350,00", rating: [4, 4, 4] },
  { key: "mercearia", name: "Atacado Santista", legal: "Atacado Santista Alimentos Ltda", doc: "48261937000163", cat: "Ingredientes secos", contact: "Paulo Henrique", order: [1], delivery: [3], terms: "28", methods: ["boleto"], cutoff: "17:00", window: "9h às 15h", min: "R$ 500,00", rating: [3, 5, 4] },
  { key: "padaria", name: "Padaria Pão da Vila", legal: "Pão da Vila Panificadora Ltda", doc: "31847562000171", cat: "Ingredientes secos", contact: "Roberto", order: [1, 3, 5], delivery: [2, 4, 6], terms: "7", methods: ["pix"], cutoff: "20:00", window: "6h às 8h", min: "30 pães", rating: [5, 4, 5] },
  { key: "cafe", name: "Torrefação Serra do Mar", legal: "Serra do Mar Cafés Especiais Ltda", doc: "27593148000125", cat: "Ingredientes secos", contact: "Luiza Martins", order: [3], delivery: [5], terms: "28", methods: ["boleto"], cutoff: "12:00", window: "10h às 16h", min: "5 kg", rating: [5, 4, 5] },
  { key: "embalagens", name: "Embalagens Costa", legal: "Costa Embalagens e Descartáveis Ltda", doc: "36182475000159", cat: "Embalagens", contact: "Sandra", order: [4], delivery: [2], terms: "28", methods: ["boleto"], cutoff: "16:00", window: "9h às 17h", min: "R$ 300,00", lead: 4, rating: [3, 4, 4] },
  { key: "limpeza", name: "Higiclean Distribuidora", legal: "Higiclean Produtos de Limpeza Ltda", doc: "44719326000187", cat: "Limpeza e higiene", contact: "Márcio", order: [2], delivery: [4], terms: "28", methods: ["boleto"], cutoff: "15:00", window: "9h às 17h", min: "R$ 250,00", rating: [4, 4, 3] },
  { key: "imobiliaria", name: "Imobiliária Orla", legal: "Orla Administração de Imóveis Ltda", doc: "22916473000140", cat: "Serviços terceirizados", contact: "Gerência de locação", order: [], delivery: [], terms: "à vista", methods: ["boleto"], service: true },
  { key: "energia", name: "Luz & Força Litoral", legal: "Luz & Força Litoral Distribuidora S.A.", doc: "13285746000191", cat: "Serviços terceirizados", order: [], delivery: [], terms: "à vista", methods: ["boleto"], service: true },
  { key: "agua", name: "Águas da Baixada", legal: "Águas da Baixada Saneamento S.A.", doc: "15938274000166", cat: "Serviços terceirizados", order: [], delivery: [], terms: "à vista", methods: ["boleto"], service: true },
  { key: "gas", name: "Gás Litoral GLP", legal: "Gás Litoral Comércio de GLP Ltda", doc: "28374619000108", cat: "Serviços terceirizados", order: [], delivery: [], terms: "à vista", methods: ["pix", "dinheiro"], service: true },
  { key: "contador", name: "Vieira Contabilidade", legal: "Vieira Assessoria Contábil Ltda", doc: "39716254000112", cat: "Contabilidade", contact: "Dr. André Vieira", order: [], delivery: [], terms: "à vista", methods: ["pix"], service: true },
  { key: "agencia", name: "Onda Criativa Marketing", legal: "Onda Criativa Comunicação Ltda", doc: "47162839000175", cat: "Marketing", contact: "Bia", order: [], delivery: [], terms: "à vista", methods: ["pix"], service: true },
  { key: "refrigeracao", name: "Polar Refrigeração", legal: "Polar Manutenção em Refrigeração Ltda", doc: "25847163000129", cat: "Manutenção", contact: "Edson", order: [], delivery: [], terms: "à vista", methods: ["pix"], service: true },
  { key: "internet", name: "NetFibra", legal: "NetFibra Telecomunicações Ltda", doc: "34619285000137", cat: "Tecnologia e software", order: [], delivery: [], terms: "à vista", methods: ["boleto"], service: true },
  { key: "pdv", name: "Comanda Fácil Sistemas", legal: "Comanda Fácil Software Ltda", doc: "42857163000156", cat: "Tecnologia e software", order: [], delivery: [], terms: "à vista", methods: ["cartao_credito"], service: true },
];

// [chave, nome, categoria, tipo, unidade, un. compra, fator, custo por unidade base, preço de venda, fornecedor, local de recebimento, local de uso, consumo/dia, lote, validade em dias]
const P = (key, name, cat, type, unit, pu, factor, cost, sale, sup, store, use, daily, shelf = 0) => ({ key, name, cat, type, unit, pu, factor, cost, sale, sup, store, use, daily, shelf });
const PRODUCTS = [
  P("gin", "Gin London Dry 750 ml", "Destilados", "insumo", "gf", "cx", 6, 89, null, "bebidas", "Depósito", "Bar", 1.3),
  P("gin2", "Gin nacional premium 750 ml", "Destilados", "insumo", "gf", "cx", 6, 62, null, "bebidas", "Depósito", "Bar", 0.8),
  P("vodka", "Vodka premium 1 L", "Destilados", "insumo", "gf", "cx", 6, 58, null, "bebidas", "Depósito", "Bar", 0.9),
  P("rum", "Rum prata 1 L", "Destilados", "insumo", "gf", "cx", 6, 52, null, "bebidas", "Depósito", "Bar", 0.4),
  P("cachaca", "Cachaça artesanal envelhecida 700 ml", "Destilados", "insumo", "gf", "cx", 6, 38, null, "bebidas", "Depósito", "Bar", 0.7),
  P("whisky", "Whisky 12 anos 1 L", "Destilados", "insumo", "gf", "cx", 6, 165, null, "bebidas", "Depósito", "Bar", 0.25),
  P("tequila", "Tequila prata 750 ml", "Destilados", "insumo", "gf", "cx", 6, 120, null, "bebidas", "Depósito", "Bar", 0.2),
  P("vermute", "Vermute rosso 1 L", "Licores e vermutes", "insumo", "gf", "cx", 6, 48, null, "bebidas", "Depósito", "Bar", 0.35),
  P("bitter", "Bitter italiano 1 L", "Licores e vermutes", "insumo", "gf", "cx", 6, 59, null, "bebidas", "Depósito", "Bar", 0.45),
  P("licor", "Licor de laranja 700 ml", "Licores e vermutes", "insumo", "gf", "cx", 6, 70, null, "bebidas", "Depósito", "Bar", 0.2),
  P("tonica", "Água tônica lata 350 ml", "Bebidas não alcoólicas", "insumo", "un", "cx", 12, 3.1, null, "bebidas", "Depósito", "Bar", 26),
  P("agua", "Água mineral sem gás 500 ml", "Bebidas não alcoólicas", "revenda", "un", "pct", 12, 1.15, 7, "bebidas", "Depósito", "Bar", 38),
  P("aguagas", "Água mineral com gás 500 ml", "Bebidas não alcoólicas", "revenda", "un", "pct", 12, 1.35, 8, "bebidas", "Depósito", "Bar", 22),
  P("refri", "Refrigerante cola lata 350 ml", "Bebidas não alcoólicas", "revenda", "un", "cx", 12, 2.75, 8, "bebidas", "Depósito", "Bar", 35),
  P("refrizero", "Refrigerante cola zero lata 350 ml", "Bebidas não alcoólicas", "revenda", "un", "cx", 12, 2.75, 8, "bebidas", "Depósito", "Bar", 22),
  P("guarana", "Guaraná lata 350 ml", "Bebidas não alcoólicas", "revenda", "un", "cx", 12, 2.6, 8, "bebidas", "Depósito", "Bar", 18),
  P("energetico", "Energético lata 250 ml", "Bebidas não alcoólicas", "revenda", "un", "cx", 6, 6.2, 16, "bebidas", "Depósito", "Bar", 6),
  P("suco", "Suco integral de uva 1 L", "Bebidas não alcoólicas", "insumo", "un", "cx", 6, 11.5, null, "bebidas", "Depósito", "Bar", 3),
  P("xarope", "Xarope de gengibre 700 ml", "Insumos de bar", "insumo", "gf", null, 1, 32, null, "bebidas", "Depósito", "Bar", 0.3),
  P("longneck", "Cerveja pilsen long neck 355 ml", "Cervejas", "revenda", "un", "cx", 24, 4.6, 14, "cervejaria", "Depósito", "Bar", 46),
  P("chopp", "Chopp pilsen (barril 50 L)", "Cervejas", "insumo", "L", "un", 50, 13, null, "cervejaria", "Bar", "Bar", 28),
  P("ipa", "Cerveja IPA artesanal 500 ml", "Cervejas", "revenda", "un", "cx", 12, 13.5, 32, "artesanal", "Depósito", "Bar", 12),
  P("weiss", "Cerveja weiss artesanal 500 ml", "Cervejas", "revenda", "un", "cx", 12, 12.8, 30, "artesanal", "Depósito", "Bar", 7),
  P("tinto", "Vinho tinto Malbec 750 ml", "Vinhos", "revenda", "gf", "cx", 6, 48, 149, "vinhos", "Depósito", "Bar", 0.9),
  P("branco", "Vinho branco Sauvignon Blanc 750 ml", "Vinhos", "revenda", "gf", "cx", 6, 44, 139, "vinhos", "Depósito", "Bar", 0.6),
  P("rose", "Vinho rosé 750 ml", "Vinhos", "revenda", "gf", "cx", 6, 39, 129, "vinhos", "Depósito", "Bar", 0.4),
  P("espumante", "Espumante brut 750 ml", "Vinhos", "revenda", "gf", "cx", 6, 42, 129, "vinhos", "Depósito", "Bar", 0.5),
  P("gelo", "Gelo em cubos 5 kg", "Insumos de bar", "insumo", "pct", null, 1, 12, null, "gelo", "Bar", "Bar", 22),
  P("limao", "Limão taiti", "Hortifruti", "insumo", "kg", null, 1, 5.8, null, "hortifruti", "Bar", "Bar", 6.5),
  P("siciliano", "Limão siciliano", "Hortifruti", "insumo", "kg", null, 1, 12.5, null, "hortifruti", "Bar", "Bar", 1.2),
  P("laranja", "Laranja pera", "Hortifruti", "insumo", "kg", null, 1, 4.2, null, "hortifruti", "Bar", "Bar", 3.5),
  P("hortela", "Hortelã (maço)", "Hortifruti", "insumo", "un", null, 1, 3.5, null, "hortifruti", "Bar", "Bar", 6),
  P("maracuja", "Maracujá azedo", "Hortifruti", "insumo", "kg", null, 1, 9.8, null, "hortifruti", "Bar", "Bar", 1.8),
  P("gengibre", "Gengibre", "Hortifruti", "insumo", "kg", null, 1, 14, null, "hortifruti", "Bar", "Bar", 0.5),
  P("morango", "Morango (bandeja 250 g)", "Hortifruti", "insumo", "un", null, 1, 8.5, null, "hortifruti", "Bar", "Bar", 2.5),
  P("batata", "Batata para fritura", "Hortifruti", "insumo", "kg", null, 1, 5.2, null, "hortifruti", "Cozinha", "Cozinha", 14),
  P("cebola", "Cebola branca", "Hortifruti", "insumo", "kg", null, 1, 4.6, null, "hortifruti", "Cozinha", "Cozinha", 5),
  P("cebolaroxa", "Cebola roxa", "Hortifruti", "insumo", "kg", null, 1, 6.5, null, "hortifruti", "Cozinha", "Cozinha", 2),
  P("tomate", "Tomate italiano", "Hortifruti", "insumo", "kg", null, 1, 7.9, null, "hortifruti", "Cozinha", "Cozinha", 6),
  P("alface", "Alface crespa", "Hortifruti", "insumo", "un", null, 1, 3.2, null, "hortifruti", "Cozinha", "Cozinha", 8),
  P("rucula", "Rúcula (maço)", "Hortifruti", "insumo", "un", null, 1, 3.8, null, "hortifruti", "Cozinha", "Cozinha", 6),
  P("alho", "Alho descascado", "Hortifruti", "insumo", "kg", null, 1, 28, null, "hortifruti", "Cozinha", "Cozinha", 0.6),
  P("mandioca", "Mandioca descascada", "Hortifruti", "insumo", "kg", null, 1, 6, null, "hortifruti", "Cozinha", "Cozinha", 4),
  P("coentro", "Coentro (maço)", "Hortifruti", "insumo", "un", null, 1, 2.8, null, "hortifruti", "Cozinha", "Cozinha", 4),
  P("abacate", "Abacate", "Hortifruti", "insumo", "kg", null, 1, 9.5, null, "hortifruti", "Cozinha", "Cozinha", 1.2),
  P("picanha", "Picanha bovina", "Carnes, aves e peixes", "insumo", "kg", null, 1, 78, null, "carnes", "Câmara fria", "Câmara fria", 4.2, 10),
  P("fraldinha", "Fraldinha", "Carnes, aves e peixes", "insumo", "kg", null, 1, 49, null, "carnes", "Câmara fria", "Câmara fria", 3.5, 10),
  P("blend", "Blend bovino para hambúrguer", "Carnes, aves e peixes", "insumo", "kg", null, 1, 44, null, "carnes", "Câmara fria", "Câmara fria", 5.5, 7),
  P("frango", "Sobrecoxa de frango desossada", "Carnes, aves e peixes", "insumo", "kg", null, 1, 21, null, "carnes", "Câmara fria", "Câmara fria", 6, 8),
  P("linguica", "Linguiça artesanal", "Carnes, aves e peixes", "insumo", "kg", null, 1, 32, null, "carnes", "Câmara fria", "Câmara fria", 2.5, 12),
  P("costela", "Costela suína", "Carnes, aves e peixes", "insumo", "kg", null, 1, 29, null, "carnes", "Câmara fria", "Câmara fria", 2.2, 10),
  P("bacon", "Bacon em manta", "Carnes, aves e peixes", "insumo", "kg", null, 1, 39, null, "carnes", "Câmara fria", "Câmara fria", 1.6, 20),
  P("salmao", "Salmão fresco (filé)", "Carnes, aves e peixes", "insumo", "kg", null, 1, 89, null, "peixaria", "Câmara fria", "Câmara fria", 2.6, 5),
  P("camarao", "Camarão cinza limpo", "Carnes, aves e peixes", "insumo", "kg", null, 1, 92, null, "peixaria", "Câmara fria", "Câmara fria", 2.8, 6),
  P("polvo", "Polvo", "Carnes, aves e peixes", "insumo", "kg", null, 1, 115, null, "peixaria", "Câmara fria", "Câmara fria", 0.9, 6),
  P("pescada", "Pescada amarela (filé)", "Carnes, aves e peixes", "insumo", "kg", null, 1, 48, null, "peixaria", "Câmara fria", "Câmara fria", 3.2, 5),
  P("lula", "Lula em anéis", "Carnes, aves e peixes", "insumo", "kg", null, 1, 52, null, "peixaria", "Câmara fria", "Câmara fria", 1.4, 6),
  P("mucarela", "Queijo muçarela", "Laticínios", "insumo", "kg", null, 1, 39, null, "laticinios", "Câmara fria", "Câmara fria", 3, 25),
  P("parmesao", "Queijo parmesão", "Laticínios", "insumo", "kg", null, 1, 82, null, "laticinios", "Câmara fria", "Câmara fria", 0.6, 45),
  P("coalho", "Queijo coalho", "Laticínios", "insumo", "kg", null, 1, 46, null, "laticinios", "Câmara fria", "Câmara fria", 1.6, 25),
  P("creme", "Creme de leite fresco 1 L", "Laticínios", "insumo", "un", "cx", 12, 18, null, "laticinios", "Câmara fria", "Câmara fria", 2, 15),
  P("manteiga", "Manteiga sem sal 500 g", "Laticínios", "insumo", "un", null, 1, 24, null, "laticinios", "Câmara fria", "Câmara fria", 1.2, 40),
  P("leite", "Leite integral 1 L", "Laticínios", "insumo", "un", "cx", 12, 5.2, null, "laticinios", "Câmara fria", "Câmara fria", 4, 20),
  P("ovos", "Ovos brancos (dúzia)", "Laticínios", "insumo", "dz", "cx", 10, 13, null, "laticinios", "Cozinha", "Cozinha", 3, 25),
  P("brioche", "Pão de brioche para hambúrguer", "Insumos de cozinha", "insumo", "un", null, 1, 1.9, null, "padaria", "Cozinha", "Cozinha", 55, 4),
  P("arroz", "Arroz agulhinha", "Insumos de cozinha", "insumo", "kg", "pct", 5, 6.2, null, "mercearia", "Depósito", "Cozinha", 4),
  P("feijao", "Feijão preto", "Insumos de cozinha", "insumo", "kg", null, 1, 8.9, null, "mercearia", "Depósito", "Cozinha", 1.5),
  P("farinha", "Farinha de trigo", "Insumos de cozinha", "insumo", "kg", "pct", 5, 4.8, null, "mercearia", "Depósito", "Cozinha", 2.5),
  P("panko", "Farinha panko", "Insumos de cozinha", "insumo", "kg", null, 1, 22, null, "mercearia", "Depósito", "Cozinha", 0.8),
  P("oleo", "Óleo de soja 900 ml", "Insumos de cozinha", "insumo", "un", "cx", 20, 8.5, null, "mercearia", "Depósito", "Cozinha", 3),
  P("azeite", "Azeite extra virgem 500 ml", "Insumos de cozinha", "insumo", "un", "cx", 12, 39, null, "mercearia", "Depósito", "Cozinha", 0.8),
  P("acucar", "Açúcar refinado", "Insumos de bar", "insumo", "kg", "pct", 5, 4.9, null, "mercearia", "Depósito", "Bar", 2.5),
  P("sal", "Sal refinado", "Insumos de cozinha", "insumo", "kg", null, 1, 2.8, null, "mercearia", "Depósito", "Cozinha", 0.5),
  P("molho", "Polpa de tomate 2 kg", "Insumos de cozinha", "insumo", "un", null, 1, 21, null, "mercearia", "Depósito", "Cozinha", 1),
  P("maionese", "Maionese balde 3 kg", "Insumos de cozinha", "insumo", "un", null, 1, 52, null, "mercearia", "Depósito", "Cozinha", 0.6),
  P("ketchup", "Ketchup 1 kg", "Insumos de cozinha", "insumo", "un", null, 1, 14, null, "mercearia", "Depósito", "Cozinha", 0.6),
  P("shoyu", "Shoyu 1 L", "Insumos de cozinha", "insumo", "un", null, 1, 19, null, "mercearia", "Depósito", "Cozinha", 0.3),
  P("chocolate", "Chocolate meio amargo", "Insumos de cozinha", "insumo", "kg", null, 1, 58, null, "mercearia", "Depósito", "Cozinha", 0.4),
  P("cafe", "Café em grãos especial", "Insumos de bar", "insumo", "kg", null, 1, 78, null, "cafe", "Depósito", "Bar", 0.6),
  P("kraft", "Embalagem kraft para delivery", "Embalagens e descartáveis", "consumo", "un", "pct", 50, 1.35, null, "embalagens", "Depósito", "Cozinha", 40),
  P("copo", "Copo descartável 300 ml", "Embalagens e descartáveis", "consumo", "un", "pct", 100, 0.18, null, "embalagens", "Depósito", "Bar", 30),
  P("guardanapo", "Guardanapo de papel (pacote)", "Embalagens e descartáveis", "consumo", "pct", null, 1, 4.2, null, "embalagens", "Depósito", "Bar", 3),
  P("canudo", "Canudo de papel", "Embalagens e descartáveis", "consumo", "un", "cx", 500, 0.09, null, "embalagens", "Depósito", "Bar", 60),
  P("detergente", "Detergente neutro 5 L", "Limpeza e higiene", "consumo", "un", null, 1, 32, null, "limpeza", "Depósito", "Depósito", 0.15),
  P("desinfetante", "Desinfetante 5 L", "Limpeza e higiene", "consumo", "un", null, 1, 29, null, "limpeza", "Depósito", "Depósito", 0.12),
  P("sabonete", "Sabonete líquido 5 L", "Limpeza e higiene", "consumo", "un", null, 1, 38, null, "limpeza", "Depósito", "Depósito", 0.08),
  P("papel", "Papel toalha (fardo)", "Limpeza e higiene", "consumo", "un", null, 1, 62, null, "limpeza", "Depósito", "Depósito", 0.1),
  P("lixo", "Saco de lixo 100 L (pacote)", "Limpeza e higiene", "consumo", "pct", null, 1, 34, null, "limpeza", "Depósito", "Depósito", 0.25),
  P("alcool", "Álcool 70% 5 L", "Limpeza e higiene", "consumo", "un", null, 1, 41, null, "limpeza", "Depósito", "Depósito", 0.08),
];

const DOW = [0, 0, 0.55, 0.7, 0.95, 1.45, 1.7]; // dom, seg (fechado), ter… sáb
DOW[0] = 1.15;
const DELIVERY_DAYS = [0, 3, 4, 5, 6]; // delivery de quarta a domingo
const INTEGER_UNITS = ["un", "gf", "pct", "dz", "cx", "L"];

/* ---------- gravação em lote ---------- */
async function bulk(db, table, cols, rows) {
  for (let i = 0; i < rows.length; i += 2000) {
    const chunk = rows.slice(i, i + 2000);
    const params = cols.map((_, j) => chunk.map((r) => (r[j] === undefined ? null : r[j])));
    await db.query(
      `insert into ${table} (${cols.map((c) => c[0]).join(",")}) select * from unnest(${cols.map((c, j) => `$${j + 1}::${c[1]}[]`).join(",")})`,
      params,
    );
  }
}

const ts = (date, time) => `${date}T${time}:00-03:00`;

/** Apaga a demonstração anterior (empresa marcada como demo e seus usuários). */
export async function removeDemo(db) {
  await db.query("delete from companies where settings->>'demo' = 'true'");
  await db.query("delete from users where email like $1", [`%@${DEMO_DOMAIN}`]);
}

export async function createDemo(db, today) {
  await removeDemo(db);
  const start = addDays(today, -DAYS);
  const startedAt = `${addDays(start, -1)}T10:00:00-03:00`;

  /* ---------- empresa, usuários, categorias, locais, contas ---------- */
  const company = await db.one(
    `insert into companies (trade_name, legal_name, document, state_registration, segment, email, phone, whatsapp, postal_code, street, number,
       district, city, state, tax_regime, settings, created_at)
     values ('Casa Maré','Casa Maré Bar e Cozinha Ltda','12345678000195','633.214.587.110','Bar e restaurante','contato@casamare.com.br',
       '1332345678','13991234567','11045001','Avenida Bartolomeu de Gusmão','180','Embaré','Santos','SP','Simples Nacional',
       '{"demo": true, "remindDays": [0, 1, 3], "allowNegativeStock": false}', $1) returning id`,
    [startedAt],
  );
  const C = company.id;
  const hash = await hashPassword(DEMO_PASSWORD);
  const users = {};
  for (const u of DEMO_USERS) {
    const row = await db.one(
      "insert into users (name, email, password_hash, email_verified, last_company_id, phone, created_at) values ($1,$2,$3,true,$4,$5,$6) returning id",
      [u.name, `${u.key}@${DEMO_DOMAIN}`, hash, C, `1399${String(1000000 + u.name.length * 13579).slice(-7)}`, startedAt],
    );
    users[u.key] = row.id;
    await db.query("insert into memberships (company_id, user_id, role, created_at) values ($1,$2,$3,$4)", [C, row.id, u.role, startedAt]);
  }
  const OWNER = users.dono;
  const MANAGER = users.gerente;
  const FIN = users.financeiro;
  const STOCK = users.estoque;

  const cats = {};
  for (const kind of Object.keys(DEFAULT_CATEGORIES)) {
    let order = 0;
    for (const item of DEFAULT_CATEGORIES[kind]) {
      const parent = await db.one("insert into categories (company_id, kind, name, dre_line, sort_order) values ($1,$2,$3,$4,$5) returning id", [C, kind, item.name, item.dreLine ?? null, order++]);
      cats[`${kind}:${item.name}`] = parent.id;
      let i = 0;
      for (const child of item.children ?? []) {
        const c = await db.one("insert into categories (company_id, kind, name, parent_id, dre_line, sort_order) values ($1,$2,$3,$4,$5,$6) returning id", [C, kind, child, parent.id, item.dreLine ?? null, i++]);
        cats[`${kind}:${child}`] = c.id;
      }
    }
  }
  cats["produto:Carnes, aves e peixes"] = (await db.one("insert into categories (company_id, kind, name, sort_order) values ($1,'produto','Carnes, aves e peixes',20) returning id", [C])).id;
  cats["despesa:Utensílios e enxoval"] = (await db.one("insert into categories (company_id, kind, name, dre_line, sort_order) values ($1,'despesa','Utensílios e enxoval','custos_fixos',30) returning id", [C])).id;
  const cat = (kind, name) => cats[`${kind}:${name}`];

  const locations = {};
  for (const name of ["Depósito", "Cozinha", "Bar", "Câmara fria"]) locations[name] = (await db.one("insert into stock_locations (company_id, name) values ($1,$2) returning id", [C, name])).id;

  const BANK = (await db.one("insert into financial_accounts (company_id, name, kind, opening_balance, opening_date) values ($1,'Conta corrente PJ','banco',18000,$2) returning id", [C, addDays(start, -1)])).id;
  const CASH = (await db.one("insert into financial_accounts (company_id, name, kind, opening_balance, opening_date) values ($1,'Caixa da casa','caixa',1500,$2) returning id", [C, addDays(start, -1)])).id;

  /* ---------- fornecedores ---------- */
  const sup = {};
  for (const s of SUPPLIERS) {
    const row = await db.one(
      `insert into suppliers (company_id, trade_name, legal_name, document, category_id, status, contact_name, phone, whatsapp, email, city, state,
         order_days, delivery_days, delivery_window, order_cutoff, lead_time_days, min_order, payment_methods, payment_terms,
         rating_quality, rating_price, rating_punctuality, notes, created_at)
       values ($1,$2,$3,$4,$5,'ativo',$6,$7,$8,$9,'Santos','SP',$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) returning id`,
      [
        C,
        s.name,
        s.legal,
        s.doc,
        cat("fornecedor", s.cat),
        s.contact ?? null,
        `13${String(30000000 + s.name.length * 104729).slice(-8)}`,
        s.service ? null : `139${String(80000000 + s.name.length * 7331).slice(-8)}`,
        `contato@${s.key}.com.br`,
        s.order,
        s.delivery,
        s.window ?? null,
        s.cutoff ?? null,
        s.service ? null : (s.lead ?? 1),
        s.min ?? null,
        s.methods,
        s.terms,
        s.rating?.[0] ?? null,
        s.rating?.[1] ?? null,
        s.rating?.[2] ?? null,
        s.service ? "Fornecedor de serviço: contas mensais." : null,
        startedAt,
      ],
    );
    sup[s.key] = { ...s, id: row.id };
  }

  /* ---------- produtos ---------- */
  const products = PRODUCTS.map((raw, i) => {
    const p = { ...raw, daily: raw.daily * SCALE };
    const s = sup[p.sup];
    const gap = intervalDays(s.delivery);
    const peak = 1.5;
    const cover = Math.min(gap + 1.5, p.shelf ? p.shelf * 0.6 : 99);
    const min = roundQty(p.daily * peak * Math.min(gap, 3, cover) * 0.9, p.unit);
    const ideal = roundQty(p.daily * peak * cover, p.unit);
    return {
      ...p,
      cover,
      id: randomUUID(),
      supplierId: s.id,
      categoryId: cat("produto", p.cat),
      store: locations[p.store],
      use: locations[p.use],
      min: Math.max(min, 1),
      ideal: Math.max(ideal, min + 1),
      track: p.shelf > 0,
      code: ean(i + 11),
      packCode: p.pu && p.factor > 1 ? ean(i + 211) : null,
      avg: p.cost,
      last: p.cost,
    };
  });
  const byKey = Object.fromEntries(products.map((p) => [p.key, p]));
  await bulk(
    db,
    "products",
    [["id", "uuid"], ["company_id", "uuid"], ["name", "text"], ["type", "text"], ["sku", "text"], ["category_id", "uuid"], ["unit", "text"], ["purchase_unit", "text"], ["conversion_factor", "numeric"], ["sale_price", "numeric"], ["min_qty", "numeric"], ["ideal_qty", "numeric"], ["default_location_id", "uuid"], ["track_batches", "boolean"], ["created_at", "timestamptz"]],
    products.map((p, i) => [p.id, C, p.name, p.type, `CM-${String(i + 101).padStart(4, "0")}`, p.categoryId, p.unit, p.pu, p.factor, p.sale, p.min, p.ideal, p.store, p.track, startedAt]),
  );
  const codes = [];
  for (const p of products) {
    codes.push([randomUUID(), C, p.id, p.code, 1, "Unidade"]);
    if (p.packCode) codes.push([randomUUID(), C, p.id, p.packCode, p.factor, p.pu === "cx" ? "Caixa" : "Pacote"]);
  }
  await bulk(db, "product_barcodes", [["id", "uuid"], ["company_id", "uuid"], ["product_id", "uuid"], ["code", "text"], ["factor", "numeric"], ["label", "text"]], codes);

  /* ---------- simulação dia a dia ---------- */
  const stock = new Map(); // `${pid}|${loc}|${batch}` → qty
  const batches = []; // {id, productId, code, expires, manufactured}
  const batchInfo = new Map();
  const movements = [];
  const orders = [];
  const items = [];
  const receipts = [];
  const entries = [];
  const settlements = [];
  const counts = [];
  const countItems = [];
  const supplierPrice = new Map();
  let orderNo = 0;

  const qtyAt = (pid, loc) => {
    let q = 0;
    for (const [k, v] of stock) if (k.startsWith(`${pid}|${loc}|`)) q += v;
    return q;
  };
  const totalQty = (pid) => {
    let q = 0;
    for (const [k, v] of stock) if (k.startsWith(`${pid}|`)) q += v;
    return q;
  };
  const add = (pid, loc, batch, q) => {
    const k = `${pid}|${loc}|${batch ?? ""}`;
    const v = round4((stock.get(k) ?? 0) + q);
    if (Math.abs(v) < 0.0005) stock.delete(k);
    else stock.set(k, v);
  };
  const move = (p, loc, batch, type, qty, time, extra = {}) => {
    const sign = ["compra", "devolucao_cliente", "ajuste_entrada", "transferencia_entrada"].includes(type) ? 1 : -1;
    const unitCost = extra.unitCost ?? p.avg;
    const q = sign * qty;
    movements.push([randomUUID(), C, p.id, loc, batch, type, round4(q), round4(unitCost), round2(q * unitCost), extra.reason ?? null, extra.refType ?? null, extra.refId ?? null, extra.group ?? null, extra.supplierId ?? null, time, extra.user ?? STOCK]);
    add(p.id, loc, batch, q);
  };
  const takeFefo = (p, loc, qty) => {
    // devolve [{batch, qty}] respeitando o saldo
    const parts = [];
    let left = qty;
    const keys = [...stock.entries()]
      .filter(([k, v]) => k.startsWith(`${p.id}|${loc}|`) && v > 0)
      .map(([k, v]) => ({ batch: k.split("|")[2] || null, qty: v }))
      .sort((a, b) => (batchInfo.get(a.batch)?.expires ?? "9999").localeCompare(batchInfo.get(b.batch)?.expires ?? "9999"));
    for (const b of keys) {
      if (left <= 0.0005) break;
      const t = round4(Math.min(left, b.qty));
      parts.push({ batch: b.batch, qty: t });
      left = round4(left - t);
    }
    return parts;
  };
  const inbound = (p, q, cost) => {
    const on = Math.max(totalQty(p.id), 0);
    p.avg = on <= 0 ? cost : round4((on * p.avg + q * cost) / (on + q));
    p.last = cost;
  };
  const newBatch = (p, date, supKey) => {
    const id = randomUUID();
    const code = `${supKey.slice(0, 3).toUpperCase()}${date.slice(2, 4)}${date.slice(5, 7)}${date.slice(8, 10)}`;
    const existing = batches.find((b) => b.productId === p.id && b.code === code);
    if (existing) return existing.id;
    const info = { id, productId: p.id, code, expires: addDays(date, p.shelf), manufactured: addDays(date, -1) };
    batches.push(info);
    batchInfo.set(id, info);
    return id;
  };

  // Saldo inicial (implantação do sistema)
  for (const p of products) {
    const q = roundQty(p.ideal * 0.85, p.unit);
    const batch = p.track ? newBatch(p, addDays(start, -2), p.sup) : null;
    move(p, p.store, batch, "ajuste_entrada", q, startedAt, { reason: "Saldo inicial (implantação)", unitCost: p.cost, user: OWNER });
  }

  const pending = []; // pedidos a receber {order, lines, expected}
  let stuckDone = false;
  const countDays = [];
  for (let d = addDays(start, 30); d < today; d = addDays(d, 1)) if (weekdayOf(d) === 1 && addDays(d, 7).slice(5, 7) !== d.slice(5, 7)) countDays.push(d);
  const countSet = new Set(countDays.slice(-3));
  const dailyCost = new Map();
  const deliveryShare = new Map();
  const monthRevenue = new Map();

  for (let i = 0; i < DAYS; i++) {
    const day = addDays(start, i);
    const dow = weekdayOf(day);
    const isToday = day === today;
    const monthIdx = Math.floor(i / 30);

    // 1) Recebimentos previstos para o dia
    for (const po of pending.filter((x) => x.expected === day && !x.received && !x.stuck)) {
      if (isToday && !po.receiveToday) continue;
      const receiptId = randomUUID();
      const stuck = !stuckDone && ["bebidas", "cervejaria", "mercearia"].includes(po.supplierKey) && po.lines.length > 1 && day >= addDays(today, -6) && !isToday;
      const partial = stuck || (!po.forcePartialDone && chance(0.05));
      let anyLeft = false;
      for (const line of po.lines) {
        const p = line.p;
        const want = round4(line.qty - line.received);
        if (want <= 0) continue;
        let q = want;
        if (partial && line === po.lines[po.lines.length - 1] && po.lines.length > 1) {
          q = 0;
          anyLeft = true;
        }
        if (q <= 0) continue;
        const baseQty = round4(q * line.factor);
        const cost = round4(line.price * po.allocation / line.factor);
        const batch = p.track ? newBatch(p, day, p.sup) : null;
        inbound(p, baseQty, cost);
        move(p, p.store, batch, "compra", baseQty, ts(day, "09:30"), { unitCost: cost, refType: "receipt", refId: receiptId, supplierId: po.supplierId, reason: `Pedido #${po.number}` });
        line.received = round4(line.received + q);
      }
      receipts.push([receiptId, C, po.id, day, partial ? "Faltou item: fornecedor sem estoque" : null, receiptId, STOCK, ts(day, "09:40")]);
      if (anyLeft && stuck) {
        stuckDone = true;
        po.stuck = true;
        po.status = "parcial";
        po.notes = "Fornecedor avisou que o último item volta a ter estoque na próxima semana.";
        po.expected = addDays(today, 3);
      } else if (anyLeft) {
        po.expected = addDays(day, 2);
        po.forcePartialDone = true;
        po.status = "parcial";
      } else {
        po.received = true;
        po.status = "recebido";
      }
    }

    // Inventário mensal do bar (última segunda do mês, casa fechada)
    if (countSet.has(day)) {
      const id = randomUUID();
      counts.push([id, C, locations.Bar, "concluida", "Inventário mensal do bar", STOCK, ts(day, "10:00"), ts(day, "12:30"), MANAGER]);
      for (const p of products.filter((x) => x.use === locations.Bar && x.type !== "consumo")) {
        const system = round4(qtyAt(p.id, locations.Bar));
        let diff = 0;
        if (chance(0.2)) diff = INTEGER_UNITS.includes(p.unit) ? pick([-2, -1, -1, 1]) : Math.round(between(-0.6, 0.3) * 10) / 10;
        const counted = Math.max(0, round4(system + diff));
        diff = round4(counted - system);
        countItems.push([randomUUID(), C, id, p.id, counted, system]);
        if (diff > 0) move(p, locations.Bar, null, "ajuste_entrada", diff, ts(day, "12:30"), { reason: "Inventário", refType: "inventory", refId: id, unitCost: p.avg, user: MANAGER });
        else if (diff < 0) for (const part of takeFefo(p, locations.Bar, -diff)) move(p, locations.Bar, part.batch, "ajuste_saida", part.qty, ts(day, "12:30"), { reason: "Inventário", refType: "inventory", refId: id, user: MANAGER });
      }
    }

    // 2) Transferências do depósito para o local de uso
    if (DOW[dow] > 0 && !isToday) {
      for (const p of products) {
        if (p.store === p.use) continue;
        const need = p.daily * 2.2;
        const atUse = qtyAt(p.id, p.use);
        if (atUse >= need) continue;
        const avail = qtyAt(p.id, p.store);
        const q = roundQty(Math.min(avail, need * 2 - atUse), p.unit, true);
        if (q <= 0) continue;
        const group = randomUUID();
        for (const part of takeFefo(p, p.store, q)) {
          move(p, p.store, part.batch, "transferencia_saida", part.qty, ts(day, "15:00"), { group, reason: "Reposição do turno" });
          move(p, p.use, part.batch, "transferencia_entrada", part.qty, ts(day, "15:00"), { group, unitCost: p.avg, reason: "Reposição do turno" });
        }
      }
    }

    // 3) Consumo e vendas do dia (fechado na segunda; hoje ainda não fechou)
    if (DOW[dow] > 0 && !isToday) {
      const season = 1 + 0.12 * Math.sin((i / DAYS) * Math.PI) + (day.slice(5, 7) === "12" ? 0.1 : 0);
      let cost = 0;
      for (const p of products) {
        let factor = DOW[dow] * season;
        if (p.key === "kraft" && !DELIVERY_DAYS.includes(dow)) continue;
        const slow = p.daily < 0.5;
        if (slow && !chance(0.35)) continue;
        let q = p.daily * factor * between(0.75, 1.25) * (slow ? 1 / 0.35 : 1);
        q = roundQty(q, p.unit);
        if (q <= 0) continue;
        const parts = takeFefo(p, p.use, q);
        for (const part of parts) {
          move(p, p.use, part.batch, p.type === "revenda" ? "venda" : "consumo", part.qty, ts(day, "23:30"), { reason: p.type === "revenda" ? "Vendas do dia" : "Consumo do dia" });
          if (p.type !== "consumo") cost += part.qty * p.avg;
        }
      }
      dailyCost.set(day, cost);
      deliveryShare.set(day, DELIVERY_DAYS.includes(dow) ? between(0.14, 0.22) : 0);

      // perdas e desperdício
      for (const p of products.filter((x) => ["Hortifruti", "Carnes, aves e peixes", "Laticínios"].includes(x.cat) || x.key === "gin" || x.key === "tinto")) {
        if (!chance(p.cat === "Hortifruti" ? 0.06 : 0.025)) continue;
        const q = roundQty(p.daily * between(0.1, 0.35), p.unit, true);
        if (q <= 0) continue;
        const type = ["gin", "tinto"].includes(p.key) ? "perda" : pick(["perda", "desperdicio", "desperdicio"]);
        const reason = type === "perda" ? (["gin", "tinto"].includes(p.key) ? "Garrafa quebrada no bar" : pick(["Produto estragado", "Recebido com avaria", "Caiu no chão"])) : pick(["Erro no preparo", "Sobra de produção", "Prato devolvido", "Corte e limpeza acima do normal"]);
        for (const part of takeFefo(p, p.use, q)) move(p, p.use, part.batch, type, part.qty, ts(day, "23:45"), { reason });
      }
    }

    // 4) Lotes vencidos viram perda por vencimento
    for (const b of batches) {
      if (b.expires >= day) continue;
      const p = products.find((x) => x.id === b.productId);
      for (const loc of [p.store, p.use]) {
        const k = `${p.id}|${loc}|${b.id}`;
        const q = stock.get(k);
        if (q && q > 0.0005) move(p, loc, b.id, "vencimento", q, ts(day, "08:00"), { reason: `Lote ${b.code} venceu` });
      }
    }

    // 5) Pedidos de compra nos dias de pedido de cada fornecedor
    for (const s of Object.values(sup)) {
      if (s.service || !s.order.includes(dow)) continue;
      const lead = s.lead ?? 1;
      let expected = addDays(day, lead);
      for (let k = 0; k < 7 && !s.delivery.includes(weekdayOf(expected)); k++) expected = addDays(expected, 1);
      const lines = [];
      for (const p of products.filter((x) => x.sup === s.key)) {
        const incoming = pending.filter((x) => !x.received && !x.stuck).reduce((a, po) => a + po.lines.filter((l) => l.p === p).reduce((b, l) => b + (l.qty - l.received) * l.factor, 0), 0);
        const daysToDelivery = Math.max(0, (Date.parse(expected) - Date.parse(day)) / 86400000);
        const projected = totalQty(p.id) + incoming - p.daily * 1.15 * daysToDelivery;
        if (projected >= p.ideal * 0.75) continue;
        const needBase = p.ideal - projected;
        const factor = p.pu && p.factor > 1 ? p.factor : 1;
        const qty = Math.max(1, Math.ceil(needBase / factor));
        const key = `${s.key}|${p.id}`;
        const drift = 1 + 0.006 * monthIdx + (supplierPrice.has(key) ? 0 : 0);
        const price = round2(p.cost * factor * drift * between(0.97, 1.04));
        supplierPrice.set(key, price);
        lines.push({ p, qty, factor, price, received: 0, unitLabel: factor > 1 ? p.pu : p.unit });
      }
      if (!lines.length) continue;
      orderNo += 1;
      const subtotal = lines.reduce((a, l) => a + l.qty * l.price, 0);
      const freight = s.key === "bebidas" || s.key === "vinhos" ? (subtotal > 2500 ? 0 : 45) : s.key === "mercearia" ? 35 : 0;
      const discount = subtotal > 4000 && chance(0.4) ? round2(subtotal * 0.03) : 0;
      const po = {
        id: randomUUID(),
        number: orderNo,
        supplierKey: s.key,
        supplierId: s.id,
        orderDate: day,
        expected,
        lines,
        freight,
        discount,
        allocation: subtotal > 0 ? 1 + (freight - discount) / subtotal : 1,
        status: "pedido",
        received: false,
        terms: s.terms,
        method: s.methods[0],
        creator: chance(0.6) ? MANAGER : STOCK,
        receiveToday: chance(0.4),
      };
      pending.push(po);
      orders.push(po);
    }
  }

  /* ---------- contagem em andamento no depósito ---------- */
  const openCount = randomUUID();
  counts.push([openCount, C, locations["Depósito"], "aberta", "Contagem semanal do depósito", STOCK, ts(today, "09:00"), null, null]);
  products
    .filter((p) => p.store === locations["Depósito"])
    .forEach((p, idx) => {
      const sys = qtyAt(p.id, locations["Depósito"]);
      countItems.push([randomUUID(), C, openCount, p.id, idx % 2 === 0 ? Math.max(0, roundQty(sys + (chance(0.2) ? -1 : 0), p.unit, true)) : null, null]);
    });

  /* ---------- compras: rascunho e cancelada ---------- */
  orderNo += 1;
  const draft = {
    id: randomUUID(),
    number: orderNo,
    supplierKey: "vinhos",
    supplierId: sup.vinhos.id,
    orderDate: today,
    expected: addDays(today, 10),
    lines: [
      { p: byKey.espumante, qty: 10, factor: 6, price: round2(42 * 6 * 1.03), received: 0, unitLabel: "cx" },
      { p: byKey.branco, qty: 4, factor: 6, price: round2(44 * 6 * 1.03), received: 0, unitLabel: "cx" },
    ],
    freight: 0,
    discount: 120,
    status: "rascunho",
    terms: "30/60",
    method: "boleto",
    notes: "Reforço para o Réveillon. Confirmar com a Camila até dia 15.",
    creator: MANAGER,
  };
  orders.push(draft);
  const canceledBase = orders.find((o) => o.supplierKey === "artesanal" && o.orderDate > addDays(start, 60));
  if (canceledBase) {
    orderNo += 1;
    orders.push({ ...canceledBase, id: randomUUID(), number: orderNo, status: "cancelado", lines: canceledBase.lines.map((l) => ({ ...l, received: 0 })), notes: "Pedido duplicado por engano.", expected: canceledBase.expected, orderDate: canceledBase.orderDate, canceled: true });
  }

  /* ---------- financeiro ---------- */
  const users_ = [OWNER, FIN, MANAGER];
  const entry = (e) => {
    const id = randomUUID();
    entries.push([
      id, C, e.kind, e.description, e.supplierId ?? null, e.categoryId ?? null, e.accountId ?? null, e.method ?? null, round2(e.amount), e.competence ?? e.due, e.due,
      e.scheduled ?? false, e.doc ?? null, e.notes ?? null, e.groupId ?? null, e.n ?? null, e.count ?? null, e.recurrenceId ?? null, e.recurrenceDate ?? null,
      e.detached ?? false, e.purchaseId ?? null, e.canceledAt ?? null, e.createdBy ?? pick(users_), ts(e.createdOn ?? e.competence ?? e.due, "11:00"),
    ]);
    return id;
  };
  const pay = (entryId, date, amount, account, method, extra = {}) => {
    settlements.push([randomUUID(), C, entryId, date, round2(amount), round2(extra.interest ?? 0), round2(extra.fine ?? 0), round2(extra.discount ?? 0), account, method, extra.notes ?? null, extra.reversedAt ?? null, extra.reversedBy ?? null, extra.reason ?? null, extra.user ?? FIN, ts(date, "14:00")]);
  };
  const lateUnpaid = new Set();

  // Compras → contas a pagar
  for (const po of orders) {
    if (po.status === "rascunho" || po.canceled) continue;
    const subtotal = po.lines.reduce((a, l) => a + l.qty * l.price, 0);
    const total = round2(subtotal - po.discount + po.freight);
    const days = parseTermsSimple(po.terms);
    const parts = split(total, days.length);
    days.forEach((d, idx) => {
      const due = addDays(po.orderDate, d);
      const id = entry({
        kind: "despesa",
        description: `Compra #${po.number} · ${sup[po.supplierKey].name}`,
        supplierId: po.supplierId,
        method: po.method,
        amount: parts[idx],
        competence: po.orderDate,
        due,
        n: idx + 1,
        count: days.length,
        purchaseId: po.id,
        doc: `NF ${String(10000 + po.number * 37).slice(-5)}`,
        createdBy: po.creator,
        createdOn: po.orderDate,
        canceledAt: po.canceled ? ts(addDays(po.orderDate, 1), "10:00") : null,
        scheduled: due > today && due <= addDays(today, 7) && chance(0.6),
      });
      if (po.canceled) return;
      if (due < today) {
        if (due >= addDays(today, -6) && (po.supplierKey === "carnes" || po.supplierKey === "gelo") && lateUnpaid.size < 3) {
          lateUnpaid.add(id);
          return;
        }
        const late = chance(0.06) ? Math.floor(between(1, 5)) : 0;
        const payDay = addDays(due, late) <= addDays(today, -1) ? addDays(due, late) : due;
        pay(id, payDay, parts[idx], po.method === "pix" ? (chance(0.08) ? CASH : BANK) : BANK, po.method, late ? { fine: parts[idx] * 0.02, interest: parts[idx] * 0.00033 * late } : {});
      } else if (due === today && chance(0.5)) {
        pay(id, today, parts[idx], BANK, po.method);
      }
    });
  }

  // Faturamento diário: salão (cartão + PIX/dinheiro) e delivery (repasse semanal)
  for (const [day, cost] of dailyCost) {
    const cmvRatio = between(0.3, 0.35);
    const revenue = round2((cost / cmvRatio) * between(0.96, 1.04));
    const dShare = deliveryShare.get(day);
    const delivery = round2(revenue * dShare);
    const salao = round2(revenue - delivery);
    const label = `${day.slice(8, 10)}/${day.slice(5, 7)}`;
    monthRevenue.set(day.slice(0, 7), round2((monthRevenue.get(day.slice(0, 7)) ?? 0) + revenue));
    const s = entry({ kind: "receita", description: `Faturamento ${label} · Salão`, categoryId: cat("receita", "Vendas no salão"), accountId: BANK, method: "cartao_credito", amount: salao, due: day, createdBy: MANAGER, createdOn: day });
    const cashShare = round2(salao * between(0.05, 0.09));
    pay(s, day, salao - cashShare, BANK, "cartao_credito", { user: MANAGER });
    pay(s, day, cashShare, CASH, "dinheiro", { user: MANAGER });
    const fee = round2((salao - cashShare) * 0.0245);
    const f = entry({ kind: "despesa", description: `Taxas de cartão · ${label}`, categoryId: cat("despesa", "Taxas de cartão e plataformas"), accountId: BANK, method: "cartao_credito", amount: fee, due: day, createdBy: MANAGER, createdOn: day });
    pay(f, day, fee, BANK, "cartao_credito", { user: MANAGER });
    if (delivery > 0) {
      // repasse do aplicativo na quarta seguinte ao fim da semana
      let repasse = addDays(day, 1);
      while (weekdayOf(repasse) !== 3) repasse = addDays(repasse, 1);
      repasse = addDays(repasse, 7);
      const d = entry({ kind: "receita", description: `Delivery ${label} · app de entrega`, categoryId: cat("receita", "Delivery"), accountId: BANK, method: "transferencia", amount: delivery, competence: day, due: repasse, createdBy: MANAGER, createdOn: day });
      const commission = round2(delivery * 0.23);
      const c = entry({ kind: "despesa", description: `Comissão do app · ${label}`, categoryId: cat("despesa", "Taxas de cartão e plataformas"), accountId: BANK, method: "transferencia", amount: commission, competence: day, due: repasse, createdBy: MANAGER, createdOn: day });
      if (repasse <= today) {
        pay(d, repasse, delivery, BANK, "transferencia");
        pay(c, repasse, commission, BANK, "transferencia");
      }
    }
  }

  // Simples Nacional sobre o faturamento do mês anterior
  for (const [month, rev] of monthRevenue) {
    if (month >= today.slice(0, 7)) continue;
    const comp = monthEnd(`${month}-01`);
    const due = addDays(comp, 20);
    const amount = round2(rev * 0.078);
    const id = entry({ kind: "despesa", description: `Simples Nacional · ${month.slice(5, 7)}/${month.slice(0, 4)}`, categoryId: cat("despesa", "Impostos sobre vendas"), accountId: BANK, method: "boleto", amount, competence: comp, due, doc: `DAS ${month.replace("-", "")}`, createdBy: FIN, createdOn: addDays(comp, 5) <= today ? addDays(comp, 5) : today });
    if (due < today) pay(id, due, amount, BANK, "boleto");
  }

  // Despesas recorrentes (com regra, como o sistema gera)
  const RULES = [
    { d: "Aluguel do salão", cat: "Aluguel e condomínio", sup: "imobiliaria", amount: 16500, day: 5, method: "boleto" },
    { d: "Condomínio e IPTU", cat: "Aluguel e condomínio", sup: "imobiliaria", amount: 1850, day: 10, method: "boleto" },
    { d: "Salários da equipe", cat: "Salários", amount: 46000, day: 5, method: "transferencia", previous: true },
    { d: "Encargos e benefícios (FGTS, VT, VR)", cat: "Encargos e benefícios", amount: 16500, day: 20, method: "boleto", variable: 0.04, previous: true },
    { d: "Pró-labore dos sócios", cat: "Pró-labore", amount: 12000, day: 5, method: "transferencia", previous: true },
    { d: "Energia elétrica", cat: "Energia elétrica", sup: "energia", amount: 6500, day: 15, method: "boleto", variable: 0.12, previous: true },
    { d: "Água e esgoto", cat: "Água e gás", sup: "agua", amount: 1450, day: 18, method: "boleto", variable: 0.1, previous: true },
    { d: "Gás GLP", cat: "Água e gás", sup: "gas", amount: 690, frequency: "semanal", weekday: 2, method: "pix", account: CASH, variable: 0.15 },
    { d: "Internet fibra 600 mega", cat: "Internet e telefone", sup: "internet", amount: 249.9, day: 10, method: "boleto" },
    { d: "Honorários contábeis", cat: "Contabilidade", sup: "contador", amount: 1400, day: 10, method: "pix" },
    { d: "Sistema de comandas (PDV)", cat: "Sistemas e software", sup: "pdv", amount: 289.9, day: 12, method: "cartao_credito" },
    { d: "Agência de marketing e redes sociais", cat: "Marketing e publicidade", sup: "agencia", amount: 3800, day: 15, method: "pix" },
    { d: "Contrato de manutenção da refrigeração", cat: "Manutenção", sup: "refrigeracao", amount: 650, day: 20, method: "pix" },
    { d: "Dedetização e controle de pragas", cat: "Manutenção", amount: 520, day: 8, method: "pix", frequency: "bimestral" },
    { d: "Tarifas bancárias", cat: "Juros e tarifas bancárias", amount: 129.9, day: 1, method: "transferencia" },
  ];
  const rules = [];
  for (const r of RULES) {
    const ruleId = randomUUID();
    const frequency = r.frequency ?? "mensal";
    let first;
    if (frequency === "semanal") {
      first = start;
      while (weekdayOf(first) !== r.weekday) first = addDays(first, 1);
    } else first = `${start.slice(0, 7)}-${String(r.day).padStart(2, "0")}`;
    if (first < start) first = frequency === "bimestral" ? addMonthsSafe(first, 2, r.day) : addMonthsSafe(first, 1, r.day);
    rules.push([ruleId, C, "despesa", r.d, r.sup ? sup[r.sup].id : null, cat("despesa", r.cat), r.account ?? BANK, r.method, r.amount, Boolean(r.variable), frequency, null, first, null, null, true, OWNER, startedAt]);
    for (const { index: n, date } of recurrenceDates({ frequency, startDate: first }, first, addDays(today, 60))) {
      const amount = r.variable && date <= addDays(today, 10) ? round2(r.amount * between(1 - r.variable, 1 + r.variable)) : r.amount;
      const id = entry({
        kind: "despesa",
        description: r.d,
        supplierId: r.sup ? sup[r.sup].id : null,
        categoryId: cat("despesa", r.cat),
        accountId: r.account ?? BANK,
        method: r.method,
        amount,
        due: date,
        competence: r.previous ? monthEnd(addDays(`${date.slice(0, 7)}-01`, -1)) : date,
        recurrenceId: ruleId,
        recurrenceDate: date,
        n,
        detached: amount !== r.amount,
        createdBy: OWNER,
        createdOn: date < today ? addDays(date, -5) > start ? addDays(date, -5) : start : today,
        scheduled: date > today && date <= addDays(today, 7) && ["boleto", "transferencia"].includes(r.method),
      });
      if (date < today || (date === today && chance(0.5))) {
        if (!(r.d === "Água e esgoto" && date >= addDays(today, -10))) pay(id, date, amount, r.account ?? BANK, r.method);
        else lateUnpaid.add(id);
      }
    }
  }

  // Despesas avulsas e receitas de eventos
  const ONE_OFF = [
    [12, "Conserto da chopeira (troca de serpentina)", "Manutenção", "refrigeracao", 1280, "pix"],
    [26, "Taças de vinho e copos long drink", "Utensílios e enxoval", null, 2140, "cartao_credito", 3],
    [33, "Impulsionamento no Instagram", "Marketing e publicidade", null, 600, "cartao_credito"],
    [47, "Uniformes da equipe (20 camisetas)", "Utensílios e enxoval", null, 1760, "pix"],
    [61, "Impulsionamento no Instagram", "Marketing e publicidade", null, 600, "cartao_credito"],
    [68, "Troca de compressor da câmara fria", "Manutenção", "refrigeracao", 4850, "boleto", 3],
    [75, "Material de escritório e bobinas", "Material de escritório", null, 286.4, "pix"],
    [89, "Impulsionamento no Instagram", "Marketing e publicidade", null, 750, "cartao_credito"],
    [96, "Fotos profissionais do cardápio", "Marketing e publicidade", "agencia", 2400, "pix"],
    [104, "Eletricista: troca de luminárias do salão", "Manutenção", null, 920, "pix"],
    [118, "Impulsionamento no Instagram", "Marketing e publicidade", null, 750, "cartao_credito"],
    [131, "Limpeza de coifa e dutos", "Manutenção", null, 1350, "pix"],
    [139, "Toalhas e panos de prato", "Utensílios e enxoval", null, 480, "pix"],
    [147, "Impulsionamento no Instagram", "Marketing e publicidade", null, 900, "cartao_credito"],
    [158, "Decoração de Natal do salão", "Marketing e publicidade", null, 1650, "cartao_credito", 2],
    [166, "Revisão do ar-condicionado", "Manutenção", "refrigeracao", 780, "pix"],
  ];
  for (const [offset, d, c, s, amount, method, installments] of ONE_OFF) {
    const date = addDays(start, offset);
    if (date > today) continue;
    const parts = installments ? split(amount, installments) : [amount];
    const groupId = installments ? randomUUID() : null;
    parts.forEach((a, idx) => {
      const due = installments ? addMonthsSafe(date, idx, Number(date.slice(8, 10))) : date;
      const id = entry({ kind: "despesa", description: d, supplierId: s ? sup[s].id : null, categoryId: cat("despesa", c), accountId: BANK, method, amount: a, competence: date, due, groupId, n: installments ? idx + 1 : null, count: installments ?? null, createdBy: pick([OWNER, MANAGER, FIN]), createdOn: date });
      if (due <= today) pay(id, due, a, method === "pix" && chance(0.3) ? CASH : BANK, method);
    });
  }
  // Freelancers de fim de semana (pagos na segunda) e rendimentos da conta
  for (let d = start; d < today; d = addDays(d, 1)) {
    if (weekdayOf(d) === 1 && d > addDays(start, 2)) {
      const amount = round2(between(1100, 1900) / 10) * 10;
      const id = entry({ kind: "despesa", description: `Freelancers do fim de semana (${d.slice(8, 10)}/${d.slice(5, 7)})`, categoryId: cat("despesa", "Freelancers e extras"), accountId: CASH, method: "pix", amount, due: d, createdBy: MANAGER, createdOn: d });
      pay(id, d, amount, chance(0.5) ? CASH : BANK, "pix", { user: MANAGER });
    }
    if (d.slice(8, 10) === "01" && d > start) {
      const amount = round2(between(140, 320));
      const id = entry({ kind: "receita", description: "Rendimento da aplicação automática", categoryId: cat("receita", "Rendimentos financeiros"), accountId: BANK, method: "transferencia", amount, due: d, createdBy: FIN, createdOn: d });
      pay(id, d, amount, BANK, "transferencia");
    }
  }
  const EVENTS = [
    [38, "Evento corporativo · confraternização de equipe (60 pessoas)", 9800],
    [74, "Aniversário de 40 anos · salão reservado", 6400],
    [109, "Lançamento de livro · coquetel", 5200],
    [145, "Evento corporativo · happy hour de fim de ano", 12600],
    [178, "Confraternização de fim de ano · escritório de advocacia", 14800],
    [188, "Réveillon · reservas antecipadas (sinal)", 18500],
  ];
  for (const [offset, d, amount] of EVENTS) {
    const date = addDays(start, offset);
    const half = round2(amount / 2);
    const g = randomUUID();
    const sinalDue = addDays(date, -15);
    const a = entry({ kind: "receita", description: `${d} · sinal`, categoryId: cat("receita", "Eventos"), accountId: BANK, method: "pix", amount: half, competence: date, due: sinalDue, groupId: g, n: 1, count: 2, createdBy: MANAGER, createdOn: addDays(sinalDue, -3) <= today ? addDays(sinalDue, -3) : today });
    const b = entry({ kind: "receita", description: `${d} · saldo`, categoryId: cat("receita", "Eventos"), accountId: BANK, method: "pix", amount: amount - half, competence: date, due: date, groupId: g, n: 2, count: 2, createdBy: MANAGER, createdOn: addDays(sinalDue, -3) <= today ? addDays(sinalDue, -3) : today });
    if (sinalDue <= today) pay(a, sinalDue, half, BANK, "pix");
    if (date < today) pay(b, date, amount - half, BANK, "pix");
  }
  // Um pagamento estornado para mostrar o histórico de estorno
  const sample = settlements.find((s) => s[3] > addDays(today, -40) && s[3] < addDays(today, -30));
  if (sample) {
    const copy = [...sample];
    copy[0] = randomUUID();
    copy[11] = ts(copy[3], "16:00");
    copy[12] = FIN;
    copy[13] = "Pagamento lançado em duplicidade";
    settlements.push(copy);
  }

  /* ---------- gravação ---------- */
  await bulk(db, "stock_batches", [["id", "uuid"], ["company_id", "uuid"], ["product_id", "uuid"], ["code", "text"], ["expires_on", "date"], ["manufactured_on", "date"]], batches.map((b) => [b.id, C, b.productId, b.code, b.expires, b.manufactured]));
  const closed = (po) => ["rascunho", "cancelado"].includes(po.status);
  await bulk(
    db,
    "purchase_orders",
    [["id", "uuid"], ["company_id", "uuid"], ["number", "int"], ["supplier_id", "uuid"], ["status", "text"], ["order_date", "date"], ["expected_date", "date"], ["freight", "numeric"], ["discount", "numeric"], ["payment_terms", "text"], ["payment_method", "text"], ["generate_payables", "boolean"], ["payables_generated", "boolean"], ["invoice_number", "text"], ["notes", "text"], ["created_by", "uuid"], ["created_at", "timestamptz"]],
    orders.map((po) => [po.id, C, po.number, po.supplierId, po.status, po.orderDate, po.expected, po.freight, po.discount, po.terms, po.method, true, !closed(po), closed(po) ? null : `NF ${String(10000 + po.number * 37).slice(-5)}`, po.notes ?? null, po.creator, ts(po.orderDate, "16:30")]),
  );
  for (const po of orders) po.lines.forEach((l, idx) => items.push([randomUUID(), C, po.id, l.p.id, l.qty, l.factor, l.unitLabel, l.price, l.received, idx]));
  await bulk(db, "purchase_items", [["id", "uuid"], ["company_id", "uuid"], ["order_id", "uuid"], ["product_id", "uuid"], ["qty", "numeric"], ["factor", "numeric"], ["unit_label", "text"], ["unit_price", "numeric"], ["received_qty", "numeric"], ["sort_order", "int"]], items);
  await bulk(db, "receipts", [["id", "uuid"], ["company_id", "uuid"], ["order_id", "uuid"], ["received_at", "date"], ["notes", "text"], ["request_key", "text"], ["created_by", "uuid"], ["created_at", "timestamptz"]], receipts);
  await bulk(
    db,
    "stock_movements",
    [["id", "uuid"], ["company_id", "uuid"], ["product_id", "uuid"], ["location_id", "uuid"], ["batch_id", "uuid"], ["type", "text"], ["qty", "numeric"], ["unit_cost", "numeric"], ["total_cost", "numeric"], ["reason", "text"], ["reference_type", "text"], ["reference_id", "uuid"], ["transfer_group", "uuid"], ["supplier_id", "uuid"], ["occurred_at", "timestamptz"], ["created_by", "uuid"]],
    movements,
  );
  await db.query(
    "update products p set avg_cost = v.a, last_cost = v.l from unnest($1::uuid[], $2::numeric[], $3::numeric[]) as v(id, a, l) where p.id = v.id",
    [products.map((p) => p.id), products.map((p) => round4(p.avg)), products.map((p) => round4(p.last))],
  );
  const spRows = [];
  for (const p of products) {
    const s = sup[p.sup];
    spRows.push([randomUUID(), C, s.id, p.id, `${s.key.slice(0, 3).toUpperCase()}-${String(p.code).slice(-5)}`, p.pu && p.factor > 1 ? `${p.pu === "cx" ? "Caixa" : p.pu === "un" ? "Unidade" : "Pacote"} com ${p.factor} ${p.unit}` : null, supplierPrice.get(`${s.key}|${p.id}`) ?? round2(p.cost * (p.factor || 1))]);
  }
  // segundo fornecedor para alguns itens (comparação de preço)
  for (const k of ["limao", "laranja", "batata", "tomate", "cebola"]) spRows.push([randomUUID(), C, sup.mercearia.id, byKey[k].id, null, "Caixa 20 kg", round2(byKey[k].cost * 1.08)]);
  for (const k of ["agua", "refri", "tonica"]) spRows.push([randomUUID(), C, sup.cervejaria.id, byKey[k].id, null, `Fardo com ${byKey[k].factor}`, round2(byKey[k].cost * byKey[k].factor * 1.05)]);
  await bulk(db, "supplier_products", [["id", "uuid"], ["company_id", "uuid"], ["supplier_id", "uuid"], ["product_id", "uuid"], ["supplier_code", "text"], ["pack_description", "text"], ["last_price", "numeric"]], spRows);

  await bulk(
    db,
    "recurrence_rules",
    [["id", "uuid"], ["company_id", "uuid"], ["kind", "text"], ["description", "text"], ["supplier_id", "uuid"], ["category_id", "uuid"], ["account_id", "uuid"], ["payment_method", "text"], ["amount", "numeric"], ["variable_amount", "boolean"], ["frequency", "text"], ["interval_days", "int"], ["start_date", "date"], ["end_date", "date"], ["max_occurrences", "int"], ["is_active", "boolean"], ["created_by", "uuid"], ["created_at", "timestamptz"]],
    rules,
  );
  await bulk(
    db,
    "financial_entries",
    [["id", "uuid"], ["company_id", "uuid"], ["kind", "text"], ["description", "text"], ["supplier_id", "uuid"], ["category_id", "uuid"], ["account_id", "uuid"], ["payment_method", "text"], ["amount", "numeric"], ["competence_date", "date"], ["due_date", "date"], ["scheduled", "boolean"], ["document_number", "text"], ["notes", "text"], ["group_id", "uuid"], ["installment_number", "int"], ["installment_count", "int"], ["recurrence_id", "uuid"], ["recurrence_date", "date"], ["detached", "boolean"], ["purchase_id", "uuid"], ["canceled_at", "timestamptz"], ["created_by", "uuid"], ["created_at", "timestamptz"]],
    entries,
  );
  await bulk(
    db,
    "settlements",
    [["id", "uuid"], ["company_id", "uuid"], ["entry_id", "uuid"], ["paid_at", "date"], ["amount", "numeric"], ["interest", "numeric"], ["fine", "numeric"], ["discount", "numeric"], ["account_id", "uuid"], ["payment_method", "text"], ["notes", "text"], ["reversed_at", "timestamptz"], ["reversed_by", "uuid"], ["reverse_reason", "text"], ["created_by", "uuid"], ["created_at", "timestamptz"]],
    settlements,
  );
  await bulk(db, "inventory_counts", [["id", "uuid"], ["company_id", "uuid"], ["location_id", "uuid"], ["status", "text"], ["notes", "text"], ["created_by", "uuid"], ["created_at", "timestamptz"], ["completed_at", "timestamptz"], ["completed_by", "uuid"]], counts);
  await bulk(db, "inventory_count_items", [["id", "uuid"], ["company_id", "uuid"], ["count_id", "uuid"], ["product_id", "uuid"], ["counted_qty", "numeric"], ["system_qty", "numeric"]], countItems);

  const REMINDERS = [
    [1, "Trocar filtros da chopeira", "manutencao", "10:00"],
    [2, "Reunião com o contador: fechamento de novembro", "lembrete", "15:00"],
    [4, "Limpeza da caixa de gordura", "manutencao", "09:00"],
    [6, "Confirmar pedido de espumantes do Réveillon", "pedido", "14:00"],
    [7, "Revisão do extintor e mangueiras", "manutencao", null],
    [10, "Pagar 13º salário (2ª parcela)", "lembrete", null],
    [13, "Festa de fim de ano da equipe", "lembrete", "16:00"],
    [14, "Fechar cardápio do Réveillon", "lembrete", "11:00"],
    [22, "Inventário mensal do bar", "lembrete", "10:00"],
    [42, "Vistoria do AVCB (bombeiros)", "contrato", "09:00"],
    [55, "Renovação do contrato de aluguel", "contrato", null],
    [-3, "Treinamento de drinks da nova carta", "lembrete", "15:00", true],
    [-9, "Manutenção preventiva do forno", "manutencao", "09:00", true],
    [-15, "Reunião com a agência: campanha de dezembro", "lembrete", "11:00", true],
  ];
  await bulk(
    db,
    "reminders",
    [["id", "uuid"], ["company_id", "uuid"], ["title", "text"], ["kind", "text"], ["date", "date"], ["time", "text"], ["done_at", "timestamptz"], ["created_by", "uuid"]],
    REMINDERS.map(([d, t, k, time, done]) => [randomUUID(), C, t, k, addDays(today, d), time, done ? ts(addDays(today, d), "18:00") : null, MANAGER]),
  );
  /* ---------- tarefas, comentários e especiais ---------- */
  const TASKS = [
    ["Conferir a entrega da Peixaria (salmão veio com gelo?)", "recebimento", "alta", STOCK, MANAGER, 0, "aberta"],
    ["Pagar boleto da Águas da Baixada atrasado", "financeiro", "urgente", FIN, OWNER, -2, "aberta"],
    ["Orçar troca da borracha da câmara fria", "manutencao", "normal", MANAGER, OWNER, 5, "andamento"],
    ["Contagem do depósito antes do fim de semana", "estoque", "alta", STOCK, MANAGER, 2, "aberta"],
    ["Fechar escala de garçons para o Réveillon", "equipe", "alta", MANAGER, OWNER, 10, "andamento"],
    ["Pedir catálogo novo da Adega Porto para o fim de ano", "fornecedores", "normal", MANAGER, OWNER, 3, "aberta"],
    ["Enviar fotos do cardápio de verão para a agência", "marketing", "baixa", MANAGER, OWNER, 7, "aberta"],
    ["Renovar o alvará de funcionamento", "vistorias", "alta", OWNER, FIN, 20, "aberta"],
    ["Limpeza pesada da coifa", "limpeza", "normal", STOCK, MANAGER, -6, "concluida"],
    ["Conferir notas fiscais de novembro com o contador", "fiscal", "normal", FIN, OWNER, -4, "concluida"],
  ];
  const taskIds = [];
  for (const [title, category, priority, to, from, due, status] of TASKS) {
    const id = randomUUID();
    taskIds.push(id);
    await db.query(
      `insert into tasks (id, company_id, title, category, priority, status, assigned_to, due_date, created_by, created_at, completed_at, completed_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [id, C, title, category, priority, status, to, addDays(today, due), from, ts(addDays(today, Math.min(due, 0) - 3), "10:00"), status === "concluida" ? ts(addDays(today, due), "17:00") : null, status === "concluida" ? to : null],
    );
  }
  const COMMENTS = [
    ["task", taskIds[2], MANAGER, "O técnico da Polar vem quinta às 10h para medir."],
    ["task", taskIds[2], OWNER, "Ok, pede duas propostas antes de fechar."],
    ["task", taskIds[4], MANAGER, "Faltam 3 pessoas para o turno da madrugada."],
    ["task", taskIds[0], STOCK, "Vou conferir a temperatura na chegada."],
  ];
  const sampleOrder = orders.filter((o) => o.status === "recebido").at(-5);
  if (sampleOrder) COMMENTS.push(["purchase", sampleOrder.id, STOCK, "Duas caixas chegaram amassadas; fornecedor vai abater na próxima."], ["purchase", sampleOrder.id, OWNER, "Anotado. Cobrar o desconto no próximo pedido."]);
  for (const [entity, id, by, body] of COMMENTS) {
    await db.query("insert into comments (company_id, entity, entity_id, body, created_by, created_at) values ($1,$2,$3,$4,$5,$6)", [C, entity, id, body, by, ts(addDays(today, -1), "15:00")]);
  }
  const eventEntries = entries.filter((e) => String(e[3]).startsWith("Evento corporativo")).slice(0, 3);
  for (const e of eventEntries) await db.query("insert into marks (company_id, entity, entity_id, note, created_by) values ($1,'entry',$2,$3,$4) on conflict do nothing", [C, e[0], "Cliente para fidelizar", OWNER]);
  if (sampleOrder) await db.query("insert into marks (company_id, entity, entity_id, note, created_by) values ($1,'purchase',$2,$3,$4)", [C, sampleOrder.id, "Avaria na entrega", OWNER]);

  /* ---------- catálogos de fornecedores (para a cotação mágica) ---------- */
  const CATALOGS = [
    ["bebidas", "Tabela de dezembro", ["Destilados", "Licores e vermutes", "Bebidas não alcoólicas", "Vinhos"], 1.0],
    ["hortifruti", "Lista da semana (WhatsApp)", ["Hortifruti"], 1.0],
    ["mercearia", "Catálogo atacado dezembro", ["Insumos de cozinha", "Insumos de bar", "Bebidas não alcoólicas", "Hortifruti"], 0.97],
    ["carnes", "Tabela de carnes", ["Carnes, aves e peixes"], 1.02],
  ];
  let catalogCount = 0;
  for (const [supKey, title, catsIn, bias] of CATALOGS) {
    const s = sup[supKey];
    const list = products.filter((p) => catsIn.includes(p.cat) && (p.sup === supKey || supKey === "mercearia") && !(supKey === "carnes" && p.sup === "peixaria"));
    if (!list.length) continue;
    const id = randomUUID();
    await db.query(
      "insert into supplier_catalogs (id, company_id, supplier_id, title, source, valid_until, item_count, created_by, created_at) values ($1,$2,$3,$4,'texto',$5,$6,$7,$8)",
      [id, C, s.id, title, addDays(today, 20), list.length, MANAGER, ts(addDays(today, -2), "09:00")],
    );
    const rows = list.map((p) => {
      const packQty = p.pu && p.factor > 1 ? p.factor : 1;
      const price = round2(p.last * packQty * bias * between(0.94, 1.08));
      const unit = ["kg", "L"].includes(p.unit) ? p.unit : "un";
      return [randomUUID(), C, id, p.name, null, null, packQty > 1 ? `${p.pu === "cx" ? "Caixa" : "Pacote"} com ${packQty}` : p.unit, unit, packQty, price, round4(price / packQty)];
    });
    await bulk(db, "catalog_items", [["id", "uuid"], ["company_id", "uuid"], ["catalog_id", "uuid"], ["name", "text"], ["brand", "text"], ["code", "text"], ["pack", "text"], ["unit", "text"], ["pack_qty", "numeric"], ["price", "numeric"], ["unit_price", "numeric"]], rows);
    catalogCount += rows.length;
  }

  await db.query("update companies set purchase_seq = $2 where id = $1", [C, orderNo]);
  await db.query("insert into audit_logs (company_id, user_id, action, entity, entity_id, data) values ($1,$2,'create','company',$3,$4)", [C, OWNER, C, JSON.stringify({ demo: true })]);

  return {
    companyId: C,
    counts: {
      fornecedores: SUPPLIERS.length,
      produtos: products.length,
      compras: orders.length,
      itensDeCompra: items.length,
      recebimentos: receipts.length,
      movimentacoesDeEstoque: movements.length,
      lotes: batches.length,
      lancamentosFinanceiros: entries.length,
      baixas: settlements.length,
      recorrencias: rules.length,
      inventarios: counts.length,
      lembretes: REMINDERS.length,
      tarefas: TASKS.length,
      comentarios: COMMENTS.length,
      itensDeCatalogo: catalogCount,
    },
  };
}

/* ---------- utilitários ---------- */
function intervalDays(days) {
  if (!days?.length) return 7;
  const sorted = [...days].sort();
  let max = 0;
  for (let i = 0; i < sorted.length; i++) {
    const next = i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + 7;
    max = Math.max(max, next - sorted[i]);
  }
  return max;
}
function roundQty(q, unit, floor = false, signed = false) {
  const v = signed ? q : Math.max(0, q);
  if (INTEGER_UNITS.includes(unit)) return floor ? Math.floor(Math.abs(v)) * Math.sign(v || 1) : Math.max(signed ? -Infinity : 0, Math.round(v));
  return Math.round(v * 10) / 10;
}
function parseTermsSimple(t) {
  const s = String(t ?? "").toLowerCase();
  if (!s || s.includes("vista")) return [0];
  return s.split("/").map(Number).filter((n) => Number.isFinite(n));
}
function split(total, n) {
  const base = Math.floor((round2(total) * 100) / n) / 100;
  const out = Array.from({ length: n }, () => base);
  out[n - 1] = round2(total - base * (n - 1));
  return out;
}
function addMonthsSafe(iso, months, anchorDay) {
  const [y, m] = iso.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month0 = total % 12;
  const last = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  return `${year}-${String(month0 + 1).padStart(2, "0")}-${String(Math.min(anchorDay, last)).padStart(2, "0")}`;
}
