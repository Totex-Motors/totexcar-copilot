import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { callDealer, usePosvendaAcao } from "@/hooks/useDealer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { Target, MessageCircle, Phone, Loader2, Copy, Users } from "lucide-react";

// PROSPECÇÃO: clientes da base da loja (compraram há mais de 3 anos) liberados para cada vendedor chamar.
// O vendedor abre a conversa pelo WhatsApp DELE, com a mensagem pronta, e marca como ficou. A gerência
// acompanha por vendedor e libera mais clientes quando quiser. O sistema não envia nada sozinho.
type Contato = { id: string; status: string; obs: string | null; lote: string; atualizado_em: string; nome: string; telefone: string | null; modelo: string | null; ultima_compra: string | null; compras: number };
export const STATUS_PROSP: Record<string, { nome: string; cls: string }> = {
  novo: { nome: "Falta chamar", cls: "bg-slate-100 text-slate-700" },
  sem_resposta: { nome: "Chamei, sem resposta", cls: "bg-amber-100 text-amber-900" },
  conversando: { nome: "Conversando", cls: "bg-sky-100 text-sky-900" },
  interessado: { nome: "Tem interesse", cls: "bg-teal-100 text-teal-900" },
  agendou: { nome: "Agendou visita", cls: "bg-green-100 text-green-900" },
  vendeu: { nome: "Fechou negócio", cls: "bg-green-600 text-white" },
  sem_interesse: { nome: "Sem interesse", cls: "bg-slate-200 text-slate-600" },
  numero_errado: { nome: "Número errado", cls: "bg-slate-200 text-slate-600" },
  nao_contatar: { nome: "Pediu para não chamar", cls: "bg-red-100 text-red-800" },
};
const ORDEM = ["novo", "sem_resposta", "conversando", "interessado", "agendou", "vendeu", "sem_interesse", "numero_errado", "nao_contatar"];
const primeiroNome = (n: string) => { const p = n.trim().split(/\s+/)[0] || ""; return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase(); };
const fone = (t?: string | null) => (t ? t.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3") : "");
const anoDe = (d?: string | null) => (d ? d.slice(0, 4) : "");
// "ONIX" -> "Onix"; siglas e nomes com número ou hífen (HR-V, ix35, HB20) ficam como estão
const modeloBonito = (m?: string | null) => { const t = String(m || "").trim(); return /^[A-ZÀ-Ú]{5,}$/.test(t) ? t.charAt(0) + t.slice(1).toLowerCase() : t; };
// mensagem de abertura: pessoal, sem preço e sem promessa; o vendedor ajusta antes de enviar
export const mensagemProspeccao = (c: { nome: string; modelo: string | null; ultima_compra: string | null }, vendedor: string, loja: string) =>
  `Olá, ${primeiroNome(c.nome)}! Tudo bem? Aqui é ${primeiroNome(vendedor)}, da ${loja}. ${c.modelo ? `Você comprou o ${modeloBonito(c.modelo)} com a gente${anoDe(c.ultima_compra) ? ` em ${anoDe(c.ultima_compra)}` : ""}` : "Você já comprou carro com a gente"} e eu queria saber como está o carro. 🚗\n\nChegaram várias opções no nosso estoque e estamos avaliando usados para troca. Se fizer sentido para você, eu faço a avaliação do seu sem compromisso. Posso te mandar algumas opções?`;

async function chamarVenda(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("dealer-api", { body });
  if (error) { let c = ""; try { c = String((await (error as any).context?.json?.())?.error || ""); } catch { /* */ } throw new Error(c || "erro"); }
  if (data?.error) throw new Error(data.error);
  return data;
}

// ---------- no link do vendedor ----------
export function ProspeccaoVendedor({ token, vendedor, loja }: { token: string; vendedor: string; loja: string }) {
  const qc = useQueryClient();
  const chave = ["prospeccao", token];
  const { data, isLoading } = useQuery({ queryKey: chave, queryFn: async () => (await chamarVenda({ action: "venda_prosp_lista", t: token })) as { contatos: Contato[] }, refetchInterval: 120_000 });
  const [filtro, setFiltro] = useState<"fazer" | "andamento" | "todos">("fazer");
  const [aberto, setAberto] = useState<string | null>(null);
  const [obs, setObs] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState<string | null>(null);
  const todos = data?.contatos || [];
  const n = (s: string[]) => todos.filter((c) => s.includes(c.status)).length;
  const lista = useMemo(() => {
    const f = filtro === "fazer" ? todos.filter((c) => ["novo", "sem_resposta"].includes(c.status)) : filtro === "andamento" ? todos.filter((c) => ["conversando", "interessado", "agendou"].includes(c.status)) : todos;
    return [...f].sort((a, b) => ORDEM.indexOf(a.status) - ORDEM.indexOf(b.status) || a.nome.localeCompare(b.nome));
  }, [todos, filtro]);
  if (!isLoading && !todos.length) return null; // sem clientes liberados, o bloco não aparece

  const marcar = async (c: Contato, status: string) => {
    setSalvando(c.id);
    try { await chamarVenda({ action: "venda_prosp_atualizar", t: token, id: c.id, status, obs: obs[c.id] ?? c.obs ?? "" }); qc.invalidateQueries({ queryKey: chave }); toast({ title: STATUS_PROSP[status].nome }); if (!["conversando", "interessado"].includes(status)) setAberto(null); }
    catch { toast({ title: "Não deu para salvar. Tente de novo.", variant: "destructive" }); }
    finally { setSalvando(null); }
  };
  const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); toast({ title: "Mensagem copiada" }); } catch { prompt("Copie:", t); } };

  return (
    <Card className="border-0 shadow-md" data-guia="prospeccao">
      <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Target className="w-4 h-4 text-primary" /> Prospecção: clientes para chamar</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Clientes que compraram na loja há mais de 3 anos, separados para você. Toque em <b>Chamar no WhatsApp</b>: a conversa abre no seu WhatsApp com a mensagem pronta. Depois marque como ficou.</p>
        <div className="grid grid-cols-4 gap-1.5 text-center">
          {[["Para chamar", n(["novo"])], ["Sem resposta", n(["sem_resposta"])], ["Em andamento", n(["conversando", "interessado", "agendou"])], ["Fechados", n(["vendeu"])]].map(([l, v]) => (
            <div key={String(l)} className="rounded-lg border bg-white py-1.5"><div className="text-lg font-semibold tabular-nums leading-6">{v}</div><div className="text-[10.5px] leading-3 text-muted-foreground">{l}</div></div>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          {([["fazer", `Para fazer (${n(["novo", "sem_resposta"])})`], ["andamento", `Em andamento (${n(["conversando", "interessado", "agendou"])})`], ["todos", `Todos (${todos.length})`]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setFiltro(k)} className={`text-xs px-3 py-1.5 rounded-full border whitespace-nowrap ${filtro === k ? "bg-primary text-primary-foreground border-primary" : "bg-white"}`}>{l}</button>)}
        </div>
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : !lista.length ? <p className="text-sm text-muted-foreground">{filtro === "fazer" ? "Você já chamou todos. Bom trabalho!" : "Nenhum cliente aqui ainda."}</p> : (
          <div className="space-y-2">
            {lista.map((c) => {
              const msg = mensagemProspeccao(c, vendedor, loja), abre = aberto === c.id;
              return (
                <div key={c.id} data-busca-item className="rounded-lg border bg-white p-3 text-sm space-y-2">
                  <div className="flex flex-nowrap items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold truncate">{c.nome}</div>
                      <div className="text-xs text-muted-foreground">{c.modelo ? `Comprou ${modeloBonito(c.modelo)}` : "Cliente da loja"}{anoDe(c.ultima_compra) ? ` em ${anoDe(c.ultima_compra)}` : ""}{c.compras > 1 ? ` · ${c.compras} compras` : ""}</div>
                      <div className="text-xs text-muted-foreground"><Phone className="inline w-3 h-3 mr-1 align-text-bottom" />{fone(c.telefone)}</div>
                    </div>
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${STATUS_PROSP[c.status]?.cls}`}>{STATUS_PROSP[c.status]?.nome}</span>
                  </div>
                  {c.obs && !abre && <div className="text-xs">{c.obs}</div>}
                  <div className="flex flex-wrap gap-2">
                    {c.telefone && c.status !== "nao_contatar" && c.status !== "numero_errado" && <Button size="sm" className="h-9 gap-1 bg-green-600 hover:bg-green-700" asChild><a href={`https://wa.me/55${c.telefone}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" onClick={() => setAberto(c.id)}><MessageCircle className="w-4 h-4" /> Chamar no WhatsApp</a></Button>}
                    <Button size="sm" variant="outline" className="h-9" onClick={() => setAberto(abre ? null : c.id)}>{abre ? "Fechar" : "Marcar como ficou"}</Button>
                  </div>
                  {abre && (
                    <div className="rounded-lg bg-slate-50 border p-2 space-y-2">
                      <div className="text-xs whitespace-pre-wrap text-muted-foreground">{msg}</div>
                      <button type="button" className="text-xs text-primary underline underline-offset-2" onClick={() => copiar(msg)}><Copy className="inline w-3 h-3 mr-1" />Copiar a mensagem</button>
                      <Input className="h-9" value={obs[c.id] ?? c.obs ?? ""} onChange={(e) => setObs({ ...obs, [c.id]: e.target.value })} placeholder="Anotação (ex.: quer SUV automático, volta a falar em janeiro)" />
                      <div className="flex flex-wrap gap-1.5">
                        {ORDEM.filter((s) => s !== "novo").map((s) => <button key={s} type="button" disabled={salvando === c.id} onClick={() => { if (s !== "nao_contatar" || confirm("Marcar que este cliente pediu para não ser chamado? Ele sai da prospecção de toda a loja.")) marcar(c, s); }} className={`rounded-full border px-2.5 py-1.5 text-xs font-medium ${c.status === s ? "border-primary bg-primary/10" : "border-muted bg-white"}`}>{STATUS_PROSP[s].nome}</button>)}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ---------- na gerência e no painel do dono ----------
type Resumo = { vendedores: { id: string; nome: string; total: number; novos: number; contatados: number; sem_resposta: number; conversando: number; interessados: number; agendou: number; vendeu: number; sem_interesse: number; numero_errado: number }[]; quentes: { vendedor: string; cliente: string; modelo: string | null; status: string; obs: string | null; em: string }[]; base: number; distribuidos: number; nao_contatar: number; antigos: number; pode_liberar: boolean };
export function ProspeccaoGerencia({ dealership, somenteLeitura }: { dealership?: string; somenteLeitura?: boolean }) {
  const qc = useQueryClient();
  const acao = usePosvendaAcao();
  const extra = dealership ? { dealership } : {};
  const { data, isLoading } = useQuery({ queryKey: ["prosp-resumo", dealership || null], queryFn: async () => (await callDealer("prosp_resumo", extra)) as Resumo, refetchInterval: 120_000 });
  const [qtd, setQtd] = useState("30");
  const vs = data?.vendedores || [];
  const tot = vs.reduce((a, v) => ({ total: a.total + v.total, contatados: a.contatados + v.contatados, quentes: a.quentes + v.interessados + v.agendou, vendeu: a.vendeu + v.vendeu }), { total: 0, contatados: 0, quentes: 0, vendeu: 0 });
  return (
    <Card className="border-0 shadow-md" data-guia="prospeccao-gerencia">
      <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Target className="w-4 h-4 text-primary" /> Prospecção da base de clientes</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {isLoading || !data ? <Loader2 className="w-5 h-5 animate-spin" /> : (
          <>
            <p className="text-xs text-muted-foreground"><Users className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Base guardada: <b className="text-foreground">{data.base.toLocaleString("pt-BR")}</b> clientes · <b className="text-foreground">{data.antigos.toLocaleString("pt-BR")}</b> compraram há mais de 3 anos e têm telefone · <b className="text-foreground">{data.distribuidos}</b> já liberados para os vendedores{data.nao_contatar ? ` · ${data.nao_contatar} pediram para não ser chamados` : ""}.</p>
            <div className="grid grid-cols-4 gap-1.5 text-center">
              {[["Liberados", tot.total], ["Já chamados", tot.contatados], ["Interesse ou visita", tot.quentes], ["Fechados", tot.vendeu]].map(([l, v]) => (
                <div key={String(l)} className="rounded-lg border bg-white py-1.5"><div className="text-lg font-semibold tabular-nums leading-6">{v}</div><div className="text-[10.5px] leading-3 text-muted-foreground">{l}</div></div>
              ))}
            </div>
            <div className="divide-y rounded-lg border bg-white">
              {vs.map((v) => (
                <div key={v.id} data-busca-item className="p-2.5 text-sm">
                  <div className="flex flex-nowrap items-center gap-2"><b className="flex-1 min-w-0 truncate">{v.nome}</b><span className={`text-xs tabular-nums shrink-0 ${v.total && !v.contatados ? "text-amber-800 font-medium" : "text-muted-foreground"}`}>{v.contatados} de {v.total} chamados</span></div>
                  <div className="h-1.5 rounded bg-slate-100 mt-1.5 overflow-hidden"><div className="h-full bg-primary" style={{ width: `${v.total ? Math.round((v.contatados / v.total) * 100) : 0}%` }} /></div>
                  <div className="flex flex-wrap gap-1 mt-1.5 text-[11px]">
                    {[[v.sem_resposta, "sem resposta", "bg-amber-50 text-amber-900"], [v.conversando, "conversando", "bg-sky-50 text-sky-900"], [v.interessados, "com interesse", "bg-teal-50 text-teal-900"], [v.agendou, "agendou", "bg-green-100 text-green-900"], [v.vendeu, "fechou", "bg-green-600 text-white"], [v.sem_interesse, "sem interesse", "bg-slate-100 text-slate-600"], [v.numero_errado, "número errado", "bg-slate-100 text-slate-600"]].filter(([q]) => Number(q) > 0).map(([q, t, cls]) => <span key={String(t)} className={`px-1.5 py-0.5 rounded ${cls}`}><b className="tabular-nums">{q}</b> {t}</span>)}
                  </div>
                </div>
              ))}
            </div>
            {!!data.quentes.length && (
              <div className="space-y-1">
                <div className="text-xs font-semibold">Quem demonstrou interesse</div>
                {data.quentes.map((q, i) => <div key={i} className="text-xs rounded border bg-white p-2"><span className={`mr-1.5 px-1.5 py-0.5 rounded ${STATUS_PROSP[q.status]?.cls}`}>{STATUS_PROSP[q.status]?.nome}</span><b>{q.cliente}</b>{q.modelo ? ` (${q.modelo})` : ""} · vendedor {q.vendedor}{q.obs ? ` · ${q.obs}` : ""}</div>)}
              </div>
            )}
            {!somenteLeitura && data.pode_liberar && (
              <div className="rounded-lg border p-2.5 space-y-2">
                <div className="text-xs font-semibold">Liberar mais clientes</div>
                <div className="flex flex-nowrap items-center gap-2">
                  <Input className="h-10 w-20" inputMode="numeric" value={qtd} onChange={(e) => setQtd(e.target.value.replace(/\D/g, "").slice(0, 3))} aria-label="Clientes por vendedor" />
                  <span className="text-xs text-muted-foreground flex-1">para cada vendedor</span>
                  <Button className="h-10" disabled={acao.isPending || !(Number(qtd) > 0)} onClick={() => { if (!confirm(`Liberar mais ${qtd} clientes para cada vendedor?`)) return; acao.mutate({ action: "prosp_liberar", por_vendedor: Number(qtd), ...extra }, { onSuccess: (r: any) => { toast({ title: r.liberados ? `${r.liberados} clientes liberados` : "Não há mais clientes para liberar" }); qc.invalidateQueries({ queryKey: ["prosp-resumo"] }); }, onError: () => toast({ title: "Não deu certo", variant: "destructive" }) }); }}>{acao.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Liberar"}</Button>
                </div>
                <p className="text-[11.5px] text-muted-foreground">Saem primeiro os que compraram há pouco mais de 3 anos. Cada cliente vai para um vendedor só.</p>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
