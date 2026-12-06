import { useEffect, useMemo, useRef, useState } from "react";
import { Megaphone, Loader2, Copy, Images, Share2, RefreshCw, Repeat2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { marcaPorNome } from "@/components/mg/marcaDaLoja";

// DIVULGAR HOJE (link do vendedor): três carros do estoque por dia, cada um com a arte pronta para o Status,
// as fotos para o carrossel, a legenda e um link curto que leva a pessoa ao WhatsApp DO VENDEDOR e conta os
// toques. O vendedor posta com um toque, pelo compartilhar do celular; nada é postado sozinho no número dele.
export type CarroDivulgar = { id: string; desc: string; versao: string | null; cor: string | null; preco: number | null; km: number | null; capa: string | null; ano?: number | null; modelo?: string | null; fotos?: string[] };
export type DadosDivulgar = { ref: string; base: string; codes: Record<string, string>; cliques: Record<string, number>; total: number } | null;

const proxy = (u: string, w = 1080) => `https://images.weserv.nl/?url=${encodeURIComponent("ssl:" + u.replace(/^https?:\/\//i, ""))}&w=${w}&output=jpg&q=84`;
const reais = (n: number) => `R$ ${Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
const carregar = (src: string, cors = true) => new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); if (cors) i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = () => erro(new Error("imagem")); i.src = src; });
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
function caixa(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function cobrir(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) { const e = Math.max(w / img.width, h / img.height), sw = w / e, sh = h / e; ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h); }
function linhas(ctx: CanvasRenderingContext2D, texto: string, max: number, limite: number): string[] {
  const out: string[] = []; let atual = "";
  for (const p of texto.split(/\s+/)) { const t = atual ? `${atual} ${p}` : p; if (ctx.measureText(t).width <= max || !atual) atual = t; else { out.push(atual); atual = p; } }
  if (atual) out.push(atual);
  return out.slice(0, limite);
}

// CHAMADA DE TROCA: fala com quem tem o mesmo modelo, alguns anos mais velho ("Tem um Compass 2016 a 2018?").
// A conta da parcela é só um apoio para a conversa do vendedor: não vai na arte nem na legenda, porque anunciar
// parcela exige informar taxa, prazo e valor total.
const TAXA_MES = 0.0199, PRAZO = 48, QUEDA_ANO = 0.08;
export function troca(c: CarroDivulgar): { alvo: string | null; de: number; ate: number; valorTroca: number; diferenca: number; parcela: number } | null {
  if (!c.ano || !c.preco || !c.modelo) return null;
  const ate = c.ano - 2, de = c.ano - 4;
  // carro muito novo: o mesmo modelo de 2 a 4 anos atrás pode nem existir; aí a chamada é para quem quer trocar, sem citar modelo
  const novo = c.ano >= new Date().getFullYear() - 1;
  const valorTroca = Math.round((c.preco * Math.pow(1 - QUEDA_ANO, 3)) / 1000) * 1000; // o mesmo modelo, 3 anos mais velho
  const diferenca = Math.max(0, c.preco - valorTroca);
  const parcela = Math.round((diferenca * TAXA_MES) / (1 - Math.pow(1 + TAXA_MES, -PRAZO)) / 10) * 10;
  return { alvo: novo ? null : `${c.modelo} ${de} a ${ate}`, de, ate, valorTroca, diferenca, parcela };
}

// arte do Status (1080 x 1920): foto do carro, nome, ano e km, preço e o nome do vendedor.
// modo "troca": a chamada para quem tem o modelo mais velho vai em cima, e o preço fica menor.
async function arteStatus(c: CarroDivulgar, vendedor: string, loja: string, modo: "oferta" | "troca" = "oferta"): Promise<File> {
  const tr = modo === "troca" ? troca(c) : null;
  const cv = document.createElement("canvas"); cv.width = 1080; cv.height = 1920;
  const ctx = cv.getContext("2d")!; const F = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
  const g = ctx.createLinearGradient(0, 0, 1080, 1920); g.addColorStop(0, "#061a3a"); g.addColorStop(0.55, "#0a2f7a"); g.addColorStop(1, "#06204f"); ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1920);
  const foto = await carregar(proxy(c.capa!));
  ctx.save(); ctx.globalAlpha = 0.16; cobrir(ctx, foto, 0, 0, 1080, 1920); ctx.restore();
  const logo = marcaPorNome(loja)?.logo;
  if (logo) { try { const l = await carregar(logo, false); const h = 110, w = (l.width / l.height) * h; ctx.fillStyle = "#fff"; caixa(ctx, 540 - w / 2 - 40, 70, w + 80, h + 44, 30); ctx.fill(); ctx.drawImage(l, 540 - w / 2, 92, w, h); } catch { /* sem logo */ } }
  if (tr) {
    // chamada em cima, foto no meio, o carro e o preço embaixo
    ctx.textAlign = "center"; ctx.fillStyle = "#f5c542"; ctx.font = `800 58px ${F}`; ctx.fillText(tr.alvo ? "VOCÊ QUE TEM UM" : "ESTÁ PENSANDO EM", 540, 330);
    ctx.fillStyle = "#fff"; ctx.font = `800 92px ${F}`; let yt = 430; for (const l of linhas(ctx, tr.alvo ? `${tr.alvo}?` : "trocar de carro?", 980, 2)) { ctx.fillText(l, 540, yt); yt += 100; }
    ctx.save(); caixa(ctx, 60, yt - 30, 960, 600, 44); ctx.clip(); cobrir(ctx, foto, 60, yt - 30, 960, 600); ctx.restore();
    ctx.lineWidth = 8; ctx.strokeStyle = "#f5c542"; caixa(ctx, 60, yt - 30, 960, 600, 44); ctx.stroke();
    let yb = yt + 670; ctx.fillStyle = "#fff"; ctx.font = `800 66px ${F}`; ctx.fillText("Eu pego o seu na troca", 540, yb); yb += 80;
    ctx.fillStyle = "#f5c542"; ctx.fillText("e a parcela cabe no seu bolso", 540, yb); yb += 96;
    ctx.fillStyle = "#e2e8f0"; ctx.font = `500 42px ${F}`; for (const l of linhas(ctx, `${c.desc} ${c.ano} · ${reais(c.preco!)}`, 980, 2)) { ctx.fillText(l, 540, yb); yb += 54; }
    ctx.fillStyle = "rgba(255,255,255,.12)"; caixa(ctx, 60, 1610, 960, 220, 40); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = "#f5c542"; ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.font = `800 62px ${F}`; ctx.fillText(`Fale com ${vendedor.split(" ")[0]}`, 540, 1700);
    ctx.font = `500 40px ${F}`; ctx.fillStyle = "#e2e8f0"; ctx.fillText("Toque no link e chame no WhatsApp", 540, 1770);
    const bt = await new Promise<Blob>((ok, erro) => cv.toBlob((b) => (b ? ok(b) : erro(new Error("arte"))), "image/jpeg", 0.9));
    return new File([bt], `troca-${c.id.slice(-6)}.jpg`, { type: "image/jpeg" });
  }
  ctx.save(); caixa(ctx, 60, 290, 960, 720, 44); ctx.clip(); cobrir(ctx, foto, 60, 290, 960, 720); ctx.restore();
  ctx.lineWidth = 8; ctx.strokeStyle = "#f5c542"; caixa(ctx, 60, 290, 960, 720, 44); ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.font = `800 76px ${F}`;
  let y = 1130; for (const l of linhas(ctx, c.desc, 960, 2)) { ctx.fillText(l, 540, y); y += 88; }
  ctx.font = `500 44px ${F}`; ctx.fillStyle = "#cbd5e1";
  ctx.fillText([c.ano, c.km != null ? `${Number(c.km).toLocaleString("pt-BR")} km` : null, c.cor].filter(Boolean).join("  ·  "), 540, y + 6); y += 150;
  ctx.font = `800 128px ${F}`; ctx.fillStyle = "#f5c542"; ctx.fillText(reais(c.preco!), 540, y);
  ctx.fillStyle = "rgba(255,255,255,.12)"; caixa(ctx, 60, 1610, 960, 220, 40); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = "#f5c542"; ctx.stroke();
  ctx.fillStyle = "#fff"; ctx.font = `800 62px ${F}`; ctx.fillText(`Fale com ${vendedor.split(" ")[0]}`, 540, 1700);
  ctx.font = `500 40px ${F}`; ctx.fillStyle = "#e2e8f0"; ctx.fillText("Toque no link e chame no WhatsApp", 540, 1770);
  const blob = await new Promise<Blob>((ok, erro) => cv.toBlob((b) => (b ? ok(b) : erro(new Error("arte"))), "image/jpeg", 0.9));
  return new File([blob], `status-${c.id.slice(-6)}.jpg`, { type: "image/jpeg" });
}

export function DivulgarHoje({ carros, dados, vendedor, loja, buscarFotos }: { carros: CarroDivulgar[]; dados: DadosDivulgar; vendedor: string; loja: string; buscarFotos: (carId: string) => Promise<string[]> }) {
  const [pulo, setPulo] = useState(0);
  const [artes, setArtes] = useState<Record<string, File | "erro">>({});
  const [fotos, setFotos] = useState<Record<string, File[] | "carregando">>({});
  const feito = useRef<Set<string>>(new Set());
  const bons = useMemo(() => carros.filter((c) => c.capa && c.preco && dados?.codes[c.id]), [carros, dados]);
  // os três do dia: mudam todo dia e são diferentes para cada vendedor (para o cliente não ver tudo repetido)
  const doDia = useMemo(() => {
    if (!bons.length || !dados) return [];
    const dia = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const ord = [...bons].sort((a, b) => hash(`${dia}${dados.ref}${a.id}`) - hash(`${dia}${dados.ref}${b.id}`));
    return [0, 1, 2].map((i) => ord[(pulo * 3 + i) % ord.length]).filter((c, i, arr) => arr.indexOf(c) === i);
  }, [bons, dados, pulo]);
  useEffect(() => {
    for (const c of doDia) {
      if (feito.current.has(c.id)) continue;
      feito.current.add(c.id);
      arteStatus(c, vendedor, loja).then((f) => setArtes((a) => ({ ...a, [c.id]: f }))).catch(() => setArtes((a) => ({ ...a, [c.id]: "erro" })));
      if (troca(c)) arteStatus(c, vendedor, loja, "troca").then((f) => setArtes((a) => ({ ...a, [`${c.id}:troca`]: f }))).catch(() => { /* sem arte de troca */ });
    }
  }, [doDia, vendedor, loja]);
  if (!dados || !bons.length) return null;

  const link = (c: CarroDivulgar) => `${dados.base}/o/${dados.codes[c.id]}?v=${dados.ref}`;
  const legenda = (c: CarroDivulgar) => `🚗 ${c.desc}${c.ano ? ` ${c.ano}` : ""}\n${[c.km != null ? `${Number(c.km).toLocaleString("pt-BR")} km` : null, reais(c.preco!)].filter(Boolean).join(" · ")}\n\nChame no WhatsApp:\n${link(c)}`;
  const copiar = async (t: string, aviso = "Legenda e link copiados") => { try { await navigator.clipboard.writeText(t); toast({ title: aviso }); } catch { prompt("Copie:", t); } };
  const legendaTroca = (c: CarroDivulgar) => { const t = troca(c); return t ? `🔁 ${t.alvo ? `Você que tem um ${t.alvo}` : "Está pensando em trocar de carro?"}${t.alvo ? ":" : ""} ${t.alvo ? "eu" : "Eu"} pego o seu na troca neste ${c.desc} ${c.ano}, e a parcela cabe no seu bolso.\n${[c.km != null ? `${Number(c.km).toLocaleString("pt-BR")} km` : null, reais(c.preco!)].filter(Boolean).join(" · ")}\n\nChame no WhatsApp:\n${link(c)}` : legenda(c); };
  const compartilhar = async (c: CarroDivulgar, arquivos: File[], texto = legenda(c)) => {
    try { await navigator.clipboard.writeText(texto); } catch { /* segue */ }
    if (navigator.canShare && navigator.canShare({ files: arquivos })) {
      try { await navigator.share({ files: arquivos, text: texto }); toast({ title: "Se a legenda não for junto, é só colar: já está copiada" }); } catch { /* fechou o compartilhar */ }
      return;
    }
    // sem compartilhar com arquivo (computador): baixa a imagem e deixa a legenda copiada
    for (const f of arquivos) { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    toast({ title: "Imagem baixada e legenda copiada", description: "Poste a imagem e cole a legenda." });
  };
  const carrossel = async (c: CarroDivulgar) => {
    const prontas = fotos[c.id];
    if (Array.isArray(prontas)) return compartilhar(c, prontas);
    if (prontas === "carregando") return;
    setFotos((f) => ({ ...f, [c.id]: "carregando" }));
    try {
      const daFicha = await buscarFotos(c.id).catch(() => [] as string[]);
      const urls = (daFicha.length ? daFicha : [c.capa!]).slice(0, 8);
      const arqs = (await Promise.all(urls.map(async (u, i) => { try { const r = await fetch(proxy(u, 1440)); return r.ok ? new File([await r.blob()], `foto-${i + 1}.jpg`, { type: "image/jpeg" }) : null; } catch { return null; } }))).filter(Boolean) as File[];
      const arte = artes[c.id];
      const todas = [...(arte && arte !== "erro" ? [arte] : []), ...arqs];
      if (!todas.length) throw new Error("sem fotos");
      setFotos((f) => ({ ...f, [c.id]: todas }));
      toast({ title: `${todas.length} imagens prontas`, description: "Toque de novo em Carrossel para postar." });
    } catch { setFotos((f) => { const n = { ...f }; delete n[c.id]; return n; }); toast({ title: "Não deu para baixar as fotos. Tente de novo.", variant: "destructive" }); }
  };

  return (
    <section className="rounded-xl bg-white shadow-md p-4 space-y-3" data-guia="divulgar-hoje">
      <div className="flex flex-nowrap items-center gap-2">
        <h2 className="font-semibold text-base flex flex-nowrap items-center gap-2 flex-1 min-w-0"><Megaphone className="w-4 h-4 text-primary shrink-0" /> Divulgar hoje</h2>
        {bons.length > 3 && <Button size="sm" variant="ghost" className="h-8 gap-1 text-muted-foreground shrink-0" onClick={() => setPulo((p) => p + 1)}><RefreshCw className="w-3.5 h-3.5" /> Trocar os carros</Button>}
      </div>
      <p className="text-xs text-muted-foreground">Três carros do estoque para você postar hoje. A arte já vem com o seu nome, e o link leva a pessoa direto para o <b>seu WhatsApp</b>. {dados.total > 0 ? <b>{dados.total} {dados.total === 1 ? "pessoa tocou" : "pessoas tocaram"} nos seus links nos últimos 30 dias.</b> : "Quando alguém tocar no seu link, o número aparece aqui."}</p>
      {doDia.map((c) => {
        const arte = artes[c.id], ft = fotos[c.id], n = dados.cliques[c.id] || 0, tr = troca(c), arteTroca = artes[`${c.id}:troca`];
        return (
          <div key={c.id} className="rounded-lg border p-2.5 space-y-2">
            <div className="flex flex-nowrap gap-3 items-center">
              <img src={proxy(c.capa!, 240)} alt="" className="w-20 h-16 rounded-md object-cover shrink-0 bg-slate-100" loading="lazy" />
              <div className="flex-1 min-w-0"><div className="font-medium text-sm leading-5 truncate">{c.desc}{c.ano ? ` ${c.ano}` : ""}</div><div className="text-xs text-muted-foreground">{[c.km != null ? `${Number(c.km).toLocaleString("pt-BR")} km` : null, reais(c.preco!)].filter(Boolean).join(" · ")}</div>{n > 0 && <div className="text-xs font-medium text-green-800">{n} {n === 1 ? "pessoa tocou" : "pessoas tocaram"} no link deste carro</div>}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" className="h-9 gap-1 bg-green-600 hover:bg-green-700" disabled={!arte || arte === "erro"} onClick={() => arte && arte !== "erro" && compartilhar(c, [arte])}>{!arte ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />} {arte === "erro" ? "Arte indisponível" : "Postar no Status"}</Button>
              {tr && <Button size="sm" className="h-9 gap-1" disabled={!arteTroca || arteTroca === "erro"} onClick={() => arteTroca && arteTroca !== "erro" && compartilhar(c, [arteTroca], legendaTroca(c))}>{!arteTroca ? <Loader2 className="w-4 h-4 animate-spin" /> : <Repeat2 className="w-4 h-4" />} Chamada de troca</Button>}
              <Button size="sm" variant="outline" className="h-9 gap-1" disabled={ft === "carregando"} onClick={() => carrossel(c)}>{ft === "carregando" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Images className="w-4 h-4" />} {Array.isArray(ft) ? `Postar carrossel (${ft.length})` : "Carrossel"}</Button>
              <Button size="sm" variant="outline" className="h-9 gap-1" onClick={() => copiar(legenda(c))}><Copy className="w-4 h-4" /> Legenda e link</Button>
            </div>
            {tr && tr.alvo && <p className="text-[11.5px] leading-4 text-muted-foreground"><b>Chamada de troca:</b> fala com quem tem um {tr.alvo}. <b>Conta para a sua conversa</b> (não vai na arte): um {c.modelo} {tr.de + 1} vale por volta de {reais(tr.valorTroca)} na troca, sobra perto de {reais(tr.diferenca)}, que dá cerca de {PRAZO}x de {reais(tr.parcela)}. É estimativa: o valor da troca depende da avaliação e a parcela, da financeira.</p>}
          </div>
        );
      })}
    </section>
  );
}
