import { Roteiro, RoteiroRecolhido, type EtapaRoteiro } from "./Roteiro";

// ROTEIRO DO GERENTE GERAL (/gerencia/<token>): a rotina de acompanhamento da loja inteira e o que
// cobrar de cada pessoa. As mensagens seguem o que o sistema manda de verdade (pós-venda e oficina).

function etapas(): EtapaRoteiro[] {
  return [
    {
      titulo: "De manhã: a operação agora",
      voce: <>Abra o link e olhe <b>A operação agora</b>. Os números em <b>amarelo</b> pedem ação hoje: atendimento sem ninguém, ordem de serviço atrasada, extra para aprovar, carro pronto para buscar e estoque sem revisão.</>,
      loja: <>Cada número amarelo tem um dono: atendimento é do vendedor e do gerente de manutenção; oficina, extra e revisão são do Lucas.</>,
    },
    {
      titulo: "Atendimento do cliente: você é o último da escada",
      alerta: true,
      voce: <>Quando o cliente precisa da loja, o atendimento vai primeiro para o <b>vendedor da venda</b>; se ninguém assumir em 15 minutos, passa para o <b>gerente de manutenção</b>; depois, <b>para você</b>. Chegou a sua vez: assuma ou cobre quem deveria.</>,
      tela: { rotulo: "No seu WhatsApp (exemplo)", falas: [
        { de: "outro", texto: <>⏰ Atendimento #12 sem resposta há 30 min e passou pra você:<br />Ana · Polo 2024 · Garantia / defeito<br /><br />Responda <b>#assumir 12</b> para assumir.</> },
        { de: "eu", texto: <>#assumir 12</> },
      ] },
      loja: <>Resolvido, mande "fim": o cliente dá uma nota de 1 a 5, que aparece no topo desta tela.</>,
    },
    {
      titulo: "Vendedores: o processo de cada venda",
      voce: <>No <b>Placar do processo</b>, cada venda tem 6 etapas: vendedor marcado, carro revisado, etiqueta, cliente ativou, checklist de entrega e pedido de avaliação no Google. Abaixo de 70% (vermelho), veja em <b>Vendas</b> a etapa que faltou e cobre o vendedor.</>,
      loja: <>Em <b>Vendedores</b>, quem está "sem link" ainda não cadastra a venda pelo celular: peça o link dele no painel da loja.</>,
    },
    {
      titulo: "Manutenção: carro revisado antes da venda",
      voce: <>Em <b>Manutenção</b> você vê o que o Lucas, o Jorginho e o Leo registraram: carros enviados e buscados, trocas, scanners e atendimentos. <b>Estoque sem revisão</b> alto quer dizer carro pronto para vender sem troca de óleo registrada.</>,
      tela: { rotulo: "No grupo da loja (exemplo)", falas: [
        { de: "outro", texto: <>⏰ <b>OS #40 passou do prazo</b>: Polo (ABC1D23) está com a <b>Oficina Centro</b> há 27h e ainda não registrou o serviço. Prazo: 24h.</> },
      ] },
    },
    {
      titulo: "Oficinas parceiras: prazo e extras",
      voce: <>Em <b>Oficinas parceiras</b>, veja quantos carros cada uma tem, os atrasados (prazo de 1 dia) e os extras pedidos. Nenhum extra é feito sem aprovação: quem aprova é o gerente de manutenção. Oficina que atrasa sempre é conversa sua com ela.</>,
    },
    {
      titulo: "Entrega: o cliente confere o carro",
      voce: <>Em <b>Checklists de entrega</b>, cada entrega aparece com o que o cliente confirmou no celular. <b>Problema apontado</b> é prioridade: o carro não devia ter saído assim. Veja com o vendedor e o Lucas.</>,
      tela: { rotulo: "No grupo da loja (exemplo)", falas: [
        { de: "outro", texto: <>⚠️ <b>Problema apontado na entrega</b><br />Ana · Polo 2024 · vendedor Alex<br />O cliente tocou em "Tem problema" no checklist. Resolver antes do carro sair.</> },
      ] },
    },
    {
      titulo: "Fim da semana: o fechamento",
      voce: <>Troque para <b>7 dias</b> no topo e compare: vendas por vendedor, % do processo, nota dos clientes, oportunidades abertas e trocas de óleo dos clientes chegando. É a pauta da reunião com a equipe.</>,
    },
  ];
}

export function RoteiroGerencia() {
  return (
    <RoteiroRecolhido titulo="Roteiro do gerente geral: a rotina e o que cobrar de cada um" guia="roteiro-gerencia">
      <Roteiro nome="Roteiro do gerente geral" etapas={etapas()} />
    </RoteiroRecolhido>
  );
}
