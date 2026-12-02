// Assuntos que o Copiloto explica no app. Texto curto, em passos, sempre com o caminho no app
// (tour: telas e elementos que ele destaca, um por vez) e, quando faz sentido, o atalho pelo WhatsApp.
// "exemplo" é uma conversa de demonstração (ilustrativa, marcada como exemplo na tela).

export type PassoTela = { rota: string; seletor: string; dica: string };
export type FalaExemplo = { de: "voce" | "copiloto"; texto: string; anexo?: string };
export type Topico = {
  id: string;
  titulo: string;        // o que aparece no atalho
  palavras: string[];    // para achar o assunto no que a pessoa digitou (sem acento, minúsculas)
  resumo: string;
  passos: string[];
  tour?: PassoTela[];    // passo a passo na tela: o Copiloto leva até cada ponto e destaca, em sequência
  whats?: string;        // mensagem pronta para o WhatsApp do Copiloto
  exemplo?: FalaExemplo[];
  autoExemplo?: boolean;  // mostra o exemplo sozinho (e o passo a passo na tela fica no botão)
};

export const WHATS_COPILOTO = "5511963786699";

export const TOPICOS: Topico[] = [
  {
    id: "gasto", titulo: "Registrar um gasto",
    palavras: ["gasto", "gastos", "cupom", "nota", "abastec", "combustivel", "gasolina", "etanol", "lancar", "registrar", "despesa", "consumo", "km/l"],
    resumo: "O jeito mais rápido é pelo WhatsApp: mande a foto do cupom e eu lanço para você.",
    passos: [
      "Tire a foto do cupom ou da nota.",
      "Mande no WhatsApp do Copiloto. Pode ser áudio ou texto também.",
      "No abastecimento, mande junto a foto do painel com o km: assim calculo o consumo.",
      "Tudo aparece em Custo do carro, aqui no app.",
    ],
    tour: [
      { rota: "/", seletor: "a[href=\"/custo\"]", dica: "Toque em Custo do carro." },
      { rota: "/custo", seletor: "section[aria-labelledby=\"heroi-custo\"], .mg .stack > *", dica: "Aqui fica o custo por km e quanto o carro já custou, com cada grupo de gasto." },
      { rota: "/custo", seletor: "a[href=\"/transactions\"]", dica: "Em Ver todos os gastos você confere cada lançamento. Para lançar, é só mandar a foto do cupom no WhatsApp." },
    ],
    whats: "Oi! Quero registrar um gasto do carro.",
    exemplo: [
      { de: "voce", texto: "", anexo: "Foto do cupom · Posto" },
      { de: "copiloto", texto: "Lancei R$ 180,00 em Combustível (40 L)." },
      { de: "voce", texto: "", anexo: "Foto do painel · 51.465 km" },
      { de: "copiloto", texto: "Consumo desde o último abastecimento: 11,8 km/L." },
    ],
  },
  {
    id: "vencimentos", titulo: "Vencimentos do carro",
    palavras: ["vencimento", "vence", "ipva", "licenciamento", "seguro", "cnh", "habilitacao", "prazo", "aviso", "alerta"],
    resumo: "IPVA, licenciamento, seguro e CNH ficam em Vencimentos. Eu aviso no WhatsApp antes de vencer.",
    passos: [
      "Abra Vencimentos na tela inicial.",
      "Confira as datas do IPVA, licenciamento e seguro.",
      "Os avisos chegam no WhatsApp 30, 15, 7 e 1 dia antes, e no dia.",
    ],
    tour: [
      { rota: "/", seletor: "a[href=\"/veiculo\"]", dica: "Toque em Vencimentos." },
      { rota: "/veiculo", seletor: "section[aria-labelledby=\"heroi-veiculo\"]", dica: "Aqui cada vencimento aparece no tempo. O que está perto de vencer fica em destaque." },
      { rota: "/veiculo", seletor: ".mg .eyebrow + section.card", dica: "E aqui a situação de cada documento: licenciamento, IPVA, seguro e CNH." },
    ],
    exemplo: [
      { de: "copiloto", texto: "Seu IPVA vence em 7 dias. Quer que eu mostre as opções de pagamento?" },
      { de: "voce", texto: "Quero" },
    ],
  },
  {
    id: "loja", titulo: "Falar com a loja",
    palavras: ["falar com a loja", "loja", "atendimento", "atendente", "pos-venda", "pos venda", "posvenda", "reclamacao", "reclamar", "vendedor", "gerente", "pessoa", "humano", "responde", "retorno"],
    resumo: "Precisa da loja onde comprou o carro? Me chame no WhatsApp que eu aviso a equipe, e a conversa com a loja acontece ali mesmo.",
    passos: [
      "No WhatsApp do Copiloto, conte o que aconteceu. Pode mandar foto, vídeo ou áudio.",
      "Eu abro um atendimento com número e aviso a equipe da loja na hora.",
      "Alguém da loja responde na mesma conversa, com o nome. Fora do horário da loja, a resposta vem no próximo expediente.",
      "Se ninguém responder rápido, eu passo para o responsável seguinte, até o gerente.",
      "Resolvido, você dá uma nota de 1 a 5 para o atendimento.",
    ],
    whats: "Oi! Preciso falar com a loja sobre o meu carro.",
    exemplo: [
      { de: "voce", texto: "Apareceu uma luz no painel do carro" },
      { de: "copiloto", texto: "Abri o atendimento #12 e avisei a equipe da loja. Alguém vai falar com você aqui mesmo." },
      { de: "copiloto", texto: "Equipe da loja: Oi! Consegue mandar uma foto do painel?" },
      { de: "voce", texto: "", anexo: "Foto do painel" },
    ],
  },
  {
    id: "garantia", titulo: "Garantia e defeito",
    palavras: ["garantia", "defeito", "problema", "barulho", "quebrou", "luz no painel", "vazamento", "conserto", "oficina"],
    resumo: "Notou um problema no carro que comprou na loja? Mostre para a loja pelo WhatsApp do Copiloto: ela avalia e diz o que é coberto.",
    passos: [
      "Grave um vídeo curto ou tire foto do problema. Se for barulho, mande áudio ou vídeo.",
      "Mande no WhatsApp do Copiloto e diga desde quando acontece.",
      "Eu abro o atendimento com a loja e a equipe responde na mesma conversa.",
      "A cobertura da garantia é avaliada pela loja, normalmente com o carro na oficina dela.",
    ],
    whats: "Oi! Meu carro está com um problema e quero ver a garantia com a loja.",
  },
  {
    id: "transferencia", titulo: "Transferência e documentação",
    palavras: ["transferencia", "transferir", "documentacao", "dut", "atpv", "detran", "cartorio", "recibo", "documento da compra", "placa"],
    resumo: "A loja acompanha a transferência do carro para o seu nome e atualiza cada etapa. Você pergunta pelo WhatsApp quando quiser.",
    passos: [
      "Mande no WhatsApp do Copiloto: \"como está minha transferência?\"",
      "Eu respondo com a etapa em que está, conforme a loja atualiza.",
      "Ficou alguma pendência? Peça para falar com a loja que eu abro o atendimento.",
    ],
    whats: "Oi! Como está a transferência do meu carro?",
  },
  {
    id: "manutencao", titulo: "Troca de óleo e revisões",
    palavras: ["manutencao", "revisao", "oleo", "troca", "filtro", "pneu", "freio", "correia", "km"],
    resumo: "Em Manutenção você vê quando é a próxima troca de cada item, pelo km do carro.",
    passos: [
      "Abra Manutenção na tela inicial.",
      "Cada item mostra quanto falta até a próxima troca.",
      "Fez a troca? Toque em Feito e informe o km.",
      "Mande a foto do painel no WhatsApp de vez em quando para o km ficar certo.",
    ],
    tour: [
      { rota: "/", seletor: "a[href=\"/manutencao\"]", dica: "Toque em Manutenção." },
      { rota: "/manutencao", seletor: "section[aria-labelledby=\"heroi-manutencao\"]", dica: "O km atual do carro e as próximas trocas no trilho." },
      { rota: "/manutencao", seletor: ".mg .stack button.card.list-row, .mg .stack .sbtn.brand", dica: "Toque aqui para cadastrar uma troca. Fez a troca? Use Feito no item da lista." },
    ],
  },
  {
    id: "valor", titulo: "Quanto vale meu carro",
    palavras: ["vale", "valor", "fipe", "preco", "quanto", "desvaloriz", "tabela"],
    resumo: "O valor do seu carro na tabela FIPE fica no topo da tela inicial, com a variação do mês.",
    passos: [
      "Veja o valor no cartão do topo da tela inicial.",
      "Toque em Ver detalhe para conferir a versão e outras opções.",
      "Pensando em vender ou trocar? Peça uma avaliação pela loja.",
    ],
    tour: [
      { rota: "/", seletor: ".mg .hero", dica: "O valor FIPE do seu carro, com a variação do mês." },
      { rota: "/", seletor: ".mg .hero .hero-cta", dica: "Em Ver detalhe você confere a versão e pode pedir a avaliação." },
    ],
  },
  {
    id: "multas", titulo: "Multas e débitos",
    palavras: ["multa", "multas", "debito", "debitos", "infracao", "recurso", "pedagio", "taxa"],
    resumo: "Em Débitos você consulta IPVA, multas e taxas. Recebeu uma multa? Mande a foto no WhatsApp que eu monto um modelo de recurso.",
    passos: [
      "Abra Débitos na tela inicial para consultar.",
      "Para recorrer, mande a foto do auto de infração no WhatsApp.",
      "Eu confiro os pontos da lei e preparo um modelo de recurso. Quem decide é o órgão.",
    ],
    tour: [
      { rota: "/", seletor: "a[href=\"/multas\"]", dica: "Toque em Débitos." },
      { rota: "/multas", seletor: ".mg .stack > section, .mg .stack > div", dica: "Aqui você consulta IPVA, multas e taxas do carro. Para recorrer de uma multa, mande a foto dela no WhatsApp." },
    ],
    whats: "Oi! Recebi uma multa e quero ver se dá para recorrer.",
  },
  {
    id: "documentos", titulo: "Documentos do carro",
    palavras: ["documento", "documentos", "crlv", "doc", "arquivo", "laudo", "nota fiscal"],
    resumo: "O CRLV digital e os documentos que você guardou ficam no app.",
    passos: [
      "CRLV digital: toque no atalho na tela inicial.",
      "Outros documentos e consultas ficam em Meus documentos.",
    ],
    tour: [
      { rota: "/", seletor: "a[href=\"/crlv\"]", dica: "Toque em CRLV digital." },
      { rota: "/crlv", seletor: ".mg .hero", dica: "O documento do carro, sempre à mão." },
      { rota: "/", seletor: "a[href=\"/documentos\"]", dica: "E em Meus documentos ficam as consultas e arquivos que você guardou." },
    ],
  },
  {
    id: "vender", titulo: "Vender ou trocar o carro",
    palavras: ["vender", "venda", "trocar", "troca de carro", "recompra", "avaliar", "avaliacao", "comprar outro"],
    resumo: "Peça a avaliação pela loja: você vê o valor FIPE e a proposta de recompra.",
    passos: [
      "Abra Quanto vale o seu carro e toque em Ver detalhe.",
      "Peça a avaliação para vender ou trocar.",
      "A loja entra em contato com a proposta.",
    ],
    tour: [
      { rota: "/", seletor: ".mg .hero", dica: "Comece pelo valor do seu carro na tabela FIPE." },
      { rota: "/", seletor: ".mg .hero .hero-cta", dica: "Toque em Ver detalhe para pedir a avaliação de venda ou troca." },
    ],
    whats: "Oi! Quero avaliar meu carro para vender ou trocar.",
  },
  {
    id: "indique", titulo: "Indique e ganhe",
    palavras: ["indique", "indica", "indicacao", "comissao", "ganhar", "pix", "amigo", "presente", "bonus"],
    resumo: "Cada venda indicada vale R$ 1.000. Você decide quanto vira presente para o amigo na compra; o resto cai no seu PIX. O amigo ainda ganha R$ 2.000 de bônus no carro da troca, e os dois ganham a primeira troca de óleo grátis.",
    passos: [
      "Abra Indique e Ganhe e escolha a divisão: tudo para você, metade de presente ou tudo de presente.",
      "Cadastre a sua chave PIX.",
      "Compartilhe o link de um carro ou da loja. O amigo chega sabendo o presente que você deu.",
      "Tem carro para dar na troca? O amigo apresenta o seu nome ou código na loja e ganha R$ 2.000 de bônus no carro da troca.",
      "Venda confirmada: a sua parte cai no PIX e a troca de óleo grátis vale para você e para o amigo.",
    ],
    tour: [
      { rota: "/", seletor: "a[href=\"/indique\"]", dica: "Toque em Indique e Ganhe." },
      { rota: "/indique", seletor: "section[aria-labelledby=\"heroi-indique\"]", dica: "Aqui você vê quanto tem a receber e as vendas indicadas." },
      { rota: "/indique", seletor: ".mg .stack input.field", dica: "Cadastre a sua chave PIX aqui para receber as comissões." },
    ],
  },
  {
    id: "whatsapp", titulo: "Usar pelo WhatsApp",
    palavras: ["whatsapp", "zap", "whats", "mensagem", "nao responde", "numero", "conectar"],
    resumo: "Quase tudo dá para fazer pelo WhatsApp: mandar cupom, foto do painel, multa, perguntar o valor do carro.",
    passos: [
      "Salve o número do Copiloto e mande um oi.",
      "Use o mesmo número de celular que está no seu perfil.",
      "Mande fotos, áudios ou texto, do jeito que for mais fácil.",
    ],
    whats: "Oi! Quero começar a usar o Copiloto.",
  },
];

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Acha o assunto pelo texto digitado. Devolve null quando nenhum assunto bate com segurança.
export function acharTopico(texto: string): Topico | null {
  const t = semAcento(texto);
  let melhor: { t: Topico; n: number } | null = null;
  for (const topico of TOPICOS) {
    const n = topico.palavras.reduce((s, p) => s + (t.includes(p) ? (p.length > 5 ? 2 : 1) : 0), 0);
    if (n > 0 && (!melhor || n > melhor.n)) melhor = { t: topico, n };
  }
  return melhor && melhor.n >= 2 ? melhor.t : null;
}
