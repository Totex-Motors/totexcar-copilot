// LISTA DE CARROS COMPRADOS (planilha "Faturados" da Movida, ou as linhas copiadas dela): vira uma demanda de
// busca por carro. Colunas: Data do Faturamento | Placa | Versão | Ano Modelo | KM | Cliente | Valor FIPE |
// Valor Venda | Loja | Endereço | Bairro | Cidade | UF | CEP. Os valores de compra NÃO são importados:
// a demanda é para o motorista.
export type CarroComprado = { placa: string; carro: string; km: number | null; loja: string; endereco: string; cidade: string };

const PLACA = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/;
const limpa = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

// uma linha já separada em colunas -> carro (acha a placa e lê as colunas a partir dela)
function daLinha(cols: string[]): CarroComprado | null {
  const c = cols.map(limpa);
  const i = c.findIndex((x) => PLACA.test(x.toUpperCase().replace(/[^A-Z0-9]/g, "")) && x.replace(/[^A-Za-z0-9]/g, "").length === 7);
  if (i < 0) return null;
  const placa = c[i].toUpperCase().replace(/[^A-Z0-9]/g, "");
  const versao = c[i + 1] || "", ano = c[i + 2] || "";
  const km = Number(String(c[i + 3] || "").replace(/[^\d.,]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
  const loja = c[i + 7] || "", rua = c[i + 8] || "", bairro = c[i + 9] || "", cidade = c[i + 10] || "", uf = c[i + 11] || "", cep = c[i + 12] || "";
  const endereco = [rua, bairro, [cidade, uf].filter(Boolean).join("/"), cep ? `CEP ${cep}` : ""].filter(Boolean).join(", ");
  return { placa, carro: [versao, ano].filter(Boolean).join(" ").slice(0, 120), km: km > 0 ? Math.round(km) : null, loja, endereco, cidade };
}

// texto colado do Excel/WhatsApp: colunas por tabulação (ou 2+ espaços, quando a tabulação se perde)
export function lerTextoColado(texto: string): CarroComprado[] {
  const out: CarroComprado[] = [];
  for (const linha of String(texto || "").split(/\r?\n/)) {
    if (!linha.trim()) continue;
    const cols = linha.includes("\t") ? linha.split("\t") : linha.split(/\s{2,}/);
    const x = daLinha(cols);
    if (x && !out.some((o) => o.placa === x.placa)) out.push(x);
  }
  return out;
}

// ---- planilha .xlsx (um zip com XML dentro), lida no próprio celular, sem biblioteca ----
async function inflar(dados: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([dados]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function arquivosDoZip(buf: ArrayBuffer, nomes: (n: string) => boolean): Promise<Record<string, string>> {
  const b = new Uint8Array(buf), v = new DataView(buf), out: Record<string, string> = {};
  let fim = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { fim = i; break; }
  if (fim < 0) throw new Error("arquivo_invalido");
  const total = v.getUint16(fim + 10, true);
  let p = v.getUint32(fim + 16, true);
  for (let n = 0; n < total && v.getUint32(p, true) === 0x02014b50; n++) {
    const metodo = v.getUint16(p + 10, true), tam = v.getUint32(p + 20, true), nLen = v.getUint16(p + 28, true), eLen = v.getUint16(p + 30, true), cLen = v.getUint16(p + 32, true), local = v.getUint32(p + 42, true);
    const nome = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nLen));
    if (nomes(nome)) {
      const ini = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const bruto = b.subarray(ini, ini + tam);
      out[nome] = new TextDecoder().decode(metodo === 0 ? bruto : await inflar(bruto));
    }
    p += 46 + nLen + eLen + cLen;
  }
  return out;
}
const semXml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");
const coluna = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d/g, "")) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };

export async function lerPlanilha(arquivo: File): Promise<CarroComprado[]> {
  const z = await arquivosDoZip(await arquivo.arrayBuffer(), (n) => n === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const textos = [...(z["xl/sharedStrings.xml"] || "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => semXml([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join("")));
  const out: CarroComprado[] = [];
  for (const nome of Object.keys(z).filter((n) => n.includes("worksheets")).sort()) {
    for (const linha of z[nome].matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const cols: string[] = [];
      for (const c of linha[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const corpo = c[3] || "", val = /<v>([^<]*)<\/v>/.exec(corpo)?.[1], inline = /<t[^>]*>([^<]*)<\/t>/.exec(corpo)?.[1];
        cols[coluna(c[1])] = val !== undefined ? (/t="s"/.test(c[2]) ? textos[Number(val)] || "" : semXml(val)) : inline ? semXml(inline) : "";
      }
      const x = daLinha(Array.from(cols, (v) => v || ""));
      if (x && !out.some((o) => o.placa === x.placa)) out.push(x);
    }
  }
  return out;
}
