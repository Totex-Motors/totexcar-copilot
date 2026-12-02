import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, CircleCheck, CircleAlert, Sun, BarChart3 } from "lucide-react";
import { Roteiro, RoteiroRecolhido, type EtapaRoteiro } from "./Roteiro";

// DIRETORIA (dona da loja): a operação em linguagem simples. Um quadro diz se está tudo em ordem ou o que
// está esperando alguém (e quem cuida); outro traz três números do período. Só leitura.

type Resumo = {
  estoque: number; sem_revisao: number; na_oficina: number; os_atrasadas: number; prontos_buscar: number; extras_pendentes: number;
  atendimentos_abertos: number; sem_ninguem: number; oportunidades: number;
  solicitacoes_abertas?: number; solicitacoes_atrasadas?: number; solicitacoes_para_aprovar?: number; financiados_sem_fotos?: number;
};
type Pessoa = { nome: string; papel: string };

const primeiro = (n?: string | null) => String(n || "").trim().split(/\s+/)[0];
const pl = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function LojaHoje({ resumo, pessoas }: { resumo?: Resumo; pessoas?: Pessoa[] }) {
  const gm = primeiro(pessoas?.find((p) => p.papel === "gerente_manutencao")?.nome) || "o gerente de manutenção";
  const gg = primeiro(pessoas?.find((p) => p.papel === "gerente_geral")?.nome) || "o gerente geral";
  const r = resumo;
  const itens: { texto: ReactNode; quem: string; atrasado?: boolean }[] = [];
  if (r) {
    if (r.financiados_sem_fotos) itens.push({ texto: <>{pl(r.financiados_sem_fotos, "venda financiada está", "vendas financiadas estão")} <b>sem as fotos que o banco exige</b>. Sem elas o banco não paga, e o carro não pode sair da loja.</>, quem: `Quem tira as fotos: o vendedor da venda. Quem cobra: ${gg}.`, atrasado: true });
    if (r.sem_ninguem) itens.push({ texto: <>{pl(r.sem_ninguem, "cliente pediu", "clientes pediram")} atendimento e <b>ninguém respondeu ainda</b>.</>, quem: `Cuidam disso: o vendedor da venda, depois ${gm} e ${gg}.`, atrasado: true });
    if (r.solicitacoes_para_aprovar) itens.push({ texto: <>{pl(r.solicitacoes_para_aprovar, "pedido de vendedor está", "pedidos de vendedores estão")} <b>esperando aprovação</b>.</>, quem: `Quem aprova: ${gm} ou ${gg}.` });
    if (r.solicitacoes_atrasadas) itens.push({ texto: <>{pl(r.solicitacoes_atrasadas, "serviço interno passou", "serviços internos passaram")} <b>do prazo</b> (lavagem, funilaria, laudo...).</>, quem: `Quem cuida: ${gm} e o apoio de manutenção.`, atrasado: true });
    if (r.os_atrasadas) itens.push({ texto: <>{pl(r.os_atrasadas, "carro está", "carros estão")} na oficina parceira <b>há mais de 1 dia</b>.</>, quem: `Quem cuida: ${gm}.`, atrasado: true });
    if (r.extras_pendentes) itens.push({ texto: <>{pl(r.extras_pendentes, "oficina pediu", "oficinas pediram")} para fazer <b>um serviço a mais</b> e espera resposta.</>, quem: `Quem aprova: ${gm}.` });
    if (r.prontos_buscar) itens.push({ texto: <>{pl(r.prontos_buscar, "carro está pronto", "carros estão prontos")} na oficina, <b>esperando a loja buscar</b>.</>, quem: `Quem busca: o apoio de manutenção.` });
    if (r.sem_revisao) itens.push({ texto: <>{pl(r.sem_revisao, "carro", "carros")} do estoque (de {r.estoque}) ainda <b>sem a troca de óleo registrada</b>.</>, quem: `Quem cuida: ${gm}.` });
  }
  const emOrdem = !!r && itens.length === 0;
  return (
    <Card className="border-0 shadow-md dir-grande" data-guia="loja-hoje">
      <CardHeader className="pb-2"><CardTitle className="text-lg flex items-center gap-2"><Sun className="w-5 h-5 text-primary" /> Como está a loja hoje</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {!r ? <Loader2 className="w-6 h-6 animate-spin" /> : emOrdem ? (
          <div className="rounded-xl bg-green-50 border border-green-200 p-4 flex flex-nowrap gap-3 items-start">
            <CircleCheck className="w-7 h-7 text-green-700 shrink-0" />
            <div><div className="text-lg font-semibold text-green-900">Está tudo em ordem.</div><p className="text-[15px] leading-6 text-green-900">Não há nada parado esperando alguém da equipe.</p></div>
          </div>
        ) : (
          <>
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 flex flex-nowrap gap-3 items-start">
              <CircleAlert className="w-7 h-7 text-amber-700 shrink-0" />
              <div><div className="text-lg font-semibold text-amber-900">{pl(itens.length, "ponto pede", "pontos pedem")} atenção da equipe.</div><p className="text-[15px] leading-6 text-amber-900">A senhora não precisa fazer nada: veja abaixo o que é e quem cuida.</p></div>
            </div>
            <ol className="space-y-2">
              {itens.map((it, k) => (
                <li key={k} data-busca-item className={`rounded-lg border p-3 flex flex-nowrap gap-3 ${it.atrasado ? "border-red-200 bg-red-50/60" : "bg-white"}`}>
                  <span className="shrink-0 w-7 h-7 rounded-full bg-amber-100 text-amber-900 font-semibold grid place-items-center text-sm">{k + 1}</span>
                  <div><p className="text-[16px] leading-6 text-slate-900">{it.texto}</p><p className="text-[14px] leading-5 text-slate-600 mt-0.5">{it.quem}</p></div>
                </li>
              ))}
            </ol>
          </>
        )}
        {r && <p className="text-[14px] leading-5 text-muted-foreground">Agora: {pl(r.na_oficina, "carro", "carros")} na oficina, {pl(r.atendimentos_abertos, "atendimento", "atendimentos")} de cliente em andamento e {pl(r.solicitacoes_abertas || 0, "serviço interno", "serviços internos")} em aberto.</p>}
      </CardContent>
    </Card>
  );
}

function Numero({ valor, titulo, explica }: { valor: ReactNode; titulo: string; explica: string }) {
  return (
    <div className="rounded-xl border bg-white p-4">
      <div className="text-3xl font-semibold tabular-nums text-slate-900">{valor}</div>
      <div className="text-[16px] font-medium text-slate-900 mt-1">{titulo}</div>
      <p className="text-[14px] leading-5 text-slate-600">{explica}</p>
    </div>
  );
}

export function NumerosDoPeriodo({ dias, vendas, entregas, nota }: { dias: number; vendas: number | null; entregas: number | null; nota: number | null }) {
  const periodo = dias === 7 ? "nos últimos 7 dias" : dias === 90 ? "nos últimos 3 meses" : "nos últimos 30 dias";
  return (
    <Card className="border-0 shadow-md dir-grande" data-guia="numeros-mes">
      <CardHeader className="pb-2"><CardTitle className="text-lg flex items-center gap-2"><BarChart3 className="w-5 h-5 text-primary" /> Os números {periodo}</CardTitle></CardHeader>
      <CardContent className="grid gap-2.5 sm:grid-cols-3">
        <Numero valor={vendas ?? "—"} titulo="Carros vendidos" explica="Vendas que os vendedores registraram." />
        <Numero valor={entregas ?? "—"} titulo="Entregas conferidas" explica="Clientes que conferiram o carro na entrega e disseram que estava tudo certo." />
        <Numero valor={nota != null ? nota.toFixed(1).replace(".", ",") : "—"} titulo="Nota dos clientes" explica={nota != null ? "De 1 a 5, a nota que os clientes deram ao atendimento." : "Ainda sem notas neste período. Aparece quando os clientes avaliarem o atendimento."} />
      </CardContent>
    </Card>
  );
}

function etapas(gm: string, gg: string): EtapaRoteiro[] {
  return [
    {
      titulo: "Abra a tela uma vez por dia",
      voce: <>Toque no ícone do Co-pilot na tela do celular. A tela abre sozinha, não precisa de senha. De manhã ou no fim da tarde, como a senhora preferir.</>,
    },
    {
      titulo: "Olhe o primeiro quadro",
      voce: <>O quadro <b>Como está a loja hoje</b> diz tudo de uma vez. <b>Verde</b>: está tudo em ordem. <b>Amarelo</b>: tem algo esperando alguém da equipe, e cada linha diz o que é e quem cuida.</>,
    },
    {
      titulo: "Se houver algo em amarelo ou vermelho",
      alerta: true,
      voce: <>A senhora não precisa resolver nada pela tela. Se uma linha ficar parada de um dia para o outro, vale perguntar ao <b>{gg}</b> (gerente geral) ou ao <b>{gm}</b> (gerente de manutenção) o que aconteceu.</>,
    },
    {
      titulo: "Veja os números do período",
      voce: <>Logo abaixo ficam três números: <b>carros vendidos</b>, <b>entregas conferidas</b> pelos clientes e a <b>nota dos clientes</b>. No alto, escolha entre esta semana, este mês ou três meses.</>,
    },
    {
      titulo: "Tem uma dúvida? Pergunte ao Copiloto",
      voce: <>Toque no bonequinho no canto de baixo e escreva a pergunta do seu jeito, como <b>"Quem vendeu mais este mês?"</b>. Ele responde na hora. Aqui a senhora só acompanha: nada do que tocar muda alguma coisa na loja.</>,
    },
  ];
}

export function RoteiroDiretoria({ pessoas }: { pessoas?: Pessoa[] }) {
  const gm = primeiro(pessoas?.find((p) => p.papel === "gerente_manutencao")?.nome) || "gerente de manutenção";
  const gg = primeiro(pessoas?.find((p) => p.papel === "gerente_geral")?.nome) || "gerente geral";
  return (
    <RoteiroRecolhido titulo="Como acompanhar a loja: passo a passo" guia="roteiro-diretoria">
      <Roteiro nome="Passo a passo da diretoria" etapas={etapas(gm, gg)} />
    </RoteiroRecolhido>
  );
}
