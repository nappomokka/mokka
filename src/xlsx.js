// Leitor mínimo de planilhas .xlsx no navegador (sem bibliotecas): vira texto separado por ";" para a IA ler.
// O .xlsx é um zip com XML dentro; o navegador descompacta com DecompressionStream.

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Planilha inválida (não é .xlsx).");
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const files = {};
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    files[name] = { method, size, local };
    p += 46 + nameLen + extraLen + commentLen;
  }
  return async (name) => {
    const f = files[name];
    if (!f) return null;
    const start = f.local + 30 + view.getUint16(f.local + 26, true) + view.getUint16(f.local + 28, true);
    const raw = bytes.subarray(start, start + f.size);
    const data = f.method === 0 ? raw : await inflateRaw(raw);
    return new TextDecoder().decode(data);
  };
}

const parseXml = (text) => new DOMParser().parseFromString(text, "application/xml");
const colIndex = (ref) => {
  const letters = String(ref).replace(/\d+/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

/** Converte .xlsx em texto: uma seção por aba, linhas com colunas separadas por ";". */
export async function xlsxToText(file, { maxRows = 4000 } = {}) {
  const read = await unzip(await file.arrayBuffer());
  const shared = [];
  const ss = await read("xl/sharedStrings.xml");
  if (ss) {
    for (const si of parseXml(ss).getElementsByTagNameNS("*", "si")) {
      shared.push([...si.getElementsByTagNameNS("*", "t")].map((t) => t.textContent).join(""));
    }
  }
  const wb = parseXml((await read("xl/workbook.xml")) ?? "<x/>");
  const rels = parseXml((await read("xl/_rels/workbook.xml.rels")) ?? "<x/>");
  const target = Object.fromEntries([...rels.getElementsByTagNameNS("*", "Relationship")].map((r) => [r.getAttribute("Id"), r.getAttribute("Target")]));
  const sheets = [...wb.getElementsByTagNameNS("*", "sheet")].map((s) => ({
    name: s.getAttribute("name"),
    path: `xl/${String(target[s.getAttribute("r:id") ?? s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id")] ?? "").replace(/^\/?xl\//, "")}`,
  }));
  const out = [];
  let total = 0;
  for (const sheet of sheets) {
    const xml = await read(sheet.path);
    if (!xml) continue;
    const doc = parseXml(xml);
    const lines = [];
    for (const row of doc.getElementsByTagNameNS("*", "row")) {
      const cells = [];
      for (const c of row.getElementsByTagNameNS("*", "c")) {
        const t = c.getAttribute("t");
        const v = c.getElementsByTagNameNS("*", "v")[0]?.textContent ?? "";
        let value = v;
        if (t === "s") value = shared[Number(v)] ?? "";
        else if (t === "inlineStr") value = [...c.getElementsByTagNameNS("*", "t")].map((x) => x.textContent).join("");
        cells[colIndex(c.getAttribute("r"))] = String(value).replace(/[;\n\r]+/g, " ").trim();
      }
      if (cells.some(Boolean)) lines.push(Array.from(cells, (x) => x ?? "").join(";"));
      if (++total >= maxRows) break;
    }
    if (lines.length) out.push(`### Aba: ${sheet.name}\n${lines.join("\n")}`);
    if (total >= maxRows) break;
  }
  if (!out.length) throw new Error("Não encontrei dados na planilha.");
  return out.join("\n\n");
}
