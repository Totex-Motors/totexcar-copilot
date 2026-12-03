import { Fragment } from "react";
import { HeroiCompacto } from "@/components/dealer/HeroiCompacto";
import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { Loader2, Send, Search, Wrench, Copy, MessageCircle, Pencil, Plus, FileText, Clock, AlertTriangle, Droplet, Filter, Banknote, Check, Box } from "lucide-react";
import { useEstoqueLista, useOficinasParceiras, useOrdensServico, usePosvendaAcao, useScannerLaudos, subirScannerDaLoja, type EstoqueCarro, type OficinaParceira, type OrdemServico } from "@/hooks/useDealer";
import { STATUS_OS, msgErro, kmBR, quando, carroOS, servicosOS, nomeServico, textoOsCarro, oleoOS, filtrosOS, FotoInput, FotosOS, LinhaDoTempo, ScannerResumo, ComparacaoScanner, PdfScannerInput } from "./comum";

// ORDENS DE SERVIÇO nas OFICINAS PARCEIRAS — o gerente de manutenção manda um carro do estoque pra uma
// oficina (km + foto do painel na saída); a oficina confirma a chegada e registra o serviço pelo link dela;
// extraordinário só com aprovação; o gerente confirma a volta. modo "leitura" = gerente geral (só acompanha).
type Modo = "dono" | "gerente" | "leitura";
// guia em PDF da parte da oficina (public/guias): vai junto com o link
import { CATEGORIAS, ORDEM_CATEGORIAS, categoriaDe } from "./categorias";
import { DialogCarro3D, DialogTabelaPrecos, ListaMarcacoes } from "./Carro3D";
import { AutoconfFila } from "./AutoconfFila";
import { modeloPara, type Marcacoes } from "./carro3d";
const guiaOficina = (link: string) => { try { return `${new URL(link).origin}/guias/guia-oficina-parceira.pdf`; } catch { return "/guias/guia-oficina-parceira.pdf"; } };
type Envio = { carro: EstoqueCarro | null; car_desc: string; placa: string; oficina_id: string; servicos: string[]; pedido_obs: string; km_saida: string; foto_saida: string | null; marcacoes: Marcacoes | null };
const envioVazio = (): Envio => ({ carro: null, car_desc: "", placa: "", oficina_id: "", servicos: ["troca_oleo"], pedido_obs: "", km_saida: "", foto_saida: null, marcacoes: null });

// Rascunho do envio na sessão: se o celular recarregar a página ao abrir a câmera (falta de memória),
// o "Mandar carro pra oficina" volta aberto com o que já tinha sido preenchido (inclusive a foto).
// Fica no localStorage (sobrevive até se o app instalado for reaberto) e vale por 2 horas.
const RASCUNHO = "os:envio-rascunho";
const VALIDADE_RASCUNHO = 2 * 3600_000;
const lerRascunho = (): Envio | null => {
  try {
    const r = JSON.parse(localStorage.getItem(RASCUNHO) || "null");
    return r?.em && Date.now() - r.em < VALIDADE_RASCUNHO ? (r.envio as Envio) : null;
  } catch { return null; }
};
const guardarRascunho = (e: Envio | null) => {
  try {
    if (!e) { localStorage.removeItem(RASCUNHO); return; }
    try { localStorage.setItem(RASCUNHO, JSON.stringify({ em: Date.now(), envio: e })); }
    catch { localStorage.setItem(RASCUNHO, JSON.stringify({ em: Date.now(), envio: { ...e, foto_saida: null } })); }
  } catch { /* sem localStorage */ }
};
// "Concluir pela loja": a oficina fez o serviço e não registrou no link dela → o gerente registra (mesmos campos)
type PelaLoja = { o: OrdemServico; motivo: string; km_servico: string; oleo_viscosidade: string; oleo_norma: string; oleo_marca: string; oleo_litros: string; filtro_oleo: boolean; filtro_ar: boolean; filtro_combustivel: boolean; filtro_cabine: boolean; servico_obs: string; valor: string; foto_painel: string | null; foto_etiqueta: string | null; scanner: string | null };
const pelaLojaVazio = (o: OrdemServico): PelaLoja => ({ o, motivo: "", km_servico: String(o.km_chegada || o.km_saida || ""), oleo_viscosidade: "", oleo_norma: "", oleo_marca: "", oleo_litros: "", filtro_oleo: true, filtro_ar: false, filtro_combustivel: false, filtro_cabine: false, servico_obs: "", valor: "", foto_painel: null, foto_etiqueta: null, scanner: null });
const PLACA_OK = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/;
const limparPlaca = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 7);

// Abre o "Mandar carro pra oficina" já com o carro escolhido (botão em cada carro da lista do estoque).
export const abrirEnvioOficina = (carro?: EstoqueCarro) => window.dispatchEvent(new CustomEvent("os:enviar", { detail: carro || null }));
// Mesmo formulário, pra um carro identificado pela placa (vem do laudo do scanner de entrada)
export const abrirEnvioOficinaAvulso = (c: { car_desc: string; placa: string; km?: number | null }) => window.dispatchEvent(new CustomEvent("os:enviar", { detail: { avulso: c } }));

export function OrdensServico({ dealership, modo, depoisDoBloco }: { dealership?: string; modo: Modo; depoisDoBloco?: React.ReactNode }) {
  const qc = useQueryClient();
  const pode = modo !== "leitura";
  const { data, isLoading } = useOrdensServico(true, dealership);
  const { data: oficinas } = useOficinasParceiras(true, dealership);
  const acao = usePosvendaAcao();
  const [aba, setAba] = useState<"abertas" | "todas">("abertas");
  const [envio, setEnvio] = useState<Envio | null>(() => (modo !== "leitura" ? lerRascunho() : null));
  useEffect(() => { if (pode) guardarRascunho(envio); }, [envio, pode]);
  const [detalhe, setDetalhe] = useState<OrdemServico | null>(null);
  const [volta, setVolta] = useState<{ o: OrdemServico; km: string; scanner: string | null } | null>(null);
  const { data: laudos } = useScannerLaudos(pode, dealership);
  const [pelaLoja, setPelaLoja] = useState<PelaLoja | null>(null);
  const concluirPelaLoja = () => {
    if (!pelaLoja) return;
    const f = pelaLoja, temOleo = (f.o.servicos || []).includes("troca_oleo"), temOutro = (f.o.servicos || []).some((s) => s !== "troca_oleo");
    if (f.motivo.trim().length < 5) return toast({ title: "Diga por que a oficina não registrou", variant: "destructive" });
    if (!(Number(f.km_servico) > 0)) return toast({ title: "Informe o km do painel", variant: "destructive" });
    if (temOleo && (!f.oleo_viscosidade || !f.oleo_norma || !f.oleo_marca || !(Number(String(f.oleo_litros).replace(",", ".")) > 0))) return toast({ title: "Preencha viscosidade, norma, marca e litros do óleo", description: "Estão na etiqueta de troca de óleo ou na nota da oficina.", variant: "destructive" });
    if (temOutro && f.servico_obs.trim().length < 5) return toast({ title: "Descreva o que foi feito", variant: "destructive" });
    if (!f.foto_painel) return toast({ title: "Tire a foto do painel", variant: "destructive" });
    if (temOleo && !f.foto_etiqueta) return toast({ title: "Tire a foto da etiqueta de troca de óleo", variant: "destructive" });
    const { o, scanner, ...campos } = f;
    rodar({ action: "os_concluir_loja", id: o.id, ...campos, km_servico: Number(f.km_servico), ...(scanner ? { scanner_path: scanner } : {}) }, "Serviço e volta registrados", () => { setPelaLoja(null); qc.invalidateQueries({ queryKey: ["scanner-laudos"] }); });
  };
  const [ofForm, setOfForm] = useState<Partial<OficinaParceira> | null>(null);
  useEffect(() => {
    if (!pode) return;
    const abrir = (e: Event) => {
      const d = (e as CustomEvent).detail as any;
      if (d?.avulso) { // carro do laudo do scanner: já vem com a placa; o serviço é corrigir o que o scanner apontou
        setEnvio({ ...envioVazio(), car_desc: d.avulso.car_desc || "", placa: limparPlaca(d.avulso.placa || ""), km_saida: d.avulso.km ? String(d.avulso.km) : "", servicos: ["outro"], pedido_obs: "Corrigir as falhas apontadas no scanner (laudo no link)" });
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      const carro = d as EstoqueCarro | null;
      setEnvio({ ...envioVazio(), carro, placa: carro?.placa || "", km_saida: carro?.km ? String(carro.km) : "" });
    };
    window.addEventListener("os:enviar", abrir);
    return () => window.removeEventListener("os:enviar", abrir);
  }, [pode]);

  const ordens = data?.ordens || [];
  const nomes = data?.servicos || {};
  const abertas = ordens.filter((o) => ["enviada", "recebida", "concluida"].includes(o.status) || o.extra_status === "pendente");
  const lista = aba === "abertas" ? abertas : ordens;
  const k = {
    oficina: ordens.filter((o) => o.status === "enviada" || o.status === "recebida").length,
    prontas: ordens.filter((o) => o.status === "concluida").length,
    extra: ordens.filter((o) => o.extra_status === "pendente").length,
    atrasadas: ordens.filter((o) => o.atrasada).length,
  };
  const porTipo = (a: OficinaParceira, b: OficinaParceira) => ORDEM_CATEGORIAS.indexOf(categoriaDe(a.categoria)) - ORDEM_CATEGORIAS.indexOf(categoriaDe(b.categoria)) || a.nome.localeCompare(b.nome);
  const ativas = (oficinas || []).filter((o) => o.ativo).sort(porTipo);
  const [ver3d, setVer3d] = useState(false);
  const [ofTabela, setOfTabela] = useState<OficinaParceira | null>(null);
  const estetica = categoriaDe(ativas.find((o) => o.id === envio?.oficina_id)?.categoria) === "estetica";
  const refresh = () => { qc.invalidateQueries({ queryKey: ["ordens-servico"] }); qc.invalidateQueries({ queryKey: ["estoque-lista"] }); qc.invalidateQueries({ queryKey: ["preparacoes"] }); };
  const extra = dealership ? { dealership } : {};
  const rodar = (payload: Record<string, unknown>, ok: string, depois?: () => void) =>
    acao.mutate({ ...payload, ...extra } as any, {
      onSuccess: () => { toast({ title: ok }); depois?.(); refresh(); },
      onError: (e) => toast({ title: "Não deu certo", description: msgErro(e), variant: "destructive" }),
    });

  const enviar = () => {
    if (!envio) return;
    if (!envio.carro && !envio.car_desc.trim()) return toast({ title: "Escolha o carro", variant: "destructive" });
    if (!envio.oficina_id) return toast({ title: "Escolha a oficina", variant: "destructive" });
    if (!envio.placa) return toast({ title: "Informe a placa do carro", description: "Confira no carro: é por ela que a oficina confere se recebeu o carro certo.", variant: "destructive" });
    if (!PLACA_OK.test(envio.placa)) return toast({ title: "Placa inválida", description: "Use o formato ABC1D23 ou ABC1234.", variant: "destructive" });
    if (!envio.servicos.length) return toast({ title: "Escolha o serviço", variant: "destructive" });
    if (!(Number(envio.km_saida) > 0)) return toast({ title: "Informe o km do painel na saída", variant: "destructive" });
    if (!envio.foto_saida) return toast({ title: "Tire a foto do painel na saída", variant: "destructive" });
    rodar({
      action: "os_criar", oficina_id: envio.oficina_id, servicos: envio.servicos, marcacoes: estetica && envio.marcacoes?.itens.length ? envio.marcacoes : undefined, pedido_obs: envio.pedido_obs, km_saida: Number(envio.km_saida), foto_saida: envio.foto_saida,
      placa: envio.placa,
      ...(envio.carro ? { vehicle_id: envio.carro.id, car_desc: [envio.carro.desc, envio.carro.cor].filter(Boolean).join(" ") } : { car_desc: envio.car_desc }),
    }, "Carro enviado. A oficina foi avisada no WhatsApp.", () => setEnvio(null));
  };

  return (
    <div className="space-y-6">
    <HeroiCompacto id="heroi-os" rotulo="Carros na oficina" textura="grade" numero={k.oficina}
      numeros={[{ rotulo: "Prontos p/ buscar", valor: k.prontas }, { rotulo: "Extra p/ aprovar", valor: k.extra }, { rotulo: "Passou do prazo", valor: k.atrasadas }]}
      tempo={{ rotulo: "Saída para a oficina", rotuloDestaque: "Passou do prazo", itens: ordens.map((o) => ({ nome: `#${o.numero} · ${carroOS(o)}`, data: o.enviada_em, destaque: o.atrasada })) }} />
    {depoisDoBloco}
    <Card className="border-0 shadow-premium-md" data-guia="os">
      <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2 flex-wrap">
        <CardTitle className="text-base flex items-center gap-2"><Wrench className="w-4 h-4 text-primary" /> Oficinas parceiras · ordens de serviço</CardTitle>
        {pode && <Button size="sm" className="h-8 gap-1" data-guia="os-mandar" onClick={() => setEnvio(envioVazio())}><Send className="w-3.5 h-3.5" /> Mandar carro pra oficina</Button>}
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-muted-foreground">
          <b>A revisão é antes da venda:</b> mande os carros do estoque sem revisão pra uma oficina parceira. O carro sai com km e foto do painel; a oficina confirma a chegada e registra o serviço no link dela (óleo, filtros, km, foto do painel e da etiqueta, tudo obrigatório).
          Algo além do pedido só com aprovação. Prazo: 1 dia. A troca registrada vira a preparação do carro e, na venda, o ponto de partida do Co-pilot do cliente.
          Se o carro já foi vendido, a troca vai direto pro Co-pilot do cliente.
        </p>
        <div className="flex gap-1">
          <Button size="sm" variant={aba === "abertas" ? "default" : "outline"} className="h-8" onClick={() => setAba("abertas")}>Em aberto ({abertas.length})</Button>
          <Button size="sm" variant={aba === "todas" ? "default" : "outline"} className="h-8" onClick={() => setAba("todas")}>Todas ({ordens.length})</Button>
        </div>
        {isLoading ? <div className="py-6 text-center"><Loader2 className="w-5 h-5 animate-spin inline" /></div> : !lista.length ? (
          <p className="text-sm text-muted-foreground py-2">{aba === "abertas" ? "Nenhum carro na oficina agora." : "Nenhuma ordem de serviço ainda."}</p>
        ) : (
          <div className="divide-y">
            {lista.map((o) => (
              <div key={o.id} data-busca-item className="py-2.5 space-y-1.5">
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0 cursor-pointer" onClick={() => setDetalhe(o)}>
                    <div className="text-sm font-medium truncate">#{o.numero} · {carroOS(o)}{o.vendido && <span className="ml-1.5 text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 align-middle">Já vendido</span>}</div>
                    <div className="text-xs text-muted-foreground">{o.oficina_nome} · {servicosOS(o, nomes)} · saiu {quando(o.enviada_em)}</div>
                    {o.atrasada && <div className="text-xs font-medium text-red-700"><Clock className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Passou do prazo de 1 dia ({o.horas_na_oficina}h)</div>}
                    {o.km_ida != null && o.km_ida > 50 && <div className="text-xs font-medium text-red-700"><AlertTriangle className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Rodou {kmBR(o.km_ida)} entre a loja e a oficina</div>}
                    {o.status === "concluida" && <div className="text-xs text-green-700"><Droplet className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />{oleoOS(o) || o.servico_obs || "Serviço registrado"} · {kmBR(o.km_servico)}</div>}
                    {o.scanner_entrada && !o.scanner_saida && <div className={`text-xs ${o.scanner_entrada.n_falhas ? "text-red-700 font-medium" : "text-muted-foreground"}`}><Search className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Scanner de entrada: {o.scanner_entrada.n_falhas === 0 ? "sem falhas" : o.scanner_entrada.n_falhas == null ? "ver o PDF" : `${o.scanner_entrada.n_falhas} falha(s) pra oficina corrigir`}{!!o.scanner_entrada.n_falhas && ["concluida", "devolvida"].includes(o.status) ? " · falta o scanner de conferência" : ""}</div>}
                    {o.scanner_saida && <div className={`text-xs ${o.scanner_saida.n_falhas ? "text-red-700 font-medium" : "text-green-700"}`}><Search className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Scanner depois do reparo: {o.scanner_saida.n_falhas === 0 ? "sem falhas" : o.scanner_saida.n_falhas == null ? "ver o PDF" : `${o.scanner_saida.n_falhas} falha(s)`}</div>}
                  </div>
                  <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${STATUS_OS[o.status].cls}`}>{STATUS_OS[o.status].label}</span>
                </div>
                {o.extra_status === "pendente" && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-2 text-sm space-y-1.5" data-guia="os-extra">
                    <div><b><AlertTriangle className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Extra pedido pela oficina:</b> {o.extra_descricao}{o.extra_valor ? ` · R$ ${Number(o.extra_valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : ""}</div>
                    {o.fotos?.extra_foto && <a href={o.fotos.extra_foto} target="_blank" rel="noreferrer"><img src={o.fotos.extra_foto} alt="" className="w-24 h-24 rounded object-cover border" /></a>}
                    {pode && <div className="flex gap-2">
                      <Button size="sm" className="h-8 bg-green-600 hover:bg-green-700" disabled={acao.isPending} onClick={() => rodar({ action: "os_extra_decidir", id: o.id, aprovado: true }, "Extra aprovado. A oficina foi avisada.")}>Aprovar</Button>
                      <Button size="sm" variant="outline" className="h-8 text-red-700" disabled={acao.isPending} onClick={() => rodar({ action: "os_extra_decidir", id: o.id, aprovado: false }, "Extra recusado. A oficina foi avisada.")}>Recusar</Button>
                    </div>}
                  </div>
                )}
                {pode && (o.status === "concluida" || o.status === "enviada" || o.status === "recebida") && (
                  <div className="flex gap-2" data-guia="os-acoes">
                    {o.status === "concluida" && <Button size="sm" className="h-8" onClick={() => setVolta({ o, km: o.km_servico ? String(o.km_servico) : "", scanner: null })}>Carro voltou pra loja</Button>}
                    {o.status !== "concluida" && <Button size="sm" variant="outline" className="h-8" onClick={() => setPelaLoja(pelaLojaVazio(o))}>Concluir pela loja</Button>}
                    {o.status !== "concluida" && <Button size="sm" variant="ghost" className="h-8 text-muted-foreground" onClick={() => { if (confirm(`Cancelar a OS #${o.numero}?`)) rodar({ action: "os_cancelar", id: o.id }, "OS cancelada"); }}>Cancelar</Button>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <AutoconfFila dealership={dealership} somenteLeitura={modo === "leitura"} />
        <Oficinas oficinas={oficinas || []} modo={modo} onEditar={(o) => setOfForm(o)} onTabela={setOfTabela} />
        <DialogTabelaPrecos aberto={!!ofTabela} onClose={() => setOfTabela(null)} titulo={ofTabela?.nome || ""} tabela={ofTabela?.tabela} salvando={acao.isPending}
          onSalvar={(t) => rodar({ action: "oficina_tabela_salvar", id: ofTabela!.id, tabela: t }, "Tabela de preços salva", () => { setOfTabela(null); qc.invalidateQueries({ queryKey: ["oficinas-parceiras"] }); })} />
      </CardContent>

      {/* mandar carro pra oficina */}
      <Dialog open={!!envio} onOpenChange={(o) => { if (!o) setEnvio(null); }}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <DialogHeader><DialogTitle>Mandar carro pra oficina</DialogTitle></DialogHeader>
          {envio && (
            <div className="space-y-3">
              <div className="space-y-1.5"><Label className="text-xs font-semibold">1. Para qual parceiro? <span className="text-red-600">*</span></Label>
                {!ativas.length ? (
                  <div className="rounded-lg bg-amber-50 text-amber-900 text-sm p-2">Nenhuma oficina parceira cadastrada. {modo === "dono" ? "Cadastre em “Oficinas parceiras”, no fim desta seção." : "Peça ao gerente para cadastrar."}</div>
                ) : (
                  <div className="grid gap-2">
                    {ativas.map((o, i) => {
                      const sel = envio.oficina_id === o.id;
                      const novoTipo = !i || categoriaDe(ativas[i - 1].categoria) !== categoriaDe(o.categoria);
                      return (<Fragment key={o.id}>
                        {novoTipo && <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground pt-1">{CATEGORIAS[categoriaDe(o.categoria)].nome}</div>}
                        <button type="button" onClick={() => { const doTipo = CATEGORIAS[categoriaDe(o.categoria)].servicos; const mantidos = envio.servicos.filter((x) => doTipo.includes(x)); setEnvio({ ...envio, oficina_id: o.id, servicos: mantidos.length ? mantidos : doTipo[0] === "troca_oleo" ? ["troca_oleo"] : [] }); }}
                          className={`w-full text-left rounded-lg border-2 p-2.5 flex items-center gap-3 ${sel ? "border-primary bg-primary/5" : "border-muted hover:border-primary/40"}`}>
                          <span className={`w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center ${sel ? "border-primary" : "border-muted-foreground/40"}`}>{sel && <span className="w-2.5 h-2.5 rounded-full bg-primary" />}</span>
                          <span className="min-w-0"><span className="block text-sm font-semibold">{o.nome}</span><span className="block text-xs text-muted-foreground">{[o.responsavel, o.cidade].filter(Boolean).join(" · ")}</span></span>
                        </button>
                      </Fragment>);
                    })}
                  </div>
                )}
              </div>
              <div className="text-xs font-semibold">2. Qual carro?</div>
              <EscolherCarro dealership={dealership} envio={envio} setEnvio={setEnvio} />
              <div className="space-y-1.5"><Label className="text-xs font-semibold">3. Serviço <span className="text-red-600">*</span></Label>
                {!envio.oficina_id && <p className="text-xs text-muted-foreground">Escolha o parceiro primeiro: os serviços mudam conforme o tipo (mecânica, estética e funilaria, autoelétrica).</p>}
                {(envio.oficina_id ? CATEGORIAS[categoriaDe(ativas.find((o) => o.id === envio.oficina_id)?.categoria)].servicos.filter((s) => nomes[s]) : []).map((s) => (
                  <label key={s} className="flex items-center gap-2 text-sm cursor-pointer">
                    <Checkbox checked={envio.servicos.includes(s)} onCheckedChange={(v) => setEnvio({ ...envio, servicos: v === true ? [...envio.servicos, s] : envio.servicos.filter((x) => x !== s) })} /> {nomeServico(s, nomes)}
                  </label>
                ))}
              </div>
              {estetica && (
                <div className="rounded-lg border-2 border-primary/30 p-2.5 space-y-2">
                  <div className="text-xs font-semibold">4. Marque no carro o que fazer</div>
                  <ListaMarcacoes itens={envio.marcacoes?.itens || []} />
                  {!(envio.carro?.desc || envio.car_desc) && <p className="text-xs text-muted-foreground">Escolha o carro primeiro, para abrir o desenho certo.</p>}
                  <Button type="button" variant="outline" className="w-full" disabled={!(envio.carro?.desc || envio.car_desc)} onClick={() => { const d = envio.carro?.desc || envio.car_desc; if (!envio.marcacoes?.itens.length) setEnvio({ ...envio, marcacoes: { modelo: modeloPara(d).id, itens: [] } }); setVer3d(true); }}><Box /> {envio.marcacoes?.itens.length ? "Abrir o carro 3D e ajustar" : "Abrir o carro 3D e marcar as peças"}</Button>
                </div>
              )}
              <div className="space-y-1"><Label className="text-xs">Observação pra oficina</Label><Input value={envio.pedido_obs} onChange={(e) => setEnvio({ ...envio, pedido_obs: e.target.value })} placeholder={`Ex.: ${CATEGORIAS[categoriaDe(ativas.find((o) => o.id === envio.oficina_id)?.categoria)].exObs}`} /></div>
              <div className="space-y-1"><Label className="text-xs">Km do painel na saída <span className="text-red-600">*</span></Label><Input type="number" inputMode="numeric" value={envio.km_saida} onChange={(e) => setEnvio({ ...envio, km_saida: e.target.value })} placeholder="48200" /></div>
              <FotoInput label="Foto do painel na saída (km aparecendo)" obrigatoria valor={envio.foto_saida} onChange={(v) => setEnvio({ ...envio, foto_saida: v })} />
              {PLACA_OK.test(envio.placa) && (() => {
                const l = (laudos || []).find((x) => x.placa === envio.placa);
                return l ? <ScannerResumo l={l} titulo="Scanner deste carro vai junto" compacto />
                  : <p className="text-xs text-muted-foreground"><Search className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Sem relatório do scanner pra essa placa. Se passou o scanner, envie o PDF em “Scanner do carro” antes: ele vai junto pra oficina.</p>;
              })()}
              <Button className="w-full" disabled={acao.isPending} onClick={enviar}>{acao.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Enviar e avisar a oficina"}</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {envio?.marcacoes && <DialogCarro3D aberto={ver3d} onClose={() => setVer3d(false)} valor={envio.marcacoes} onChange={(v) => setEnvio((e) => (e ? { ...e, marcacoes: v } : e))} carro={envio.carro?.desc || envio.car_desc} tabela={ativas.find((o) => o.id === envio.oficina_id)?.tabela} />}
      {/* carro voltou */}
      <Dialog open={!!volta} onOpenChange={(o) => { if (!o) setVolta(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Carro voltou pra loja</DialogTitle></DialogHeader>
          {volta && (
            <div className="space-y-3">
              <p className="text-sm">#{volta.o.numero} · {carroOS(volta.o)} · {volta.o.oficina_nome}</p>
              <div className="space-y-1"><Label className="text-xs">Km do painel na volta <span className="text-red-600">*</span></Label><Input type="number" inputMode="numeric" value={volta.km} onChange={(e) => setVolta({ ...volta, km: e.target.value })} /></div>
              {!volta.o.scanner_saida && (
                <>
                  {!!volta.o.scanner_entrada?.n_falhas && <p className="text-xs text-red-700">O scanner de entrada tinha {volta.o.scanner_entrada.n_falhas} falha(s) e a oficina não mandou o scanner depois do reparo. Passe o scanner agora e envie o PDF: é a prova de que foi corrigido.</p>}
                  <PdfScannerInput label="Scanner de conferência (PDF, opcional)" valor={volta.scanner} destaque={!!volta.o.scanner_entrada?.n_falhas} onChange={(v) => setVolta({ ...volta, scanner: v })} subir={(f) => subirScannerDaLoja(f, dealership)} />
                </>
              )}
              <Button className="w-full" disabled={acao.isPending} onClick={() => {
                if (!(Number(volta.km) > 0)) return toast({ title: "Informe o km", variant: "destructive" });
                rodar({ action: "os_devolver", id: volta.o.id, km_volta: Number(volta.km), ...(volta.scanner ? { scanner_path: volta.scanner } : {}) }, "Volta registrada", () => { setVolta(null); qc.invalidateQueries({ queryKey: ["scanner-laudos"] }); });
              }}>{acao.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Confirmar"}</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* concluir pela loja (a oficina não registrou) */}
      <Dialog open={!!pelaLoja} onOpenChange={(v) => { if (!v) setPelaLoja(null); }}>
        <DialogContent className="max-w-md max-h-[92vh] overflow-y-auto" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
          <DialogHeader><DialogTitle>Concluir pela loja</DialogTitle></DialogHeader>
          {pelaLoja && (() => {
            const f = pelaLoja, set = (p: Partial<PelaLoja>) => setPelaLoja({ ...f, ...p });
            const temOleo = (f.o.servicos || []).includes("troca_oleo"), temOutro = (f.o.servicos || []).some((s) => s !== "troca_oleo");
            return (
              <div className="space-y-3">
                <p className="text-sm">#{f.o.numero} · {carroOS(f.o)} · {f.o.oficina_nome} · {servicosOS(f.o, nomes)}</p>
                <p className="text-xs text-muted-foreground">Use quando a oficina <b>fez o serviço</b> mas não registrou no link dela e o carro já voltou. Você registra o serviço e a volta de uma vez, com os mesmos dados que a oficina informaria. Se o serviço <b>não foi feito</b>, use “Cancelar”.</p>
                <div className="space-y-1"><Label className="text-xs">Por que a oficina não registrou? <span className="text-red-600">*</span></Label><Input value={f.motivo} onChange={(e) => set({ motivo: e.target.value })} placeholder="Ex.: oficina sem internet; entregou só a nota" /></div>
                <div className="space-y-1"><Label className="text-xs">Km do painel agora <span className="text-red-600">*</span></Label><Input type="number" inputMode="numeric" value={f.km_servico} onChange={(e) => set({ km_servico: e.target.value })} /></div>
                {temOleo && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1"><Label className="text-xs">Viscosidade <span className="text-red-600">*</span></Label><Input value={f.oleo_viscosidade} onChange={(e) => set({ oleo_viscosidade: e.target.value.toUpperCase() })} placeholder="5W30" /></div>
                      <div className="space-y-1"><Label className="text-xs">Litros <span className="text-red-600">*</span></Label><Input inputMode="decimal" value={f.oleo_litros} onChange={(e) => set({ oleo_litros: e.target.value })} placeholder="3,5" /></div>
                    </div>
                    <div className="space-y-1"><Label className="text-xs">Norma / especificação <span className="text-red-600">*</span></Label><Input value={f.oleo_norma} onChange={(e) => set({ oleo_norma: e.target.value })} placeholder="API SP, ACEA C3…" /></div>
                    <div className="space-y-1"><Label className="text-xs">Marca do óleo <span className="text-red-600">*</span></Label><Input value={f.oleo_marca} onChange={(e) => set({ oleo_marca: e.target.value })} /></div>
                    <div className="space-y-1.5"><Label className="text-xs">Filtros trocados</Label>
                      {([["filtro_oleo", "Filtro de óleo"], ["filtro_ar", "Filtro de ar"], ["filtro_combustivel", "Filtro de combustível"], ["filtro_cabine", "Filtro de cabine (ar-condicionado)"]] as const).map(([k, l]) => (
                        <label key={k} className="flex items-center gap-2 text-sm"><Checkbox checked={!!f[k]} onCheckedChange={(v) => set({ [k]: v === true } as Partial<PelaLoja>)} /> {l}</label>
                      ))}
                    </div>
                  </>
                )}
                <div className="space-y-1"><Label className="text-xs">O que foi feito {temOutro ? <span className="text-red-600">*</span> : "(opcional)"}</Label><Textarea rows={3} value={f.servico_obs} onChange={(e) => set({ servico_obs: e.target.value })} /></div>
                <FotoInput label="Foto do painel (km aparecendo)" obrigatoria valor={f.foto_painel} onChange={(v) => set({ foto_painel: v })} />
                {temOleo && <FotoInput label="Foto da etiqueta de troca de óleo (no para-brisa)" obrigatoria valor={f.foto_etiqueta} onChange={(v) => set({ foto_etiqueta: v })} />}
                <div className="space-y-1"><Label className="text-xs">Valor cobrado pela oficina (opcional)</Label><Input inputMode="decimal" value={f.valor} onChange={(e) => set({ valor: e.target.value })} placeholder="R$" /></div>
                {!f.o.scanner_saida && <PdfScannerInput label="Scanner de conferência (PDF, opcional)" valor={f.scanner} destaque={!!f.o.scanner_entrada?.n_falhas} onChange={(v) => set({ scanner: v })} subir={(file) => subirScannerDaLoja(file, dealership)} />}
                <Button className="w-full" disabled={acao.isPending} onClick={concluirPelaLoja}>{acao.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Registrar serviço e volta"}</Button>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* detalhe */}
      <Dialog open={!!detalhe} onOpenChange={(o) => { if (!o) setDetalhe(null); }}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>OS #{detalhe?.numero} · {detalhe && carroOS(detalhe)}</DialogTitle></DialogHeader>
          {detalhe && <DetalheOS o={detalhe} nomes={nomes} />}
        </DialogContent>
      </Dialog>

      {/* cadastro de oficina (dono) */}
      <Dialog open={!!ofForm} onOpenChange={(o) => { if (!o) setOfForm(null); }}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{ofForm?.id ? "Editar parceiro" : "Novo parceiro de serviço"}</DialogTitle></DialogHeader>
          {ofForm && (
            <div className="space-y-2">
              {([["nome", "Nome fantasia *"], ["responsavel", "Responsável"], ["whatsapp", "WhatsApp do responsável (avisos)"], ["telefone", "Telefone"], ["razao_social", "Razão social"], ["cnpj", "CNPJ"], ["endereco", "Endereço"], ["cidade", "Cidade"]] as [keyof OficinaParceira, string][]).map(([c, l]) => (
                <div key={c} className="space-y-1"><Label className="text-xs">{l}</Label><Input value={String(ofForm[c] ?? "")} onChange={(e) => setOfForm({ ...ofForm, [c]: e.target.value })} /></div>
              ))}
              <div className="space-y-1"><Label className="text-xs">Tipo de serviço *</Label>
                <div className="grid grid-cols-2 gap-1.5">
                  {ORDEM_CATEGORIAS.map((c) => (
                    <button key={c} type="button" onClick={() => setOfForm({ ...ofForm, categoria: c })}
                      className={`rounded-lg border-2 px-2 py-2 text-xs font-medium ${categoriaDe(ofForm.categoria) === c ? "border-primary bg-primary/5" : "border-muted"}`}>{CATEGORIAS[c].nome}</button>
                  ))}
                </div>
              </div>
              <div className="space-y-1"><Label className="text-xs">Nome do fornecedor no Autoconf (igual à lista da OS)</Label><Input value={String(ofForm.autoconf_fornecedor_nome ?? "")} onChange={(e) => setOfForm({ ...ofForm, autoconf_fornecedor_nome: e.target.value })} placeholder="Ex.: LTL AUTO CENTER" /></div>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={ofForm.ativo !== false} onCheckedChange={(v) => setOfForm({ ...ofForm, ativo: v === true })} /> Ativa</label>
              {ofForm.id && <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!(ofForm as any).trocar_link} onCheckedChange={(v) => setOfForm({ ...ofForm, trocar_link: v === true } as any)} /> Gerar link novo (o antigo deixa de valer)</label>}
              <Button className="w-full" disabled={acao.isPending} onClick={() => rodar({ action: "oficina_parceira_save", ...ofForm, link: undefined }, "Oficina salva", () => { setOfForm(null); qc.invalidateQueries({ queryKey: ["oficinas-parceiras"] }); })}>
                {acao.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Salvar"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
    </div>
  );
}

function EscolherCarro({ dealership, envio, setEnvio }: { dealership?: string; envio: Envio; setEnvio: (e: Envio) => void }) {
  const { data: estoque, isLoading } = useEstoqueLista(true, dealership);
  const [busca, setBusca] = useState("");
  const [fora, setFora] = useState(!envio.carro && !!envio.car_desc);
  // antes da venda: os sem revisão primeiro; carro que já está numa oficina não aparece pra escolher
  const lista = useMemo(() => (estoque || [])
    .filter((c) => {
      const q = busca.trim().toLowerCase();
      if (!q) return true;
      const qPlaca = q.replace(/[^a-z0-9]/g, "");
      return `${c.desc} ${c.versao || ""} ${c.cor || ""}`.toLowerCase().includes(q) || (!!qPlaca && (c.placa || "").toLowerCase().includes(qPlaca));
    })
    .sort((a, b) => Number(!!a.os) - Number(!!b.os) || Number(!!a.preparacao) - Number(!!b.preparacao)).slice(0, 30), [estoque, busca]);
  const campoPlaca = (
    <div className="space-y-1">
      <Label className="text-xs">Placa <span className="text-red-600">*</span> <span className="font-normal text-muted-foreground">· confira no carro</span></Label>
      <Input value={envio.placa} onChange={(e) => setEnvio({ ...envio, placa: limparPlaca(e.target.value) })} maxLength={7} placeholder="ABC1D23"
        className={`uppercase tracking-widest font-semibold ${envio.placa && !PLACA_OK.test(envio.placa) ? "border-red-400" : ""}`} />
    </div>
  );
  if (envio.carro) return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 rounded-lg border p-2">
        {envio.carro.capa ? <img src={envio.carro.capa} alt="" className="w-14 h-10 rounded object-cover" /> : <div className="w-14 h-10 rounded bg-muted" />}
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium truncate">{envio.carro.desc}{envio.carro.cor ? ` · ${envio.carro.cor}` : ""}</div>
          {envio.carro.placa && <div className="text-[11px] text-muted-foreground">Placa no cadastro: <b className="tracking-wider">{envio.carro.placa}</b></div>}
        </div>
        <Button size="sm" variant="ghost" className="h-8" onClick={() => setEnvio({ ...envio, carro: null, placa: "" })}>Trocar</Button>
      </div>
      {campoPlaca}
    </div>
  );
  if (fora) return (
    <div className="space-y-2">
      <div className="space-y-1"><Label className="text-xs">Carro <span className="text-red-600">*</span></Label><Input value={envio.car_desc} onChange={(e) => setEnvio({ ...envio, car_desc: e.target.value })} placeholder="Ex.: Onix 2022 prata" /></div>
      {campoPlaca}
      <Button size="sm" variant="link" className="h-auto p-0" onClick={() => setFora(false)}>Escolher do estoque</Button>
    </div>
  );
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">Carro do estoque <span className="text-red-600">*</span></Label>
      <div className="relative"><Search className="w-4 h-4 absolute left-2.5 top-2.5 text-muted-foreground" /><Input className="pl-8" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar modelo, ano, cor ou placa" /></div>
      <div className="max-h-56 overflow-y-auto divide-y rounded border">
        {isLoading ? <div className="p-3 text-center"><Loader2 className="w-4 h-4 animate-spin inline" /></div> : lista.map((c) => (
          <button key={c.id} type="button" disabled={!!c.os} className="w-full flex items-center gap-2 p-2 text-left hover:bg-muted/60 disabled:opacity-50" onClick={() => setEnvio({ ...envio, carro: c, placa: c.placa || "", km_saida: c.km ? String(c.km) : envio.km_saida })}>
            {c.capa ? <img src={c.capa} alt="" loading="lazy" className="w-12 h-9 rounded object-cover" /> : <div className="w-12 h-9 rounded bg-muted" />}
            <span className="min-w-0">
              <span className="block text-sm truncate">{c.desc}{c.cor ? ` · ${c.cor}` : ""}{c.placa && <b className="ml-1.5 text-[11px] tracking-wider px-1 py-0.5 rounded border bg-muted/60">{c.placa}</b>}</span>
              <span className={`block text-[11px] font-medium ${c.os ? "text-sky-700" : c.preparacao ? "text-green-700" : "text-amber-700"}`}>{c.os ? textoOsCarro(c.os) : c.preparacao ? <><Wrench className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Já revisado</> : <><AlertTriangle className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Sem revisão</>}</span>
            </span>
          </button>
        ))}
      </div>
      <Button size="sm" variant="link" className="h-auto p-0" onClick={() => setFora(true)}>Carro fora do estoque</Button>
    </div>
  );
}

// peças marcadas no carro 3D ao enviar (estética e funilaria): a lista e o botão que abre o carro
export function MarcacoesDaOS({ o }: { o: OrdemServico }) {
  const [aberto, setAberto] = useState(false);
  const m = o.marcacoes as Marcacoes | null | undefined;
  if (!m?.itens?.length) return null;
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-semibold">Marcado no carro ({m.itens.length})</div>
      <ListaMarcacoes itens={m.itens} />
      <Button size="sm" variant="outline" className="w-full" onClick={() => setAberto(true)}><Box /> Ver no carro 3D</Button>
      <DialogCarro3D aberto={aberto} onClose={() => setAberto(false)} valor={m} carro={o.car_desc} somenteLeitura />
    </div>
  );
}

export function DetalheOS({ o, nomes }: { o: OrdemServico; nomes: Record<string, string> }) {
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-2 items-center">
        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${STATUS_OS[o.status].cls}`}>{STATUS_OS[o.status].label}</span>
        <span className="text-muted-foreground">{o.oficina_nome} · {servicosOS(o, nomes)}</span>
      </div>
      {o.pedido_obs && <div><b>Pedido:</b> {o.pedido_obs}</div>}
      <LinhaDoTempo o={o} />
      {o.concluida_por && <div className="rounded-lg bg-amber-50 text-amber-900 p-2 text-xs">Serviço registrado <b>pela loja</b> ({o.concluida_por}): a oficina não registrou.{o.concluida_motivo ? ` Motivo: ${o.concluida_motivo}` : ""}</div>}
      {o.concluida_em && (
        <div className="rounded-lg bg-muted/50 p-2 space-y-0.5">
          {oleoOS(o) && <div><Droplet className="inline w-3.5 h-3.5 mr-1 align-text-bottom" /><b>Óleo:</b> {oleoOS(o)}</div>}
          {filtrosOS(o) && <div><Filter className="inline w-3.5 h-3.5 mr-1 align-text-bottom" /><b>Filtros:</b> {filtrosOS(o)}</div>}
          {o.servico_obs && <div><FileText className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />{o.servico_obs}</div>}
          <MarcacoesDaOS o={o} />
          {o.sem_custo ? <div><Banknote className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Sem custo (garantia ou cortesia)</div> : o.valor ? <div><Banknote className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />R$ {Number(o.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}{Number(o.valor_pecas) > 0 ? ` (mão de obra R$ ${Number(o.valor_mao_obra || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} + peças R$ ${Number(o.valor_pecas).toLocaleString("pt-BR", { minimumFractionDigits: 2 })})` : ""}</div> : null}
          {o.preparacao_id && <div className="text-green-700"><Check className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Virou a preparação do carro (ponto zero do Co-pilot na venda)</div>}
        </div>
      )}
      {o.extra_status && <div><b>Extra ({o.extra_status}):</b> {o.extra_descricao}{o.extra_decidido_por ? ` · decidido por ${o.extra_decidido_por}` : ""}</div>}
      {o.scanner_entrada && <ScannerResumo l={o.scanner_entrada} titulo="Scanner de entrada" />}
      {o.scanner_saida && <ScannerResumo l={o.scanner_saida} titulo="Scanner depois do reparo" />}
      {o.scanner_comparacao && <ComparacaoScanner c={o.scanner_comparacao} />}
      <FotosOS o={o} />
    </div>
  );
}

// Lista das oficinas com o link de cada uma (copiar / mandar no WhatsApp)
function Oficinas({ oficinas, modo, onEditar, onTabela }: { oficinas: OficinaParceira[]; modo: Modo; onEditar: (o: Partial<OficinaParceira>) => void; onTabela: (o: OficinaParceira) => void }) {
  const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); toast({ title: "Link copiado" }); } catch { prompt("Copie o link:", t); } };
  const zap = (o: OficinaParceira) => {
    const mec = categoriaDe(o.categoria) === "mecanica";
    const texto = `Olá${o.responsavel ? `, ${o.responsavel}` : ""}! Este é o seu link no Co-pilot da loja${mec ? ` (${o.nome})` : ""}. Por ele você recebe os carros que mandarmos, confirma a chegada e registra o serviço:\n${o.link}${mec ? `\n\n📄 Como funciona (guia em PDF):\n${guiaOficina(o.link!)}` : ""}`;
    return `https://wa.me/${String(o.whatsapp || "").replace(/\D/g, "")}?text=${encodeURIComponent(texto)}`;
  };
  return (
    <div className="pt-2 border-t space-y-2">
      <div className="flex items-center justify-between">
        <div className="text-sm font-medium">Parceiros de serviço ({oficinas.filter((o) => o.ativo).length})</div>
        {modo === "dono" && <Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => onEditar({ ativo: true })}><Plus className="w-3.5 h-3.5" /> Nova</Button>}
      </div>
      {!oficinas.length ? <p className="text-xs text-muted-foreground">Nenhuma oficina cadastrada (rode o SQL das oficinas parceiras).</p> : [...oficinas].sort((a, b) => ORDEM_CATEGORIAS.indexOf(categoriaDe(a.categoria)) - ORDEM_CATEGORIAS.indexOf(categoriaDe(b.categoria)) || a.nome.localeCompare(b.nome)).map((o) => (
        <div key={o.id} className={`rounded-lg border p-2 text-sm ${o.ativo ? "" : "opacity-50"}`}>
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <div className="font-medium">{o.nome}{!o.ativo && " (inativa)"} <span className="ml-1 text-[10.5px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 align-middle">{CATEGORIAS[categoriaDe(o.categoria)].nome}</span></div>
              <div className="text-xs text-muted-foreground">{[o.responsavel, o.whatsapp ? `WhatsApp ${String(o.whatsapp).replace(/^55/, "").replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3")}` : null, o.cidade].filter(Boolean).join(" · ")}</div>
            </div>
            {modo === "dono" && <Button size="sm" variant="ghost" className="h-8 w-8 p-0" onClick={() => onEditar(o)}><Pencil className="w-4 h-4" /></Button>}
          </div>
          {o.link && o.ativo && (
            <div className="flex flex-wrap gap-2 mt-1.5">
              <Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => copiar(o.link!)}><Copy className="w-3.5 h-3.5" /> Copiar link</Button>
              {o.whatsapp && <Button size="sm" variant="outline" className="h-8 gap-1" asChild><a href={zap(o)} target="_blank" rel="noreferrer"><MessageCircle className="w-3.5 h-3.5" /> Mandar no WhatsApp</a></Button>}
              {categoriaDe(o.categoria) === "mecanica" && <Button size="sm" variant="ghost" className="h-8 gap-1" asChild><a href={guiaOficina(o.link)} target="_blank" rel="noreferrer"><FileText className="w-3.5 h-3.5" /> Guia em PDF</a></Button>}
            </div>
          )}
          {o.ativo && modo !== "leitura" && categoriaDe(o.categoria) === "estetica" && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => onTabela(o)}><Banknote className="w-3.5 h-3.5" /> Tabela de preços</Button>
              <span className="text-[11.5px] text-muted-foreground">{Object.keys(o.tabela || {}).length ? `${Object.keys(o.tabela || {}).length} serviços com valor próprio${o.tabela_por ? ` · por ${o.tabela_por}` : ""}` : "usando os valores de referência"}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
