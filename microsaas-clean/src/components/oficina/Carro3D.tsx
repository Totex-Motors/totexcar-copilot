import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Box, Pencil, Trash2, Check, X } from "lucide-react";
import { GRAVIDADE, MODELOS_3D, TIPOS_AVARIA, precoDe, reais, servicosDaPeca, totais, totalDaMarca, TABELA, CATEGORIAS_TABELA, type Marcacao, type Marcacoes, type TabelaParceiro } from "./carro3d";

// CARRO 3D: o visor (/carro3d/) num quadro e, embaixo, as marcações. Tocar numa peça abre a ficha dela:
// tipo de avaria, gravidade, serviços com valor de referência (ajustável) e observação.
type Peca = { part: number; peca: string; nome: string; grupo: string; ponto?: number[]; normal?: number[]; modelo?: string };

function Visor({ modelo, itens, sel, focar, onPeca, onMarca }: { modelo: string; itens: Marcacao[]; sel: number; focar?: boolean; onPeca?: (p: Peca) => void; onMarca?: (id: string) => void }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [pronto, setPronto] = useState(false);
  const manda = useCallback((msg: Record<string, unknown>) => ref.current?.contentWindow?.postMessage({ origem: "copilot", ...msg }, window.location.origin), []);
  useEffect(() => {
    const ouvir = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.origem !== "carro3d" || e.source !== ref.current?.contentWindow) return;
      if (e.data.t === "pronto") setPronto(true);
      if (e.data.t === "peca") onPeca?.(e.data as Peca);
      if (e.data.t === "marca") onMarca?.(String(e.data.id));
    };
    window.addEventListener("message", ouvir);
    return () => window.removeEventListener("message", ouvir);
  }, [onPeca, onMarca]);
  useEffect(() => { setPronto(false); }, [modelo]);
  const lista = useMemo(() => itens.map((m) => ({ id: m.id, part: m.part, sev: m.sev, ponto: m.ponto, normal: m.normal, modelo: m.modelo })), [itens]);
  useEffect(() => { if (pronto) manda({ t: "marcas", lista }); }, [pronto, lista, manda]);
  useEffect(() => { if (pronto) manda({ t: "selecionar", part: sel, focar: !!focar }); }, [pronto, sel, focar, manda]);
  return <iframe ref={ref} title="Carro em 3D" src={`/carro3d/index.html?m=${modelo}`} className="w-full h-[42vh] min-h-[260px] rounded-lg border-0 bg-[#0A0F1E]" allow="fullscreen" />;
}

const novoId = () => Math.random().toString(36).slice(2, 10);

function Ficha({ m, tabela, onSalvar, onCancelar, onExcluir }: { m: Marcacao; tabela?: TabelaParceiro | null; onSalvar: (m: Marcacao) => void; onCancelar: () => void; onExcluir?: () => void }) {
  const [f, setF] = useState<Marcacao>(m);
  useEffect(() => setF(m), [m]);
  const opcoes = servicosDaPeca(f.grupo, tabela);
  const mudarSev = (sev: 1 | 2 | 3) => setF({ ...f, sev, servicos: f.servicos.map((s) => { const it = opcoes.find((o) => o.id === s.id); return it ? { ...s, ...precoDe(it, sev) } : s; }) });
  const alternar = (id: string, liga: boolean) => {
    const it = opcoes.find((o) => o.id === id)!;
    setF({ ...f, servicos: liga ? [...f.servicos, { id, nome: it.nome, ...precoDe(it, f.sev) }] : f.servicos.filter((s) => s.id !== id) });
  };
  const valor = (id: string, campo: "mao" | "mat", v: string) => setF({ ...f, servicos: f.servicos.map((s) => (s.id === id ? { ...s, [campo]: Math.max(0, Number(v.replace(",", ".")) || 0) } : s)) });
  return (
    <div className="space-y-3">
      <div className="font-semibold">{f.nome}</div>
      <div className="space-y-1"><Label className="text-xs">Tipo de avaria</Label>
        <div className="flex flex-wrap gap-1.5">{TIPOS_AVARIA.map((t) => <button key={t} type="button" onClick={() => setF({ ...f, tipo: t })} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${f.tipo === t ? "border-primary bg-primary/10" : "border-muted"}`}>{t}</button>)}</div>
      </div>
      <div className="space-y-1"><Label className="text-xs">Gravidade</Label>
        <div className="grid grid-cols-3 gap-1.5">{([1, 2, 3] as const).map((s) => <button key={s} type="button" onClick={() => mudarSev(s)} className={`rounded-lg border-2 py-2 text-xs font-semibold ${f.sev === s ? GRAVIDADE[s].cls : "border-muted"}`}>{GRAVIDADE[s].nome}</button>)}</div>
        <p className="text-[11.5px] text-muted-foreground">{GRAVIDADE[f.sev].dica}.</p>
      </div>
      <div className="space-y-1.5"><Label className="text-xs">O que fazer nesta peça</Label>
        {!opcoes.length && <p className="text-xs text-muted-foreground">Sem serviço de referência para esta peça. Descreva na observação.</p>}
        {opcoes.map((o) => {
          const s = f.servicos.find((x) => x.id === o.id);
          return (
            <div key={o.id} className={`rounded-lg border p-2 ${s ? "border-primary/50 bg-primary/5" : ""}`}>
              <label className="flex items-start gap-2 text-sm cursor-pointer"><Checkbox className="mt-0.5" checked={!!s} onCheckedChange={(v) => alternar(o.id, v === true)} /><span className="flex-1">{o.nome} <span className="text-xs text-muted-foreground">· {o.cat}</span></span><span className="text-xs tabular-nums text-muted-foreground shrink-0">{reais(precoDe(o, f.sev).mao + precoDe(o, f.sev).mat)}</span></label>
              {s && (
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <div className="space-y-0.5"><Label className="text-[11px]">Mão de obra (R$)</Label><Input className="h-9" inputMode="decimal" value={String(s.mao)} onChange={(e) => valor(o.id, "mao", e.target.value)} /></div>
                  <div className="space-y-0.5"><Label className="text-[11px]">Peças e material (R$)</Label><Input className="h-9" inputMode="decimal" value={String(s.mat)} onChange={(e) => valor(o.id, "mat", e.target.value)} /></div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="space-y-1"><Label className="text-xs">Observação</Label><Input value={f.obs} onChange={(e) => setF({ ...f, obs: e.target.value.slice(0, 200) })} placeholder="Ex.: amassado pequeno perto da maçaneta" /></div>
      <div className="text-sm">Valor de referência desta peça: <b className="tabular-nums">{reais(totalDaMarca(f))}</b></div>
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => onSalvar(f)}><Check /> Salvar marcação</Button>
        <Button variant="outline" onClick={onCancelar}>Voltar</Button>
        {onExcluir && <Button variant="outline" className="text-red-700" onClick={onExcluir} aria-label="Excluir marcação"><Trash2 /></Button>}
      </div>
    </div>
  );
}

export function ListaMarcacoes({ itens, onEditar }: { itens: Marcacao[]; onEditar?: (m: Marcacao) => void }) {
  const t = totais(itens);
  if (!itens.length) return null;
  return (
    <div className="space-y-1.5">
      {itens.map((m, i) => (
        <div key={m.id} className="rounded-lg border p-2 text-sm flex items-start gap-2">
          <span className={`w-6 h-6 rounded-full grid place-items-center text-xs font-bold border shrink-0 ${GRAVIDADE[m.sev].cls}`}>{i + 1}</span>
          <div className="flex-1 min-w-0">
            <div className="font-medium">{m.nome} <span className="font-normal text-muted-foreground">· {m.tipo.toLowerCase()} · {GRAVIDADE[m.sev].nome.toLowerCase()}</span></div>
            {m.servicos.map((s) => <div key={s.id} className="text-xs text-muted-foreground flex gap-2"><span className="flex-1">{s.nome}</span><span className="tabular-nums">{reais(s.mao + s.mat)}</span></div>)}
            {m.obs && <div className="text-xs">{m.obs}</div>}
          </div>
          {onEditar && <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => onEditar(m)} aria-label={`Editar ${m.nome}`}><Pencil className="w-4 h-4" /></Button>}
        </div>
      ))}
      <div className="rounded-lg bg-slate-50 border p-2 text-sm">Valor de referência: <b className="tabular-nums">{reais(t.mao + t.mat)}</b> <span className="text-xs text-muted-foreground">(mão de obra {reais(t.mao)} + peças e material {reais(t.mat)})</span></div>
    </div>
  );
}

// VÁRIAS PEÇAS DE UMA VEZ: quem marca toca nas peças (uma ou várias) e preenche a ficha uma vez só. Cada
// serviço escolhido vale para as peças em que ele cabe (ex.: "Pintura de porta" só nas portas), com o mesmo
// valor por peça. Depois de salvar, cada peça vira uma marcação e pode ser ajustada sozinha.
function FichaVarias({ pecas, tabela, onTirar, onSalvar, onCancelar }: { pecas: Peca[]; tabela?: TabelaParceiro | null; onTirar: (part: number) => void; onSalvar: (ms: Marcacao[]) => void; onCancelar: () => void }) {
  const [tipo, setTipo] = useState("Amassado");
  const [sev, setSev] = useState<1 | 2 | 3>(1);
  const [obs, setObs] = useState("");
  const [esc, setEsc] = useState<Record<string, { mao: number; mat: number }>>({}); // serviços escolhidos, com o valor por peça
  const grupos = useMemo(() => [...new Set(pecas.map((p) => p.grupo))], [pecas]);
  // serviços que cabem em pelo menos uma das peças selecionadas, sem repetir
  const opcoes = useMemo(() => { const v = new Map<string, ReturnType<typeof servicosDaPeca>[number]>(); for (const g of grupos) for (const o of servicosDaPeca(g, tabela)) if (!v.has(o.id)) v.set(o.id, o); return [...v.values()]; }, [grupos, tabela]);
  const cabeEm = (o: { grupos: string[] }) => pecas.filter((p) => o.grupos.includes(p.grupo));
  // peça que saiu da seleção pode deixar um serviço sem onde aplicar: ele sai junto
  useEffect(() => { setEsc((e) => Object.fromEntries(Object.entries(e).filter(([id]) => opcoes.some((o) => o.id === id)))); }, [opcoes]);
  const mudarSev = (n: 1 | 2 | 3) => { setSev(n); setEsc((e) => Object.fromEntries(Object.keys(e).map((id) => { const o = opcoes.find((x) => x.id === id); return [id, o ? precoDe(o, n) : e[id]]; }))); };
  const total = opcoes.reduce((t, o) => (esc[o.id] ? t + (esc[o.id].mao + esc[o.id].mat) * cabeEm(o).length : t), 0);
  const salvar = () => onSalvar(pecas.map((p) => ({
    id: novoId(), part: p.part, peca: p.peca, nome: p.nome, grupo: p.grupo, tipo, sev, obs: obs.trim(),
    servicos: opcoes.filter((o) => esc[o.id] && o.grupos.includes(p.grupo)).map((o) => ({ id: o.id, nome: o.nome, mao: esc[o.id].mao, mat: esc[o.id].mat })),
    ponto: p.ponto || null, normal: p.normal || null, modelo: p.modelo || null,
  })));
  const varias = pecas.length > 1;
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <div className="text-xs font-semibold">{varias ? `${pecas.length} peças selecionadas` : "Peça selecionada"} <span className="font-normal text-muted-foreground">· toque em outras peças do carro para incluir</span></div>
        <div className="flex flex-wrap gap-1.5">{pecas.map((p) => <span key={p.part} className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/5 pl-3 pr-1 py-1 text-xs font-medium">{p.nome}<button type="button" onClick={() => onTirar(p.part)} className="w-6 h-6 grid place-items-center rounded-full hover:bg-primary/10" aria-label={`Tirar ${p.nome}`}><X className="w-3.5 h-3.5" /></button></span>)}</div>
      </div>
      <div className="space-y-1"><Label className="text-xs">Tipo de avaria</Label>
        <div className="flex flex-wrap gap-1.5">{TIPOS_AVARIA.map((t) => <button key={t} type="button" onClick={() => setTipo(t)} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${tipo === t ? "border-primary bg-primary/10" : "border-muted"}`}>{t}</button>)}</div>
      </div>
      <div className="space-y-1"><Label className="text-xs">Gravidade</Label>
        <div className="grid grid-cols-3 gap-1.5">{([1, 2, 3] as const).map((n) => <button key={n} type="button" onClick={() => mudarSev(n)} className={`rounded-lg border-2 py-2 text-xs font-semibold ${sev === n ? GRAVIDADE[n].cls : "border-muted"}`}>{GRAVIDADE[n].nome}</button>)}</div>
        <p className="text-[11.5px] text-muted-foreground">{GRAVIDADE[sev].dica}.</p>
      </div>
      <div className="space-y-1.5"><Label className="text-xs">O que fazer {varias ? "nessas peças" : "nesta peça"}</Label>
        {!opcoes.length && <p className="text-xs text-muted-foreground">Sem serviço de referência para {varias ? "essas peças" : "esta peça"}. Descreva na observação.</p>}
        {opcoes.map((o) => {
          const e = esc[o.id], onde = cabeEm(o), ref = precoDe(o, sev);
          return (
            <div key={o.id} className={`rounded-lg border p-2 ${e ? "border-primary/50 bg-primary/5" : ""}`}>
              <label className="flex items-start gap-2 text-sm cursor-pointer"><Checkbox className="mt-0.5" checked={!!e} onCheckedChange={(v) => setEsc((x) => { const n = { ...x }; if (v === true) n[o.id] = ref; else delete n[o.id]; return n; })} />
                <span className="flex-1">{o.nome} <span className="text-xs text-muted-foreground">· {o.cat}</span>{varias && <span className="block text-[11.5px] text-muted-foreground">{onde.length === pecas.length ? "em todas as peças" : `em ${onde.length}: ${onde.map((p) => p.nome).join(", ")}`}</span>}</span>
                <span className="text-xs tabular-nums text-muted-foreground shrink-0">{reais(ref.mao + ref.mat)}{varias ? " por peça" : ""}</span></label>
              {e && (
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <div className="space-y-0.5"><Label className="text-[11px]">Mão de obra{varias ? " por peça" : ""} (R$)</Label><Input className="h-9" inputMode="decimal" value={String(e.mao)} onChange={(ev) => setEsc({ ...esc, [o.id]: { ...e, mao: Math.max(0, Number(ev.target.value.replace(",", ".")) || 0) } })} /></div>
                  <div className="space-y-0.5"><Label className="text-[11px]">Peças e material{varias ? " por peça" : ""} (R$)</Label><Input className="h-9" inputMode="decimal" value={String(e.mat)} onChange={(ev) => setEsc({ ...esc, [o.id]: { ...e, mat: Math.max(0, Number(ev.target.value.replace(",", ".")) || 0) } })} /></div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="space-y-1"><Label className="text-xs">Observação</Label><Input value={obs} onChange={(e) => setObs(e.target.value.slice(0, 200))} placeholder="Ex.: amassado pequeno perto da maçaneta" /></div>
      <div className="text-sm">Valor de referência {varias ? `das ${pecas.length} peças` : "desta peça"}: <b className="tabular-nums">{reais(total)}</b></div>
      <div className="flex gap-2">
        <Button className="flex-1" onClick={salvar}><Check /> {varias ? `Salvar as ${pecas.length} marcações` : "Salvar marcação"}</Button>
        <Button variant="outline" onClick={onCancelar}>Cancelar</Button>
      </div>
    </div>
  );
}

// janela de marcação (quem envia o carro) ou de consulta (parceiro e histórico)
export function DialogCarro3D({ aberto, onClose, valor, onChange, carro, somenteLeitura, tabela }: {
  aberto: boolean; onClose: () => void; valor: Marcacoes; onChange?: (v: Marcacoes) => void; carro?: string | null; somenteLeitura?: boolean; tabela?: TabelaParceiro | null;
}) {
  const [edit, setEdit] = useState<Marcacao | null>(null); // marcação já salva, aberta para ajuste
  const [sel, setSel] = useState<Peca[]>([]);             // peças tocadas, ainda sem marcação
  useEffect(() => { if (!aberto) { setEdit(null); setSel([]); } }, [aberto]);
  const itens = valor.itens;
  const abrirPeca = useCallback((p: Peca) => {
    const ja = itens.find((m) => m.part === p.part);
    if (somenteLeitura) { if (ja) setEdit(ja); return; }
    if (ja) { setSel([]); setEdit(ja); return; }
    setEdit(null);
    setSel((s) => (s.some((x) => x.part === p.part) ? s.filter((x) => x.part !== p.part) : [...s, { ...p, modelo: p.modelo || valor.modelo }]));
  }, [itens, somenteLeitura, valor.modelo]);
  const abrirMarca = useCallback((id: string) => { const m = itens.find((x) => x.id === id); if (m) { setSel([]); setEdit(m); } }, [itens]);
  const salvar = (m: Marcacao) => { onChange?.({ ...valor, itens: itens.map((x) => (x.id === m.id ? m : x)) }); setEdit(null); };
  // as peças selecionadas aparecem no carro como pinos, antes mesmo de salvar
  const provisorias: Marcacao[] = useMemo(() => sel.map((p) => ({ id: `sel-${p.part}`, part: p.part, peca: p.peca, nome: p.nome, grupo: p.grupo, tipo: "", sev: 1, obs: "", servicos: [], ponto: p.ponto || null, normal: p.normal || null, modelo: p.modelo || null })), [sel]);
  const mostrados = useMemo(() => [...itens, ...provisorias], [itens, provisorias]);
  const info = MODELOS_3D[valor.modelo];
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[96dvh] overflow-y-auto p-3 sm:p-5" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader><DialogTitle className="flex items-center gap-2 text-base"><Box className="w-4 h-4" /> {somenteLeitura ? "O que fazer no carro" : "Marcar no carro o que fazer"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <Visor modelo={valor.modelo} itens={mostrados} sel={edit?.part || sel[sel.length - 1]?.part || 0} focar={!!edit} onPeca={abrirPeca} onMarca={abrirMarca} />
          <p className="text-[11.5px] text-muted-foreground">{carro ? `${carro} · ` : ""}desenho: {info?.nome || "carro"}{carro && info && !carro.toLowerCase().includes(info.nome.split(" ").pop()!.toLowerCase()) ? " (modelo parecido; as peças valem do mesmo jeito)" : ""}. Arraste para girar{somenteLeitura ? "." : " e toque nas peças para marcar: pode escolher várias e preencher de uma vez."}</p>
          {edit && !somenteLeitura ? (
            <Ficha m={edit} tabela={tabela} onSalvar={salvar} onCancelar={() => setEdit(null)} onExcluir={() => { onChange?.({ ...valor, itens: itens.filter((x) => x.id !== edit.id) }); setEdit(null); }} />
          ) : sel.length && !somenteLeitura ? (
            <FichaVarias pecas={sel} tabela={tabela} onTirar={(part) => setSel((s) => s.filter((x) => x.part !== part))} onCancelar={() => setSel([])}
              onSalvar={(ms) => { onChange?.({ ...valor, itens: [...itens, ...ms] }); setSel([]); }} />
          ) : (
            <>
              {!itens.length && <p className="text-sm text-muted-foreground">Nenhuma peça marcada ainda.</p>}
              <ListaMarcacoes itens={itens} onEditar={somenteLeitura ? undefined : (m) => setEdit(m)} />
              <Button className="w-full" onClick={onClose}>{somenteLeitura ? "Fechar" : itens.length ? `Concluir (${itens.length} ${itens.length === 1 ? "peça marcada" : "peças marcadas"})` : "Fechar"}</Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// TABELA DE PREÇOS do parceiro: mão de obra e peças/material de cada serviço. Quem preenche é a loja ou o
// próprio parceiro; linha em branco usa o valor de referência (mostrado em cinza).
export function DialogTabelaPrecos({ aberto, onClose, tabela, titulo, salvando, onSalvar }: {
  aberto: boolean; onClose: () => void; tabela?: TabelaParceiro | null; titulo: string; salvando?: boolean; onSalvar: (t: TabelaParceiro) => void;
}) {
  const [f, setF] = useState<Record<string, { mao: string; mat: string }>>({});
  useEffect(() => { if (aberto) setF(Object.fromEntries(Object.entries(tabela || {}).map(([k, v]) => [k, { mao: String(v.mao).replace(".", ","), mat: String(v.mat).replace(".", ",") }]))); }, [aberto, tabela]);
  const num = (v: string) => { const n = Number(String(v).replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) && n >= 0 ? n : NaN; };
  const salvar = () => {
    const out: TabelaParceiro = {};
    for (const it of TABELA) {
      const x = f[it.id]; if (!x || (x.mao.trim() === "" && x.mat.trim() === "")) continue;
      const mao = x.mao.trim() === "" ? it.mao : num(x.mao), mat = x.mat.trim() === "" ? it.mat : num(x.mat);
      if (Number.isNaN(mao) || Number.isNaN(mat)) continue;
      out[it.id] = { mao, mat };
    }
    onSalvar(out);
  };
  const proprios = Object.values(f).filter((x) => x.mao.trim() !== "" || x.mat.trim() !== "").length;
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[94dvh] overflow-y-auto p-3 sm:p-5" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader><DialogTitle className="text-base">Tabela de preços · {titulo}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">Preencha a mão de obra e o valor de peças e material de cada serviço. O que ficar em branco usa o valor de referência, que aparece em cinza. Os valores valem para um dano leve; em dano moderado ou grave o sistema aumenta a mão de obra dos reparos.</p>
          {CATEGORIAS_TABELA.map((cat) => (
            <div key={cat} className="space-y-1.5">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{cat}</div>
              {TABELA.filter((i) => i.cat === cat).map((it) => (
                <div key={it.id} className="rounded-lg border p-2">
                  <div className="text-sm font-medium">{it.nome}</div>
                  <div className="grid grid-cols-2 gap-2 mt-1.5">
                    <div className="space-y-0.5"><Label className="text-[11px]">Mão de obra (R$)</Label><Input className="h-9" inputMode="decimal" placeholder={String(it.mao)} value={f[it.id]?.mao ?? ""} onChange={(e) => setF({ ...f, [it.id]: { mao: e.target.value, mat: f[it.id]?.mat ?? "" } })} /></div>
                    <div className="space-y-0.5"><Label className="text-[11px]">Peças e material (R$)</Label><Input className="h-9" inputMode="decimal" placeholder={String(it.mat)} value={f[it.id]?.mat ?? ""} onChange={(e) => setF({ ...f, [it.id]: { mao: f[it.id]?.mao ?? "", mat: e.target.value } })} /></div>
                  </div>
                </div>
              ))}
            </div>
          ))}
          <div className="sticky bottom-0 bg-background pt-2 pb-1 space-y-1.5">
            <div className="text-xs text-muted-foreground">{proprios} serviço{proprios === 1 ? "" : "s"} com valor próprio.</div>
            <Button className="w-full" disabled={salvando} onClick={salvar}><Check /> Salvar tabela</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
