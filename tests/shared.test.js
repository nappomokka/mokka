import { describe, expect, it } from "vitest";
import { can, companySchema, formatDocument, gtinCheckDigit, isValidCnpj, isValidCpf, isValidGtin, mask, unitFromInvoice } from "../src/shared.js";

describe("permissões", () => {
  it("proprietário pode tudo, estoque não vê financeiro", () => {
    expect(can("proprietario", "usuarios", "write")).toBe(true);
    expect(can("estoque", "financeiro")).toBe(false);
    expect(can("gerente", "usuarios", "write")).toBe(false);
  });
});

describe("documentos", () => {
  it("valida CNPJ e CPF", () => {
    expect(isValidCnpj("11.222.333/0001-81")).toBe(true);
    expect(isValidCnpj("11.222.333/0001-82")).toBe(false);
    expect(isValidCpf("529.982.247-25")).toBe(true);
  });
  it("formata e mascara", () => {
    expect(formatDocument("11222333000181")).toBe("11.222.333/0001-81");
    expect(mask.phone("13999998888")).toBe("(13) 99999-8888");
  });
});

describe("empresa", () => {
  it("exige nome e segmento", () => {
    expect(companySchema.safeParse({ tradeName: "", segment: "" }).success).toBe(false);
    expect(companySchema.safeParse({ tradeName: "Bar do Nappo", segment: "Bar" }).success).toBe(true);
  });
});

describe("códigos de barras e nota fiscal", () => {
  it("valida GTIN pelo dígito verificador", () => {
    expect(isValidGtin("7891234567895")).toBe(true);
    expect(isValidGtin("7891234567896")).toBe(false);
    expect(isValidGtin("SEM GTIN")).toBe(false);
    expect(gtinCheckDigit("789123456789")).toBe("5");
  });
  it("converte a unidade da nota para a do estoque", () => {
    expect(unitFromInvoice("CX")).toBe("cx");
    expect(unitFromInvoice("KG")).toBe("kg");
    expect(unitFromInvoice("LT")).toBe("L");
    expect(unitFromInvoice("FD")).toBe("pct");
    expect(unitFromInvoice("UNID")).toBe("un");
  });
  it("permissões novas: tarefas para todos, admin só para o administrador", () => {
    expect(can("estoque", "tarefas", "write")).toBe(true);
    expect(can("gerente", "admin")).toBe(false);
    expect(can("proprietario", "admin", "write")).toBe(true);
    expect(can("estoque", "cotacao", "write")).toBe(false);
  });
});
