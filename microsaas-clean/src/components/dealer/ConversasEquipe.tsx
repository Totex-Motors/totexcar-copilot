import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MessagesSquare, Loader2, Search, User, Headset, Bot, FileText, ShieldCheck, ChevronRight } from "lucide-react";
import { usePosvendaCaso } from "@/hooks/useDealer";

// CONVERSAS (CRM da loja) no link da gerência e da diretoria: o que passa pelo sistema, guardado e
// organizado por cliente, por colaborador e no grupo da loja. Só leitura.
//  - Clientes: os atendimentos cliente ↔ equipe feitos pelo Co-pilot, com a conversa inteira;
//  - Equipe: o que cada pessoa atendeu, em quanto tempo, a nota e a participação no grupo;
//  - Grupo: o histórico das mensagens do grupo da loja, com busca.
// A conversa particular do cliente com o assistente não aparece aqui: é privada.

type Atendimento = {
  id: string; numero: number; cliente: string; car_desc: string | null; placa: string | null; motivo_txt: string; resumo: string | null;
  status: string; vendedor_id: string | null; agente_id: string | null; vendedor_nome: string | null; agente_nome: string | null;
  nota: number | null; created_at: string; mensagens: number; ultima: { de: string; autor: string | null; texto: string; em: string } | null;
};
type Pessoa = {
  id: string; nome: string; papel: string; atendeu: number; em_aberto: number; clientes_dele: number; nao_assumiu: number;
  nota: number | null; min_assumir: number | null; msgs_grupo: number; pedidos_feitos: number; pedidos_executados: number;
};
type MsgGrupo = { id: string; autor_nome: string | null; membro_id: string | null; do_sistema: boolean; texto: string | null; created_at: string };

const PAPEL: Record<string, string> = { vendedor: "Vendedor", gerente_manutencao: "Gerente de manutenção", apoio_manutencao: "Apoio de manutenção", gerente_geral: "Gerente geral" };
const SIT: Record<string, { txt: string; cls: string }> = {
  aberto: { txt: "Esperando alguém", cls: "bg-amber-100 text-amber-900" },
  em_atendimento: { txt: "Em atendimento", cls: "bg-teal-100 text-teal-900" },
  encerrado: { txt: "Encerrado", cls: "bg-slate-100 text-slate-600" },
  cancelado: { txt: "Cancelado", cls: "bg-slate-100 text-slate-600" },
};
const quando = (s: string) => new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const dia = (s: string) => new Date(s).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
const tempo = (m: number | null) => (m == null ? "—" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// pelo link da equipe vai o token; no painel do lojista (com login) vai a sessão e, se houver, a loja escolhida
type Acesso = { token?: string; dealership?: string };
async function chamar(a: Acesso, body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("dealer-api", { body: { ...body, ...(a.token ? { t: a.token } : a.dealership ? { dealership: a.dealership } : {}) } });
  if (error || data?.error) throw new Error(data?.error || "erro");
  return data;
}

export function ConversasEquipe({ token, dealership }: Acesso) {
  const acesso: Acesso = { token, dealership };
  const [aba, setAba] = useState<"clientes" | "equipe" | "grupo">("clientes");
  const [pessoa, setPessoa] = useState("");       // filtro por colaborador (id)
  const [q, setQ] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["crm-resumo", token || null, dealership || null],
    queryFn: async () => (await chamar(acesso, { action: "crm_resumo", dias: 90 })) as { atendimentos: Atendimento[]; equipe: Pessoa[] },
    refetchInterval: 120_000,
  });
  const equipe = data?.equipe || [];
  const atend = useMemo(() => {
    const t = norm(q.trim());
    return (data?.atendimentos || []).filter((a) =>
      (!pessoa || a.agente_id === pessoa || a.vendedor_id === pessoa) &&
      (!t || norm([a.cliente, a.car_desc, a.placa, a.resumo, a.agente_nome, a.vendedor_nome, `#${a.numero}`].filter(Boolean).join(" ")).includes(t)));
  }, [data, pessoa, q]);

  return (
    <Card className="border-0 shadow-md" data-guia="conversas">
      <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><MessagesSquare className="w-4 h-4 text-primary" /> Conversas</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Tudo o que passa pelo sistema fica guardado aqui: as conversas dos clientes com a equipe, o que cada colaborador atendeu e o grupo da loja.</p>
        <div className="flex flex-nowrap gap-1.5">
          {([["clientes", "Clientes"], ["equipe", "Equipe"], ["grupo", "Grupo da loja"]] as const).map(([k, t]) => (
            <Button key={k} size="sm" className="h-9 flex-1" variant={aba === k ? "default" : "outline"} onClick={() => setAba(k)}>{t}</Button>
          ))}
        </div>

        {aba === "clientes" && (
          <>
            <div className="relative"><Search className="w-4 h-4 absolute left-2.5 top-3 text-muted-foreground" /><Input className="pl-8 h-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente, carro, placa ou assunto" /></div>
            <select className="w-full h-10 rounded-md border bg-white px-2 text-sm" value={pessoa} onChange={(e) => setPessoa(e.target.value)} aria-label="Filtrar por colaborador">
              <option value="">Todos os colaboradores</option>
              {equipe.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
            {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : !atend.length ? (
              <p className="text-sm text-muted-foreground py-2">{q || pessoa ? "Nenhuma conversa com esse filtro." : "Nenhuma conversa de cliente com a equipe nos últimos 90 dias. Elas aparecem aqui quando um cliente pede a loja pelo Co-pilot e alguém assume."}</p>
            ) : (
              <div className="divide-y rounded-lg border bg-white">
                {atend.map((a) => {
                  const s = SIT[a.status] || SIT.encerrado;
                  return (
                    <button key={a.id} type="button" data-busca-item onClick={() => setAberto(a.id)} className="w-full text-left p-3 space-y-1 active:bg-muted">
                      <div className="flex flex-nowrap items-center gap-1.5">
                        <b className="flex-1 min-w-0 truncate text-sm">{a.cliente}</b>
                        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${s.cls}`}>{s.txt}</span>
                      </div>
                      <div className="text-xs text-muted-foreground truncate">{[a.car_desc, a.placa].filter(Boolean).join(" · ") || "sem carro"} · {a.motivo_txt}</div>
                      {a.ultima && <div className="text-[13px] leading-5 text-slate-700 line-clamp-2">{a.ultima.de === "cliente" ? "Cliente: " : a.ultima.autor ? `${a.ultima.autor}: ` : ""}{a.ultima.texto || "(foto, áudio ou arquivo)"}</div>}
                      <div className="flex flex-nowrap items-center gap-1 text-[11px] text-muted-foreground">
                        <span className="flex-1 min-w-0 truncate">#{a.numero} · {quando(a.created_at)} · {a.agente_nome ? `atendido por ${a.agente_nome}` : "ninguém assumiu"}{a.vendedor_nome && a.vendedor_nome !== a.agente_nome ? ` · venda de ${a.vendedor_nome}` : ""}{a.nota != null ? ` · nota ${a.nota}` : ""}</span>
                        <span className="shrink-0">{a.mensagens} msg</span><ChevronRight className="w-3.5 h-3.5 shrink-0" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
            <p className="flex flex-nowrap gap-1.5 text-[11px] leading-4 text-muted-foreground"><ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-px" />A conversa particular do cliente com o assistente do Co-pilot não aparece aqui: ela é privada. Aqui ficam as conversas com a equipe da loja.</p>
          </>
        )}

        {aba === "equipe" && (
          isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
            <div className="divide-y rounded-lg border bg-white">
              {equipe.map((p) => (
                <button key={p.id} type="button" data-busca-item onClick={() => { setPessoa(p.id); setQ(""); setAba("clientes"); }} className="w-full text-left p-3 space-y-1.5 active:bg-muted">
                  <div className="flex flex-nowrap items-center gap-1.5">
                    <span className="flex-1 min-w-0 truncate text-sm"><b>{p.nome}</b> <span className="text-xs text-muted-foreground">· {PAPEL[p.papel] || p.papel}</span></span>
                    <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {[[p.atendeu, "atendimentos"], [p.clientes_dele, "de clientes dele"], [p.msgs_grupo, "mensagens no grupo"], [p.pedidos_feitos, "pedidos feitos"], [p.pedidos_executados, "pedidos executados"]].map(([v, t]) => (
                      <span key={String(t)} className={`text-[11px] px-1.5 py-0.5 rounded ${v ? "bg-teal-50 text-teal-900" : "bg-slate-100 text-slate-500"}`}><b className="tabular-nums">{Number(v) || 0}</b> {t}</span>
                    ))}
                    {p.em_aberto > 0 && <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900"><b>{p.em_aberto}</b> em aberto</span>}
                    {p.nao_assumiu > 0 && <span className="text-[11px] px-1.5 py-0.5 rounded bg-red-100 text-red-800"><b>{p.nao_assumiu}</b> que outro assumiu</span>}
                  </div>
                  {(p.min_assumir != null || p.nota != null) && <div className="text-[11px] text-muted-foreground">{p.min_assumir != null ? `Leva em média ${tempo(p.min_assumir)} para assumir` : ""}{p.min_assumir != null && p.nota != null ? " · " : ""}{p.nota != null ? `nota média ${String(p.nota).replace(".", ",")} de 5` : ""}</div>}
                </button>
              ))}
              {!equipe.length && <p className="p-3 text-sm text-muted-foreground">Nenhum colaborador cadastrado.</p>}
            </div>
          )
        )}

        {aba === "grupo" && <Grupo acesso={acesso} equipe={equipe} />}
      </CardContent>

      <Transcricao id={aberto} dealership={token ? undefined : dealership} onClose={() => setAberto(null)} />
    </Card>
  );
}

function Grupo({ acesso, equipe }: { acesso: Acesso; equipe: Pessoa[] }) {
  const [texto, setTexto] = useState("");
  const [q, setQ] = useState("");
  const [membro, setMembro] = useState("");
  const { data, isLoading } = useQuery({
    queryKey: ["crm-grupo", acesso.token || null, acesso.dealership || null, q, membro],
    queryFn: async () => (await chamar(acesso, { action: "crm_grupo", q, membro_id: membro || null })) as { mensagens: MsgGrupo[]; total: number },
    refetchInterval: 60_000,
  });
  const msgs = [...(data?.mensagens || [])].reverse(); // mais antigas em cima, como no WhatsApp
  let ultimoDia = "";
  return (
    <>
      <form className="flex flex-nowrap gap-1.5" onSubmit={(e) => { e.preventDefault(); setQ(texto.trim()); }}>
        <div className="relative flex-1"><Search className="w-4 h-4 absolute left-2.5 top-3 text-muted-foreground" /><Input className="pl-8 h-10" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar no grupo: placa, nome, assunto" /></div>
        <Button type="submit" className="h-10 shrink-0">Buscar</Button>
      </form>
      <select className="w-full h-10 rounded-md border bg-white px-2 text-sm" value={membro} onChange={(e) => setMembro(e.target.value)} aria-label="Filtrar por quem escreveu">
        <option value="">Todos que escreveram</option>
        {equipe.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
      </select>
      {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : !msgs.length ? (
        <p className="text-sm text-muted-foreground py-2">{q || membro ? "Nenhuma mensagem com esse filtro." : data?.total ? "Nenhuma mensagem." : "O histórico do grupo começa a ser guardado a partir de agora. As mensagens novas aparecem aqui."}</p>
      ) : (
        <div className="rounded-lg border bg-[#EEF3F1] p-2.5 space-y-1.5 max-h-[70vh] overflow-y-auto">
          {msgs.map((m) => {
            const d = dia(m.created_at); const mostraDia = d !== ultimoDia; ultimoDia = d;
            return (
              <div key={m.id}>
                {mostraDia && <div className="text-center my-1.5"><span className="text-[11px] px-2 py-0.5 rounded-full bg-white text-slate-600">{d}</span></div>}
                <div data-busca-item className={`rounded-lg px-2.5 py-1.5 text-[13px] leading-5 ${m.do_sistema ? "bg-teal-50 border border-teal-100" : "bg-white"}`}>
                  <div className="flex flex-nowrap items-center gap-1 text-[11px]">
                    {m.do_sistema ? <Bot className="w-3.5 h-3.5 text-teal-700 shrink-0" /> : <User className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
                    <b className={`flex-1 min-w-0 truncate ${m.do_sistema ? "text-teal-800" : "text-slate-800"}`}>{m.do_sistema ? "Co-pilot (aviso)" : m.autor_nome || "Participante"}</b>
                    <span className="text-muted-foreground shrink-0">{new Date(m.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                  <div className="whitespace-pre-wrap break-words text-slate-900">{m.texto || <span className="text-muted-foreground">(foto, áudio ou arquivo)</span>}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {!!data?.total && <p className="text-[11px] text-muted-foreground">Mostrando as {msgs.length} mais recentes de {data.total} mensagens guardadas. Use a busca para achar as mais antigas.</p>}
    </>
  );
}

function Transcricao({ id, dealership, onClose }: { id: string | null; dealership?: string; onClose: () => void }) {
  const { data, isLoading } = usePosvendaCaso(id, dealership);
  const c: any = data?.caso;
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>{c ? `Conversa #${c.numero} · ${String(c.customer_name || "Cliente").split(" ")[0]}` : "Conversa"}</DialogTitle></DialogHeader>
        {isLoading || !c ? <div className="py-8 text-center"><Loader2 className="w-5 h-5 animate-spin inline" /></div> : (
          <div className="space-y-3 text-sm">
            <div className="text-muted-foreground">{[c.car_desc, c.placa].filter(Boolean).join(" · ")}</div>
            {c.resumo && <div className="rounded-md bg-amber-50 p-2.5"><div className="text-[11px] font-semibold uppercase tracking-wide text-amber-800 mb-0.5">O que o cliente precisava</div>{c.resumo}</div>}
            <div className="space-y-2">
              {(data?.mensagens || []).map((m, i) => (
                <div key={i} className={`rounded-md p-2 ${m.de === "cliente" ? "bg-sky-50 mr-6" : m.de === "agente" ? "bg-green-50 ml-6" : "bg-muted/50 text-muted-foreground text-xs"}`}>
                  <div className="text-[11px] text-muted-foreground">
                    {m.de === "cliente" ? <User className="inline w-3.5 h-3.5 mr-1 align-text-bottom" /> : m.de === "agente" ? <Headset className="inline w-3.5 h-3.5 mr-1 align-text-bottom" /> : <Bot className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />}
                    {m.de === "cliente" ? "Cliente" : m.autor || (m.de === "copilot" ? "Co-pilot" : "Sistema")} · {quando(m.created_at)}
                  </div>
                  {m.midia_url && (m.midia_tipo === "image" ? <a href={m.midia_url} target="_blank" rel="noreferrer"><img src={m.midia_url} alt="foto enviada" className="my-1 max-h-60 rounded-md border" /></a>
                    : m.midia_tipo === "audio" ? <audio controls src={m.midia_url} className="my-1 w-full" />
                    : m.midia_tipo === "video" ? <video controls src={m.midia_url} className="my-1 max-h-72 w-full rounded-md" />
                    : <a href={m.midia_url} target="_blank" rel="noreferrer" className="inline-block my-1 text-primary underline"><FileText className="inline w-4 h-4 mr-1 align-text-bottom" />Abrir arquivo</a>)}
                  {m.texto && <div className="whitespace-pre-wrap break-words">{m.texto}</div>}
                  {!m.texto && !m.midia_url && m.midia_tipo && <div>({m.midia_tipo})</div>}
                </div>
              ))}
              {!(data?.mensagens || []).length && <p className="text-muted-foreground">Sem mensagens registradas.</p>}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
