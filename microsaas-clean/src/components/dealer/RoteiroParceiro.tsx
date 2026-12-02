import { Roteiro, RoteiroRecolhido, type EtapaRoteiro } from "./Roteiro";

// ROTEIRO DA OFICINA PARCEIRA (/parceiro/<token>): do aviso da ordem de serviço até a loja buscar o carro.
// As mensagens seguem o que o sistema manda de verdade (_shared/oficina.ts).

function etapas(loja: string, oficina: string): EtapaRoteiro[] {
  return [
    {
      titulo: "A ordem de serviço chega",
      voce: <>Quando a loja manda um carro, você recebe a ordem de serviço no WhatsApp com o carro, o serviço pedido e o <b>link desta tela</b>. Guarde o link: é por ele que você registra tudo.</>,
      tela: { rotulo: "No seu WhatsApp (exemplo)", falas: [
        { de: "outro", texto: <><b>Ordem de serviço #40</b> · {loja}<br /><br />O <b>Polo (ABC1D23)</b> está indo para a {oficina}.<br />Serviço pedido: troca de óleo e filtro<br /><br />Quando o carro chegar, abra o link e confirme a chegada (km + foto do painel). No fim, registre o serviço por lá.</> },
        { de: "outro", anexo: { icone: "link", texto: "Link da oficina" } },
      ] },
      loja: <>Na primeira ordem de serviço, chega também o guia da oficina parceira em PDF.</>,
    },
    {
      titulo: "Recebi o carro",
      voce: <>Com o carro na oficina, toque em <b>Recebi o carro</b>, no bloco Chegando. Confira a placa, informe o <b>km do painel</b> e tire a <b>foto do painel</b> com o km aparecendo. Toque em <b>Confirmar chegada</b>.</>,
      tela: { rotulo: "No grupo da loja (exemplo)", falas: [
        { de: "outro", texto: <><b>OS #40</b>: a {oficina} recebeu o Polo com 48.212 km (+12 km desde a saída).</> },
      ] },
      loja: <>Se o km da chegada estiver mais de 50 km acima do da saída, a loja recebe um alerta.</>,
    },
    {
      titulo: "Faça o serviço pedido",
      voce: <>O carro vai para <b>Na oficina</b>. Faça só o que está pedido na ordem de serviço. Se a loja passou o scanner e encontrou falhas, elas aparecem no cartão do carro em <b>Scanner da loja: falhas pra corrigir</b>.</>,
      tela: { rotulo: "No cartão do carro, nesta tela (exemplo)", falas: [
        { de: "outro", texto: <><b>OS #40 · Polo</b> ABC1D23<br />Troca de óleo e filtro<br />Scanner da loja: 2 falhas pra corrigir</> },
      ] },
    },
    {
      titulo: "Encontrou algo além do pedido",
      alerta: true,
      voce: <>Achou outra coisa para fazer? <b>Não faça sem aprovação.</b> Toque em <b>Encontrei algo além do pedido</b>, descreva, tire uma foto (obrigatória), informe o valor e toque em <b>Pedir aprovação</b>. Espere a resposta.</>,
      tela: { rotulo: "No seu WhatsApp (exemplo)", falas: [
        { de: "outro", texto: <><b>OS #40</b>: o extra no Polo foi <b>APROVADO</b> pela loja. Pode fazer:<br />"Pastilhas de freio dianteiras"</> },
      ] },
      loja: <>O gerente de manutenção recebe o pedido com a foto e o valor e decide. Se for recusado, a mensagem diz "RECUSADO... Não fazer".</>,
    },
    {
      titulo: "Registrar o serviço feito",
      voce: <>Toque em <b>Registrar o serviço feito</b> e preencha:<ul className="list-disc pl-4 mt-1 space-y-0.5">
        <li><b>km do painel</b></li>
        <li>óleo: <b>viscosidade, litros, norma e marca</b>; filtros trocados</li>
        <li>o que foi feito (obrigatório se houve outro serviço)</li>
        <li><b>foto do painel</b> e <b>foto da etiqueta de troca de óleo</b> no para-brisa</li>
        <li>valor e foto da nota (opcionais)</li>
        <li>scanner depois do reparo, se havia falha</li>
      </ul></>,
      tela: { rotulo: "No grupo da loja (exemplo)", falas: [
        { de: "outro", texto: <><b>OS #40 pronta</b> na {oficina}: Polo · 48.230 km<br />Óleo: 5W30, 4 L<br />Filtros: óleo<br />Fotos do painel e da etiqueta no link da oficina. Gerente: buscar o carro e confirmar a volta.</> },
      ] },
    },
    {
      titulo: "Prazo de 1 dia",
      alerta: true,
      voce: <>Cada carro tem <b>24 horas</b> para ser recebido e registrado. Passou disso, você recebe um lembrete e a loja também é avisada.</>,
      tela: { rotulo: "No seu WhatsApp (exemplo)", falas: [
        { de: "outro", texto: <><b>OS #40</b> (Polo) passou do prazo de 24h: o serviço ainda não foi registrado. Registre pelo link da oficina, por favor.</> },
      ] },
    },
    {
      titulo: "A loja busca o carro",
      voce: <>Depois do registro, o carro fica em <b>Serviços feitos</b>. A loja busca e confirma a volta. Em <b>Ver detalhes</b> você consulta tudo o que foi registrado.</>,
      tela: { rotulo: "No link do vendedor da loja (exemplo)", falas: [
        { de: "outro", texto: <>Polo Track 2024 · ABC1D23<br /><b>Revisado em 02/12</b> · 48.230 km</> },
      ] },
      loja: <>O seu registro vira a revisão do carro. Quando ele for vendido, a troca de óleo que você fez é o ponto de partida dos lembretes do cliente.</>,
    },
  ];
}

export function RoteiroParceiro({ loja, oficina }: { loja?: string | null; oficina?: string | null }) {
  return (
    <RoteiroRecolhido titulo="Roteiro da oficina parceira: da ordem de serviço ao carro pronto" guia="roteiro-parceiro">
      <Roteiro nome="Roteiro da oficina parceira" etapas={etapas(loja || "loja", oficina || "sua oficina")} />
    </RoteiroRecolhido>
  );
}
