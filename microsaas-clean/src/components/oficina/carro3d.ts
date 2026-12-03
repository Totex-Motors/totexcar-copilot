// CARRO 3D (marcação de avarias para estética e funilaria). O visor é a página /carro3d/ (Pátio 3D);
// aqui ficam os modelos disponíveis, a tabela de serviços de referência e as contas dos valores.
export type ServicoMarcado = { id: string; nome: string; mao: number; mat: number };
export type Marcacao = {
  id: string; part: number; peca: string; nome: string; grupo: string;
  tipo: string; sev: 1 | 2 | 3; obs: string; servicos: ServicoMarcado[];
  ponto?: number[] | null; normal?: number[] | null; modelo?: string | null;
};
export type Marcacoes = { modelo: string; itens: Marcacao[] };

export const TIPOS_AVARIA = ["Amassado", "Risco", "Trinca", "Quebra", "Corrosão", "Pintura danificada"];
export const GRAVIDADE: Record<number, { nome: string; mult: number; dica: string; cls: string }> = {
  1: { nome: "Leve", mult: 1, dica: "Estético, sem comprometer a peça", cls: "bg-amber-100 text-amber-900 border-amber-300" },
  2: { nome: "Moderada", mult: 1.4, dica: "Afeta o acabamento e pede reparo com pintura", cls: "bg-orange-100 text-orange-900 border-orange-300" },
  3: { nome: "Grave", mult: 1.9, dica: "Compromete a peça, avalie a troca", cls: "bg-red-100 text-red-900 border-red-300" },
};

// modelos do Pátio 3D publicados em /carro3d/models
export const MODELOS_3D: Record<string, { nome: string; tipo: "Sedã" | "Hatch" | "SUV" | "Picape" }> = {
  "chevrolet-onix": { nome: "Chevrolet Onix Plus", tipo: "Sedã" },
  "vw-virtus": { nome: "VW Virtus", tipo: "Sedã" },
  "volvo-s90": { nome: "Volvo S90", tipo: "Sedã" },
  "vw-golf-2025": { nome: "VW Golf", tipo: "Hatch" },
  "jeep-renegade": { nome: "Jeep Renegade", tipo: "SUV" },
  "jeep-compass": { nome: "Jeep Compass", tipo: "SUV" },
  "toyota-hilux": { nome: "Toyota Hilux", tipo: "Picape" },
};
const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const EXATOS: [RegExp, string][] = [
  [/\bonix\b/, "chevrolet-onix"], [/\bvirtus\b/, "vw-virtus"], [/\bs90\b/, "volvo-s90"], [/\bgolf\b/, "vw-golf-2025"],
  [/\brenegade\b/, "jeep-renegade"], [/\bcompass\b/, "jeep-compass"], [/\bhilux\b/, "toyota-hilux"],
];
const PICAPES = /\b(s10|ranger|toro|strada|saveiro|amarok|frontier|montana|oroch|l200|triton|ram|rampage|maverick|titano)\b/;
const SUVS = /\b(creta|tracker|kicks|hr-?v|wr-?v|t-?cross|nivus|taos|tiguan|duster|ecosport|tucson|sportage|corolla cross|pulse|fastback|captur|kardian|tiggo|sw4|commander|territory|bronco|equinox|trailblazer|spin|aircross|2008|3008|rav4|cr-?v|outlander|asx|eclipse|pajero|ix35|santa fe|haval|song|yuan|x1|x3|q3|q5|gla|glb|glc|xc40|xc60|evoque|discovery|suv)\b/;
const HATCHES = /\b(polo|gol|fox|up|hb20|argo|mobi|uno|palio|kwid|sandero|ka|fiesta|fit|city hatch|yaris|etios|208|207|c3|march|celta|corsa|agile|punto|bravo|i30|a1|a3|dolphin|mini|picanto|hatch)\b/;
// o carro exato quando existe; senão, um modelo do mesmo tipo de carroceria (as peças valem do mesmo jeito)
export function modeloPara(desc?: string | null): { id: string; exato: boolean } {
  const d = sem(String(desc || ""));
  for (const [re, id] of EXATOS) if (re.test(d)) return { id, exato: true };
  if (PICAPES.test(d)) return { id: "toyota-hilux", exato: false };
  if (SUVS.test(d)) return { id: "jeep-renegade", exato: false };
  if (HATCHES.test(d) && !/sedan|seda|plus/.test(d)) return { id: "vw-golf-2025", exato: false };
  return { id: "chevrolet-onix", exato: false };
}

// TABELA DE REFERÊNCIA (a mesma do Pátio 3D): mão de obra, material e se o preço cresce com a gravidade.
// O valor de cada linha pode ser ajustado na hora de marcar. grupos = tipos de peça em que o serviço cabe.
type Item = { id: string; nome: string; cat: string; grupos: string[]; mao: number; mat: number; grav?: boolean };
const PINTAVEL = ["parachoque", "capo", "paralama", "porta", "lateral", "teto", "portamalas", "soleira", "retrovisor", "cacamba"];
const C = (id: string, nome: string, cat: string, grupos: string[], mao: number, mat: number, grav = false): Item => ({ id, nome, cat, grupos, mao, mat, grav });
export const TABELA: Item[] = [
  C("s12", "Martelinho de ouro", "Funilaria", ["porta", "capo", "paralama", "lateral", "teto", "portamalas", "cacamba"], 240, 0, true),
  C("s01", "Reparo e pintura de para-choque", "Funilaria", ["parachoque"], 380, 140, true),
  C("s02", "Reparo de para-choque", "Funilaria", ["parachoque"], 260, 60, true),
  C("s03", "Substituição de para-choque (mão de obra)", "Funilaria", ["parachoque"], 180, 0),
  C("s04", "Recuperação e pintura de porta", "Funilaria", ["porta"], 520, 180, true),
  C("s05", "Recuperação de porta", "Funilaria", ["porta"], 340, 70, true),
  C("s06", "Recuperação de capô", "Funilaria", ["capo"], 460, 110, true),
  C("s07", "Recuperação de para-lama", "Funilaria", ["paralama"], 390, 90, true),
  C("s08", "Recuperação de lateral traseira", "Funilaria", ["lateral"], 620, 160, true),
  C("s09", "Recuperação de teto", "Funilaria", ["teto"], 720, 180, true),
  C("s10", "Recuperação de tampa traseira", "Funilaria", ["portamalas"], 430, 100, true),
  C("s11", "Recuperação de soleira ou estribo", "Funilaria", ["soleira"], 310, 90, true),
  C("s33", "Recuperação de caçamba", "Funilaria", ["cacamba"], 560, 140, true),
  C("s13", "Recuperação de plástico", "Funilaria", ["grade", "parachoque", "retrovisor"], 120, 56, true),
  C("s14", "Pintura de para-choque", "Pintura", ["parachoque"], 320, 180),
  C("s15", "Pintura de porta", "Pintura", ["porta"], 340, 220),
  C("s16", "Pintura de capô", "Pintura", ["capo"], 380, 260),
  C("s34", "Pintura de caçamba", "Pintura", ["cacamba"], 420, 260),
  C("s17", "Retoque de pintura", "Pintura", PINTAVEL, 140, 60, true),
  C("s18", "Polimento técnico da peça", "Pintura", PINTAVEL, 150, 40),
  C("s23", "Troca de vidro (mão de obra)", "Vidros", ["vidro"], 280, 40),
  C("s24", "Reparo de trinca no vidro", "Vidros", ["vidro"], 190, 30, true),
  C("s25", "Polimento de vidro", "Vidros", ["vidro"], 120, 20),
  C("s30", "Polimento de farol", "Estética", ["farol", "lanterna"], 130, 25),
  C("s31", "Recuperação de roda", "Estética", ["roda"], 260, 60, true),
  C("s32", "Pintura de roda", "Estética", ["roda"], 220, 80),
  C("p01", "Troca de grade", "Peças", ["grade"], 120, 690),
  C("p02", "Kit de fixação", "Peças", ["grade", "parachoque", "retrovisor", "farol", "lanterna"], 0, 85),
  C("p03", "Para-choque novo", "Peças", ["parachoque"], 0, 1450),
  C("p04", "Farol completo", "Peças", ["farol"], 0, 2380),
  C("p05", "Lanterna completa", "Peças", ["lanterna"], 0, 1120),
  C("p06", "Capa de retrovisor", "Peças", ["retrovisor"], 0, 340),
  C("p07", "Vidro novo", "Peças", ["vidro"], 0, 1680),
  C("p08", "Pneu", "Peças", ["roda"], 0, 980),
  C("p09", "Protetor de caçamba", "Peças", ["cacamba"], 0, 1290),
];
export type TabelaParceiro = Record<string, { mao: number; mat: number }>;
export const CATEGORIAS_TABELA = ["Funilaria", "Pintura", "Vidros", "Estética", "Peças"];
// o serviço com o preço do parceiro, quando ele (ou a loja) informou; senão, o de referência
export const comTabela = (i: Item, t?: TabelaParceiro | null): Item => (t?.[i.id] ? { ...i, mao: t[i.id].mao, mat: t[i.id].mat } : i);
export const servicosDaPeca = (grupo: string, t?: TabelaParceiro | null) => TABELA.filter((i) => i.grupos.includes(grupo)).map((i) => comTabela(i, t));
// preço de referência do serviço para a gravidade marcada (mão de obra arredondada de 5 em 5)
export function precoDe(item: { mao: number; mat: number; grav?: boolean }, sev: number): { mao: number; mat: number } {
  const m = item.grav ? GRAVIDADE[sev]?.mult || 1 : 1;
  return { mao: m === 1 ? item.mao : Math.round((item.mao * m) / 5) * 5, mat: item.mat };
}
export const totalDaMarca = (m: Marcacao) => m.servicos.reduce((s, x) => s + (Number(x.mao) || 0) + (Number(x.mat) || 0), 0);
export const totais = (itens: Marcacao[]) => itens.reduce((a, m) => { for (const x of m.servicos) { a.mao += Number(x.mao) || 0; a.mat += Number(x.mat) || 0; } return a; }, { mao: 0, mat: 0 });
export const reais = (n: number) => `R$ ${(Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
export const resumoDaMarca = (m: Marcacao) => `${m.nome}: ${m.tipo.toLowerCase()} (${GRAVIDADE[m.sev].nome.toLowerCase()})${m.servicos.length ? ` · ${m.servicos.map((s) => s.nome).join(", ")}` : ""}`;
