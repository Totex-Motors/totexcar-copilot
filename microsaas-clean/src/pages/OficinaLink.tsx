import { useParams } from "react-router-dom";
import { setLinkToken } from "@/hooks/useDealer";
import { LinkShell } from "@/components/link/LinkShell";
import { PreparacaoTab } from "@/components/dealer/PreparacaoTab";
import { OrdensServico } from "@/components/oficina/OrdensServico";
import { ScannerEntrada } from "@/components/oficina/Scanner";
import { CopilotoOficina } from "@/components/cliente/Copiloto";
import { RoteirosOficina } from "@/components/dealer/RoteiroOficina";
import { SolicitacoesInternas } from "@/components/oficina/Solicitacoes";
import { DemandasMotoristas } from "@/components/oficina/Motoristas";
import { FinanciamentoEquipe } from "@/components/dealer/FotosFinanciamento";

// LINK DO GERENTE DE MANUTENÇÃO: /oficina/{token}. Sem login, só a oficina: preparação dos carros do
// estoque (troca de óleo, filtros e km antes da venda), os carros nas oficinas parceiras (ordens de
// serviço) e a agenda de trocas de óleo dos clientes.
export default function OficinaLink() {
  const { token = "" } = useParams();
  setLinkToken(token);
  return <LinkShell token={token} titulo="Oficina">{(me) => <><FinanciamentoEquipe token={token} soPendentes /><DemandasMotoristas /><SolicitacoesInternas /><OrdensServico modo="gerente" depoisDoBloco={<ScannerEntrada modo="gerente" />} /><PreparacaoTab trocasNoFim enviarOficina /><RoteirosOficina nome={me.nome} papel={me.papel} loja={me.loja} /><div className="h-32" aria-hidden="true" /><CopilotoOficina nome={me.nome} papel={me.papel} /></>}</LinkShell>;
}
