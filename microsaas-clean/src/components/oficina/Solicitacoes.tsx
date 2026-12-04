import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { ClipboardList, Plus, Search, Loader2, Clock, AlertTriangle, Check, Hand, MapPin, CalendarClock, X, BellRing } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CamposFotosFin, fotosFinVazias, fotosFinProntas, FOTOS_FIN, type FotosFin } from "@/components/dealer/FotosFinanciamento";
import { useSolicitacoes, useEstoqueLista, usePosvendaAcao, type Solicitacao, type EstoqueCarro } from "@/hooks/useDealer";

// SOLICITAÇÕES INTERNAS: o gerente (e quem mais precisar) pede um serviço num carro da loja (lavagem,
// polimento, funilaria, mecânica...) ou uma compra (peças, acessórios), com a data em que tem que estar pronto.
// O apoio de manutenção (quem leva, traz e compra) toca em "Eu pego" e depois em "Concluir". A lista é a
// agenda da equipe: atrasadas, hoje, amanhã e próximos dias. O gerente geral vê tudo e também pode pedir.

const TIPOS: [string, string][] = [
  ["lavagem", "Lavagem"], ["polimento", "Polimento"], ["estetica", "Estética"], ["martelinho", "Martelinho de ouro"],
  ["funilaria", "Funilaria"], ["mecanica", "Mecânica"], ["auto_eletrica", "Auto elétrica"], ["injecao", "Injeção"],
  ["pecas", "Peças"], ["acessorios", "Acessórios / insulfilm"], ["laudo_cautelar", "Laudo cautelar"], ["laudo_ecv", "Laudo ECV (vistoria)"], ["outro", "Outro"],
];
const NOME_TIPO = Object.fromEntries(TIPOS);
const DICA: Record<string, string> = {
  lavagem: "Ex.: lavagem completa com motor, para entrega amanhã cedo.",
  polimento: "Ex.: polimento no capô e para-choque dianteiro.",
  estetica: "Ex.: higienização interna e hidratação dos bancos.",
  martelinho: "Ex.: amassado na porta traseira direita, sem pintura.",
  funilaria: "Ex.: pintar para-choque traseiro (riscado).",
  mecanica: "Ex.: barulho na suspensão dianteira; trocar pastilhas.",
  auto_eletrica: "Ex.: vidro elétrico do motorista não sobe.",
  injecao: "Ex.: luz de injeção acesa; limpeza de bicos.",
  pecas: "Ex.: comprar 2 palhetas e 1 lâmpada H4. Onde comprar e o carro, se for de um.",
  acessorios: "Ex.: insulfilm G20 nos vidros laterais e traseiro.",
  laudo_cautelar: "Ex.: cautelar para a venda; cliente quer o laudo antes de fechar.",
  laudo_ecv: "Ex.: vistoria ECV para a transferência; agendar no Detran.",
  outro: "Descreva o que precisa ser feito.",
};
const ERROS: Record<string, string> = {
  descreva_o_pedido: "Descreva o que precisa ser feito.", tipo_invalido: "Escolha o tipo do serviço.", data_invalida: "Data inválida.",
  ja_encerrada: "Essa solicitação já foi encerrada.", so_quem_pediu_ou_gerente: "Só quem pediu ou um gerente pode fazer isso.",
  valor_invalido: "Valor inválido.", responda_financiamento: "Responda se o carro está em financiamento.",
  faltam_fotos_financiamento: "Carro em financiamento: faltam as 4 fotos do banco (placa, dianteira, traseira e painel). Tire as fotos para enviar o pedido.", so_gerente_aprova: "Só o gerente de manutenção ou o gerente geral aprova.", nao_esta_aguardando: "Essa solicitação já foi aprovada ou recusada.",
  diga_o_motivo: "Escreva o motivo da recusa.", aguardando_aprovacao: "Essa solicitação ainda aguarda aprovação.", rode_o_sql_das_solicitacoes: "Falta criar a tabela das solicitações no banco.",
};
const erro = (e: unknown) => { const c = String((e as any)?.message || e || ""); return ERROS[c] || c || "Erro"; };

const pad = (n: number) => String(n).padStart(2, "0");
const diaLocal = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const amanha = () => { const d = new Date(); d.setDate(d.getDate() + 1); return diaLocal(d); };
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dataCurta = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "");
const carro = (s: Solicitacao) => (s.car_desc ? `${s.car_desc}${s.placa ? ` · ${s.placa}` : ""}` : s.placa || "Sem carro");
const atrasada = (s: Solicitacao) => !!s.entregar_em && new Date(s.entregar_em).getTime() < Date.now();

// grupos da agenda, na ordem em que aparecem
function grupoDe(s: Solicitacao): string {
  if (!s.entregar_em) return "Sem data";
  if (atrasada(s)) return "Atrasadas";
  const d = diaLocal(new Date(s.entregar_em));
  if (d === diaLocal(new Date())) return "Hoje";
  if (d === amanha()) return "Amanhã";
  return "Próximos dias";
}
const ORDEM_GRUPOS = ["Atrasadas", "Hoje", "Amanhã", "Próximos dias", "Sem data"];

type Form = { tipo: string; descricao: string; carro: EstoqueCarro | null; fora: boolean; car_desc: string; placa: string; dia: string; hora: string; urgente: boolean; responsavel_id: string; fornecedor: string; financiado: boolean | null; fotosFin: FotosFin };
const formVazio = (): Form => ({ tipo: "", descricao: "", carro: null, fora: false, car_desc: "", placa: "", dia: amanha(), hora: "17:00", urgente: false, responsavel_id: "", fornecedor: "", financiado: null, fotosFin: fotosFinVazias() });

export function SolicitacoesInternas({ somenteLeitura }: { somenteLeitura?: boolean } = {}) {
  const qc = useQueryClient();
  const { data, isLoading } = useSolicitacoes(true);
  const acao = usePosvendaAcao();
  const [aba, setAba] = useState<"agenda" | "minhas" | "encerradas">("agenda");
  const [nova, setNova] = useState<Form | null>(null);
  const [concluir, setConcluir] = useState<{ s: Solicitacao; obs: string; valor: string } | null>(null);
  const [remarcar, setRemarcar] = useState<{ s: Solicitacao; dia: string; hora: string; responsavel_id: string; urgente: boolean } | null>(null);
  const [aprovar, setAprovar] = useState<{ s: Solicitacao; dia: string; hora: string; responsavel_id: string } | null>(null);
  const [recusar, setRecusar] = useState<{ s: Solicitacao; motivo: string } | null>(null);
  const semMot = (l?: Solicitacao[]) => (l || []).filter((s) => !s.tipo.startsWith("mot_")); // motoristas têm bloco próprio
  const paraAprovar = semMot(data?.para_aprovar);

  const eu = data?.eu || null;
  const gerente = !eu || eu.papel === "gerente_manutencao" || eu.papel === "gerente_geral";
  const abertas = semMot(data?.abertas);
  const minhas = eu ? abertas.filter((s) => s.responsavel_id === eu.id || s.solicitado_por_id === eu.id) : [];
  const lista = aba === "agenda" ? abertas : aba === "minhas" ? minhas : semMot(data?.encerradas);
  const nAtrasadas = abertas.filter(atrasada).length;
  const nHoje = abertas.filter((s) => grupoDe(s) === "Hoje").length;

  const grupos = useMemo(() => {
    if (aba === "encerradas") return [["", lista]] as [string, Solicitacao[]][];
    const g: Record<string, Solicitacao[]> = {};
    for (const s of lista) (g[grupoDe(s)] ||= []).push(s);
    for (const k in g) g[k].sort((a, b) => (b.prioridade === "urgente" ? 1 : 0) - (a.prioridade === "urgente" ? 1 : 0) || String(a.entregar_em).localeCompare(String(b.entregar_em)));
    return ORDEM_GRUPOS.filter((k) => g[k]?.length).map((k) => [k, g[k]] as [string, Solicitacao[]]);
  }, [lista, aba]);

  const rodar = async (p: { action: string } & Record<string, unknown>, ok: string) => {
    try {
      const r: any = await acao.mutateAsync(p);
      const fin = r?.solicitacao?.alerta_fin;
      toast(fin ? { title: "Atenção: carro financiado sem as fotos do banco", description: `Falta: ${fin}. Tire as fotos antes de o carro sair da loja.`, variant: "destructive" } : { title: ok }); qc.invalidateQueries({ queryKey: ["solicitacoes"] }); qc.invalidateQueries({ queryKey: ["gerencia-equipe"] }); return true; }
    catch (e) { toast({ title: erro(e), variant: "destructive" }); return false; }
  };

  return (
    <Card className="border-0 shadow-md" data-guia="solicitacoes">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2"><ClipboardList className="w-4 h-4 text-primary" /> Solicitações internas</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Lavagem, polimento, funilaria, mecânica, peças, acessórios, laudo cautelar e ECV: o pedido entra aqui com o prazo, e quem vai fazer a correria toca em <b>Eu pego</b>.</p>
        {abertas.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-[12px]">
            <span className="px-2 py-0.5 rounded-full bg-slate-100">{abertas.length} em aberto</span>
            {nHoje > 0 && <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-900">{nHoje} para hoje</span>}
            {nAtrasadas > 0 && <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-medium">{nAtrasadas} atrasada{nAtrasadas > 1 ? "s" : ""}</span>}
          </div>
        )}
        {paraAprovar.length > 0 && (gerente && !somenteLeitura ? (
          <div className="rounded-lg border-2 border-amber-300 bg-amber-50 p-3 space-y-2" data-guia="sol-aprovar">
            <div className="flex flex-nowrap items-center gap-2 font-semibold text-amber-900"><BellRing className="w-4 h-4 shrink-0" /> {paraAprovar.length} {paraAprovar.length === 1 ? "pedido de vendedor" : "pedidos de vendedor"} para aprovar</div>
            {paraAprovar.map((s) => (
              <div key={s.id} data-busca-item className="rounded-md bg-white border p-2.5 space-y-1.5 text-sm">
                <div className="flex flex-nowrap items-center gap-1.5">
                  <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-teal-50 text-teal-900 shrink-0">{NOME_TIPO[s.tipo] || s.tipo}</span>
                  {s.prioridade === "urgente" && <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-800 uppercase shrink-0">Urgente</span>}
                  <span className="flex-1" /><span className="text-[11px] font-mono text-muted-foreground shrink-0">#{s.numero}</span>
                </div>
                <div className="font-semibold leading-5">{carro(s)}</div>
                <div className="leading-5 whitespace-pre-line">{s.descricao}</div>
                <div className="text-xs text-muted-foreground">Pedido por <b className="text-slate-800">{s.solicitado_por}</b> (vendedor){s.entregar_em ? ` · pronto até ${dataCurta(s.entregar_em)} ${hora(s.entregar_em)}` : ""}</div>
                <div className="flex flex-nowrap gap-1.5 pt-0.5">
                  <Button size="sm" className="h-9 flex-1" onClick={() => { const d = s.entregar_em ? new Date(s.entregar_em) : null; setAprovar({ s, dia: d ? diaLocal(d) : amanha(), hora: d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : "17:00", responsavel_id: "" }); }}><Check className="w-4 h-4 mr-1" /> Aprovar</Button>
                  <Button size="sm" variant="outline" className="h-9 flex-1 text-red-700" onClick={() => setRecusar({ s, motivo: "" })}><X className="w-4 h-4 mr-1" /> Recusar</Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs rounded-md bg-amber-50 text-amber-900 px-3 py-2">{paraAprovar.length} {paraAprovar.length === 1 ? "pedido de vendedor aguarda" : "pedidos de vendedor aguardam"} a aprovação do Lucas ou do Fuji.</p>
        ))}
        {!somenteLeitura && <Button className="w-full h-11" onClick={() => setNova(formVazio())}><Plus className="w-4 h-4 mr-1" /> Nova solicitação</Button>}

        <div className="flex flex-nowrap gap-1.5 overflow-x-auto">
          <Button size="sm" className="h-8 shrink-0" variant={aba === "agenda" ? "default" : "outline"} onClick={() => setAba("agenda")}>Agenda ({abertas.length})</Button>
          {eu && !somenteLeitura && <Button size="sm" className="h-8 shrink-0" variant={aba === "minhas" ? "default" : "outline"} onClick={() => setAba("minhas")}>Minhas ({minhas.length})</Button>}
          <Button size="sm" className="h-8 shrink-0" variant={aba === "encerradas" ? "default" : "outline"} onClick={() => setAba("encerradas")}>Concluídas</Button>
        </div>

        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : !lista.length ? (
          <p className="text-sm text-muted-foreground py-2">{aba === "encerradas" ? "Nada concluído nos últimos 60 dias." : aba === "minhas" ? "Nada com você agora." : "Nenhuma solicitação em aberto."}</p>
        ) : grupos.map(([g, ss]) => (
          <div key={g || "x"} className="space-y-1.5">
            {g && <div className={`text-[11px] font-mono uppercase tracking-wide ${g === "Atrasadas" ? "text-red-700" : "text-muted-foreground"}`}>{g} · {ss.length}</div>}
            <div className="divide-y rounded-lg border bg-white">
              {ss.map((s) => {
                const aberta = s.status === "aberta" || s.status === "em_andamento";
                const minha = !!eu && s.responsavel_id === eu.id;
                const podeMexer = gerente || (!!eu && s.solicitado_por_id === eu.id);
                return (
                  <div key={s.id} data-busca-item className="p-3 space-y-1.5 text-sm">
                    <div className="flex flex-nowrap items-center gap-1.5">
                      <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-teal-50 text-teal-900 shrink-0">{data?.tipos?.[s.tipo] || NOME_TIPO[s.tipo] || s.tipo}</span>
                      {s.prioridade === "urgente" && aberta && <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-800 uppercase shrink-0">Urgente</span>}
                      <span className="flex-1" />
                      <span className="text-[11px] font-mono text-muted-foreground shrink-0">#{s.numero}</span>
                    </div>
                    <div className="font-semibold leading-5">{carro(s)}</div>
                    <div className="leading-5 text-slate-800 whitespace-pre-line">{s.descricao}</div>
                    {s.fornecedor && <div className="text-xs text-muted-foreground flex flex-nowrap gap-1"><MapPin className="w-3.5 h-3.5 shrink-0 mt-px" />{s.fornecedor}</div>}
                    <div className="text-xs text-muted-foreground">
                      {s.entregar_em && aberta && <span className={atrasada(s) ? "text-red-700 font-medium" : "text-slate-700"}><Clock className="inline w-3.5 h-3.5 -mt-0.5 mr-0.5" />Pronto até {dataCurta(s.entregar_em)} {hora(s.entregar_em)} · </span>}
                      pedido por {s.solicitado_por || "gerência"}
                      {aberta ? (s.responsavel_nome ? <> · com <b className="text-slate-800">{s.responsavel_nome}</b>{s.status === "em_andamento" ? " (fazendo)" : ""}</> : <span className="text-amber-800"> · ninguém pegou ainda</span>) : null}
                    </div>
                    {s.status === "concluida" && (
                      <div className="text-xs text-green-800"><Check className="inline w-3.5 h-3.5 -mt-0.5 mr-0.5" />Concluída por {s.concluida_por} em {s.concluida_em ? dataCurta(s.concluida_em) : ""}{s.valor != null ? ` · R$ ${Number(s.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : ""}{s.obs_conclusao ? ` · ${s.obs_conclusao}` : ""}</div>
                    )}
                    {s.status === "cancelada" && <div className="text-xs text-muted-foreground">Cancelada por {s.cancelada_por}</div>}
                    {s.status === "recusada" && <div className="text-xs text-red-700">Recusada por {s.recusada_por}{s.motivo_recusa ? `: ${s.motivo_recusa}` : ""}</div>}
                    {s.origem === "vendedor" && s.aprovada_por && aberta && <div className="text-xs text-muted-foreground">Pedido do vendedor, aprovado por {s.aprovada_por}</div>}
                    {aberta && !somenteLeitura && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {eu && !minha && <Button size="sm" variant={s.responsavel_id ? "outline" : "default"} className="h-9" onClick={() => rodar({ action: "sol_assumir", id: s.id }, `Solicitação #${s.numero} com você`)}><Hand className="w-4 h-4 mr-1" /> Eu pego</Button>}
                        <Button size="sm" variant={minha ? "default" : "outline"} className="h-9" onClick={() => setConcluir({ s, obs: "", valor: "" })}><Check className="w-4 h-4 mr-1" /> Concluir</Button>
                        {podeMexer && <Button size="sm" variant="ghost" className="h-9" onClick={() => { const d = s.entregar_em ? new Date(s.entregar_em) : null; setRemarcar({ s, dia: d ? diaLocal(d) : amanha(), hora: d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : "17:00", responsavel_id: s.responsavel_id || "", urgente: s.prioridade === "urgente" }); }}><CalendarClock className="w-4 h-4 mr-1" /> Alterar</Button>}
                        {podeMexer && <Button size="sm" variant="ghost" className="h-9 text-muted-foreground" onClick={() => { if (confirm(`Cancelar a solicitação #${s.numero}?`)) rodar({ action: "sol_cancelar", id: s.id }, "Solicitação cancelada"); }}>Cancelar</Button>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </CardContent>

      {nova && <NovaSolicitacao f={nova} setF={setNova} equipe={data?.equipe || []} enviando={acao.isPending}
        enviar={async (f) => {
          const ok = await rodar({
            action: "sol_criar", tipo: f.tipo, descricao: f.descricao, prioridade: f.urgente ? "urgente" : "normal",
            vehicle_id: f.fora ? null : f.carro?.id || null,
            car_desc: f.fora ? f.car_desc : f.carro ? [f.carro.desc, f.carro.cor].filter(Boolean).join(" ") : "",
            placa: f.fora ? f.placa : f.carro?.placa || "",
            entregar_em: f.dia ? new Date(`${f.dia}T${f.hora || "17:00"}`).toISOString() : null,
            responsavel_id: f.responsavel_id || null, fornecedor: f.fornecedor,
          }, "Solicitação enviada. A equipe foi avisada no grupo.");
          if (ok) { setNova(null); setAba("agenda"); }
        }} />}

      <Dialog open={!!concluir} onOpenChange={(o) => !o && setConcluir(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Concluir #{concluir?.s.numero} · {concluir ? NOME_TIPO[concluir.s.tipo] : ""}</DialogTitle></DialogHeader>
          {concluir && (
            <div className="space-y-3">
              <p className="text-sm">{carro(concluir.s)}</p>
              <div className="space-y-1"><Label className="text-xs">O que foi feito (opcional)</Label><Textarea rows={3} value={concluir.obs} onChange={(e) => setConcluir({ ...concluir, obs: e.target.value })} placeholder="Ex.: lavado e entregue no pátio. Peça comprada na loja X." /></div>
              <div className="space-y-1"><Label className="text-xs">Valor gasto em R$ (opcional)</Label><Input inputMode="decimal" value={concluir.valor} onChange={(e) => setConcluir({ ...concluir, valor: e.target.value })} placeholder="0,00" /></div>
              <Button className="w-full h-11" disabled={acao.isPending} onClick={async () => { if (await rodar({ action: "sol_concluir", id: concluir.s.id, obs: concluir.obs, valor: concluir.valor }, "Concluída. O grupo foi avisado.")) setConcluir(null); }}>
                {acao.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Check className="w-4 h-4 mr-1" /> Marcar como concluída</>}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!aprovar} onOpenChange={(o) => !o && setAprovar(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Aprovar #{aprovar?.s.numero} · {aprovar ? NOME_TIPO[aprovar.s.tipo] : ""}</DialogTitle></DialogHeader>
          {aprovar && (
            <div className="space-y-3">
              <p className="text-sm">{carro(aprovar.s)} · pedido por {aprovar.s.solicitado_por}</p>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1"><Label className="text-xs">Pronto até (dia)</Label><Input type="date" value={aprovar.dia} onChange={(e) => setAprovar({ ...aprovar, dia: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Hora</Label><Input type="time" value={aprovar.hora} onChange={(e) => setAprovar({ ...aprovar, hora: e.target.value })} /></div>
              </div>
              <Responsavel valor={aprovar.responsavel_id} equipe={data?.equipe || []} onChange={(v) => setAprovar({ ...aprovar, responsavel_id: v })} />
              <Button className="w-full h-11" disabled={acao.isPending} onClick={async () => {
                if (await rodar({ action: "sol_aprovar", id: aprovar.s.id, entregar_em: aprovar.dia ? new Date(`${aprovar.dia}T${aprovar.hora || "17:00"}`).toISOString() : null, responsavel_id: aprovar.responsavel_id || null }, "Aprovada. O grupo da loja foi avisado.")) setAprovar(null);
              }}><Check className="w-4 h-4 mr-1" /> Aprovar e mandar para a agenda</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!recusar} onOpenChange={(o) => !o && setRecusar(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Recusar #{recusar?.s.numero}</DialogTitle></DialogHeader>
          {recusar && (
            <div className="space-y-3">
              <p className="text-sm">{NOME_TIPO[recusar.s.tipo]} · {carro(recusar.s)} · pedido por {recusar.s.solicitado_por}</p>
              <div className="space-y-1"><Label className="text-xs">Motivo (o vendedor recebe) *</Label><Textarea rows={3} value={recusar.motivo} onChange={(e) => setRecusar({ ...recusar, motivo: e.target.value })} placeholder="Ex.: o carro já foi lavado ontem; cautelar só depois do sinal." /></div>
              <Button variant="destructive" className="w-full h-11" disabled={acao.isPending || recusar.motivo.trim().length < 3} onClick={async () => {
                if (await rodar({ action: "sol_recusar", id: recusar.s.id, motivo: recusar.motivo }, "Recusada. O vendedor vê o motivo no link dele.")) setRecusar(null);
              }}>Recusar pedido</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!remarcar} onOpenChange={(o) => !o && setRemarcar(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Alterar #{remarcar?.s.numero}</DialogTitle></DialogHeader>
          {remarcar && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1"><Label className="text-xs">Pronto até (dia)</Label><Input type="date" value={remarcar.dia} onChange={(e) => setRemarcar({ ...remarcar, dia: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Hora</Label><Input type="time" value={remarcar.hora} onChange={(e) => setRemarcar({ ...remarcar, hora: e.target.value })} /></div>
              </div>
              <Responsavel valor={remarcar.responsavel_id} equipe={data?.equipe || []} onChange={(v) => setRemarcar({ ...remarcar, responsavel_id: v })} />
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={remarcar.urgente} onCheckedChange={(v) => setRemarcar({ ...remarcar, urgente: !!v })} /> Urgente</label>
              <Button className="w-full h-11" disabled={acao.isPending} onClick={async () => {
                if (await rodar({ action: "sol_atualizar", id: remarcar.s.id, entregar_em: remarcar.dia ? new Date(`${remarcar.dia}T${remarcar.hora || "17:00"}`).toISOString() : null, responsavel_id: remarcar.responsavel_id || null, prioridade: remarcar.urgente ? "urgente" : "normal" }, "Solicitação alterada")) setRemarcar(null);
              }}>Salvar</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function Responsavel({ valor, equipe, onChange }: { valor: string; equipe: { id: string; nome: string; papel: string }[]; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">Quem vai fazer</Label>
      <select className="w-full h-10 rounded-md border bg-white px-2 text-sm" value={valor} onChange={(e) => onChange(e.target.value)}>
        <option value="">Quem pegar primeiro</option>
        {equipe.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
      </select>
    </div>
  );
}

function NovaSolicitacao({ f, setF, equipe, enviar, enviando, carrosDoLink, vendedor, finProntos }: { f: Form; setF: (f: Form | null) => void; equipe: { id: string; nome: string; papel: string }[]; enviar: (f: Form) => void; enviando: boolean; carrosDoLink?: EstoqueCarro[]; vendedor?: boolean; finProntos?: string[] }) {
  const doEstoque = useEstoqueLista(!carrosDoLink);
  const carros = carrosDoLink || doEstoque.data || [];
  const isLoading = !carrosDoLink && doEstoque.isLoading;
  const [busca, setBusca] = useState("");
  const set = (k: keyof Form, v: unknown) => setF({ ...f, [k]: v } as Form);
  const lista = useMemo(() => {
    const q = busca.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, "");
    return (q ? carros.filter((c) => [c.desc, c.versao, c.cor, c.placa].join(" ").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().includes(q)) : carros).slice(0, 30);
  }, [carros, busca]);
  const semCarroOk = f.tipo === "pecas" || f.tipo === "outro";
  const carroOk = f.fora ? (semCarroOk || f.car_desc.trim().length > 1) : !!f.carro;
  // FINANCIAMENTO (pedido do vendedor): com carro no pedido, ele diz se está em financiamento; se estiver, as 4
  // fotos do banco são obrigatórias aqui — é quando o carro vai sair da loja. Carro que já tem as fotos não repete.
  const temCarro = f.fora ? f.car_desc.trim().length > 1 || f.placa.trim().length > 0 : !!f.carro;
  const placaN = (f.fora ? f.placa : f.carro?.placa || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const jaTemFotos = !!finProntos && ((!f.fora && !!f.carro && finProntos.includes(`v:${f.carro.id}`)) || (!!placaN && finProntos.includes(`p:${placaN}`)));
  const perguntaFin = !!vendedor && temCarro;
  const fotosOk = !perguntaFin || f.financiado === false || (f.financiado === true && (jaTemFotos || fotosFinProntas(f.fotosFin) === FOTOS_FIN.length));
  const pronto = !!f.tipo && f.descricao.trim().length >= 3 && carroOk && (!perguntaFin || f.financiado !== null) && fotosOk;

  return (
    <Dialog open onOpenChange={(o) => !o && setF(null)}>
      <DialogContent className="max-w-md max-h-[92dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Nova solicitação</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs">1. O que precisa *</Label>
            <div className="grid grid-cols-2 gap-1.5">
              {TIPOS.map(([k, t]) => (
                <button key={k} type="button" onClick={() => set("tipo", k)}
                  className={`min-h-[40px] rounded-md border px-2 text-[13px] text-left ${f.tipo === k ? "border-teal-700 bg-teal-50 text-teal-900 font-medium" : "bg-white"}`}>{t}</button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">2. Carro {semCarroOk ? "(se for de um carro)" : "*"}</Label>
            {f.carro && !f.fora ? (
              <div className="flex flex-nowrap items-center gap-2 rounded-md border p-2 bg-teal-50/50">
                <div className="flex-1 min-w-0 text-sm"><b className="block truncate">{f.carro.desc}</b><span className="text-xs text-muted-foreground">{[f.carro.cor, f.carro.placa].filter(Boolean).join(" · ")}</span></div>
                <Button size="sm" variant="outline" className="h-8 shrink-0" onClick={() => set("carro", null)}>Trocar</Button>
              </div>
            ) : !f.fora && (
              <>
                <div className="relative"><Search className="w-4 h-4 absolute left-2.5 top-3 text-muted-foreground" /><Input className="pl-8 h-10" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Busque: modelo, cor ou placa" /></div>
                <div className="max-h-52 overflow-y-auto divide-y rounded-md border bg-white">
                  {isLoading ? <div className="p-3"><Loader2 className="w-4 h-4 animate-spin" /></div> : !lista.length ? <p className="p-3 text-sm text-muted-foreground">Nenhum carro encontrado.</p> : lista.map((c) => (
                    <button key={c.id} type="button" onClick={() => setF({ ...f, carro: c })} className="w-full p-2 text-left active:bg-muted">
                      <span className="block text-sm truncate">{c.desc}</span>
                      <span className="block text-xs text-muted-foreground">{[c.cor, c.placa].filter(Boolean).join(" · ")}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={f.fora} onCheckedChange={(v) => setF({ ...f, fora: !!v, carro: null })} /> Não é carro do estoque / não é de um carro</label>
            {f.fora && (
              <div className="grid grid-cols-[1fr_110px] gap-2">
                <Input value={f.car_desc} onChange={(e) => set("car_desc", e.target.value)} placeholder={semCarroOk ? "Carro (opcional)" : "Carro (ex.: Onix prata)"} />
                <Input value={f.placa} onChange={(e) => set("placa", e.target.value.toUpperCase())} placeholder="Placa" />
              </div>
            )}
          </div>

          {perguntaFin && (
            <div className="space-y-2 rounded-lg border-2 border-amber-300 bg-amber-50/60 p-3">
              <Label className="text-xs">Este carro está em financiamento? *</Label>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => set("financiado", true)} className={`h-11 rounded-md border text-sm font-medium ${f.financiado === true ? "border-teal-700 bg-teal-50 text-teal-900" : "bg-white"}`}>Sim, financiado</button>
                <button type="button" onClick={() => set("financiado", false)} className={`h-11 rounded-md border text-sm font-medium ${f.financiado === false ? "border-teal-700 bg-teal-50 text-teal-900" : "bg-white"}`}>Não</button>
              </div>
              {f.financiado === true && (jaTemFotos ? (
                <p className="text-[13px] leading-5 text-green-800 font-medium">As 4 fotos do banco deste carro já estão no sistema. Pode enviar o pedido.</p>
              ) : (
                <>
                  <p className="text-[13px] leading-5 text-amber-900"><b>Antes de o carro sair da loja, tire as 4 fotos do banco.</b> Sem elas o banco não paga a proposta, e o pedido não é enviado.</p>
                  <CamposFotosFin fotos={f.fotosFin} setFotos={(v) => set("fotosFin", v)} />
                </>
              ))}
            </div>
          )}

          <div className="space-y-1">
            <Label className="text-xs">3. Descrição *</Label>
            <Textarea rows={3} value={f.descricao} onChange={(e) => set("descricao", e.target.value)} placeholder={DICA[f.tipo] || "Descreva o que precisa ser feito."} />
          </div>

          <div className="space-y-1">
            <Label className="text-xs">4. Pronto até</Label>
            <div className="grid grid-cols-2 gap-2">
              <Input type="date" value={f.dia} onChange={(e) => set("dia", e.target.value)} />
              <Input type="time" value={f.hora} onChange={(e) => set("hora", e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-sm pt-1"><Checkbox checked={f.urgente} onCheckedChange={(v) => set("urgente", !!v)} /> Urgente</label>
          </div>

          {!vendedor && <Responsavel valor={f.responsavel_id} equipe={equipe} onChange={(v) => set("responsavel_id", v)} />}

          <div className="space-y-1">
            <Label className="text-xs">Onde fazer ou comprar (opcional)</Label>
            <Input value={f.fornecedor} onChange={(e) => set("fornecedor", e.target.value)} placeholder="Ex.: Funilaria do Zé, Rua X" />
          </div>

          {vendedor && <p className="text-xs rounded-md bg-amber-50 text-amber-900 px-3 py-2">O seu pedido vai para a aprovação do Lucas ou do Fuji. Aprovado, entra na agenda da equipe. Acompanhe aqui.</p>}
          {!pronto && <p className="text-xs text-muted-foreground flex flex-nowrap gap-1"><AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />Falta: {[!f.tipo && "o tipo", !carroOk && "o carro", perguntaFin && f.financiado === null && "responder sobre o financiamento", perguntaFin && f.financiado === true && !fotosOk && `as fotos do banco (${fotosFinProntas(f.fotosFin)} de ${FOTOS_FIN.length})`, f.descricao.trim().length < 3 && "a descrição"].filter(Boolean).join(", ")}.</p>}
          <Button className="w-full h-11" disabled={!pronto || enviando} onClick={() => enviar(f)}>
            {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : "Enviar solicitação"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// LINK DO VENDEDOR (/venda/<token>): pedir serviço ou laudo e acompanhar os seus pedidos. Tudo passa pela
// aprovação do gerente de manutenção ou do gerente geral antes de ir para a agenda da equipe.
const SITUACAO_SOL: Record<string, { txt: string; cls: string }> = {
  aguardando_aprovacao: { txt: "Aguardando aprovação", cls: "bg-amber-100 text-amber-900" },
  aberta: { txt: "Aprovada · na agenda", cls: "bg-teal-50 text-teal-900" },
  em_andamento: { txt: "Em andamento", cls: "bg-teal-100 text-teal-900" },
  concluida: { txt: "Concluída", cls: "bg-green-100 text-green-800" },
  recusada: { txt: "Recusada", cls: "bg-red-100 text-red-800" },
  cancelada: { txt: "Cancelada", cls: "bg-slate-100 text-slate-600" },
};

async function chamarVenda(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("dealer-api", { body });
  if (error) {
    let msg = String(error.message || error);
    try { const ctx = await (error as any).context?.json?.(); if (ctx?.error) msg = ctx.error; } catch { /* */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export function SolicitacoesVendedor({ token, carros, finProntos }: { token: string; carros: EstoqueCarro[]; finProntos?: string[] }) {
  const qc = useQueryClient();
  const [nova, setNova] = useState<Form | null>(null);
  const [enviando, setEnviando] = useState(false);
  const chave = ["venda-solicitacoes", token];
  const { data, isLoading } = useQuery({ queryKey: chave, queryFn: async () => (await chamarVenda({ action: "venda_sol_lista", t: token })) as { solicitacoes: Solicitacao[] }, refetchInterval: 60_000 });
  const lista = data?.solicitacoes || [];
  const recarregar = () => qc.invalidateQueries({ queryKey: chave });

  return (
    <Card className="border-0 shadow-md" data-guia="solicitacoes-vendedor">
      <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><ClipboardList className="w-4 h-4 text-primary" /> Pedir serviço ou laudo</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Lavagem, polimento, acessórios, laudo cautelar, laudo ECV... O Lucas ou o Fuji aprova, e a equipe faz. Você acompanha aqui.</p>
        <p className="text-[12.5px] leading-4 rounded-md bg-amber-50 text-amber-900 px-2.5 py-2"><b>Carro em financiamento?</b> O pedido para o carro sair da loja só é enviado com as 4 fotos do banco: placa, dianteira, traseira e painel.</p>
        <Button className="w-full h-11" onClick={() => setNova(formVazio())}><Plus className="w-4 h-4 mr-1" /> Novo pedido</Button>
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : lista.length > 0 && (
          <div className="divide-y rounded-lg border bg-white">
            {lista.map((s) => {
              const st = SITUACAO_SOL[s.status] || SITUACAO_SOL.aberta;
              const podeCancelar = s.status === "aguardando_aprovacao" || s.status === "aberta";
              return (
                <div key={s.id} data-busca-item className="p-3 space-y-1 text-sm">
                  <div className="flex flex-nowrap items-center gap-1.5">
                    <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-100 shrink-0">{NOME_TIPO[s.tipo] || s.tipo}</span>
                    <span className="flex-1" />
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${st.cls}`}>{st.txt}</span>
                  </div>
                  <div className="font-semibold leading-5">{carro(s)}</div>
                  <div className="leading-5 text-slate-700 line-clamp-3">{s.descricao}</div>
                  <div className="text-xs text-muted-foreground">
                    #{s.numero}{s.entregar_em ? ` · pronto até ${dataCurta(s.entregar_em)} ${hora(s.entregar_em)}` : ""}
                    {s.aprovada_por ? ` · aprovado por ${s.aprovada_por}` : ""}
                    {s.responsavel_nome && s.status !== "concluida" ? ` · com ${s.responsavel_nome}` : ""}
                  </div>
                  {s.status === "recusada" && s.motivo_recusa && <div className="text-xs text-red-700">Recusado por {s.recusada_por}: {s.motivo_recusa}</div>}
                  {s.status === "concluida" && <div className="text-xs text-green-800">Feito por {s.concluida_por}{s.obs_conclusao ? `: ${s.obs_conclusao}` : ""}</div>}
                  {podeCancelar && <Button size="sm" variant="ghost" className="h-8 -ml-2 text-muted-foreground" onClick={async () => {
                    if (!confirm(`Cancelar o pedido #${s.numero}?`)) return;
                    try { await chamarVenda({ action: "venda_sol_cancelar", id: s.id, t: token }); toast({ title: "Pedido cancelado" }); recarregar(); }
                    catch (e) { toast({ title: erro(e), variant: "destructive" }); }
                  }}>Cancelar pedido</Button>}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
      {nova && <NovaSolicitacao f={nova} setF={setNova} equipe={[]} enviando={enviando} carrosDoLink={carros} vendedor finProntos={finProntos}
        enviar={async (f) => {
          setEnviando(true);
          try {
            await chamarVenda({
              action: "venda_sol_criar", t: token, tipo: f.tipo, descricao: f.descricao, prioridade: f.urgente ? "urgente" : "normal",
              vehicle_id: f.fora ? null : f.carro?.id || null,
              car_desc: f.fora ? f.car_desc : f.carro ? [f.carro.desc, f.carro.cor].filter(Boolean).join(" ") : "",
              placa: f.fora ? f.placa : f.carro?.placa || "",
              entregar_em: f.dia ? new Date(`${f.dia}T${f.hora || "17:00"}`).toISOString() : null, fornecedor: f.fornecedor,
              financiado: f.financiado, fin_fotos: f.financiado ? f.fotosFin : undefined,
            });
            toast({ title: "Pedido enviado para a aprovação. O grupo da loja foi avisado." });
            setNova(null); recarregar();
          } catch (e) { toast({ title: erro(e), variant: "destructive" }); }
          finally { setEnviando(false); }
        }} />}
    </Card>
  );
}
