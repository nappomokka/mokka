import { describe, expect, it } from "vitest";
import { can, companySchema, formatDocument, isValidCnpj, isValidCpf, mask } from "../src/shared.js";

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
