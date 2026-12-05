import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, Trophy, ShoppingBag, Headset, Lightbulb, Check, X } from "lucide-react";
import { setLinkToken, usePosvendaCasos, usePosvendaStats, usePosvendaOportunidades, useEntregas } from "@/hooks/useDealer";
import { LinkShell } from "@/components/link/LinkShell";
import { HeroiCompacto } from "@/components/dealer/HeroiCompacto";
import { EntregasChecklist } from "@/components/dealer/EntregasChecklist";
import { TrocasClientes } from "@/components/dealer/PreparacaoTab";
import { OrdensServico } from "@/components/oficina/OrdensServico";
import { ScannerEntrada } from "@/components/oficina/Scanner";
import { OperacaoAgora, MinhaEquipe, useGerenciaEquipe } from "@/components/dealer/GerenciaEquipe";
import { RoteiroGerencia } from "@/components/dealer/RoteiroGerencia";
import { SolicitacoesInternas } from "@/components/oficina/Solicitacoes";
import { DemandasMotoristas } from "@/components/oficina/Motoristas";
import { ProspeccaoGerencia } from "@/components/dealer/Prospeccao";
import { CampanhaCombustivel } from "@/components/dealer/CampanhaCombustivel";
import { OperacaoCombustivel } from "@/components/dealer/OperacaoCombustivel";
import { CopilotoGerencia, CopilotoDiretoria } from "@/components/cliente/Copiloto";
import { ConversasEquipe } from "@/components/dealer/ConversasEquipe";
import { FinanciamentoEquipe } from "@/components/dealer/FotosFinanciamento";
import { LojaHoje, NumerosDoPeriodo, RoteiroDiretoria } from "@/components/dealer/GerenciaDiretoria";

// LINK DO GERENTE GERAL: /gerencia/{token}. Sem login, o acompanhamento da loja no celular: placar do
// processo por vendedor, vendas com o que cada uma cumpriu, checklists de entrega, atendimentos em
// andamento, oportunidades e trocas de óleo dos clientes, mais a operação agora e a equipe inteira
// (vendedores, manutenção, oficinas parceiras). Só leitura: cobrar a equipe é com ele.

type Venda = {
  id: string; cliente: string; carro: string | null; data: string; vendedor: string | null; etiqueta: string | null;
  checklist: string | null; km_entrega: number | null; nota: number | null; pct: number; falta?: string[]; financiado?: boolean;
  etapas: { vendedor: boolean; revisado: boolean; etiqueta: boolean; ativou: boolean; checklist: boolean; google: boolean };
};
const ETAPAS: [keyof Venda["etapas"], string][] = [["vendedor", "Vendedor"], ["revisado", "Revisado"], ["etiqueta", "Etiqueta"], ["ativou", "Ativou"], ["checklist", "Checklist"], ["google", "Google"]];
const dataBR = (s?: string | null) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "");
const ha = (s: string) => { const m = Math.round((Date.now() - new Date(s).getTime()) / 60000); return m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
const corPct = (p: number) => (p >= 90 ? "bg-green-500" : p >= 70 ? "bg-amber-500" : "bg-red-500");

function useGerenciaVendas(token: string, dias: number) {
  return useQuery({
    queryKey: ["gerencia-vendas", token, dias],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("dealer-api", { body: { action: "gerencia_vendas", dias, t: token } });
      if (error || data?.error) throw new Error(data?.error || "erro");
      return data as { vendas: Venda[]; placar: { nome: string; vendas: number; pct: number; completas?: number }[] };
    },
    refetchInterval: 120_000,
  });
}

function Painel({ token, diretoria }: { token: string; diretoria?: boolean }) {
  const [dias, setDias] = useState(30);
  const { data: vend, isLoading } = useGerenciaVendas(token, dias);
  const { data: equipe } = useGerenciaEquipe(token, dias);
  const { data: stats } = usePosvendaStats(true, dias);
  const { data: casosData } = usePosvendaCasos(true, "ativos");
  const { data: ops } = usePosvendaOportunidades(true, "abertas");
  const { data: ent } = useEntregas(true);
  const [todas, setTodas] = useState(false);
  const vendas = vend?.vendas || [];
  const media = vendas.length ? Math.round(vendas.reduce((a, v) => a + v.pct, 0) / vendas.length) : null;
  const casos = casosData?.casos || [];
  const motivos = casosData?.motivos || {};

  const PlacarEVendas = () => (
    <>
      <Card className="border-0 shadow-md" data-guia="placar">
        <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Trophy className="w-4 h-4 text-primary" /> Placar do processo por vendedor</CardTitle></CardHeader>
        <CardContent className="space-y-2.5">
          <p className="text-xs text-muted-foreground"><b>Vale para a folha</b> a venda com o processo completo pelo vendedor: registrada no nome dele, etiqueta, cliente ativou, checklist de entrega e, se financiada, as fotos do banco. A porcentagem é a média das 6 etapas de cada venda: vendedor marcado, carro revisado, etiqueta, cliente ativou, checklist de entrega e pedido de avaliação no Google.</p>
          {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : !(vend?.placar || []).length ? <p className="text-sm text-muted-foreground">Nenhuma venda no período.</p> : (vend!.placar.map((p) => (
            <div key={p.nome}>
              <div className="flex justify-between text-sm"><span className="font-medium">{p.nome}</span><span className="text-muted-foreground">{p.vendas} venda{p.vendas > 1 ? "s" : ""} · <b className={p.completas === p.vendas ? "text-green-700" : "text-foreground"}>{p.completas ?? 0} {p.completas === 1 ? "vale" : "valem"} p/ folha</b> · <b className="text-foreground">{p.pct}%</b></span></div>
              <div className="h-2 rounded-full bg-muted mt-1 overflow-hidden"><div className={`h-full ${corPct(p.pct)}`} style={{ width: `${p.pct}%` }} /></div>
            </div>
          )))}
        </CardContent>
      </Card>

      <Card className="border-0 shadow-md" data-guia="vendas-gerencia">
        <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><ShoppingBag className="w-4 h-4 text-primary" /> Vendas e o que cada uma cumpriu</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {!vendas.length ? <p className="text-sm text-muted-foreground">Nenhuma venda no período.</p> : (
            <div className="divide-y">
              {(todas ? vendas : vendas.slice(0, 10)).map((v) => (
                <div key={v.id} className="py-2.5 text-sm">
                  <div className="flex items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="truncate"><b>{v.cliente}</b>{v.carro ? ` · ${v.carro}` : ""}</div>
                      <div className="text-xs text-muted-foreground">{dataBR(v.data)} · {v.vendedor || <span className="text-red-700">sem vendedor</span>}{v.etiqueta ? ` · ${v.etiqueta}` : ""}{v.nota != null ? ` · nota ${v.nota}` : ""}</div>
                    </div>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full text-white ${corPct(v.pct)}`}>{v.pct}%</span>
                  </div>
                  {v.falta && <div className={`text-[11.5px] mt-1 ${v.falta.length ? "text-red-700" : "text-green-800 font-medium"}`}>{v.falta.length ? <>Não vale para a folha. Falta: {v.falta.join("; ")}.</> : "Processo completo · vale para a folha"}</div>}
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {ETAPAS.map(([k, label]) => (
                      <span key={k} className={`text-[10.5px] px-1.5 py-0.5 rounded ${v.etapas[k] ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>{v.etapas[k] ? <Check className="inline w-3.5 h-3.5 mr-0.5 align-text-bottom" aria-label="feito" /> : <X className="inline w-3.5 h-3.5 mr-0.5 align-text-bottom" aria-label="falta" />}{label}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {vendas.length > 10 && <Button size="sm" variant="outline" className="h-8" onClick={() => setTodas(!todas)}>{todas ? "Mostrar menos" : `Ver todas (${vendas.length})`}</Button>}
        </CardContent>
      </Card>

      <Card className="border-0 shadow-md" data-guia="atendimentos">
        <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Headset className="w-4 h-4 text-primary" /> Atendimentos em andamento ({casos.length})</CardTitle></CardHeader>
        <CardContent>
          {!casos.length ? <p className="text-sm text-muted-foreground">Nenhum cliente esperando agora.</p> : (
            <div className="divide-y">
              {casos.map((c) => (
                <div key={c.id} className="py-2 text-sm flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="truncate"><b>#{c.numero}</b> {String(c.customer_name || "Cliente").split(" ")[0]}{c.car_desc ? ` · ${c.car_desc}` : ""}</div>
                    <div className="text-xs text-muted-foreground">{motivos[c.motivo] || c.motivo} · {c.agente_nome ? `com ${c.agente_nome}` : <span className="text-amber-700 font-medium">esperando alguém assumir</span>} · há {ha(c.created_at)}</div>
                    {c.resumo && <div className="text-xs mt-0.5 line-clamp-2">{c.resumo}</div>}
                  </div>
                  {(c.prioridade === "alta" || c.prioridade === "urgente") && <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-800 uppercase">{c.prioridade}</span>}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div data-guia="entregas-checklist"><EntregasChecklist /></div>

      <Card className="border-0 shadow-md" data-guia="oportunidades">
        <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Lightbulb className="w-4 h-4 text-primary" /> Oportunidades abertas ({(ops?.oportunidades || []).length})</CardTitle></CardHeader>
        <CardContent>
          {!(ops?.oportunidades || []).length ? <p className="text-sm text-muted-foreground">Nenhuma oportunidade aberta.</p> : (
            <div className="divide-y">
              {ops!.oportunidades.slice(0, 15).map((o) => (
                <div key={o.id} className="py-2 text-sm">
                  <div className="truncate"><b>{ops!.tipos[o.tipo] || o.tipo}</b> · {String(o.customer_name || "Cliente").split(" ")[0]}{o.car_desc ? ` · ${o.car_desc}` : ""}</div>
                  <div className="text-xs text-muted-foreground">{o.vendedor_nome ? `com ${o.vendedor_nome}` : "sem vendedor"} · {o.status === "nova" ? "ainda não tratada" : o.status.replace("_", " ")} · há {ha(o.created_at)}</div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );

  // DIRETORIA (dona da loja): o essencial em linguagem simples; a tela completa fica recolhida, só para ver
  if (diretoria) return (
    <>
      <div className="flex flex-nowrap gap-2">
        {([[7, "Esta semana"], [30, "Este mês"], [90, "3 meses"]] as const).map(([d, t]) => <Button key={d} variant={dias === d ? "default" : "outline"} className="h-11 flex-1 text-[15px]" onClick={() => setDias(d)}>{t}</Button>)}
      </div>
      <LojaHoje resumo={equipe?.resumo} pessoas={equipe?.pessoas} />
      <NumerosDoPeriodo dias={dias} vendas={vend ? vendas.length : null} entregas={ent ? ent.resumo?.ok || 0 : null} nota={stats?.nota_media ?? null} />
      <OperacaoCombustivel />
      <MinhaEquipe dados={equipe} dias={dias} />
      <RoteiroDiretoria pessoas={equipe?.pessoas} />
      <details className="group rounded-xl bg-white shadow-md" data-guia="detalhes-diretoria">
        <summary className="list-none cursor-pointer p-4 flex items-center justify-between gap-2 min-h-[52px]">
          <span className="font-semibold text-[16px]">Ver tudo em detalhes</span>
          <span className="text-sm text-teal-700 font-medium group-open:hidden shrink-0">Abrir</span>
          <span className="text-sm text-teal-700 font-medium hidden group-open:inline shrink-0">Fechar</span>
        </summary>
        <div className="px-3 pb-4 space-y-4" data-menu-fora>
          <p className="text-[14px] leading-5 text-muted-foreground px-1">A mesma visão do gerente geral: pedidos internos, placar dos vendedores, vendas, atendimentos, entregas, oficinas e trocas de óleo. Só para acompanhar.</p>
          <FinanciamentoEquipe token={token} />
          <ConversasEquipe token={token} />
          <ProspeccaoGerencia somenteLeitura />
          <CampanhaCombustivel somenteLeitura />
          <DemandasMotoristas somenteLeitura />
          <SolicitacoesInternas somenteLeitura />
          <PlacarEVendas />
          <OrdensServico modo="leitura" depoisDoBloco={<ScannerEntrada modo="leitura" />} />
          <TrocasClientes />
        </div>
      </details>
      <div className="h-32" aria-hidden="true" />
    </>
  );

  return (
    <>
      <div className="flex gap-1.5">
        {[7, 30, 90].map((d) => <Button key={d} size="sm" variant={dias === d ? "default" : "outline"} className="h-8" onClick={() => setDias(d)}>{d} dias</Button>)}
      </div>

      {/* bloco principal: o processo cumprido no período e os números de apoio */}
      <HeroiCompacto id="heroi-gerencia" rotulo={`Processo cumprido · ${dias} dias`} textura="grade"
        numero={media == null ? "—" : `${media}%`}
        linha={media == null ? "Nenhuma venda no período." : `Média das 6 etapas nas ${vendas.length} ${vendas.length === 1 ? "venda" : "vendas"} do período.`}
        numeros={[
          { rotulo: "Vendas", valor: vendas.length },
          { rotulo: "Entregas conferidas", valor: `${ent?.resumo?.ok || 0}${ent?.resumo?.problema ? ` · ${ent.resumo.problema} com problema` : ""}` },
          { rotulo: "Nota dos clientes", valor: stats?.nota_media != null ? stats.nota_media.toFixed(1) : "—" },
        ]} />

      <OperacaoAgora dados={equipe} />

      <ProspeccaoGerencia />

      <CampanhaCombustivel />

      <DemandasMotoristas />

      <SolicitacoesInternas />

      <FinanciamentoEquipe token={token} />

      <ConversasEquipe token={token} />

      <MinhaEquipe dados={equipe} dias={dias} />

      <PlacarEVendas />

      <OrdensServico modo="leitura" depoisDoBloco={<ScannerEntrada modo="leitura" />} />

      <TrocasClientes />

      <RoteiroGerencia />
      <div className="h-32" aria-hidden="true" />
    </>
  );
}


export default function GerenciaLink() {
  const { token = "" } = useParams();
  setLinkToken(token);
  return <LinkShell token={token} titulo="Gerência">{(me) => me.papel === "diretoria"
    ? <><Painel token={token} diretoria /><CopilotoDiretoria nome={me.nome} token={token} /></>
    : <><Painel token={token} /><CopilotoGerencia nome={me.nome} /></>}</LinkShell>;
}
