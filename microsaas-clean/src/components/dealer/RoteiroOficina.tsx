import { Roteiro, RoteiroRecolhido, type EtapaRoteiro } from "./Roteiro";

// ROTEIROS DO LINK DA OFICINA: a rotina do carro do estoque, do scanner até a volta (gerente e apoio de
// manutenção) e a parte de gerente (atendimento do pós-venda e cobrança da equipe).
// As mensagens seguem o que o sistema manda de verdade: _shared/oficina.ts e _shared/posvenda.ts.

const OFICINA = "Auto Mecânica Exemplo";

function etapasOficina(loja: string, eu: string): EtapaRoteiro[] {
  return [
    {
      titulo: "Scanner na entrada do carro",
      voce: <>Ligue o <b>Doutor-IE</b> no carro, exporte o relatório em PDF e envie em <b>Entrada do carro</b>, no bloco do scanner. O sistema lê placa, km, falhas e bateria.</>,
      tela: { rotulo: "No grupo da loja (exemplo, quando há falha)", falas: [
        { de: "outro", texto: <><b>Scanner de entrada</b>: Polo (ABC1D23) com 2 falhas. Gerente de manutenção: mandar pra oficina.</> },
      ] },
      loja: <>Laudo sem falha não gera aviso. Com falha, o laudo já sai pronto para ir junto na ordem de serviço.</>,
    },
    {
      titulo: "Mandar o carro para a oficina",
      voce: <>Toque em <b>Mandar carro pra oficina</b>: escolha a oficina, o carro (confira a placa no carro), o serviço, o <b>km do painel</b> e tire a <b>foto do painel</b>. Os dois últimos são obrigatórios.</>,
      tela: { rotulo: "No WhatsApp da oficina parceira (exemplo)", falas: [
        { de: "outro", texto: <><b>Ordem de serviço #40</b> · {loja}<br /><br />O <b>Polo (ABC1D23)</b> está indo para a {OFICINA}.<br />Serviço pedido: troca de óleo e filtro<br /><br />Quando o carro chegar, abra o link e confirme a chegada (km + foto do painel). No fim, registre o serviço por lá.</> },
        { de: "outro", anexo: { icone: "link", texto: "Link da oficina" } },
      ] },
      loja: <>O grupo recebe "OS #40: Polo enviado para a {OFICINA} (troca de óleo) · saiu com 48.200 km · por {eu}. Prazo: 24h".</>,
    },
    {
      titulo: "A oficina recebe o carro",
      voce: <>Leve o carro. Na chegada, a oficina confirma no link dela com o km e a foto do painel. A ordem de serviço passa para <b>Na oficina</b>.</>,
      tela: { rotulo: "No grupo da loja (exemplo)", falas: [
        { de: "outro", texto: <><b>OS #40</b>: a {OFICINA} recebeu o Polo com 48.212 km (+12 km desde a saída).</> },
      ] },
      loja: <>Se o carro rodar mais de 50 km entre a loja e a oficina, o aviso sai com alerta e a ordem de serviço fica em vermelho.</>,
    },
    {
      titulo: "Extra pedido pela oficina",
      alerta: true,
      voce: <>Se a oficina encontrar algo além do pedido, aparece em vermelho na ordem de serviço, com descrição, valor e foto. <b>Aprovar ou Recusar</b> é decisão do gerente de manutenção. Nada além do pedido é feito sem aprovação.</>,
      tela: { rotulo: "No WhatsApp da oficina parceira (exemplo)", falas: [
        { de: "outro", texto: <><b>OS #40</b>: o extra no Polo foi <b>APROVADO</b> pela loja. Pode fazer:<br />"Pastilhas de freio dianteiras"</> },
      ] },
      loja: <>O grupo recebe "a {OFICINA} encontrou algo além do pedido no Polo", com o valor.</>,
    },
    {
      titulo: "Serviço pronto: buscar o carro",
      voce: <>A oficina registra o serviço no link dela (óleo, filtros, km e fotos). A ordem de serviço fica <b>Pronto p/ buscar</b>: vá buscar o carro.</>,
      tela: { rotulo: "No grupo da loja (exemplo)", falas: [
        { de: "outro", texto: <><b>OS #40 pronta</b> na {OFICINA}: Polo · 48.230 km<br />Óleo: 5W30, 4 L<br />Filtros: óleo<br />Fotos do painel e da etiqueta no link da oficina. Gerente: buscar o carro e confirmar a volta.</> },
      ] },
    },
    {
      titulo: "Carro voltou pra loja",
      voce: <>Com o carro na loja, toque em <b>Carro voltou pra loja</b> e informe o km da volta. Se teve reparo de falha, envie o <b>scanner de conferência</b>. Se a oficina não registrou, use <b>Concluir pela loja</b>.</>,
      tela: { rotulo: "No link do vendedor (exemplo)", falas: [
        { de: "outro", texto: <>Polo Track 2024 · ABC1D23<br /><b>Revisado em 02/12</b> · 48.230 km</> },
      ] },
      loja: <>O grupo recebe "OS #40: Polo voltou da {OFICINA} com 48.240 km (+10 km na volta) · recebido por {eu}". A troca vira a preparação do carro.</>,
    },
    {
      titulo: "Passou do prazo",
      alerta: true,
      voce: <>Ordem de serviço com mais de 24h aparece com <b>Passou do prazo</b> em vermelho. Cobre a oficina e avise o gerente.</>,
      tela: { rotulo: "No WhatsApp da oficina parceira (exemplo)", falas: [
        { de: "outro", texto: <><b>OS #40</b> (Polo) passou do prazo de 24h: o serviço ainda não foi registrado. Registre pelo link da oficina, por favor.</> },
      ] },
      loja: <>O grupo também recebe o aviso de prazo estourado.</>,
    },
    {
      titulo: "Troca já feita e carros sem registro",
      voce: <>Troca de óleo feita sem passar pela oficina parceira? Em <b>Carros do estoque</b>, toque em <b>Troca já feita</b> e informe data, km, óleo e filtros. O filtro <b>Sem registro</b> mostra os que faltam: nenhum deve ser vendido assim.</>,
      tela: { rotulo: "No link do vendedor (exemplo)", falas: [
        { de: "outro", texto: <>Fiat Mobi Like 2021 · DEF2G34<br /><b>Sem revisão registrada.</b> A revisão é antes da venda: avise o gerente de manutenção.</> },
      ] },
    },
    {
      titulo: "Depois da venda: trocas dos clientes",
      voce: <>Em <b>Trocas de óleo dos clientes</b>, "Para agendar" mostra quem está atrasado ou chegando. O Copiloto já cobra o cliente; registre aqui a troca feita na loja.</>,
      tela: { rotulo: "No WhatsApp do cliente (exemplo)", falas: [
        { de: "outro", texto: <>A troca de óleo do Polo está chegando (pela minha conta, faltam ~500 km). Me manda uma foto do painel com o km pra eu confirmar certinho?</> },
        { de: "eu", anexo: { icone: "foto", texto: "Foto do painel" } },
      ] },
    },
  ];
}

function etapasGerente(loja: string, eu: string): EtapaRoteiro[] {
  return [
    {
      titulo: "O cliente precisa da loja",
      voce: <>O Copiloto atende primeiro. Quando o cliente precisa de gente (garantia, defeito, documentação, reclamação ou nota baixa na pesquisa), ele abre um atendimento e avisa o grupo <b>GARANTIA [PÓS-VENDA]</b>.</>,
      tela: { rotulo: "No grupo GARANTIA [PÓS-VENDA] (exemplo)", falas: [
        { de: "outro", texto: <><b>Atendimento #12</b><br />Ana · Polo 2024 · ABC1D23<br />Garantia / defeito · prioridade média<br />Luz de injeção acesa depois de 3 dias.<br />Assumir: toque no link</> },
      ] },
    },
    {
      titulo: "Passou para você",
      voce: <>Se o vendedor da venda não assumir em <b>15 minutos</b> (no horário da loja), o atendimento passa para você. Depois de você, vai para o gerente geral.</>,
      tela: { rotulo: "No seu WhatsApp, pelo Copiloto (exemplo)", falas: [
        { de: "outro", texto: <>Atendimento #12 sem resposta há 15 min e passou pra você:<br />Ana · Polo 2024 · Garantia / defeito<br /><br />Responda <b>#assumir 12</b> para assumir.</> },
        { de: "eu", texto: "#assumir 12" },
      ] },
    },
    {
      titulo: "Você conversa com o cliente",
      voce: <>Depois de assumir, o que você escreve ao Copiloto vai para o cliente <b>com o seu nome</b>, e o que ele responde volta para você. Pode mandar foto, áudio e vídeo.</>,
      tela: { rotulo: "No WhatsApp do cliente (exemplo)", falas: [
        { de: "outro", texto: <>{eu}, da {loja}, vai continuar seu atendimento por aqui mesmo. Pode falar com ele nesta conversa.</> },
        { de: "outro", texto: <><b>{eu} ({loja}):</b> Ana, consegue trazer o carro amanhã às 9h?</> },
        { de: "eu", texto: "Consigo sim" },
      ] },
    },
    {
      titulo: "Cliente esperando: lembrete",
      alerta: true,
      voce: <>Se o cliente escrever e você não responder em <b>1 hora</b> de expediente, o Copiloto te lembra e avisa o grupo. Responda pelo próprio Copiloto.</>,
      tela: { rotulo: "No seu WhatsApp, pelo Copiloto (exemplo)", falas: [
        { de: "outro", texto: <>Ana (#12) está esperando sua resposta há 60 min:<br />"Que horas posso levar?"<br /><br />Responda aqui mesmo. Se não for com você, envie <b>#sair</b> que eu devolvo pro grupo.</> },
      ] },
    },
    {
      titulo: "Resolvido: fim",
      voce: <>Resolvido, mande <b>fim</b>. O atendimento fecha e o cliente dá uma nota de 1 a 5. Não é com você? Mande <b>#sair</b> e ele volta para o grupo. Parado 48h com a última palavra da loja, fecha sozinho.</>,
      tela: { rotulo: "No WhatsApp do cliente (exemplo)", falas: [
        { de: "outro", texto: <>Seu atendimento com {eu} foi encerrado.<br /><br />Ficou resolvido? Me responda com uma nota de <b>1 a 5</b> (5 = excelente).</> },
        { de: "eu", texto: "5" },
      ] },
    },
    {
      titulo: "Rotina de gerente: o que cobrar",
      voce: <><ul className="list-disc pl-4 space-y-1">
        <li><b>Pronto p/ buscar</b>: alguém da equipe precisa ir buscar.</li>
        <li><b>Extra p/ aprovar</b>: decisão sua, no mesmo dia.</li>
        <li><b>Passou do prazo</b>: cobre a oficina.</li>
        <li><b>Rodou km a mais</b> entre a loja e a oficina: confira com quem levou.</li>
        <li><b>Sem registro</b> em Carros do estoque: nenhum deve ser vendido assim. Vendido sem revisão é prioridade.</li>
        <li><b>Laudo com falha</b> sem ordem de serviço: mande para a oficina.</li>
      </ul></>,
      loja: <>Os números do topo da tela (carros na oficina, prontos, extras e atrasados) mostram isso de uma vez.</>,
    },
  ];
}

export function RoteirosOficina({ nome, papel, loja }: { nome?: string | null; papel?: string | null; loja?: string | null }) {
  const eu = String(nome || "Você").trim().split(/\s+/)[0];
  const l = loja || "loja";
  return (
    <div className="space-y-4">
      <RoteiroRecolhido titulo="Roteiro da oficina: do scanner à volta do carro" guia="roteiro-oficina">
        <Roteiro nome="Roteiro da oficina" etapas={etapasOficina(l, eu)} />
      </RoteiroRecolhido>
      {papel === "gerente_manutencao" && (
        <RoteiroRecolhido titulo="Roteiro do gerente: pós-venda e cobrança da equipe" guia="roteiro-gerente">
          <Roteiro nome="Roteiro do gerente" etapas={etapasGerente(l, eu)} />
        </RoteiroRecolhido>
      )}
    </div>
  );
}
