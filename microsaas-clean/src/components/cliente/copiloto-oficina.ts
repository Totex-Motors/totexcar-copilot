// Assuntos do Copiloto no LINK DA OFICINA (/oficina/<token>), usado pelo gerente de manutenção e pelo
// apoio de manutenção. Os de rotina valem para os dois; o gerente vê também a parte de gerência.
// Os passos na tela ficam na própria página (rota "."), destacando os blocos marcados com data-guia.
import type { Topico } from "./copiloto-topicos";

const aqui = (guia: string) => `[data-guia="${guia}"]`;
const heroi = 'section[aria-labelledby="heroi-os"]';

export const TOPICOS_OFICINA: Topico[] = [
  {
    id: "visao", titulo: "Como funciona a oficina",
    palavras: ["como funciona", "visao geral", "processo", "comecar", "inicio", "o que faco", "passo a passo", "rotina"],
    resumo: "A regra é: o carro é revisado antes de ser vendido. O caminho de cada carro do estoque é este:",
    passos: [
      "Entrada: passe o scanner (Doutor-IE) e envie o PDF aqui. O sistema lê placa, km, falhas e bateria.",
      "Sem revisão ou com falha: mande o carro para uma oficina parceira, com km e foto do painel.",
      "A oficina confirma a chegada e registra o serviço no link dela. Prazo: 1 dia.",
      "Pronto para buscar: traga o carro e marque \"Carro voltou pra loja\". Se teve reparo, envie o scanner de conferência.",
      "A troca registrada vira a preparação do carro. Na venda, ela é o ponto de partida dos lembretes de óleo do cliente.",
      "Depois da venda, acompanhe em \"Trocas de óleo dos clientes\" quem está chegando na próxima troca.",
      "Quer ver cada etapa com as mensagens que a oficina e o grupo recebem? Abra o \"Roteiro da oficina\", no fim da página.",
    ],
    tour: [
      { rota: ".", seletor: heroi, dica: "O resumo da oficina: quantos carros estão fora, prontos para buscar, com extra para aprovar e atrasados." },
      { rota: ".", seletor: aqui("scanner"), dica: "1. Na entrada do carro, envie aqui o PDF do scanner." },
      { rota: ".", seletor: aqui("os"), dica: "2. Aqui ficam os carros nas oficinas parceiras, do envio até a volta." },
      { rota: ".", seletor: aqui("estoque"), dica: "3. Os carros do estoque e se já têm troca de óleo registrada." },
      { rota: ".", seletor: aqui("trocas-clientes"), dica: "4. Depois da venda: a agenda das próximas trocas de óleo dos clientes." },
      { rota: ".", seletor: aqui("roteiro-oficina"), dica: "E aqui o roteiro completo, etapa por etapa, com as mensagens que a oficina e o grupo recebem." },
    ],
  },
  {
    id: "financiamento", titulo: "Carro financiado: fotos do banco",
    palavras: ["financiamento", "financiado", "banco", "fotos do banco", "nao pode sair", "proposta", "trava", "bloqueado"],
    resumo: "Carro de venda financiada não sai da loja sem as 4 fotos que o banco exige (placa, dianteira, traseira e painel).",
    passos: [
      "Quando há carro financiado sem fotos, aparece no topo o quadro \"Financiamento: fotos do banco\".",
      "O sistema não deixa mandar esse carro para a oficina parceira enquanto faltar foto.",
      "Você mesmo pode resolver: toque em \"Tirar as fotos que faltam\" e fotografe antes de sair com o carro.",
      "Completou as 4, o grupo é avisado e o carro está liberado.",
      "Vale para qualquer saída: oficina, lavagem, funilaria, laudo.",
    ],
    tour: [{ rota: ".", seletor: '[data-guia="financiamento"]', dica: "Os carros financiados sem as fotos do banco. Eles não podem sair da loja." }],
  },
  {
    id: "solicitacoes", titulo: "Solicitações internas",
    palavras: ["solicitacao", "solicitacoes", "pedido", "lavagem", "polimento", "estetica", "martelinho", "funilaria", "mecanica", "eletrica", "injecao", "peca", "pecas", "acessorio", "insulfilm", "agenda", "eu pego", "correria", "comprar", "laudo", "cautelar", "ecv", "vistoria", "aprovar", "aprovacao", "recusar"],
    resumo: "Serviços nos carros da loja, compras e laudos (lavagem, funilaria, peças, cautelar, ECV...) com o prazo de quando tem que estar pronto.",
    passos: [
      "Quem precisa toca em \"Nova solicitação\": escolhe o tipo, o carro, descreve e marca o dia e a hora em que tem que estar pronto.",
      "Pode deixar para \"quem pegar primeiro\" ou já escolher quem vai fazer. O grupo da loja é avisado na hora.",
      "Pedido de vendedor (lavagem, laudo cautelar, ECV...) chega em \"Pedidos para aprovar\": o Lucas ou o Fuji aprova (com prazo e responsável) ou recusa com o motivo. O vendedor acompanha no link dele e o grupo é avisado.",
      "Quem vai fazer a correria (levar, trazer, comprar) toca em \"Eu pego\".",
      "Terminou: \"Concluir\", com o que foi feito e o valor gasto, se teve. O grupo é avisado.",
      "A Agenda mostra primeiro as atrasadas, depois hoje, amanhã e os próximos dias. Em \"Minhas\" ficam só as suas.",
      "Mudou o prazo ou quem faz? \"Alterar\" (quem pediu ou o gerente).",
    ],
    tour: [{ rota: ".", seletor: '[data-guia="solicitacoes"]', dica: "As solicitações internas: a agenda de serviços e compras da equipe." }],
  },
  {
    id: "scanner", titulo: "Scanner na entrada",
    palavras: ["scanner", "doutor", "laudo", "pdf", "falha", "bateria", "codigo de falha", "conferencia"],
    resumo: "O scanner mostra o estado do carro na entrada e depois do reparo. O laudo também vai para o cliente na entrega.",
    passos: [
      "Ligue o Doutor-IE no carro e rode o diagnóstico.",
      "No app do Doutor-IE, exporte o relatório em PDF.",
      "Aqui, deixe marcado \"Entrada do carro\" e toque em \"Enviar relatório do scanner (PDF)\".",
      "O sistema lê placa, km, códigos de falha e teste de bateria.",
      "Com falha: toque em \"Mandar pra oficina\" no laudo. Ele vai junto na ordem de serviço.",
      "Depois do reparo, envie de novo em \"Conferência depois do reparo\": fica o antes e o depois.",
    ],
    tour: [
      { rota: ".", seletor: aqui("scanner"), dica: "Escolha Entrada do carro ou Conferência depois do reparo e envie o PDF do Doutor-IE." },
    ],
  },
  {
    id: "mandar", titulo: "Mandar carro pra oficina",
    palavras: ["mandar", "enviar", "oficina", "levar", "revisao", "troca de oleo", "servico", "os", "ordem de servico"],
    resumo: "O carro sai da loja registrado: oficina, serviço, km e foto do painel. A oficina é avisada no WhatsApp.",
    passos: [
      "Toque em \"Mandar carro pra oficina\" (ou em \"Mandar pra oficina\" no carro, em Carros do estoque).",
      "1. Escolha a oficina parceira.",
      "2. Escolha o carro do estoque e confira a placa no carro.",
      "3. Marque o serviço (troca de óleo, filtros...) e escreva a observação se precisar.",
      "Informe o km do painel na saída e tire a foto do painel com o km aparecendo. Os dois são obrigatórios.",
      "Envie. A oficina recebe no WhatsApp e tem 1 dia para devolver o carro pronto.",
    ],
    tour: [
      { rota: ".", seletor: aqui("os-mandar"), dica: "Comece por aqui: oficina, carro, serviço, km e foto do painel." },
      { rota: ".", seletor: aqui("estoque"), dica: "Ou mande direto pelo carro: em Carros do estoque, toque em Mandar pra oficina." },
    ],
  },
  {
    id: "acompanhar", titulo: "Acompanhar e aprovar extra",
    palavras: ["acompanhar", "status", "a caminho", "na oficina", "pronto", "atrasada", "prazo", "extra", "aprovar", "recusar", "orcamento"],
    resumo: "Cada ordem de serviço mostra onde o carro está e avisa quando algo sai do combinado.",
    passos: [
      "A caminho da oficina → Na oficina → Pronto p/ buscar → Voltou p/ loja.",
      "\"Passou do prazo de 1 dia\" em vermelho: cobre a oficina.",
      "\"Rodou X km entre a loja e a oficina\" em vermelho: o carro andou mais que o caminho. Confira.",
      "Extra pedido pela oficina (algo além do serviço): veja a descrição, o valor e a foto, e toque em Aprovar ou Recusar. A oficina é avisada na hora.",
      "Nada além do pedido é feito sem aprovação.",
    ],
    tour: [
      { rota: ".", seletor: `${aqui("os-extra")}, ${aqui("os")}`, dica: "Pedido de extra aparece em vermelho na ordem de serviço, com Aprovar e Recusar." },
    ],
  },
  {
    id: "voltou", titulo: "Carro voltou pra loja",
    palavras: ["voltou", "buscar", "devolver", "chegou", "concluir pela loja", "cancelar", "nao registrou"],
    resumo: "Quando o carro volta, feche a ordem de serviço. É isso que registra a revisão do carro.",
    passos: [
      "Pronto p/ buscar: traga o carro e toque em \"Carro voltou pra loja\".",
      "Informe o km do painel na volta. Se teve reparo de falha, envie o scanner de conferência.",
      "A oficina não registrou o serviço? Use \"Concluir pela loja\": motivo, km, dados do óleo (viscosidade, litros, norma, marca) e filtros trocados.",
      "Carro não vai mais? \"Cancelar\" a ordem de serviço.",
      "Fechada, a troca vira a preparação do carro e aparece no link do vendedor como revisado.",
    ],
    tour: [
      { rota: ".", seletor: `${aqui("os-acoes")}, ${aqui("os")}`, dica: "Aqui: Carro voltou pra loja, Concluir pela loja ou Cancelar." },
    ],
  },
  {
    id: "preparacao", titulo: "Troca já feita no estoque",
    palavras: ["troca ja feita", "preparacao", "registrar troca", "estoque", "sem registro", "historico", "fora do estoque"],
    resumo: "Se a troca de óleo do carro já foi feita (aqui ou fora), registre: o carro fica revisado.",
    passos: [
      "Em Carros do estoque, \"Sem registro\" mostra só os carros sem troca registrada.",
      "No carro, toque em \"Troca já feita\" e informe data, km, óleo e filtros.",
      "Carro que não está no estoque: \"Carro fora do estoque\".",
      "O Histórico de preparações guarda tudo; toque para corrigir.",
      "Na venda, essa troca vira o ponto de partida dos lembretes de óleo do cliente.",
    ],
    tour: [
      { rota: ".", seletor: aqui("estoque"), dica: "Sem registro mostra os carros sem troca. Toque em Troca já feita no carro." },
      { rota: ".", seletor: aqui("historico"), dica: "Aqui fica o histórico de todas as preparações." },
    ],
  },
  {
    id: "clientes", titulo: "Trocas de óleo dos clientes",
    palavras: ["cliente", "clientes", "agenda", "proxima troca", "atrasada", "venceu", "chegando", "km do cliente"],
    resumo: "A agenda das próximas trocas de óleo de quem comprou na loja, com o km de hoje estimado pelo ritmo de cada um.",
    passos: [
      "\"Para agendar\" mostra quem está Atrasado, Venceu ou Chegando.",
      "O Copiloto já cobra o cliente no WhatsApp; aqui a loja vê quem precisa de oficina.",
      "Cliente fez a troca? Toque no botão da linha dele e informe km e data.",
      "\"Não registra o km\" em vermelho: o cliente ignora os pedidos de foto do painel.",
    ],
    tour: [
      { rota: ".", seletor: aqui("trocas-clientes"), dica: "Para agendar mostra quem está atrasado ou chegando na troca." },
    ],
  },
];

// parte de gerente de manutenção (Lucas): além de toda a rotina acima
export const TOPICOS_OFICINA_GERENTE: Topico[] = [
  {
    id: "posvenda", titulo: "Atendimento do pós-venda",
    palavras: ["pos-venda", "pos venda", "atendimento", "assumir", "cliente reclamou", "garantia", "grupo", "#assumir", "#sair", "fim"],
    resumo: "Quando o cliente precisa da loja, o Copiloto abre um atendimento e avisa o grupo GARANTIA [PÓS-VENDA]. Você é o segundo da escada.",
    passos: [
      "O aviso chega no grupo com a ficha do cliente e o link \"assumir\".",
      "Se o vendedor da venda não assumir em 15 minutos (no horário da loja), passa para você. Depois, para o gerente geral.",
      "Toque no link (ou mande \"#assumir\" e o número ao Copiloto). A partir daí, o que você escreve ao Copiloto vai para o cliente com o seu nome.",
      "O cliente escreveu e você não respondeu em 1 hora? O Copiloto te lembra e avisa o grupo.",
      "Resolvido: mande \"fim\". O cliente dá uma nota de 1 a 5 para o atendimento.",
      "Não é com você? Mande \"#sair\" e o atendimento volta para o grupo.",
      "O \"Roteiro do gerente\", no fim da página, mostra cada etapa com as mensagens do grupo, as suas e as do cliente.",
    ],
    tour: [
      { rota: ".", seletor: aqui("roteiro-gerente"), dica: "O roteiro do gerente: do aviso no grupo até o fim do atendimento, com as mensagens reais." },
    ],
    autoExemplo: true,
    exemplo: [
      { de: "copiloto", texto: "Atendimento #12 passou para você: Ana, Polo 2024. Luz no painel. Responda #assumir 12 para assumir." },
      { de: "voce", texto: "#assumir 12" },
      { de: "copiloto", texto: "Você assumiu o #12. O que escrever aqui vai para a Ana com o seu nome." },
      { de: "voce", texto: "Ana, consegue trazer o carro amanhã às 9h?" },
    ],
  },
  {
    id: "sem-revisao", titulo: "Carro vendido sem revisão",
    palavras: ["sem revisao", "vendido", "vendedor", "ja vendido", "entrega", "antes da entrega", "luz de alerta"],
    resumo: "O vendedor vê o aviso \"Sem revisão registrada: avise o gerente de manutenção\". Aí é com você: o carro só deve ser entregue revisado.",
    passos: [
      "Carro vendido sem revisão é prioridade: mande para a oficina na hora. A ordem de serviço mostra a etiqueta \"Já vendido\".",
      "Se a troca já foi feita, registre em \"Troca já feita\" para o vendedor ver o carro como revisado.",
      "Na entrega, o cliente manda a foto do painel: luz de alerta acesa avisa o grupo na hora.",
      "Laudo do scanner com falha também chega ao cliente na entrega. Resolva antes.",
    ],
    tour: [
      { rota: ".", seletor: aqui("estoque"), dica: "Sem registro: carros sem troca. Os vendidos são prioridade." },
      { rota: ".", seletor: aqui("os"), dica: "Vendidos aparecem com a etiqueta Já vendido na ordem de serviço." },
    ],
  },
  {
    id: "equipe", titulo: "Cobrar a equipe da oficina",
    palavras: ["equipe", "cobrar", "jorginho", "leo", "apoio", "gerencia", "gerente", "controle", "atrasado", "pendencia"],
    resumo: "O que conferir todo dia para a oficina andar no prazo (o apoio de manutenção usa este mesmo link):",
    passos: [
      "No resumo do topo: Pronto p/ buscar (alguém precisa ir buscar), Extra p/ aprovar (decisão sua) e Passou do prazo (cobrar a oficina).",
      "Ordem de serviço com \"Rodou X km entre a loja e a oficina\": confira com quem levou o carro.",
      "Carros do estoque \"Sem registro\": nenhum deve ser vendido assim.",
      "Laudo do scanner com falha ainda sem ordem de serviço: mande para a oficina.",
      "Trocas de óleo de clientes atrasadas: veja se precisam de indicação de oficina.",
    ],
    tour: [
      { rota: ".", seletor: heroi, dica: "Pronto p/ buscar, Extra p/ aprovar e Passou do prazo: o que cobrar hoje." },
      { rota: ".", seletor: aqui("os"), dica: "Confira os alertas em vermelho em cada ordem de serviço." },
      { rota: ".", seletor: aqui("estoque"), dica: "Nenhum carro deve ser vendido Sem registro." },
    ],
  },
];

export function acharTopicoEm(lista: Topico[]) {
  return (texto: string): Topico | null => {
    const t = texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    let melhor: { t: Topico; n: number } | null = null;
    for (const topico of lista) {
      const n = topico.palavras.reduce((s, p) => s + (t.includes(p) ? (p.length > 5 ? 2 : 1) : 0), 0);
      if (n > 0 && (!melhor || n > melhor.n)) melhor = { t: topico, n };
    }
    return melhor ? melhor.t : null;
  };
}
