import { useQuery } from "@tanstack/react-query";
import { Fuel } from "lucide-react";
import { callDealer } from "@/hooks/useDealer";

// OPERAÇÃO "1 MÊS DE COMBUSTÍVEL GRÁTIS" PARA A DIRETORIA: o resultado e a situação em linguagem simples, na
// tela principal do link da dona da loja. Só leitura; usa os mesmos números da prospecção e da campanha.
type Vend = { id: string; nome: string; total: number; contatados: number; interessados: number; agendou: number; vendeu: number; hoje_whats: number; hoje_ligacoes: number };
type Prosp = { vendedores: Vend[] };
type Camp = {
  campanha: { teto: number; dias: number; vagas_lote: number; lote: number; prazo: string | null; ativa: boolean } | null;
  vagas?: { usadas: number; restam: number; aberta: boolean };
  participantes?: { id: string; nome: string; carro: string | null; usado: number; restante: number; ativa: boolean }[];
  indicacoes?: { status: string; premio: number }[]; custo?: number; exposicao?: number; postos?: unknown[];
};
const reais = (n: number) => `R$ ${(Number(n) || 0).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;

export function OperacaoCombustivel() {
  const { data: pr } = useQuery({ queryKey: ["prosp-resumo", null], queryFn: async () => (await callDealer("prosp_resumo", {})) as Prosp, refetchInterval: 120_000 });
  const { data: cb } = useQuery({ queryKey: ["comb-resumo", null], queryFn: async () => (await callDealer("comb_resumo", {})) as Camp, refetchInterval: 120_000 });
  const c = cb?.campanha;
  if (!c) return null;
  const vs = pr?.vendedores || [];
  const t = vs.reduce((a, v) => ({ total: a.total + v.total, chamados: a.chamados + v.contatados, quentes: a.quentes + v.interessados + v.agendou, hoje: a.hoje + v.hoje_whats + v.hoje_ligacoes }), { total: 0, chamados: 0, quentes: 0, hoje: 0 });
  const parts = cb?.participantes || [], ind = cb?.indicacoes || [];
  const ganharam = cb?.vagas?.usadas ?? parts.length, restam = cb?.vagas?.restam ?? 0;
  const diasFim = c.prazo ? Math.ceil((new Date(`${c.prazo}T23:59:59-03:00`).getTime() - Date.now()) / 86400000) : null;
  const prazoBR = c.prazo ? c.prazo.split("-").reverse().slice(0, 2).join("/") : null;
  const aPagarInd = ind.filter((i) => i.status === "comprou").reduce((s, i) => s + Number(i.premio), 0);
  const pct = t.total ? Math.round((t.chamados / t.total) * 100) : 0;
  const frase = !c.ativa ? "A campanha está desligada."
    : diasFim != null && diasFim <= 0 ? "O prazo da campanha terminou."
    : !t.chamados ? "A campanha está no ar, mas os vendedores ainda não começaram a chamar os clientes."
    : !ganharam ? `Os vendedores já chamaram ${t.chamados} de ${t.total} clientes. Ainda não saiu venda pela campanha.`
    : `Já ${ganharam === 1 ? "saiu 1 venda" : `saíram ${ganharam} vendas`} pela campanha. Os vendedores chamaram ${t.chamados} de ${t.total} clientes.`;
  const Linha = ({ n, rotulo, obs }: { n: string | number; rotulo: string; obs?: string }) => (
    <div className="flex flex-nowrap items-baseline gap-3 py-2.5 border-b last:border-0">
      <span className="text-[26px] font-bold tabular-nums w-[92px] shrink-0 text-right text-teal-800">{n}</span>
      <span className="text-[16px] leading-6 flex-1 min-w-0">{rotulo}{obs ? <span className="block text-[14px] leading-5 text-muted-foreground">{obs}</span> : null}</span>
    </div>
  );
  return (
    <section className="rounded-xl bg-white shadow-md p-4 space-y-3" data-guia="operacao-combustivel">
      <h2 className="font-semibold text-[18px] flex flex-nowrap items-center gap-2"><Fuel className="w-5 h-5 text-teal-700 shrink-0" /> Campanha: 1 mês de combustível grátis</h2>
      <p className="text-[16px] leading-6 rounded-lg bg-teal-50 border border-teal-200 p-3 text-teal-950">{frase}{prazoBR && diasFim != null && diasFim > 0 ? <> Termina em <b>{prazoBR}</b> ({diasFim === 1 ? "falta 1 dia" : `faltam ${diasFim} dias`}).</> : null}</p>
      <div>
        <Linha n={t.total} rotulo="clientes antigos separados para os vendedores chamarem" />
        <Linha n={t.chamados} rotulo="já foram chamados" obs={`${pct}% da lista${t.hoje ? ` · ${t.hoje} ${t.hoje === 1 ? "contato feito" : "contatos feitos"} hoje` : " · nenhum contato hoje"}`} />
        <Linha n={t.quentes} rotulo="mostraram interesse ou marcaram visita" />
        <Linha n={ganharam} rotulo="compraram e ganharam o combustível" obs={`${restam} ${restam === 1 ? "vaga restante" : "vagas restantes"} de ${c.vagas_lote} neste lote`} />
        <Linha n={reais(cb?.custo || 0)} rotulo="gastos com combustível até agora" obs={ganharam ? `pode chegar a ${reais((cb?.custo || 0) + (cb?.exposicao || 0))} se todos usarem o limite de ${reais(c.teto)}` : `cada cliente pode usar até ${reais(c.teto)} em ${c.dias} dias`} />
        <Linha n={ind.length} rotulo="indicações de amigos" obs={aPagarInd ? `${reais(aPagarInd)} de prêmio a pagar no Pix` : "nenhum prêmio a pagar"} />
      </div>
      {!(cb?.postos || []).length && <p className="text-[14px] leading-5 rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-amber-950">Ainda não há posto parceiro cadastrado. Sem posto, o cliente não tem onde usar o benefício.</p>}
      {vs.length > 0 && (
        <div className="space-y-1">
          <div className="text-[15px] font-semibold">Como está cada vendedor</div>
          {[...vs].sort((a, b) => b.contatados - a.contatados || a.nome.localeCompare(b.nome)).map((v) => (
            <div key={v.id} className="flex flex-nowrap items-center gap-2 text-[15px] leading-6 py-1 border-b last:border-0">
              <span className="flex-1 min-w-0 truncate">{v.nome.split(" ")[0]}</span>
              <span className={`shrink-0 tabular-nums ${v.contatados ? "" : "text-red-700 font-medium"}`}>{v.contatados ? `chamou ${v.contatados} de ${v.total}` : "não chamou ninguém"}</span>
              {v.interessados + v.agendou > 0 && <span className="shrink-0 text-[13px] font-medium px-2 py-0.5 rounded-full bg-green-100 text-green-900">{v.interessados + v.agendou} com interesse</span>}
            </div>
          ))}
        </div>
      )}
      {parts.length > 0 && (
        <div className="space-y-1">
          <div className="text-[15px] font-semibold">Clientes que ganharam</div>
          {parts.map((p) => <div key={p.id} className="flex flex-nowrap justify-between gap-2 text-[15px] leading-6 py-1 border-b last:border-0"><span className="min-w-0 truncate">{p.nome.split(" ")[0]}{p.carro ? ` · ${p.carro}` : ""}</span><span className="shrink-0 tabular-nums text-muted-foreground">usou {reais(p.usado)}</span></div>)}
        </div>
      )}
    </section>
  );
}
