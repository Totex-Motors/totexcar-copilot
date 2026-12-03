import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Users, Gauge, Wrench, Store, LinkIcon } from "lucide-react";

// GERÊNCIA (link do gerente geral): a operação agora (o que está pendente na loja) e a equipe inteira
// com o que cada um fez no período: vendedores, manutenção e oficinas parceiras.

type Resumo = {
  estoque: number; sem_revisao: number; na_oficina: number; os_atrasadas: number; prontos_buscar: number; extras_pendentes: number;
  atendimentos_abertos: number; sem_ninguem: number; oportunidades: number; solicitacoes_abertas?: number; solicitacoes_atrasadas?: number; solicitacoes_para_aprovar?: number; financiados_sem_fotos?: number;
};
type Pessoa = {
  id: string; nome: string; papel: string; tem_link: boolean;
  vendas?: number; ultima_venda?: string | null; casos_abertos?: number; oportunidades?: number;
  preparacoes?: number; solicitacoes_feitas?: number; solicitacoes_abertas?: number; os_enviadas?: number; carros_buscados?: number; scanners?: number; atendimentos?: number; atendimentos_abertos?: number;
};
type Oficina = { id: string; nome: string; responsavel: string | null; abertas: number; atrasadas: number; prontas: number; feitas: number; extras: number; gasto?: number; categoria?: string };
type Dados = { resumo: Resumo; pessoas: Pessoa[]; oficinas: Oficina[] };

const dataBR = (s?: string | null) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "");
const FUNC: Record<string, string> = { gerente_manutencao: "Gerente de manutenção", apoio_manutencao: "Apoio de manutenção", gerente_geral: "Gerente geral" };

export function useGerenciaEquipe(token: string, dias: number) {
  return useQuery({
    queryKey: ["gerencia-equipe", token, dias],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("dealer-api", { body: { action: "gerencia_equipe", dias, t: token } });
      if (error || data?.error) throw new Error(data?.error || "erro");
      return data as Dados;
    },
    refetchInterval: 120_000,
  });
}

// um número da operação: fica em alerta (âmbar) quando há algo pendente que pede ação
function Num({ rotulo, valor, alerta, dica }: { rotulo: string; valor: number; alerta?: boolean; dica?: string }) {
  const quente = alerta && valor > 0;
  return (
    <div className={`rounded-lg border px-3 py-2.5 ${quente ? "border-amber-300 bg-amber-50" : "bg-white"}`}>
      <div className={`text-xl font-semibold tabular-nums ${quente ? "text-amber-900" : "text-foreground"}`}>{valor}</div>
      <div className="text-[12px] leading-4 text-muted-foreground">{rotulo}{dica ? <span className="block text-[11px]">{dica}</span> : null}</div>
    </div>
  );
}

export function OperacaoAgora({ dados }: { dados?: Dados }) {
  const r = dados?.resumo;
  return (
    <Card className="border-0 shadow-md" data-guia="operacao">
      <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Gauge className="w-4 h-4 text-primary" /> A operação agora</CardTitle></CardHeader>
      <CardContent>
        {!r ? <Loader2 className="w-5 h-5 animate-spin" /> : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <Num rotulo="Financiados sem fotos do banco" valor={r.financiados_sem_fotos || 0} alerta dica="carro não pode sair da loja" />
            <Num rotulo="Pedidos de vendedor para aprovar" valor={r.solicitacoes_para_aprovar || 0} alerta />
            <Num rotulo="Atendimentos sem ninguém" valor={r.sem_ninguem} alerta dica={`${r.atendimentos_abertos} em andamento`} />
            <Num rotulo="Ordens de serviço atrasadas" valor={r.os_atrasadas} alerta dica={`${r.na_oficina} carros na oficina`} />
            <Num rotulo="Extras para aprovar" valor={r.extras_pendentes} alerta />
            <Num rotulo="Prontos para buscar" valor={r.prontos_buscar} alerta />
            <Num rotulo="Estoque sem revisão" valor={r.sem_revisao} alerta dica={`de ${r.estoque} carros`} />
            <Num rotulo="Solicitações atrasadas" valor={r.solicitacoes_atrasadas || 0} alerta dica={`${r.solicitacoes_abertas || 0} em aberto`} />
            <Num rotulo="Oportunidades abertas" valor={r.oportunidades} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SemLink() {
  return <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 inline-flex items-center gap-1 shrink-0"><LinkIcon className="w-3 h-3" />sem link</span>;
}

export function MinhaEquipe({ dados, dias }: { dados?: Dados; dias: number }) {
  if (!dados) return null;
  const vend = dados.pessoas.filter((p) => p.papel === "vendedor").sort((a, b) => (b.vendas || 0) - (a.vendas || 0) || a.nome.localeCompare(b.nome));
  const manut = dados.pessoas.filter((p) => p.papel !== "vendedor" && p.papel !== "gerente_geral" && p.papel !== "diretoria")
    .sort((a, b) => (a.papel === "gerente_manutencao" ? -1 : b.papel === "gerente_manutencao" ? 1 : a.nome.localeCompare(b.nome)));
  const parado = (p: Pessoa) => !p.vendas;
  return (
    <>
      <Card className="border-0 shadow-md" data-guia="equipe-vendas">
        <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Users className="w-4 h-4 text-primary" /> Vendedores ({vend.length})</CardTitle></CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground mb-1">Vendas dos últimos {dias} dias, atendimentos em aberto com o vendedor e oportunidades que ele ainda não tratou.</p>
          <div className="divide-y">
            {vend.map((p) => (
              <div key={p.id} data-busca-item className="py-2.5 text-sm">
                <div className="flex flex-nowrap items-center gap-2">
                  <b className="flex-1 min-w-0 truncate">{p.nome}</b>
                  {!p.tem_link && <SemLink />}
                  <span className={`shrink-0 tabular-nums ${parado(p) ? "text-amber-800" : ""}`}><b>{p.vendas || 0}</b> {p.vendas === 1 ? "venda" : "vendas"}</span>
                </div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {p.ultima_venda ? `última em ${dataBR(p.ultima_venda)}` : "nenhuma venda no período"}
                  {p.casos_abertos ? <span className="text-amber-800"> · {p.casos_abertos} atendimento{p.casos_abertos > 1 ? "s" : ""} aberto{p.casos_abertos > 1 ? "s" : ""}</span> : null}
                  {p.oportunidades ? <span> · {p.oportunidades} oportunidade{p.oportunidades > 1 ? "s" : ""}</span> : null}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="border-0 shadow-md" data-guia="equipe-manutencao">
        <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Wrench className="w-4 h-4 text-primary" /> Manutenção ({manut.length})</CardTitle></CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground mb-1">O que cada um registrou nos últimos {dias} dias.</p>
          <div className="divide-y">
            {manut.map((p) => (
              <div key={p.id} data-busca-item className="py-2.5 text-sm">
                <div className="flex flex-nowrap items-center gap-2">
                  <span className="flex-1 min-w-0 truncate"><b>{p.nome}</b> <span className="text-xs text-muted-foreground">· {FUNC[p.papel] || p.papel}</span></span>
                  {!p.tem_link && <SemLink />}
                </div>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {[
                    [p.solicitacoes_feitas, "solicitações feitas"], [p.os_enviadas, "carros enviados à oficina"], [p.carros_buscados, "carros buscados"], [p.preparacoes, "trocas registradas"],
                    [p.scanners, "scanners"], [p.atendimentos, "atendimentos"],
                  ].map(([v, t]) => (
                    <span key={String(t)} className={`text-[11px] px-1.5 py-0.5 rounded ${v ? "bg-teal-50 text-teal-900" : "bg-slate-100 text-slate-500"}`}><b className="tabular-nums">{Number(v) || 0}</b> {t}</span>
                  ))}
                  {p.solicitacoes_abertas ? <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900"><b>{p.solicitacoes_abertas}</b> solicitação em aberto</span> : null}
                  {p.atendimentos_abertos ? <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900"><b>{p.atendimentos_abertos}</b> atendimento em aberto</span> : null}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {dados.oficinas.length > 0 && (
        <Card className="border-0 shadow-md" data-guia="equipe-oficinas">
          <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Store className="w-4 h-4 text-primary" /> Parceiros de serviço ({dados.oficinas.length})</CardTitle></CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground mb-1">Gasto com parceiros nos últimos {dias} dias (serviços registrados e extras aprovados): <b className="text-foreground">R$ {dados.oficinas.reduce((s, o) => s + (o.gasto || 0), 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</b></p>
            <div className="divide-y">
              {dados.oficinas.map((o) => (
                <div key={o.id} data-busca-item className="py-2.5 text-sm">
                  <div className="truncate"><b>{o.nome}</b>{o.responsavel ? <span className="text-xs text-muted-foreground"> · {o.responsavel}</span> : null}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {o.abertas} na oficina · {o.prontas} pronto{o.prontas === 1 ? "" : "s"} p/ buscar · {o.feitas} serviço{o.feitas === 1 ? "" : "s"} em {dias} dias{o.gasto ? <b className="text-foreground"> · R$ {o.gasto.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</b> : null}
                    {o.atrasadas ? <span className="text-red-700 font-medium"> · {o.atrasadas} atrasad{o.atrasadas > 1 ? "as" : "a"}</span> : null}
                    {o.extras ? <span className="text-amber-800 font-medium"> · {o.extras} extra para aprovar</span> : null}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}
