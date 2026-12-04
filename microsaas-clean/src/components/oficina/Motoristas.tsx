import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { Truck, Plus, Loader2, MapPin, Flag, Phone, Clock, Check, Hand, AlertTriangle, X, FileSpreadsheet, Receipt, Trash2 } from "lucide-react";
import { FotoInput } from "./comum";
import { lerPlanilha, lerTextoColado, type CarroComprado } from "./listaCompra";
import { useSolicitacoes, usePosvendaAcao, type Solicitacao } from "@/hooks/useDealer";

// DEMANDAS DOS MOTORISTAS: buscar veículo (Movida, Localiza, concessionária, particular) e levar/buscar
// carro nos parceiros. Quem pede: o dono, o gerente de manutenção e o gerente geral. Quem faz: os motoristas
// (apoio de manutenção), que tocam em "Eu pego" e depois em "Concluir". Mesma agenda e mesmos avisos no grupo
// das solicitações internas (tipos mot_*).
const TIPOS: [string, string, string][] = [
  ["mot_buscar", "Buscar veículo", "Compra em locadora, concessionária ou particular"],
  ["mot_levar_parceiro", "Levar ao parceiro", "Oficina, funilaria, elétrica, chaveiro"],
  ["mot_buscar_parceiro", "Buscar no parceiro", "Carro pronto para voltar à loja"],
  ["mot_outro", "Outro deslocamento", "Vistoria, cartório, entrega ao cliente"],
];
const NOME = Object.fromEntries(TIPOS.map(([k, n]) => [k, n]));
const ORIGENS: [string, string][] = [["movida", "Movida"], ["localiza", "Localiza"], ["concessionaria", "Concessionária"], ["particular", "Particular"], ["parceiro", "Parceiro"], ["loja", "Loja"], ["outro", "Outro"]];
const NOME_ORIGEM = Object.fromEntries(ORIGENS);
// NOTINHAS: o que o motorista gasta na rua, com a foto do comprovante
const GASTOS: [string, string][] = [["combustivel", "Combustível"], ["pedagio", "Pedágio"], ["estacionamento", "Estacionamento"], ["alimentacao", "Alimentação"], ["transporte", "Ônibus, trem ou app"], ["outro", "Outro"]];
const NOME_GASTO = Object.fromEntries(GASTOS);
const dinheiro = (n: number) => `R$ ${(Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
const ERROS: Record<string, string> = {
  foto_obrigatoria: "Tire a foto da notinha.", valor_invalido: "Informe o valor da notinha.", so_o_motorista_da_demanda: "Só o motorista desta demanda lança gasto nela.", so_quem_lancou_ou_gerente: "Só quem lançou ou um gerente pode apagar.",
  informe_onde_retirar: "Informe onde retirar o carro.", descreva_o_pedido: "Descreva o que precisa ser feito.", data_invalida: "Data inválida.",
  todos_ja_na_lista: "Todos esses carros já têm demanda de busca em aberto.", nenhum_carro_na_lista: "Não achei nenhum carro com placa nessa lista.", so_gerente_importa: "Só o gerente importa a lista.",
  ja_encerrada: "Essa demanda já foi encerrada.", so_quem_pediu_ou_gerente: "Só quem pediu ou um gerente pode fazer isso.", so_pelo_link: "Quem assume é o motorista, pelo link dele.",
};
const erro = (e: unknown) => { const c = String((e as any)?.message || e || ""); return ERROS[c] || c || "Erro"; };
const pad = (n: number) => String(n).padStart(2, "0");
const diaLocal = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const quando = (iso?: string | null) => (iso ? `${new Date(iso).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "")} às ${new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "sem data");
const atrasada = (s: Solicitacao) => !!s.entregar_em && new Date(s.entregar_em).getTime() < Date.now();
const carro = (s: Solicitacao) => (s.car_desc ? `${s.car_desc}${s.placa ? ` · ${s.placa}` : ""}` : s.placa || "");

type Form = { tipo: string; origem_tipo: string; local_retirada: string; local_entrega: string; contato: string; car_desc: string; placa: string; dia: string; hora: string; urgente: boolean; responsavel_id: string; descricao: string };
const vazio = (): Form => ({ tipo: "mot_buscar", origem_tipo: "", local_retirada: "", local_entrega: "", contato: "", car_desc: "", placa: "", dia: diaLocal(new Date()), hora: "", urgente: false, responsavel_id: "", descricao: "" });

export function DemandasMotoristas({ somenteLeitura }: { somenteLeitura?: boolean } = {}) {
  const qc = useQueryClient();
  const { data, isLoading } = useSolicitacoes(true);
  const acao = usePosvendaAcao();
  const [aba, setAba] = useState<"abertas" | "encerradas">("abertas");
  const [nova, setNova] = useState<Form | null>(null);
  const [concluir, setConcluir] = useState<{ s: Solicitacao; obs: string } | null>(null);
  const [gasto, setGasto] = useState<{ s: Solicitacao; tipo: string; valor: string; obs: string; foto: string | null } | null>(null);
  const [imp, setImp] = useState<{ texto: string; carros: CarroComprado[]; fora: string[]; origem: string; dia: string; hora: string; responsavel_id: string; lendo: boolean } | null>(null);
  const eu = data?.eu || null;
  const gerente = !eu || eu.papel === "gerente_manutencao" || eu.papel === "gerente_geral";
  const motoristas = (data?.equipe || []).filter((p) => p.papel === "apoio_manutencao");
  const souMotorista = !!eu && eu.papel === "apoio_manutencao";
  const mot = (l?: Solicitacao[]) => (l || []).filter((s) => s.tipo.startsWith("mot_"));
  const abertas = useMemo(() => mot(data?.abertas).sort((a, b) => (b.prioridade === "urgente" ? 1 : 0) - (a.prioridade === "urgente" ? 1 : 0) || String(a.entregar_em || "9").localeCompare(String(b.entregar_em || "9"))), [data]);
  const encerradas = mot(data?.encerradas);
  const lista = aba === "abertas" ? abertas : encerradas;
  const nAtrasadas = abertas.filter(atrasada).length, semMotorista = abertas.filter((s) => !s.responsavel_id).length;

  const rodar = async (p: { action: string } & Record<string, unknown>, ok: string) => {
    try { await acao.mutateAsync(p); toast({ title: ok }); qc.invalidateQueries({ queryKey: ["solicitacoes"] }); qc.invalidateQueries({ queryKey: ["gerencia-equipe"] }); return true; }
    catch (e) { toast({ title: erro(e), variant: "destructive" }); return false; }
  };
  const enviar = async () => {
    if (!nova) return;
    const f = nova;
    if (!f.local_retirada.trim()) return toast({ title: "Informe onde retirar o carro", variant: "destructive" });
    if (!f.car_desc.trim() && !f.placa.trim()) return toast({ title: "Informe o carro (modelo ou placa)", variant: "destructive" });
    const descricao = f.descricao.trim() || `${NOME[f.tipo]}${f.car_desc ? `: ${f.car_desc}` : ""}`;
    if (await rodar({
      action: "sol_criar", tipo: f.tipo, descricao, prioridade: f.urgente ? "urgente" : "normal", origem_tipo: f.origem_tipo || null,
      local_retirada: f.local_retirada, local_entrega: f.local_entrega, contato: f.contato, car_desc: f.car_desc, placa: f.placa,
      entregar_em: f.dia ? new Date(`${f.dia}T${f.hora || "18:00"}`).toISOString() : null, responsavel_id: f.responsavel_id || null,
    }, "Demanda enviada. O grupo da loja foi avisado.")) setNova(null);
  };

  return (
    <Card className="border-0 shadow-md" data-guia="motoristas">
      <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Truck className="w-4 h-4 text-primary" /> Demandas dos motoristas</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">Buscar veículo na Movida, na Localiza, em concessionária ou com particular, e levar e buscar carro nos parceiros. O pedido entra com o local e o horário; o motorista toca em <b>Eu pego</b> e, ao terminar, em <b>Concluir</b>.</p>
        {abertas.length > 0 && (
          <div className="flex flex-wrap gap-1.5 text-[12px]">
            <span className="px-2 py-0.5 rounded-full bg-slate-100">{abertas.length} em aberto</span>
            {semMotorista > 0 && <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">{semMotorista} sem motorista</span>}
            {nAtrasadas > 0 && <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-medium">{nAtrasadas} atrasada{nAtrasadas > 1 ? "s" : ""}</span>}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-nowrap gap-1 mr-auto">
            {([["abertas", `Em aberto (${abertas.length})`], ["encerradas", "Encerradas"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setAba(k)} className={`text-xs px-3 py-1.5 rounded-full border whitespace-nowrap ${aba === k ? "bg-primary text-primary-foreground border-primary" : "bg-white"}`}>{l}</button>)}
          </div>
          {!somenteLeitura && gerente && <Button size="sm" variant="outline" className="h-9 gap-1" onClick={() => setImp({ texto: "", carros: [], fora: [], origem: "movida", dia: diaLocal(new Date()), hora: "", responsavel_id: "", lendo: false })}><FileSpreadsheet className="w-4 h-4" /> Lista</Button>}
          {!somenteLeitura && gerente && <Button size="sm" className="h-9 gap-1" onClick={() => setNova(vazio())}><Plus className="w-4 h-4" /> Nova</Button>}
        </div>
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : !lista.length ? (
          <p className="text-sm text-muted-foreground">{aba === "abertas" ? "Nenhuma demanda em aberto para os motoristas." : "Nenhuma demanda encerrada nos últimos 60 dias."}</p>
        ) : (
          <div className="space-y-2">
            {lista.map((s) => {
              const minha = !!eu && s.responsavel_id === eu.id, aberta = s.status === "aberta" || s.status === "em_andamento";
              return (
                <div key={s.id} data-busca-item className={`rounded-lg border p-3 text-sm space-y-1.5 ${aberta && atrasada(s) ? "border-red-300 bg-red-50/50" : minha ? "border-primary/50 bg-primary/5" : "bg-white"}`}>
                  <div className="flex flex-nowrap items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold">#{s.numero} · {NOME[s.tipo] || s.tipo}{s.prioridade === "urgente" && <span className="ml-1.5 text-[11px] font-bold text-red-700">URGENTE</span>}</div>
                      {carro(s) && <div>{carro(s)}</div>}
                    </div>
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${s.status === "concluida" ? "bg-green-100 text-green-800" : s.status === "cancelada" ? "bg-slate-100 text-slate-600" : s.responsavel_id ? "bg-teal-50 text-teal-900" : "bg-amber-100 text-amber-900"}`}>
                      {s.status === "concluida" ? "Concluída" : s.status === "cancelada" ? "Cancelada" : s.responsavel_nome ? s.responsavel_nome.split(" ")[0] : "Sem motorista"}</span>
                  </div>
                  <div className={`text-xs ${aberta && atrasada(s) ? "text-red-700 font-medium" : "text-muted-foreground"}`}><Clock className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />{quando(s.entregar_em)}{aberta && atrasada(s) ? " · atrasada" : ""}</div>
                  {s.local_retirada && <div className="text-[13px]"><MapPin className="inline w-3.5 h-3.5 mr-1 align-text-bottom text-primary" /><b>Retirar:</b> {s.origem_tipo && NOME_ORIGEM[s.origem_tipo] && !s.local_retirada.toLowerCase().startsWith(NOME_ORIGEM[s.origem_tipo].toLowerCase()) ? `${NOME_ORIGEM[s.origem_tipo]} · ` : ""}{s.local_retirada}</div>}
                  {s.local_entrega && <div className="text-[13px]"><Flag className="inline w-3.5 h-3.5 mr-1 align-text-bottom text-primary" /><b>Entregar:</b> {s.local_entrega}</div>}
                  {s.contato && <div className="text-[13px]"><Phone className="inline w-3.5 h-3.5 mr-1 align-text-bottom text-primary" />{s.contato}</div>}
                  {s.descricao && s.descricao !== `${NOME[s.tipo]}${s.car_desc ? `: ${s.car_desc}` : ""}` && <div className="text-[13px]">{s.descricao}</div>}
                  <div className="text-[11.5px] text-muted-foreground">Pedido por {s.solicitado_por || "gerência"}{s.status === "concluida" && s.concluida_por ? ` · concluída por ${s.concluida_por}` : ""}{s.obs_conclusao ? ` · ${s.obs_conclusao}` : ""}{s.valor ? ` · gasto R$ ${Number(s.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : ""}</div>
                  {!!s.gastos?.length && (
                    <div className="rounded-lg bg-slate-50 border p-2 space-y-1.5">
                      <div className="text-xs font-semibold flex items-center gap-1"><Receipt className="w-3.5 h-3.5" /> Notinhas ({s.gastos.length}) · {dinheiro(s.gastos.reduce((t, g) => t + g.valor, 0))}</div>
                      <div className="flex flex-wrap gap-2">
                        {s.gastos.map((g) => (
                          <div key={g.id} className="w-[76px] text-center">
                            {g.foto ? <a href={g.foto} target="_blank" rel="noreferrer" aria-label={`Abrir notinha: ${NOME_GASTO[g.tipo]}`}><img src={g.foto} alt={NOME_GASTO[g.tipo]} loading="lazy" className="w-[76px] h-[76px] rounded object-cover border" /></a> : <div className="w-[76px] h-[76px] rounded border grid place-items-center text-muted-foreground"><Receipt className="w-5 h-5" /></div>}
                            <div className="text-[10.5px] leading-3 mt-0.5 truncate">{NOME_GASTO[g.tipo] || g.tipo}</div>
                            <div className="text-[11px] font-semibold tabular-nums">{dinheiro(g.valor)}</div>
                            {!somenteLeitura && s.status !== "cancelada" && (gerente || (!!eu && g.por_id === eu.id)) && <button type="button" className="text-[10.5px] text-red-700 underline" onClick={() => { if (confirm(`Apagar a notinha de ${dinheiro(g.valor)}?`)) rodar({ action: "mot_gasto_del", gasto_id: g.id }, "Notinha apagada"); }}><Trash2 className="inline w-3 h-3" /> apagar</button>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {!somenteLeitura && s.status !== "cancelada" && (minha || gerente) && (s.status !== "concluida" || aba === "encerradas") && (
                    <Button size="sm" variant="outline" className="h-9 w-full" onClick={() => setGasto({ s, tipo: "combustivel", valor: "", obs: "", foto: null })}><Receipt className="w-4 h-4 mr-1" /> Lançar gasto com a foto da notinha</Button>
                  )}
                  {aberta && !somenteLeitura && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {souMotorista && !minha && <Button size="sm" variant={s.responsavel_id ? "outline" : "default"} className="h-9" onClick={() => rodar({ action: "sol_assumir", id: s.id }, `Demanda #${s.numero} é sua`)}><Hand className="w-4 h-4 mr-1" /> Eu pego</Button>}
                      {(minha || gerente) && <Button size="sm" className="h-9 bg-green-600 hover:bg-green-700" onClick={() => setConcluir({ s, obs: "" })}><Check className="w-4 h-4 mr-1" /> Concluir</Button>}
                      {gerente && motoristas.length > 0 && (
                        <select aria-label="Motorista" className="h-9 rounded-md border bg-white px-2 text-sm" value={s.responsavel_id || ""} onChange={(e) => rodar({ action: "sol_atualizar", id: s.id, responsavel_id: e.target.value || null }, e.target.value ? "Motorista definido" : "Ficou sem motorista")}>
                          <option value="">Qualquer motorista</option>{motoristas.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                        </select>
                      )}
                      {gerente && <Button size="sm" variant="ghost" className="h-9 text-muted-foreground" onClick={() => { if (confirm(`Cancelar a demanda #${s.numero}?`)) rodar({ action: "sol_cancelar", id: s.id }, "Demanda cancelada"); }}><X className="w-4 h-4 mr-1" /> Cancelar</Button>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {souMotorista && !abertas.some((s) => s.responsavel_id === eu!.id) && abertas.some((s) => !s.responsavel_id) && <p className="text-xs text-amber-800"><AlertTriangle className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Há demanda sem motorista. Toque em <b>Eu pego</b> na que você for fazer.</p>}
      </CardContent>

      <Dialog open={!!nova} onOpenChange={(o) => { if (!o) setNova(null); }}>
        <DialogContent className="max-w-md max-h-[94dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>Nova demanda para motorista</DialogTitle></DialogHeader>
          {nova && (
            <div className="space-y-3">
              <div className="space-y-1.5"><Label className="text-xs font-semibold">1. O que é? <span className="text-red-600">*</span></Label>
                <div className="grid grid-cols-2 gap-1.5">
                  {TIPOS.map(([k, n, d]) => <button key={k} type="button" onClick={() => setNova({ ...nova, tipo: k, origem_tipo: k === "mot_buscar" ? nova.origem_tipo : k === "mot_buscar_parceiro" ? "parceiro" : k === "mot_levar_parceiro" ? "loja" : "" })} className={`text-left rounded-lg border-2 p-2 ${nova.tipo === k ? "border-primary bg-primary/5" : "border-muted"}`}><span className="block text-sm font-semibold">{n}</span><span className="block text-[11px] leading-4 text-muted-foreground">{d}</span></button>)}
                </div>
              </div>
              <div className="space-y-1.5"><Label className="text-xs font-semibold">2. De onde retirar? <span className="text-red-600">*</span></Label>
                <div className="flex flex-wrap gap-1.5">{ORIGENS.map(([k, n]) => <button key={k} type="button" onClick={() => setNova({ ...nova, origem_tipo: nova.origem_tipo === k ? "" : k })} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${nova.origem_tipo === k ? "border-primary bg-primary/10" : "border-muted"}`}>{n}</button>)}</div>
                <Input value={nova.local_retirada} onChange={(e) => setNova({ ...nova, local_retirada: e.target.value })} placeholder="Nome do lugar e endereço (ex.: Movida Seminovos Osasco, Av. dos Autonomistas 1000)" />
              </div>
              <div className="space-y-1"><Label className="text-xs font-semibold">3. Onde entregar?</Label><Input value={nova.local_entrega} onChange={(e) => setNova({ ...nova, local_entrega: e.target.value })} placeholder="Ex.: loja da Cardoso · ou o nome do parceiro" /></div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1"><Label className="text-xs font-semibold">4. Carro <span className="text-red-600">*</span></Label><Input value={nova.car_desc} onChange={(e) => setNova({ ...nova, car_desc: e.target.value })} placeholder="Ex.: Onix 2022 prata" /></div>
                <div className="space-y-1"><Label className="text-xs">Placa</Label><Input value={nova.placa} onChange={(e) => setNova({ ...nova, placa: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 7) })} placeholder="ABC1D23" autoCapitalize="characters" /></div>
              </div>
              <div className="space-y-1"><Label className="text-xs">Contato no local (nome e telefone)</Label><Input value={nova.contato} onChange={(e) => setNova({ ...nova, contato: e.target.value })} placeholder="Ex.: Paulo, (11) 99999-0000" /></div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1"><Label className="text-xs font-semibold">5. Dia</Label><Input type="date" value={nova.dia} onChange={(e) => setNova({ ...nova, dia: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Horário</Label><Input type="time" value={nova.hora} onChange={(e) => setNova({ ...nova, hora: e.target.value })} /></div>
              </div>
              <div className="space-y-1.5"><Label className="text-xs font-semibold">6. Motorista</Label>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => setNova({ ...nova, responsavel_id: "" })} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${!nova.responsavel_id ? "border-primary bg-primary/10" : "border-muted"}`}>Quem pegar primeiro</button>
                  {motoristas.map((m) => <button key={m.id} type="button" onClick={() => setNova({ ...nova, responsavel_id: m.id })} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${nova.responsavel_id === m.id ? "border-primary bg-primary/10" : "border-muted"}`}>{m.nome}</button>)}
                </div>
              </div>
              <div className="space-y-1"><Label className="text-xs">Observação</Label><Textarea rows={2} value={nova.descricao} onChange={(e) => setNova({ ...nova, descricao: e.target.value })} placeholder="Ex.: levar o documento de compra; conferir estepe e chave reserva" /></div>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={nova.urgente} onCheckedChange={(v) => setNova({ ...nova, urgente: v === true })} /> Urgente</label>
              <Button className="w-full h-11" disabled={acao.isPending} onClick={enviar}>{acao.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Enviar demanda"}</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!imp} onOpenChange={(o) => { if (!o) setImp(null); }}>
        <DialogContent className="max-w-md max-h-[94dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>Importar lista de carros comprados</DialogTitle></DialogHeader>
          {imp && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">Envie a planilha que a locadora manda (por exemplo, a "Faturados" da Movida) ou cole as linhas copiadas dela. Cada carro vira uma demanda de busca, com a loja e o endereço de retirada. Os valores de compra não são importados.</p>
              <label className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed p-3 text-sm font-medium cursor-pointer hover:border-primary/50">
                {imp.lendo ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4 text-primary" />} Escolher a planilha (.xlsx)
                <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={async (e) => {
                  const arq = e.target.files?.[0]; e.target.value = ""; if (!arq) return;
                  setImp((x) => (x ? { ...x, lendo: true } : x));
                  try { const carros = await lerPlanilha(arq); setImp((x) => (x ? { ...x, carros, fora: [], lendo: false } : x)); if (!carros.length) toast({ title: "Não achei carros com placa nessa planilha", variant: "destructive" }); }
                  catch { setImp((x) => (x ? { ...x, lendo: false } : x)); toast({ title: "Não consegui ler esse arquivo", description: "Confira se é a planilha .xlsx, ou cole as linhas no campo abaixo.", variant: "destructive" }); }
                }} />
              </label>
              <div className="space-y-1"><Label className="text-xs">Ou cole aqui as linhas copiadas da planilha</Label>
                <Textarea rows={3} value={imp.texto} onChange={(e) => { const texto = e.target.value; const carros = lerTextoColado(texto); setImp({ ...imp, texto, ...(carros.length ? { carros, fora: [] } : {}) }); }} placeholder="Selecione as linhas na planilha, copie e cole aqui" />
              </div>
              {imp.carros.length > 0 && (
                <>
                  <div className="text-xs font-semibold">{imp.carros.length - imp.fora.length} de {imp.carros.length} carros selecionados</div>
                  <div className="divide-y rounded-lg border bg-white">
                    {imp.carros.map((c) => (
                      <label key={c.placa} className="flex items-start gap-2 p-2 text-sm cursor-pointer">
                        <Checkbox className="mt-0.5" checked={!imp.fora.includes(c.placa)} onCheckedChange={(v) => setImp({ ...imp, fora: v === true ? imp.fora.filter((x) => x !== c.placa) : [...imp.fora, c.placa] })} />
                        <span className="min-w-0"><span className="block font-medium">{c.carro || "Carro"} · {c.placa}</span><span className="block text-xs text-muted-foreground">{c.loja}{c.km ? ` · ${c.km.toLocaleString("pt-BR")} km` : ""}</span><span className="block text-xs text-muted-foreground">{c.endereco}</span></span>
                      </label>
                    ))}
                  </div>
                  <div className="space-y-1.5"><Label className="text-xs font-semibold">De onde são</Label>
                    <div className="flex flex-wrap gap-1.5">{ORIGENS.filter(([k]) => ["movida", "localiza", "concessionaria", "outro"].includes(k)).map(([k, n]) => <button key={k} type="button" onClick={() => setImp({ ...imp, origem: k })} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${imp.origem === k ? "border-primary bg-primary/10" : "border-muted"}`}>{n}</button>)}</div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1"><Label className="text-xs font-semibold">Buscar até o dia</Label><Input type="date" value={imp.dia} onChange={(e) => setImp({ ...imp, dia: e.target.value })} /></div>
                    <div className="space-y-1"><Label className="text-xs">Horário</Label><Input type="time" value={imp.hora} onChange={(e) => setImp({ ...imp, hora: e.target.value })} /></div>
                  </div>
                  <div className="space-y-1.5"><Label className="text-xs font-semibold">Motorista</Label>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => setImp({ ...imp, responsavel_id: "" })} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${!imp.responsavel_id ? "border-primary bg-primary/10" : "border-muted"}`}>Quem pegar primeiro</button>
                      {motoristas.map((m) => <button key={m.id} type="button" onClick={() => setImp({ ...imp, responsavel_id: m.id })} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${imp.responsavel_id === m.id ? "border-primary bg-primary/10" : "border-muted"}`}>{m.nome}</button>)}
                    </div>
                    <p className="text-[11.5px] text-muted-foreground">Dá para trocar o motorista de cada carro depois, na lista.</p>
                  </div>
                  <Button className="w-full h-11" disabled={acao.isPending || imp.carros.length === imp.fora.length} onClick={async () => {
                    const itens = imp.carros.filter((c) => !imp.fora.includes(c.placa));
                    try {
                      const r: any = await acao.mutateAsync({ action: "mot_importar", itens, origem_tipo: imp.origem, responsavel_id: imp.responsavel_id || null, entregar_em: imp.dia ? new Date(`${imp.dia}T${imp.hora || "18:00"}`).toISOString() : null });
                      toast({ title: `${r.criadas} ${r.criadas === 1 ? "demanda criada" : "demandas criadas"}`, description: r.repetidas?.length ? `Já estavam na lista: ${r.repetidas.join(", ")}.` : "O grupo da loja foi avisado." });
                      qc.invalidateQueries({ queryKey: ["solicitacoes"] }); qc.invalidateQueries({ queryKey: ["gerencia-equipe"] }); setImp(null);
                    } catch (e) { toast({ title: erro(e), variant: "destructive" }); }
                  }}>{acao.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : `Criar ${imp.carros.length - imp.fora.length} ${imp.carros.length - imp.fora.length === 1 ? "demanda" : "demandas"} de busca`}</Button>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!gasto} onOpenChange={(o) => { if (!o) setGasto(null); }}>
        <DialogContent className="max-w-sm max-h-[94dvh] overflow-y-auto" onInteractOutside={(e) => e.preventDefault()}>
          <DialogHeader><DialogTitle>Lançar gasto · demanda #{gasto?.s.numero}</DialogTitle></DialogHeader>
          {gasto && (
            <div className="space-y-3">
              <div className="space-y-1.5"><Label className="text-xs font-semibold">O que foi? <span className="text-red-600">*</span></Label>
                <div className="flex flex-wrap gap-1.5">{GASTOS.map(([k, n]) => <button key={k} type="button" onClick={() => setGasto({ ...gasto, tipo: k })} className={`rounded-full border px-3 py-1.5 text-xs font-medium ${gasto.tipo === k ? "border-primary bg-primary/10" : "border-muted"}`}>{n}</button>)}</div>
              </div>
              <div className="space-y-1"><Label className="text-xs font-semibold">Valor (R$) <span className="text-red-600">*</span></Label><Input inputMode="decimal" value={gasto.valor} onChange={(e) => setGasto({ ...gasto, valor: e.target.value })} placeholder="0,00" /></div>
              <FotoInput label="Foto da notinha ou do comprovante" obrigatoria valor={gasto.foto} onChange={(v) => setGasto((g) => (g ? { ...g, foto: v } : g))} />
              <div className="space-y-1"><Label className="text-xs">Observação (opcional)</Label><Input value={gasto.obs} onChange={(e) => setGasto({ ...gasto, obs: e.target.value })} placeholder="Ex.: pedágio da Castello, ida e volta" /></div>
              <Button className="w-full h-11" disabled={acao.isPending} onClick={async () => {
                const v = Number(gasto.valor.replace(/\./g, "").replace(",", "."));
                if (!(v > 0)) return toast({ title: "Informe o valor da notinha", variant: "destructive" });
                if (!gasto.foto) return toast({ title: "Tire a foto da notinha", variant: "destructive" });
                if (await rodar({ action: "mot_gasto_add", id: gasto.s.id, tipo: gasto.tipo, valor: v, foto: gasto.foto, obs: gasto.obs }, "Gasto lançado")) setGasto(null);
              }}>{acao.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Salvar gasto"}</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!concluir} onOpenChange={(o) => { if (!o) setConcluir(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Concluir a demanda #{concluir?.s.numero}</DialogTitle></DialogHeader>
          {concluir && (
            <div className="space-y-3">
              <p className="text-sm">{NOME[concluir.s.tipo]}{carro(concluir.s) ? ` · ${carro(concluir.s)}` : ""}</p>
              <div className="space-y-1"><Label className="text-xs">Como foi (opcional)</Label><Textarea rows={2} value={concluir.obs} onChange={(e) => setConcluir({ ...concluir, obs: e.target.value })} placeholder="Ex.: carro na loja, com 2 chaves e manual" /></div>
              {(() => { const atual = abertas.find((x) => x.id === concluir.s.id) || concluir.s; const t = (atual.gastos || []).reduce((a, g) => a + g.valor, 0); return (
                <div className="rounded-lg border p-2.5 space-y-2">
                  <div className="text-sm">{atual.gastos?.length ? <>Gastos da viagem: <b className="tabular-nums">{dinheiro(t)}</b> em {atual.gastos.length} notinha{atual.gastos.length > 1 ? "s" : ""}.</> : "Nenhum gasto lançado nesta demanda."}</div>
                  <Button type="button" variant="outline" className="w-full h-10" onClick={() => setGasto({ s: atual, tipo: "combustivel", valor: "", obs: "", foto: null })}><Receipt className="w-4 h-4 mr-1" /> Lançar gasto com a foto da notinha</Button>
                  <p className="text-[11.5px] text-muted-foreground">Combustível, pedágio, estacionamento, alimentação, ônibus, trem ou app. Uma notinha por vez.</p>
                </div>
              ); })()}
              <Button className="w-full h-11" disabled={acao.isPending} onClick={async () => { if (await rodar({ action: "sol_concluir", id: concluir.s.id, obs: concluir.obs }, "Concluída. O grupo foi avisado.")) setConcluir(null); }}>Concluir</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
