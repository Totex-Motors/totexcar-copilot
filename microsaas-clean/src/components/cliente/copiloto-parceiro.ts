// Assuntos do Copiloto no LINK DA OFICINA PARCEIRA (/parceiro/<token>).
// Os passos na tela ficam na própria página (rota "."), destacando os blocos marcados com data-guia.
import type { Topico } from "./copiloto-topicos";

const aqui = (guia: string) => `[data-guia="${guia}"]`;

export const TOPICOS_PARCEIRO: Topico[] = [ // oficina mecânica
  {
    id: "como", titulo: "Como funciona",
    palavras: ["como funciona", "comecar", "inicio", "o que faco", "passo a passo", "link", "loja"],
    resumo: "A loja manda o carro, você registra por esta tela. São 3 momentos: chegada, serviço e, se precisar, pedido de extra.",
    passos: [
      "A ordem de serviço chega no seu WhatsApp com o link desta tela.",
      "Carro chegou: \"Recebi o carro\", com km e foto do painel.",
      "Fez o serviço: \"Registrar o serviço feito\", com km, dados do óleo e fotos.",
      "Achou algo além do pedido: peça aprovação antes de fazer.",
      "Prazo: 24 horas para receber e registrar.",
    ],
    tour: [
      { rota: ".", seletor: 'section[aria-labelledby="heroi-parceiro"]', dica: "O resumo: carros chegando, na oficina e serviços feitos." },
      { rota: ".", seletor: aqui("chegando"), dica: "1. Chegando: os carros que a loja mandou. Confirme quando chegar." },
      { rota: ".", seletor: aqui("na-oficina"), dica: "2. Na oficina: registre o serviço feito ou peça aprovação de um extra." },
      { rota: ".", seletor: aqui("feitas"), dica: "3. Serviços feitos: o histórico do que você registrou." },
      { rota: ".", seletor: aqui("roteiro-parceiro"), dica: "E aqui o roteiro completo, etapa por etapa, com as mensagens que você e a loja recebem." },
    ],
  },
  {
    id: "recebi", titulo: "Recebi o carro",
    palavras: ["recebi", "chegou", "chegada", "receber", "confirmar"],
    resumo: "Confirme a chegada assim que o carro entrar na oficina.",
    passos: [
      "No bloco Chegando, toque em \"Recebi o carro\".",
      "Confira se a placa é a do carro.",
      "Informe o km do painel e tire a foto do painel com o km aparecendo.",
      "Toque em \"Confirmar chegada\". A loja é avisada na hora.",
    ],
    tour: [{ rota: ".", seletor: aqui("chegando"), dica: "Toque em Recebi o carro no cartão do carro que chegou." }],
  },
  {
    id: "registrar", titulo: "Registrar o serviço",
    palavras: ["registrar", "servico", "terminei", "pronto", "oleo", "filtro", "etiqueta", "foto", "nota", "valor", "viscosidade", "norma"],
    resumo: "O registro é o que vale como revisão do carro. Tudo o que tem asterisco é obrigatório.",
    passos: [
      "No bloco Na oficina, toque em \"Registrar o serviço feito\".",
      "Km do painel.",
      "Óleo: viscosidade, litros, norma e marca. Marque os filtros trocados.",
      "Outro serviço além do óleo? Descreva o que foi feito.",
      "Fotos: do painel e da etiqueta de troca de óleo no para-brisa. A foto da nota é opcional.",
      "Valor do serviço: mão de obra e peças. Sem cobrança (garantia ou cortesia)? Marque \"Sem custo\".",
      "Havia falha no scanner da loja? Envie o scanner depois do reparo.",
      "Toque em \"Registrar serviço\". A loja é avisada para buscar o carro.",
    ],
    tour: [{ rota: ".", seletor: aqui("na-oficina"), dica: "Toque em Registrar o serviço feito no cartão do carro." }],
  },
  {
    id: "extra", titulo: "Algo além do pedido",
    palavras: ["extra", "alem", "a mais", "outro problema", "orcamento", "aprovacao", "aprovar", "pastilha", "freio"],
    resumo: "Nada além do pedido é feito sem aprovação da loja.",
    passos: [
      "No carro, toque em \"Encontrei algo além do pedido\".",
      "Descreva o que encontrou e tire uma foto (obrigatória).",
      "Informe o valor (obrigatório) e toque em \"Pedir aprovação\".",
      "A resposta chega no seu WhatsApp: APROVADO (pode fazer) ou RECUSADO (não fazer).",
    ],
    tour: [{ rota: ".", seletor: aqui("na-oficina"), dica: "Encontrei algo além do pedido fica no cartão do carro, embaixo de Registrar." }],
  },
  {
    id: "prazo", titulo: "Prazo e lembretes",
    palavras: ["prazo", "atrasado", "atraso", "24", "lembrete", "horas", "dia"],
    resumo: "Cada carro tem 24 horas para ser recebido e registrado.",
    passos: [
      "Passou do prazo, o cartão do carro mostra \"Passou do prazo de 1 dia\" em vermelho.",
      "Você recebe um lembrete no WhatsApp e a loja também é avisada.",
      "Registre pelo link assim que terminar: é o registro que libera o carro para a loja buscar.",
    ],
  },
];

// Parceiros de estética/funilaria e de autoelétrica: os mesmos assuntos, sem óleo, filtro e etiqueta.
export function topicosParceiro(cat?: string | null): Topico[] {
  if (cat !== "estetica" && cat !== "eletrica" && cat !== "chaveiro") return TOPICOS_PARCEIRO;
  const eletrica = cat === "eletrica";
  const semOficina = (t: string) => t.replace(/Na oficina/g, "Com você").replace(/na oficina/g, "com você").replace("assim que o carro entrar com você", "assim que o carro chegar");
  return TOPICOS_PARCEIRO.map((t) => {
    const base: Topico = { ...t, resumo: semOficina(t.resumo), passos: t.passos.map(semOficina), tour: t.tour?.map((x) => ({ ...x, dica: semOficina(x.dica) })) };
    if (t.id === "como") base.passos = base.passos.map((x) => (x.startsWith("Fez o serviço") ? 'Fez o serviço: "Registrar o serviço feito", com km, o que foi feito e foto do painel.' : x));
    if (t.id === "registrar") {
      base.palavras = ["registrar", "servico", "terminei", "pronto", "foto", "nota", "valor", "descrever"];
      base.resumo = "O registro é a prova do serviço feito. Tudo o que tem asterisco é obrigatório.";
      base.passos = [
        'No bloco Com você, toque em "Registrar o serviço feito".',
        "Km do painel.",
        "Descreva o que foi feito (obrigatório).",
        "Foto do painel com o km aparecendo. A foto da nota é opcional.",
        'Valor do serviço: mão de obra e peças. Sem cobrança (garantia ou cortesia)? Marque "Sem custo".',
        ...(eletrica ? ["Havia falha no scanner da loja? Envie o scanner depois do reparo."] : []),
        'Toque em "Registrar serviço". A loja é avisada para buscar o carro.',
      ];
    }
    return base;
  });
}

export function acharTopicoParceiro(texto: string, topicos: Topico[] = TOPICOS_PARCEIRO): Topico | null {
  const t = texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  let melhor: { t: Topico; n: number } | null = null;
  for (const topico of topicos) {
    const n = topico.palavras.reduce((s, p) => s + (t.includes(p) ? (p.length > 5 ? 2 : 1) : 0), 0);
    if (n > 0 && (!melhor || n > melhor.n)) melhor = { t: topico, n };
  }
  return melhor ? melhor.t : null;
}
