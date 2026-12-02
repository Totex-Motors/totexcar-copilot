// Assuntos do Copiloto no LINK DA GERÊNCIA (/gerencia/<token>), do gerente geral: a visão da operação
// inteira e o que cobrar de cada pessoa. Os passos na tela ficam na própria página (rota ".").
import type { Topico } from "./copiloto-topicos";

const aqui = (guia: string) => `[data-guia="${guia}"]`;

export const TOPICOS_GERENCIA: Topico[] = [
  {
    id: "visao", titulo: "Como usar esta tela",
    palavras: ["como funciona", "como usar", "visao", "comecar", "inicio", "o que faco", "passo a passo", "rotina", "tela"],
    resumo: "Esta tela é a loja inteira no celular: o que está pendente agora e o que cada pessoa da equipe fez.",
    passos: [
      "No topo, escolha o período: 7, 30 ou 90 dias.",
      "A operação agora: números em amarelo pedem ação hoje.",
      "Vendedores, Manutenção e Oficinas parceiras: o que cada um fez no período.",
      "Placar e Vendas: as 6 etapas do processo em cada venda.",
      "Use a lupa no topo para achar uma placa, um carro ou uma pessoa. O menu ☰ leva direto a cada parte.",
    ],
    tour: [
      { rota: ".", seletor: 'section[aria-labelledby="heroi-gerencia"]', dica: "O processo cumprido nas vendas do período, as entregas conferidas e a nota dos clientes." },
      { rota: ".", seletor: aqui("operacao"), dica: "A operação agora: o que está pendente na loja. Amarelo pede ação hoje." },
      { rota: ".", seletor: aqui("equipe-vendas"), dica: "Cada vendedor: vendas do período, atendimentos e oportunidades em aberto." },
      { rota: ".", seletor: aqui("equipe-manutencao"), dica: "Lucas, Jorginho e Leo: carros enviados e buscados, trocas, scanners e atendimentos." },
      { rota: ".", seletor: aqui("placar"), dica: "O placar do processo por vendedor. Abaixo de 70% fica vermelho." },
      { rota: ".", seletor: aqui("roteiro-gerencia"), dica: "E aqui a sua rotina, etapa por etapa, com as mensagens que você recebe." },
    ],
  },
  {
    id: "conversas", titulo: "Conversas guardadas",
    palavras: ["conversa", "conversas", "crm", "historico", "grupo", "mensagem", "mensagens", "transcricao", "o que falaram", "colaborador"],
    resumo: "Tudo o que passa pelo sistema fica guardado em Conversas, em três partes:",
    passos: [
      "Clientes: cada conversa de cliente com a equipe pelo Co-pilot. Toque para ler a conversa inteira, com quem atendeu e a nota.",
      "Equipe: o que cada colaborador atendeu, quanto demora para assumir, a nota média e a participação no grupo. Toque no nome para ver as conversas dele.",
      "Grupo da loja: o histórico das mensagens do grupo, com busca por placa, nome ou assunto.",
      "A conversa particular do cliente com o assistente não aparece: é privada. O WhatsApp pessoal de cada um também não é lido.",
      "Para ficar registrado, o atendimento precisa ser assumido pelo Co-pilot (link \"assumir\" do grupo), e não pelo WhatsApp pessoal.",
    ],
    tour: [{ rota: ".", seletor: '[data-guia="conversas"]', dica: "As conversas guardadas: clientes, equipe e grupo da loja." }],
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
    id: "cobrar", titulo: "O que cobrar de cada um",
    palavras: ["cobrar", "cobranca", "equipe", "vendedor", "lucas", "jorginho", "leo", "manutencao", "quem", "responsavel"],
    resumo: "Cada pendência tem um dono. Antes de cobrar, veja de quem é:",
    passos: [
      "Atendimento sem ninguém: primeiro o vendedor da venda, depois o gerente de manutenção.",
      "Ordem de serviço atrasada, extra para aprovar, carro pronto para buscar: gerente de manutenção.",
      "Estoque sem revisão: gerente de manutenção (o carro tem que ser revisado antes da venda).",
      "Venda com etapa faltando (etiqueta, ativação, checklist, Google): o vendedor da venda.",
      "Vendedor \"sem link\": peça o link dele no painel da loja e mande só para ele.",
    ],
    tour: [
      { rota: ".", seletor: aqui("operacao"), dica: "Comece pelos números em amarelo." },
      { rota: ".", seletor: aqui("vendas-gerencia"), dica: "Em cada venda, a etapa em vermelho é a que faltou." },
    ],
  },
  {
    id: "atendimento", titulo: "Atendimento chegou para mim",
    palavras: ["atendimento", "assumir", "#assumir", "pos-venda", "pos venda", "cliente", "escada", "reclamacao", "garantia", "fim"],
    resumo: "Você é o último da escada do pós-venda: vendedor, gerente de manutenção e depois você.",
    passos: [
      "Ninguém assumiu a tempo? O Copiloto te manda a ficha do cliente no WhatsApp.",
      "Responda \"#assumir\" e o número do atendimento. O que você escrever vai para o cliente com o seu nome.",
      "Resolvido: mande \"fim\". O cliente dá uma nota de 1 a 5.",
      "Não vai atender? Cobre quem deveria ter assumido: o nome aparece em Atendimentos em andamento.",
    ],
    tour: [{ rota: ".", seletor: aqui("atendimentos"), dica: "Os atendimentos em andamento: com quem está e há quanto tempo." }],
    autoExemplo: true,
    exemplo: [
      { de: "copiloto", texto: "⏰ Atendimento #12 sem resposta há 30 min e passou pra você: Ana · Polo 2024 · Garantia / defeito. Responda #assumir 12 para assumir." },
      { de: "voce", texto: "#assumir 12" },
      { de: "copiloto", texto: "Você assumiu o #12. O que escrever aqui vai para a Ana com o seu nome." },
    ],
  },
  {
    id: "processo", titulo: "As 6 etapas da venda",
    palavras: ["processo", "etapas", "placar", "porcentagem", "%", "etiqueta", "ativou", "checklist", "google", "revisado"],
    resumo: "Cada venda vale 100% quando cumpre as 6 etapas:",
    passos: [
      "Vendedor: a venda foi cadastrada no nome dele.",
      "Revisado: o carro tinha troca de óleo registrada.",
      "Etiqueta: a etiqueta do Co-pilot foi colada no carro.",
      "Ativou: o cliente escaneou a etiqueta e ativou no WhatsApp.",
      "Checklist: o cliente conferiu o carro na entrega e tocou em Tudo certo.",
      "Google: o cliente recebeu o pedido de avaliação.",
    ],
    tour: [{ rota: ".", seletor: aqui("placar"), dica: "A média das 6 etapas de cada vendedor." }],
  },
  {
    id: "oficina", titulo: "Oficinas e revisão do estoque",
    palavras: ["oficina", "parceira", "atrasada", "atraso", "prazo", "extra", "revisao", "estoque", "oleo", "scanner"],
    resumo: "Todo carro é revisado antes de ser vendido. As oficinas parceiras têm 1 dia de prazo.",
    passos: [
      "Em Oficinas parceiras: carros em cada uma, atrasados e extras pedidos.",
      "Nenhum extra é feito sem aprovação do gerente de manutenção.",
      "Ordens de serviço: o caminho de cada carro, do envio até a volta para a loja.",
      "Trocas de óleo dos clientes: quem está chegando na próxima troca (oportunidade de retorno à loja).",
    ],
    tour: [
      { rota: ".", seletor: aqui("equipe-oficinas"), dica: "Cada oficina parceira: carros, atrasos e extras." },
      { rota: ".", seletor: aqui("os"), dica: "As ordens de serviço, do envio até a volta." },
    ],
  },
];
