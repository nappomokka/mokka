import { describe, expect, it } from "vitest";
import {
  addMonthsKeepingDay, brToIso, computeDre, csvCell, entryStatus, nextAverageCost, parseDecimal, parseTerms, recurrenceDates, splitAmount,
} from "../src/shared.js";

describe("recorrência", () => {
  it("dia 31 vira último dia do mês e volta para 31", () => {
    const d = recurrenceDates({ frequency: "mensal", startDate: "2027-01-31" }, "2027-01-01", "2027-05-31").map((x) => x.date);
    expect(d).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
  });
  it("ano bissexto: 29/02", () => {
    expect(addMonthsKeepingDay("2028-01-31", 1, 31)).toBe("2028-02-29");
    const a = recurrenceDates({ frequency: "anual", startDate: "2028-02-29" }, "2028-01-01", "2030-12-31").map((x) => x.date);
    expect(a).toEqual(["2028-02-29", "2029-02-28", "2030-02-28"]);
  });
  it("limite de ocorrências, fim e a cada X dias", () => {
    expect(recurrenceDates({ frequency: "semanal", startDate: "2027-01-01", maxOccurrences: 3 }, "2027-01-01", "2027-12-31")).toHaveLength(3);
    expect(recurrenceDates({ frequency: "quinzenal", startDate: "2027-01-01", endDate: "2027-01-29" }, "2027-01-01", "2027-12-31")).toHaveLength(3);
    expect(recurrenceDates({ frequency: "dias", intervalDays: 10, startDate: "2027-01-01" }, "2027-01-15", "2027-01-31").map((x) => x.index)).toEqual([3, 4]);
  });
});

describe("financeiro", () => {
  it("status derivado", () => {
    const t = "2027-03-10";
    expect(entryStatus({ amount: 100, paid: 0, dueDate: "2027-03-09" }, t)).toBe("atrasado");
    expect(entryStatus({ amount: 100, paid: 40, dueDate: "2027-03-11" }, t)).toBe("parcial");
    expect(entryStatus({ amount: 100, paid: 100, dueDate: "2027-03-01" }, t)).toBe("pago");
    expect(entryStatus({ amount: 100, paid: 0, dueDate: "2027-03-20", scheduled: true }, t)).toBe("agendado");
    expect(entryStatus({ amount: 100, paid: 0, dueDate: "2027-03-20" }, t)).toBe("pendente");
    expect(entryStatus({ amount: 100, paid: 0, dueDate: "2027-03-01", canceledAt: "x" }, t)).toBe("cancelado");
  });
  it("parcelas sem perder centavos e prazos", () => {
    expect(splitAmount(100, 3)).toEqual([33.33, 33.33, 33.34]);
    expect(parseTerms("30/60/90")).toEqual([30, 60, 90]);
    expect(parseTerms("à vista")).toEqual([0]);
  });
  it("números e datas pt-BR", () => {
    expect(parseDecimal("1.234,56")).toBe(1234.56);
    expect(parseDecimal("2,5")).toBe(2.5);
    expect(brToIso("31/02/2027")).toBe(null);
    expect(brToIso("29/02/2028")).toBe("2028-02-29");
  });
});

describe("estoque", () => {
  it("custo médio ponderado", () => {
    expect(nextAverageCost(0, 0, 10, 5)).toBe(5);
    expect(nextAverageCost(10, 5, 10, 7)).toBe(6);
  });
});

describe("DRE", () => {
  it("exemplo de referência do briefing", () => {
    const dre = computeDre({
      receita_bruta: 100000, deducoes: 6000, cmv: 25000, pessoal: 22000, custos_fixos: 18000, despesas_variaveis: 5000,
      marketing: 2500, administrativo: 2000, depreciacao: 1000, resultado_financeiro: -1500, tributos_lucro: 0,
    });
    expect(dre.receitaLiquida).toBe(94000);
    expect(dre.lucroBruto).toBe(69000);
    expect(dre.ebitda).toBe(19500);
    expect(dre.resultadoLiquido).toBe(17000);
    expect(dre.indicators.margemLiquida.toFixed(3)).toBe("0.181");
    expect(dre.indicators.margemBruta.toFixed(3)).toBe("0.734");
    expect(dre.indicators.cmvSobreReceita.toFixed(3)).toBe("0.266");
  });
  it("sem receita: margens indisponíveis", () => {
    const dre = computeDre({ pessoal: 1000 });
    expect(dre.indicators.margemLiquida).toBe(null);
    expect(dre.indicators.pontoEquilibrio).toBe(null);
  });
});

describe("CSV", () => {
  it("neutraliza fórmulas", () => {
    expect(csvCell("=SOMA(A1)")).toBe("'=SOMA(A1)");
    expect(csvCell("a;b")).toBe('"a;b"');
    expect(csvCell(-10.5)).toBe("-10,5");
  });
});
