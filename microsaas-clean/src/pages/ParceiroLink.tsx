import { useState, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { EquipeShell } from "@/components/link/EquipeShell";
import { HeroiCompacto } from "@/components/dealer/HeroiCompacto";
import { RoteiroParceiro } from "@/components/dealer/RoteiroParceiro";
import { CopilotoParceiro } from "@/components/cliente/Copiloto";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { Loader2, Lock, FileText, Clock, Hourglass, Check, X, Car, AlertTriangle, Droplet, Filter, Banknote } from "lucide-react";
import { subirPdfAssinado, type OrdemServico } from "@/hooks/useDealer";
import { CATEGORIAS, categoriaDe } from "@/components/oficina/categorias";
import { MarcacoesDaOS } from "@/components/oficina/OrdensServico";
import { DialogTabelaPrecos } from "@/components/oficina/Carro3D";
import { STATUS_OS, msgErro, kmBR, quando, carroOS, servicosOS, oleoOS, filtrosOS, FotoInput, FotosOS, LinhaDoTempo, ScannerResumo, ComparacaoScanner, PdfScannerInput } from "@/components/oficina/comum";

// LINK DA OFICINA PARCEIRA: /parceiro/{token}. Sem login, no celular do mecânico: os carros que a loja
// mandou, "recebi o carro" (km + foto do painel), o registro do serviço (campos obrigatórios) e o pedido de
// aprovação quando encontrar algo além do pedido.
type Info = { oficina: { nome: string; responsavel: string | null; loja: string; categoria?: string; tabela?: Record<string, { mao: number; mat: number }>; tabela_em?: string | null }; servicos: Record<string, string>; ordens: OrdemServico[] };
// valores de referência marcados no carro 3D já vêm preenchidos; o parceiro ajusta se for diferente
const ref = (o: OrdemServico, campo: "mao" | "mat") => { const t = (o.marcacoes?.itens || []).reduce((s: number, m: any) => s + (m.servicos || []).reduce((a: number, x: any) => a + (Number(x[campo]) || 0), 0), 0); return t > 0 ? t.toFixed(2).replace(".", ",") : ""; };
const dinheiro = (v: string) => { const n = Number(String(v || "").replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) && n > 0 ? n : 0; };
const chamar = async (token: string, action: string, payload: Record<string, unknown> = {}) => {
  const { data, error } = await supabase.functions.invoke("dealer-api", { body: { action, t: token, ...payload } });
  if (data?.error) throw new Error(data.error);
  if (error) throw error;
  return data;
};

type Servico = { km_servico: string; oleo_viscosidade: string; oleo_norma: string; oleo_marca: string; oleo_litros: string; filtro_oleo: boolean; filtro_ar: boolean; filtro_combustivel: boolean; filtro_cabine: boolean; servico_obs: string; valor_mao_obra: string; valor_pecas: string; sem_custo: boolean; foto_painel: string | null; foto_etiqueta: string | null; foto_nota: string | null };
const servicoVazio = (o: OrdemServico): Servico => ({ km_servico: o.km_chegada ? String(o.km_chegada) : "", oleo_viscosidade: "", oleo_norma: "", oleo_marca: "", oleo_litros: "", filtro_oleo: true, filtro_ar: false, filtro_combustivel: false, filtro_cabine: false, servico_obs: "", valor_mao_obra: ref(o, "mao"), valor_pecas: ref(o, "mat"), sem_custo: false, foto_painel: null, foto_etiqueta: null, foto_nota: null });

export default function ParceiroLink() {
  const { token = "" } = useParams();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["parceiro", token], queryFn: async () => (await chamar(token, "parceiro_info")) as Info, retry: false, refetchInterval: 60_000 });
  const acao = useMutation({ mutationFn: ({ action, ...p }: { action: string } & Record<string, unknown>) => chamar(token, action, p) });
  const [receber, setReceber] = useState<{ o: OrdemServico; km: string; foto: string | null } | null>(null);
  const [servico, setServico] = useState<{ o: OrdemServico; f: Servico; scanner?: string | null } | null>(null);
  const [extra, setExtra] = useState<{ o: OrdemServico; desc: string; valor: string; foto: string | null } | null>(null);
  const [ver, setVer] = useState<OrdemServico | null>(null);
  const [tabelaAberta, setTabelaAberta] = useState(false);

  const rodar = (p: { action: string } & Record<string, unknown>, ok: string, depois: () => void) =>
    acao.mutate(p, {
      onSuccess: () => { toast({ title: ok }); depois(); qc.invalidateQueries({ queryKey: ["parceiro", token] }); },
      onError: (e) => toast({ title: "Falta coisa", description: msgErro(e), variant: "destructive" }),
    });

  if (isLoading) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div>;
  if (error || !data) return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
      <div className="text-center max-w-sm space-y-3"><Lock className="w-8 h-8 mx-auto text-muted-foreground" aria-hidden="true" /><h1 className="text-lg font-semibold">Este link não vale mais. Peça um novo à loja.</h1></div>
    </div>
  );
  const nomes = data.servicos;
  const cat = categoriaDe(data.oficina.categoria), tipo = CATEGORIAS[cat], mec = cat === "mecanica";
  const chegando = data.ordens.filter((o) => o.status === "enviada");
  const naOficina = data.ordens.filter((o) => o.status === "recebida");
  const feitas = data.ordens.filter((o) => o.status === "concluida" || o.status === "devolvida");
  const oleo = (o: OrdemServico) => (o.servicos || []).includes("troca_oleo");
  const outros = (o: OrdemServico) => (o.servicos || []).some((s) => s !== "troca_oleo");

  const registrar = () => {
    if (!servico) return;
    const { o, f } = servico;
    if (!(Number(f.km_servico) > 0)) return toast({ title: "Informe o km do painel", variant: "destructive" });
    if (oleo(o) && (!f.oleo_viscosidade || !f.oleo_norma || !f.oleo_marca || !(Number(String(f.oleo_litros).replace(",", ".")) > 0))) return toast({ title: "Preencha viscosidade, norma, marca e litros do óleo", variant: "destructive" });
    if (!f.foto_painel) return toast({ title: "Tire a foto do painel", variant: "destructive" });
    if (oleo(o) && !f.foto_etiqueta) return toast({ title: "Tire a foto da etiqueta de troca de óleo", variant: "destructive" });
    if (outros(o) && f.servico_obs.trim().length < 5) return toast({ title: "Descreva o que foi feito", variant: "destructive" });
    if (!f.sem_custo && !(dinheiro(f.valor_mao_obra) + dinheiro(f.valor_pecas) > 0)) return toast({ title: "Informe o valor do serviço", description: "Mão de obra e peças. Se não houve cobrança, marque \"Sem custo\".", variant: "destructive" });
    rodar({ action: "parceiro_concluir", id: o.id, ...f, valor_mao_obra: dinheiro(f.valor_mao_obra), valor_pecas: dinheiro(f.valor_pecas), km_servico: Number(f.km_servico), ...(servico.scanner ? { scanner_path: servico.scanner } : {}) }, "Serviço registrado. A loja foi avisada.", () => setServico(null));
  };
  const setF = (k: keyof Servico, v: any) => setServico((s) => (s ? { ...s, f: { ...s.f, [k]: v } } : s));

  const Bloco = ({ titulo, itens, vazio, guia, children }: { titulo: string; itens: OrdemServico[]; vazio: string; guia: string; children: (o: OrdemServico) => ReactNode }) => (
    <section className="space-y-2" data-guia={guia}>
      <h2 className="text-base font-semibold text-foreground">{titulo} <span className="font-normal text-muted-foreground">({itens.length})</span></h2>
      {!itens.length ? <p className="text-sm text-muted-foreground">{vazio}</p> : itens.map((o) => (
        <Card key={o.id} className="border-0 shadow-md" data-busca-item><CardContent className="p-3 space-y-2">
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <div className="font-semibold">OS #{o.numero} · {o.car_desc || "Carro"}{o.placa && <span className="ml-1.5 text-xs font-bold tracking-wider px-1.5 py-0.5 rounded border border-slate-400 bg-white align-middle">{o.placa}</span>}</div>
              <div className="text-sm text-muted-foreground">{servicosOS(o, nomes)}</div>
              {o.pedido_obs && <div className="text-sm"><FileText className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />{o.pedido_obs}</div>}
              <div className="text-xs text-muted-foreground">Saiu da loja {quando(o.enviada_em)}{o.km_saida ? ` com ${kmBR(o.km_saida)}` : ""}</div>
              {o.atrasada && <div className="text-xs font-medium text-red-700"><Clock className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Passou do prazo de 1 dia</div>}
            </div>
            <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${STATUS_OS[o.status].cls}`}>{STATUS_OS[o.status].label}</span>
          </div>
          {o.status !== "devolvida" && <MarcacoesDaOS o={o} />}
          {o.scanner_entrada && o.status !== "devolvida" && <ScannerResumo l={o.scanner_entrada} titulo={o.scanner_entrada.n_falhas ? "Scanner da loja: falhas pra corrigir" : "Scanner da loja"} compacto />}
          {o.extra_status && (
            <div className={`rounded p-2 text-sm ${o.extra_status === "pendente" ? "bg-amber-50 text-amber-900" : o.extra_status === "aprovado" ? "bg-green-50 text-green-900" : "bg-red-50 text-red-900"}`}>
              {o.extra_status === "pendente" ? <><Hourglass className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Extra aguardando aprovação da loja:{" "}</> : o.extra_status === "aprovado" ? <><Check className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Extra APROVADO:{" "}</> : <><X className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Extra RECUSADO (não fazer):{" "}</>}{o.extra_descricao}
            </div>
          )}
          {children(o)}
        </CardContent></Card>
      ))}
    </section>
  );

  return (
    <EquipeShell loja={data.oficina.loja} titulo={data.oficina.nome} nome={data.oficina.responsavel}
      rotulo={`${data.oficina.loja} · ${tipo.rotulo}`}
      linha={!mec ? undefined : <a href="/guias/guia-oficina-parceira.pdf" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2"><FileText className="w-3.5 h-3.5" /> Guia em PDF</a>}>
      <div className="space-y-5 pb-32">
        {/* bloco principal: os carros da loja com a oficina agora */}
        <HeroiCompacto id="heroi-parceiro" rotulo="Carros da loja com você" textura="grade" numero={chegando.length + naOficina.length}
          linha={`Prazo: 24 horas para receber e registrar cada carro.`}
          numeros={[{ rotulo: "Chegando", valor: chegando.length }, { rotulo: tipo.local, valor: naOficina.length }, { rotulo: "Serviços feitos", valor: feitas.length }]} />
        <Bloco titulo="Chegando" guia="chegando" itens={chegando} vazio="Nenhum carro a caminho.">
          {(o) => <Button className="w-full" onClick={() => setReceber({ o, km: "", foto: null })}><Car /> Recebi o carro</Button>}
        </Bloco>
        <Bloco titulo={tipo.local} guia="na-oficina" itens={naOficina} vazio={mec ? "Nenhum carro na oficina agora." : "Nenhum carro com você agora."}>
          {(o) => (
            <div className="grid grid-cols-1 gap-2">
              <Button className="w-full bg-green-600 hover:bg-green-700" onClick={() => setServico({ o, f: servicoVazio(o) })}><Check /> Registrar o serviço feito</Button>
              {o.extra_status !== "pendente" && <Button variant="outline" className="w-full" onClick={() => setExtra({ o, desc: "", valor: "", foto: null })}><AlertTriangle /> Encontrei algo além do pedido</Button>}
            </div>
          )}
        </Bloco>
        <Bloco titulo="Serviços feitos" guia="feitas" itens={feitas.slice(0, 20)} vazio="Nenhum serviço registrado ainda.">
          {(o) => (
            <div className="text-sm space-y-1">
              {oleoOS(o) && <div><Droplet className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />{oleoOS(o)}{filtrosOS(o) ? ` · filtros: ${filtrosOS(o)}` : ""}</div>}
              <div className="text-xs text-muted-foreground">Registrado {quando(o.concluida_em)} · {kmBR(o.km_servico)}</div>
              <Button size="sm" variant="link" className="h-auto p-0" onClick={() => setVer(o)}>Ver detalhes</Button>
            </div>
          )}
        </Bloco>
        {cat === "estetica" && (
          <Card className="border-0 shadow-md" data-guia="tabela-precos"><CardContent className="p-3 space-y-2">
            <div className="font-semibold flex items-center gap-2"><Banknote className="w-4 h-4 text-primary" /> Minha tabela de preços</div>
            <p className="text-sm text-muted-foreground">Informe quanto você cobra por serviço. A loja usa esses valores ao marcar no carro o que fazer, e eles já vêm preenchidos quando você registra o serviço.</p>
            <div className="text-xs text-muted-foreground">{Object.keys(data.oficina.tabela || {}).length ? `${Object.keys(data.oficina.tabela || {}).length} serviços com o seu valor.` : "Você ainda não informou valores: a loja está usando os de referência."}</div>
            <Button variant="outline" className="w-full" onClick={() => setTabelaAberta(true)}>Abrir a tabela de preços</Button>
          </CardContent></Card>
        )}
        <RoteiroParceiro loja={data.oficina.loja} oficina={data.oficina.nome} categoria={cat} />
      </div>

      <Dialog open={!!receber} onOpenChange={(v) => { if (!v) setReceber(null); }}>
        <DialogContent className="max-w-sm" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <DialogHeader><DialogTitle>Recebi o carro</DialogTitle></DialogHeader>
          {receber && (
            <div className="space-y-3">
              <p className="text-sm">OS #{receber.o.numero} · {receber.o.car_desc || "Carro"}</p>
              {receber.o.placa && (
                <div className="rounded-lg border-2 border-slate-800 bg-white text-center py-2">
                  <div className="text-[10px] font-bold tracking-widest text-slate-500">Confira a placa do carro</div>
                  <div className="text-2xl font-extrabold tracking-[0.25em] text-slate-900">{receber.o.placa}</div>
                </div>
              )}
              <div className="space-y-1"><Label className="text-xs">Km do painel na chegada <span className="text-red-600">*</span></Label><Input type="number" inputMode="numeric" value={receber.km} onChange={(e) => setReceber({ ...receber, km: e.target.value })} /></div>
              <FotoInput label="Foto do painel (km aparecendo)" obrigatoria valor={receber.foto} onChange={(v) => setReceber({ ...receber, foto: v })} />
              <Button className="w-full" disabled={acao.isPending} onClick={() => {
                if (!(Number(receber.km) > 0)) return toast({ title: "Informe o km", variant: "destructive" });
                if (!receber.foto) return toast({ title: "Tire a foto do painel", variant: "destructive" });
                rodar({ action: "parceiro_receber", id: receber.o.id, km_chegada: Number(receber.km), foto_chegada: receber.foto }, "Chegada confirmada", () => setReceber(null));
              }}>{acao.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Confirmar chegada"}</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!servico} onOpenChange={(v) => { if (!v) setServico(null); }}>
        <DialogContent className="max-w-md max-h-[92vh] overflow-y-auto" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <DialogHeader><DialogTitle>Registrar o serviço</DialogTitle></DialogHeader>
          {servico && (
            <div className="space-y-3">
              <p className="text-sm">OS #{servico.o.numero} · {carroOS(servico.o)} · {servicosOS(servico.o, nomes)}</p>
              <div className="space-y-1"><Label className="text-xs">Km do painel <span className="text-red-600">*</span></Label><Input type="number" inputMode="numeric" value={servico.f.km_servico} onChange={(e) => setF("km_servico", e.target.value)} /></div>
              {oleo(servico.o) && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1"><Label className="text-xs">Viscosidade <span className="text-red-600">*</span></Label><Input value={servico.f.oleo_viscosidade} onChange={(e) => setF("oleo_viscosidade", e.target.value.toUpperCase())} placeholder="5W30" /></div>
                    <div className="space-y-1"><Label className="text-xs">Litros <span className="text-red-600">*</span></Label><Input inputMode="decimal" value={servico.f.oleo_litros} onChange={(e) => setF("oleo_litros", e.target.value)} placeholder="4,5" /></div>
                  </div>
                  <div className="space-y-1"><Label className="text-xs">Norma / especificação <span className="text-red-600">*</span></Label><Input value={servico.f.oleo_norma} onChange={(e) => setF("oleo_norma", e.target.value)} placeholder="API SP · ACEA C3 · VW 508.00" /></div>
                  <div className="space-y-1"><Label className="text-xs">Marca do óleo <span className="text-red-600">*</span></Label><Input value={servico.f.oleo_marca} onChange={(e) => setF("oleo_marca", e.target.value)} placeholder="Mobil, Shell, Castrol, Lubrax…" /></div>
                  <div className="space-y-1.5"><Label className="text-xs">Filtros trocados</Label>
                    {([["filtro_oleo", "Filtro de óleo"], ["filtro_ar", "Filtro de ar"], ["filtro_combustivel", "Filtro de combustível"], ["filtro_cabine", "Filtro de cabine (ar-condicionado)"]] as [keyof Servico, string][]).map(([k, l]) => (
                      <label key={k} className="flex items-center gap-2 text-sm"><Checkbox checked={!!servico.f[k]} onCheckedChange={(v) => setF(k, v === true)} /> {l}</label>
                    ))}
                  </div>
                </>
              )}
              <div className="space-y-1"><Label className="text-xs">O que foi feito {outros(servico.o) ? <span className="text-red-600">*</span> : "(opcional)"}</Label><Textarea rows={3} value={servico.f.servico_obs} onChange={(e) => setF("servico_obs", e.target.value)} placeholder={`Ex.: ${tipo.exFeito}`} /></div>
              <FotoInput label="Foto do painel (km aparecendo)" obrigatoria valor={servico.f.foto_painel} onChange={(v) => setF("foto_painel", v)} />
              {oleo(servico.o) && <FotoInput label="Foto da etiqueta de troca de óleo (no para-brisa)" obrigatoria valor={servico.f.foto_etiqueta} onChange={(v) => setF("foto_etiqueta", v)} />}
              <div className="rounded-lg border p-2.5 space-y-2">
                <div className="text-xs font-semibold">Valor do serviço <span className="text-red-600">*</span></div>
                {!servico.f.sem_custo && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1"><Label className="text-xs">Mão de obra (R$)</Label><Input inputMode="decimal" value={servico.f.valor_mao_obra} onChange={(e) => setF("valor_mao_obra", e.target.value)} placeholder="0,00" /></div>
                    <div className="space-y-1"><Label className="text-xs">Peças e materiais (R$)</Label><Input inputMode="decimal" value={servico.f.valor_pecas} onChange={(e) => setF("valor_pecas", e.target.value)} placeholder="0,00" /></div>
                  </div>
                )}
                {!servico.f.sem_custo && <div className="text-sm">Total: <b className="tabular-nums">R$ {(dinheiro(servico.f.valor_mao_obra) + dinheiro(servico.f.valor_pecas)).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</b></div>}
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={servico.f.sem_custo} onCheckedChange={(v) => setF("sem_custo", v === true)} /> Sem custo (garantia ou cortesia)</label>
              </div>
              <FotoInput label="Foto da nota (opcional)" valor={servico.f.foto_nota} onChange={(v) => setF("foto_nota", v)} />
              {!!servico.o.scanner_entrada?.n_falhas && <p className="text-xs text-red-700">A loja mandou esse carro com {servico.o.scanner_entrada.n_falhas} falha(s) no scanner. Se você tem scanner, passe depois do reparo e envie o PDF: é a prova de que ficou resolvido. Sem ele, a loja confere na volta.</p>}
              {(cat === "mecanica" || cat === "eletrica") && <PdfScannerInput label="Scanner depois do reparo (PDF, opcional)" valor={servico.scanner || null} destaque={!!servico.o.scanner_entrada?.n_falhas}
                onChange={(v) => setServico((s) => (s ? { ...s, scanner: v } : s))} subir={(f) => subirPdfAssinado(f, () => chamar(token, "parceiro_scanner_upload"))} />}
              <Button className="w-full" disabled={acao.isPending} onClick={registrar}>{acao.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Registrar serviço"}</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!extra} onOpenChange={(v) => { if (!v) setExtra(null); }}>
        <DialogContent className="max-w-sm" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <DialogHeader><DialogTitle>Encontrei algo além do pedido</DialogTitle></DialogHeader>
          {extra && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Nada além do pedido é feito sem a aprovação da loja. Descreva e mande a foto: o gerente aprova ou recusa pelo link dele e você é avisado.</p>
              <div className="space-y-1"><Label className="text-xs">O que encontrou <span className="text-red-600">*</span></Label><Textarea rows={3} value={extra.desc} onChange={(e) => setExtra({ ...extra, desc: e.target.value })} placeholder={`Ex.: ${tipo.exExtra}`} /></div>
              <FotoInput label="Foto" obrigatoria valor={extra.foto} onChange={(v) => setExtra({ ...extra, foto: v })} />
              <div className="space-y-1"><Label className="text-xs">Valor <span className="text-red-600">*</span></Label><Input inputMode="decimal" value={extra.valor} onChange={(e) => setExtra({ ...extra, valor: e.target.value })} placeholder="R$" /></div>
              <Button className="w-full" disabled={acao.isPending} onClick={() => {
                if (extra.desc.trim().length < 5) return toast({ title: "Descreva o que encontrou", variant: "destructive" });
                if (!extra.foto) return toast({ title: "Tire a foto", variant: "destructive" });
                if (!(dinheiro(extra.valor) > 0)) return toast({ title: "Informe o valor do extra", variant: "destructive" });
                rodar({ action: "parceiro_extra", id: extra.o.id, extra_descricao: extra.desc, extra_valor: dinheiro(extra.valor), extra_foto: extra.foto }, "Enviado pra aprovação da loja", () => setExtra(null));
              }}>{acao.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Pedir aprovação"}</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!ver} onOpenChange={(v) => { if (!v) setVer(null); }}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>OS #{ver?.numero} · {ver && carroOS(ver)}</DialogTitle></DialogHeader>
          {ver && (
            <div className="space-y-3 text-sm">
              <LinhaDoTempo o={ver} />
              {oleoOS(ver) && <div><Droplet className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />{oleoOS(ver)}</div>}
              {filtrosOS(ver) && <div><Filter className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Filtros: {filtrosOS(ver)}</div>}
              <MarcacoesDaOS o={ver} />
              {ver.servico_obs && <div><FileText className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />{ver.servico_obs}</div>}
              {ver.scanner_entrada && <ScannerResumo l={ver.scanner_entrada} titulo="Scanner de entrada" />}
              {ver.scanner_saida && <ScannerResumo l={ver.scanner_saida} titulo="Scanner depois do reparo" />}
              {ver.scanner_comparacao && <ComparacaoScanner c={ver.scanner_comparacao} />}
              <FotosOS o={ver} />
            </div>
          )}
        </DialogContent>
      </Dialog>
      <DialogTabelaPrecos aberto={tabelaAberta} onClose={() => setTabelaAberta(false)} titulo={data.oficina.nome} tabela={data.oficina.tabela} salvando={acao.isPending}
        onSalvar={(t) => rodar({ action: "parceiro_tabela_salvar", tabela: t }, "Tabela salva. A loja foi avisada.", () => setTabelaAberta(false))} />
      <CopilotoParceiro responsavel={data.oficina.responsavel} categoria={cat} />
    </EquipeShell>
  );
}
