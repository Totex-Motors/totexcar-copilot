import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { callDealer, usePosvendaAcao } from "@/hooks/useDealer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { Target, MessageCircle, Phone, PhoneCall, Loader2, Copy, Users, CheckCircle2, ListChecks, Fuel, Image as ImageIcon } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// PROSPECÇÃO: clientes da base da loja (compraram há mais de 3 anos) liberados para cada vendedor chamar.
// O vendedor abre a conversa pelo WhatsApp DELE, com a mensagem pronta, e marca como ficou. A gerência
// acompanha por vendedor e libera mais clientes quando quiser. O sistema não envia nada sozinho.
type Atividade = { whats: number; ligacoes: number; atendidas: number; seg: number; ultima: string; hoje_whats: boolean; hoje_lig: boolean };
const tempo = (seg: number) => (seg >= 60 ? `${Math.floor(seg / 60)} min${seg % 60 ? ` ${seg % 60} s` : ""}` : `${seg} s`);
// telefone com o 55 uma vez só (a base guarda sem o código do país, mas um cadastro manual pode vir com ele)
const com55 = (t?: string | null) => { const d = String(t || "").replace(/\D/g, ""); return d.length >= 12 && d.startsWith("55") ? d : `55${d}`; };
const FINAIS = ["vendeu", "sem_interesse", "numero_errado", "nao_contatar"]; // não entram na tarefa do dia
type Contato = { link?: string | null; viu_link?: boolean; pediu?: boolean; atividade?: Atividade | null; id: string; status: string; obs: string | null; lote: string; atualizado_em: string; nome: string; telefone: string | null; modelo: string | null; ultima_compra: string | null; compras: number; valor?: number | null };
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
const dataBR = (d?: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");
// "ONIX" -> "Onix"; siglas e nomes com número ou hífen (HR-V, ix35, HB20) ficam como estão
const modeloBonito = (m?: string | null) => { const t = String(m || "").trim(); return /^[A-ZÀ-Ú]{5,}$/.test(t) ? t.charAt(0) + t.slice(1).toLowerCase() : t; };
// mensagem de abertura: pessoal, sem preço e sem promessa; o vendedor ajusta antes de enviar
export type CampanhaVendedor = { nome: string; teto: number; dias: number; vagas: number; restam: number; prazo: string | null; aberta: boolean } | null;
const ofertaCombustivel = (k: CampanhaVendedor) => (k?.aberta ? `\n\n⛽ E tem uma condição que a ${"Cardoso"} nunca fez: *1 mês de combustível grátis* para cliente da casa que trocar de carro com a gente (${k.dias} dias ou até R$ ${k.teto.toLocaleString("pt-BR")}, o que vier primeiro). São só ${k.vagas} benefícios neste lote${k.restam < k.vagas ? ` e restam ${k.restam}` : ""}${k.prazo ? `, para quem fechar até ${k.prazo.split("-").reverse().slice(0, 2).join("/")}` : ""}.` : "");
export const mensagemProspeccao = (c: { nome: string; modelo: string | null; ultima_compra: string | null }, vendedor: string, loja: string, campanha?: CampanhaVendedor) =>
  `Olá, ${primeiroNome(c.nome)}! Tudo bem? Aqui é ${primeiroNome(vendedor)}, da ${loja}. ${c.modelo ? `Você comprou o ${modeloBonito(c.modelo)} com a gente${anoDe(c.ultima_compra) ? ` em ${anoDe(c.ultima_compra)}` : ""}` : "Você já comprou carro com a gente"} e eu queria saber como está o carro. 🚗\n\nChegaram várias opções no nosso estoque e estamos avaliando usados para troca. Se fizer sentido para você, eu faço a avaliação do seu sem compromisso.${ofertaCombustivel(campanha || null).replace("Cardoso", loja.split(" ")[0])}\n\nPosso te mandar algumas opções?`;

async function chamarVenda(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("dealer-api", { body });
  if (error) { let c = ""; try { c = String((await (error as any).context?.json?.())?.error || ""); } catch { /* */ } throw new Error(c || "erro"); }
  if (data?.error) throw new Error(data.error);
  return data;
}

// ---------- no link do vendedor ----------
export function ProspeccaoVendedor({ token, vendedor, loja, campanha }: { token: string; vendedor: string; loja: string; campanha?: CampanhaVendedor }) {
  const qc = useQueryClient();
  const chave = ["prospeccao", token];
  const { data, isLoading } = useQuery({ queryKey: chave, queryFn: async () => (await chamarVenda({ action: "venda_prosp_lista", t: token })) as { contatos: Contato[] }, refetchInterval: 120_000 });
  const [filtro, setFiltro] = useState<"fazer" | "andamento" | "todos">("fazer");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const [obs, setObs] = useState<Record<string, string>>({});
  const [salvando, setSalvando] = useState<string | null>(null);
  // LIGAÇÃO: ao tocar em "Ligar" a tela marca a hora; quando o vendedor volta do telefone, pergunta como foi
  // e sugere a duração (tempo entre sair e voltar, que inclui a chamada tocando; ele ajusta se precisar)
  const emLigacao = useRef<{ c: Contato; atividade: string | null; inicio: number } | null>(null);
  const [fimLig, setFimLig] = useState<{ c: Contato; atividade: string | null; min: string; seg: string } | null>(null);
  useEffect(() => {
    const voltou = () => {
      const l = emLigacao.current;
      if (document.visibilityState !== "visible" || !l || Date.now() - l.inicio < 3000) return;
      emLigacao.current = null;
      const s = Math.min(4 * 3600, Math.round((Date.now() - l.inicio) / 1000));
      setFimLig({ c: l.c, atividade: l.atividade, min: String(Math.floor(s / 60)), seg: String(s % 60) });
    };
    document.addEventListener("visibilitychange", voltou); window.addEventListener("focus", voltou);
    return () => { document.removeEventListener("visibilitychange", voltou); window.removeEventListener("focus", voltou); };
  }, []);
  const registrar = async (c: Contato, tipo: "whatsapp" | "ligacao", canal?: "whatsapp" | "telefone") => {
    try { const r = await chamarVenda({ action: "venda_prosp_atividade", t: token, id: c.id, tipo, canal }); qc.invalidateQueries({ queryKey: chave }); return (r?.atividade_id as string) || null; }
    catch { return null; }
  };
  // LINK DA CAMPANHA: a página pessoal do cliente, enviada pelo WhatsApp do vendedor
  const [linkando, setLinkando] = useState<string | null>(null);
  const textoCampanha = (c: Contato, link: string) => `Olá, ${primeiroNome(c.nome)}! Aqui é ${primeiroNome(vendedor)}, da ${loja}. Separei para você a campanha que a loja nunca fez: *1 mês de combustível grátis* na troca do seu carro. Os detalhes, as regras e as vagas que restam estão neste link, que é só seu:\n${link}`;
  // ARTE DO FEIRÃO: o WhatsApp não aceita imagem num link pronto, então a arte vai pelo "compartilhar" do
  // celular (a imagem com o texto e o link na legenda); o vendedor escolhe o WhatsApp e o cliente.
  const [arte, setArte] = useState<File | null>(null);
  const temArte = /Cardoso/i.test(loja) && !!campanha?.aberta;
  useEffect(() => {
    if (!temArte) return;
    let vivo = true;
    fetch("/marca/cardoso/feirao.jpg").then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b && vivo) setArte(new File([b], "feirao-cardoso.jpg", { type: "image/jpeg" })); }).catch(() => { /* sem arte */ });
    return () => { vivo = false; };
  }, [temArte]);
  const podeArte = !!arte && typeof navigator !== "undefined" && !!navigator.canShare && navigator.canShare({ files: [arte] });
  const enviarArte = async (c: Contato) => {
    if (!arte || !c.link) return;
    const texto = textoCampanha(c, c.link);
    try { await navigator.clipboard.writeText(texto); } catch { /* segue sem copiar */ }
    try { await navigator.share({ files: [arte], text: texto }); registrar(c, "whatsapp"); toast({ title: "Se a legenda não for junto, é só colar: o texto já está copiado" }); }
    catch { /* a pessoa fechou o compartilhar */ }
  };
  const enviarCampanha = async (c: Contato) => {
    const aba = window.open("", "_blank"); // aberta já no toque, para o navegador não bloquear
    setLinkando(c.id);
    try {
      const r = await chamarVenda({ action: "venda_prosp_link", t: token, id: c.id });
      const url = `https://wa.me/${com55(c.telefone)}?text=${encodeURIComponent(textoCampanha(c, r.link))}`;
      if (aba) aba.location.href = url; else window.location.href = url;
      registrar(c, "whatsapp");
    } catch { aba?.close(); toast({ title: "Não deu para gerar o link. Tente de novo.", variant: "destructive" }); }
    setLinkando(null);
  };
  const ligar = (c: Contato, canal: "whatsapp" | "telefone" = "telefone") => {
    const l = { c, atividade: null as string | null, inicio: Date.now() };
    emLigacao.current = l;
    registrar(c, "ligacao", canal).then((id) => { l.atividade = id; setFimLig((f) => (f && f.c.id === c.id && !f.atividade ? { ...f, atividade: id } : f)); });
  };
  const fecharLigacao = async (atendeu: boolean) => {
    if (!fimLig) return;
    const dur = (Number(fimLig.min) || 0) * 60 + (Number(fimLig.seg) || 0);
    try { if (fimLig.atividade) await chamarVenda({ action: "venda_prosp_atividade", t: token, atividade_id: fimLig.atividade, atendeu, duracao_seg: dur }); toast({ title: atendeu ? `Ligação registrada: ${tempo(dur)}` : "Registrado: não atendeu" }); qc.invalidateQueries({ queryKey: chave }); if (atendeu) setAberto(fimLig.c.id); }
    catch { toast({ title: "Não deu para salvar a ligação", variant: "destructive" }); }
    setFimLig(null);
  };
  const todos = data?.contatos || [];
  const daTarefa = todos.filter((c) => !FINAIS.includes(c.status));
  const ligHoje = daTarefa.filter((c) => c.atividade?.hoje_lig).length, zapHoje = daTarefa.filter((c) => c.atividade?.hoje_whats).length;
  const n = (s: string[]) => todos.filter((c) => s.includes(c.status)).length;
  const lista = useMemo(() => {
    const f = filtro === "fazer" ? todos.filter((c) => ["novo", "sem_resposta"].includes(c.status)) : filtro === "andamento" ? todos.filter((c) => ["conversando", "interessado", "agendou"].includes(c.status)) : todos;
    const q = busca.trim().toLowerCase(), qn = q.replace(/\D/g, "");
    // com busca, procura em todos (qualquer aba), para achar quem já foi chamado e continuar a conversa
    const g = q ? todos.filter((c) => c.nome.toLowerCase().includes(q) || (qn.length >= 4 && String(c.telefone || "").replace(/\D/g, "").includes(qn))) : f;
    return [...g].sort((a, b) => ORDEM.indexOf(a.status) - ORDEM.indexOf(b.status) || a.nome.localeCompare(b.nome));
  }, [todos, filtro, busca]);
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
        <p className="text-xs text-muted-foreground">Clientes que compraram na loja há mais de 3 anos, separados para você. <b>Ligar pelo WhatsApp</b> abre a conversa do cliente: toque no telefone no topo para fazer a chamada de voz. <b>Mandar mensagem</b> abre a conversa com o texto pronto. O número do cliente também liga pela linha normal. Cada toque fica registrado.</p>
        {campanha && (
          <div className={`rounded-lg border p-2.5 text-[13px] leading-5 ${campanha.aberta ? "border-green-300 bg-green-50 text-green-950" : "border-slate-200 bg-slate-50 text-slate-700"}`} data-guia="prospeccao-campanha">
            <b>⛽ Campanha: 1 mês de combustível grátis</b> ({campanha.dias} dias ou até R$ {campanha.teto.toLocaleString("pt-BR")}, o que vier primeiro), para o cliente desta lista que comprar de novo.{" "}
            {campanha.aberta ? <>Lote de {campanha.vagas} benefícios: <b>restam {campanha.restam}</b>{campanha.prazo ? <> · vale para quem fechar até <b>{campanha.prazo.split("-").reverse().join("/")}</b></> : null}. A mensagem pronta já fala da campanha. Quando você registrar a venda, o cliente entra sozinho.</> : <>As vagas deste lote acabaram ou o prazo terminou: <b>não ofereça</b> até a gerência abrir novo lote.</>}
          </div>
        )}
        {daTarefa.length > 0 && (
          <div className="rounded-lg border-2 border-primary/40 bg-primary/5 p-3 space-y-2" data-guia="prospeccao-tarefa">
            <div className="font-semibold text-sm flex items-center gap-1.5"><ListChecks className="w-4 h-4 text-primary" /> Tarefa de hoje: ligar e mandar WhatsApp para os {daTarefa.length} clientes</div>
            {([["Ligações", ligHoje], ["WhatsApp", zapHoje]] as const).map(([l, v]) => (
              <div key={l}>
                <div className="flex justify-between text-xs"><span>{l}</span><b className="tabular-nums">{v} de {daTarefa.length}</b></div>
                <div className="h-2 rounded bg-white border mt-0.5 overflow-hidden"><div className={`h-full ${v >= daTarefa.length ? "bg-green-600" : "bg-primary"}`} style={{ width: `${Math.round((v / daTarefa.length) * 100)}%` }} /></div>
              </div>
            ))}
            {ligHoje >= daTarefa.length && zapHoje >= daTarefa.length && <div className="text-xs font-medium text-green-800"><CheckCircle2 className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Tarefa do dia concluída.</div>}
          </div>
        )}
        <div className="grid grid-cols-4 gap-1.5 text-center">
          {[["Para chamar", n(["novo"])], ["Sem resposta", n(["sem_resposta"])], ["Em andamento", n(["conversando", "interessado", "agendou"])], ["Fechados", n(["vendeu"])]].map(([l, v]) => (
            <div key={String(l)} className="rounded-lg border bg-white py-1.5"><div className="text-lg font-semibold tabular-nums leading-6">{v}</div><div className="text-[10.5px] leading-3 text-muted-foreground">{l}</div></div>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          {([["fazer", `Para fazer (${n(["novo", "sem_resposta"])})`], ["andamento", `Em andamento (${n(["conversando", "interessado", "agendou"])})`], ["todos", `Todos (${todos.length})`]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setFiltro(k)} className={`text-xs px-3 py-1.5 rounded-full border whitespace-nowrap ${filtro === k ? "bg-primary text-primary-foreground border-primary" : "bg-white"}`}>{l}</button>)}
        </div>
        <Input className="h-10" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar cliente pelo nome ou telefone" aria-label="Buscar cliente" />
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : !lista.length ? <p className="text-sm text-muted-foreground">{busca.trim() ? "Nenhum cliente com esse nome ou telefone na sua lista." : filtro === "fazer" ? "Você já chamou todos. Bom trabalho!" : "Nenhum cliente aqui ainda."}</p> : (
          <div className="space-y-2">
            {lista.map((c) => {
              const msg = mensagemProspeccao(c, vendedor, loja, campanha), abre = aberto === c.id;
              return (
                <div key={c.id} data-busca-item className="rounded-lg border bg-white p-3 text-sm space-y-2">
                  <div className="flex flex-nowrap items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold truncate">{c.nome}</div>
                      <div className="text-xs text-muted-foreground">{c.modelo ? `Comprou ${modeloBonito(c.modelo)}` : "Cliente da loja"}{anoDe(c.ultima_compra) ? ` em ${anoDe(c.ultima_compra)}` : ""}{c.compras > 1 ? ` · ${c.compras} compras` : ""}</div>
                      <div className="text-xs text-muted-foreground">Compra em <b className="text-foreground">{dataBR(c.ultima_compra)}</b>{c.valor ? <> · {c.compras > 1 ? "carro de maior valor" : "pagou"} <b className="text-foreground">R$ {Math.round(c.valor).toLocaleString("pt-BR")}</b></> : null}</div>
                      <div className="text-xs"><a href={`tel:+${com55(c.telefone)}`} onClick={() => ligar(c)} className="text-primary underline underline-offset-2"><Phone className="inline w-3 h-3 mr-1 align-text-bottom" />{fone(c.telefone)}</a></div>
                    </div>
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${STATUS_PROSP[c.status]?.cls}`}>{STATUS_PROSP[c.status]?.nome}</span>
                  </div>
                  {(c.pediu || c.viu_link) && <div className={`text-[11.5px] font-medium ${c.pediu ? "text-green-800" : "text-sky-800"}`}>{c.pediu ? "🔥 Tocou em \"Quero participar\" na página da campanha" : "Abriu o link da campanha"}</div>}
                  {c.obs && !abre && <div className="text-xs">{c.obs}</div>}
                  {c.atividade && (c.atividade.ligacoes > 0 || c.atividade.whats > 0) && (
                    <div className="text-[11.5px] text-muted-foreground">
                      {c.atividade.ligacoes > 0 && <span>{c.atividade.ligacoes} ligaç{c.atividade.ligacoes > 1 ? "ões" : "ão"}{c.atividade.atendidas ? ` (${c.atividade.atendidas} atendida${c.atividade.atendidas > 1 ? "s" : ""}, ${tempo(c.atividade.seg)})` : " (não atendeu)"}</span>}
                      {c.atividade.ligacoes > 0 && c.atividade.whats > 0 && " · "}
                      {c.atividade.whats > 0 && <span>{c.atividade.whats} WhatsApp</span>}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {c.telefone && c.status !== "nao_contatar" && c.status !== "numero_errado" && <Button size="sm" className="h-9 gap-1" asChild><a href={`https://wa.me/${com55(c.telefone)}`} target="_blank" rel="noreferrer" onClick={() => { ligar(c, "whatsapp"); toast({ title: "No WhatsApp, toque no telefone no topo da conversa", description: "É a chamada de voz. Ao voltar para cá, registre como foi." }); }}>{c.atividade?.hoje_lig ? <CheckCircle2 className="w-4 h-4" /> : <PhoneCall className="w-4 h-4" />} Ligar pelo WhatsApp</a></Button>}
                    {c.telefone && c.status !== "nao_contatar" && c.status !== "numero_errado" && <Button size="sm" className="h-9 gap-1 bg-green-600 hover:bg-green-700" asChild><a href={`https://wa.me/${com55(c.telefone)}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" onClick={() => { registrar(c, "whatsapp"); setAberto(c.id); }}>{c.atividade?.hoje_whats ? <CheckCircle2 className="w-4 h-4" /> : <MessageCircle className="w-4 h-4" />} Mandar mensagem</a></Button>}
                    {campanha?.aberta && c.telefone && c.status !== "nao_contatar" && c.status !== "numero_errado" && (c.link
                      ? <Button size="sm" variant="outline" className="h-9 gap-1 border-green-600 text-green-800" asChild><a href={`https://wa.me/${com55(c.telefone)}?text=${encodeURIComponent(textoCampanha(c, c.link))}`} target="_blank" rel="noreferrer" onClick={() => { registrar(c, "whatsapp"); }}><Fuel className="w-4 h-4" /> Enviar a campanha</a></Button>
                      : <Button size="sm" variant="outline" className="h-9 gap-1 border-green-600 text-green-800" disabled={linkando === c.id} onClick={() => enviarCampanha(c)}>{linkando === c.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Fuel className="w-4 h-4" />} Enviar a campanha</Button>)}
                    {podeArte && c.link && campanha?.aberta && c.telefone && c.status !== "nao_contatar" && c.status !== "numero_errado" && <Button size="sm" variant="outline" className="h-9 gap-1 border-green-600 text-green-800" onClick={() => enviarArte(c)}><ImageIcon className="w-4 h-4" /> Enviar a arte</Button>}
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
      <Dialog open={!!fimLig} onOpenChange={(o) => { if (!o) setFimLig(null); }}>
        <DialogContent className="max-w-sm" onInteractOutside={(e) => e.preventDefault()}>
          <DialogHeader><DialogTitle>Como foi a ligação?</DialogTitle></DialogHeader>
          {fimLig && (
            <div className="space-y-3">
              <p className="text-sm"><b>{fimLig.c.nome}</b> · {fone(fimLig.c.telefone)}</p>
              <div className="space-y-1">
                <div className="text-xs font-semibold">Quanto tempo durou a conversa?</div>
                <div className="flex flex-nowrap items-center gap-2">
                  <Input className="h-10 w-20 text-center" inputMode="numeric" value={fimLig.min} onChange={(e) => setFimLig({ ...fimLig, min: e.target.value.replace(/\D/g, "").slice(0, 3) })} aria-label="Minutos" /><span className="text-sm">min</span>
                  <Input className="h-10 w-20 text-center" inputMode="numeric" value={fimLig.seg} onChange={(e) => setFimLig({ ...fimLig, seg: e.target.value.replace(/\D/g, "").slice(0, 2) })} aria-label="Segundos" /><span className="text-sm">s</span>
                </div>
                <p className="text-[11.5px] text-muted-foreground">Já vem com o tempo que você ficou no telefone. Se a chamada demorou para ser atendida, ajuste.</p>
              </div>
              <Button className="w-full h-11 bg-green-600 hover:bg-green-700" onClick={() => fecharLigacao(true)}>Atendeu: salvar a ligação</Button>
              <Button variant="outline" className="w-full h-11" onClick={() => fecharLigacao(false)}>Não atendeu ou caiu na caixa postal</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

// ---------- na gerência e no painel do dono ----------
type Resumo = { vendedores: { id: string; nome: string; total: number; novos: number; contatados: number; sem_resposta: number; conversando: number; interessados: number; agendou: number; vendeu: number; sem_interesse: number; numero_errado: number; whats: number; ligacoes: number; atendidas: number; seg_ligacao: number; hoje_whats: number; hoje_ligacoes: number }[]; quentes: { vendedor: string; cliente: string; modelo: string | null; status: string; obs: string | null; em: string }[]; base: number; distribuidos: number; nao_contatar: number; antigos: number; pode_liberar: boolean };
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
                  <div className="text-[11.5px] text-muted-foreground mt-1.5"><b className="text-foreground">Hoje:</b> {v.hoje_ligacoes} ligaç{v.hoje_ligacoes === 1 ? "ão" : "ões"} · {v.hoje_whats} WhatsApp{v.ligacoes || v.whats ? ` · no total: ${v.ligacoes} ligações (${v.atendidas} atendidas, ${tempo(v.seg_ligacao)} de conversa) e ${v.whats} WhatsApp` : ""}</div>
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
