// Assuntos do Copiloto no LINK DA DIRETORIA (/gerencia/<token>, papel "diretoria"): a dona da loja, que
// acompanha a operação e tem pouca intimidade com celular. Poucos assuntos, frases curtas, sem termo técnico.
// Qualquer pergunta escrita vai para a IA (dealer-api: gerencia_pergunta), que responde com os dados da loja.
import type { Topico } from "./copiloto-topicos";

const aqui = (guia: string) => `[data-guia="${guia}"]`;

export const TOPICOS_DIRETORIA: Topico[] = [
  {
    id: "tela", titulo: "Como usar esta tela",
    palavras: [],
    resumo: "Esta tela mostra como a loja está, sem a senhora precisar fazer nada. É só olhar.",
    passos: [
      "O primeiro quadro, \"Como está a loja hoje\", diz se está tudo em ordem ou se há algo para alguém resolver.",
      "Verde: está tudo em ordem. Amarelo: tem algo esperando alguém da equipe.",
      "Cada linha amarela diz o que é e quem cuida daquilo.",
      "Mais abaixo ficam os números do mês e a equipe.",
      "Aqui a senhora só acompanha. Nada do que tocar muda alguma coisa na loja.",
    ],
    tour: [
      { rota: ".", seletor: aqui("loja-hoje"), dica: "Comece sempre por aqui. Verde é tudo em ordem; amarelo é algo esperando alguém." },
      { rota: ".", seletor: aqui("numeros-mes"), dica: "Aqui ficam os números do período: vendas, entregas e a nota que os clientes deram." },
      { rota: ".", seletor: aqui("equipe-vendas"), dica: "Cada vendedor e quantos carros vendeu." },
      { rota: ".", seletor: aqui("roteiro-diretoria"), dica: "E aqui um passo a passo simples de como acompanhar a loja." },
    ],
  },
  {
    id: "cores", titulo: "O que é verde e amarelo",
    palavras: [],
    resumo: "As cores mostram se alguém precisa agir.",
    passos: [
      "Verde: está em dia. Ninguém precisa fazer nada.",
      "Amarelo: tem algo parado esperando uma pessoa da equipe.",
      "Vermelho: passou do prazo. Vale perguntar ao gerente o que aconteceu.",
      "Cada linha mostra o nome de quem cuida daquele assunto.",
    ],
    tour: [{ rota: ".", seletor: aqui("loja-hoje"), dica: "As linhas em amarelo são as que pedem atenção de alguém da equipe." }],
  },
  {
    id: "quem", titulo: "Quem cuida de quê",
    palavras: [],
    resumo: "Cada parte da loja tem um responsável:",
    passos: [
      "Vendedores: registram a venda e entregam o carro ao cliente.",
      "Gerente de manutenção: cuida da revisão dos carros, das oficinas e dos pedidos de serviço.",
      "Apoio de manutenção: levam e trazem os carros e compram as peças.",
      "Gerente geral: acompanha tudo, aprova os pedidos dos vendedores e cobra a equipe.",
      "Na dúvida, fale com o gerente geral.",
    ],
    tour: [{ rota: ".", seletor: aqui("equipe-manutencao"), dica: "A equipe de manutenção e o que cada um fez no período." }],
  },
  {
    id: "numeros", titulo: "O que são os números",
    palavras: [],
    resumo: "São três números para acompanhar a loja:",
    passos: [
      "Carros vendidos: quantas vendas foram registradas no período.",
      "Entregas conferidas: quantos clientes conferiram o carro na entrega e disseram que estava tudo certo.",
      "Nota dos clientes: a nota de 1 a 5 que os clientes deram ao atendimento da loja.",
      "No alto, a senhora escolhe o período: esta semana, este mês ou três meses.",
    ],
    tour: [{ rota: ".", seletor: aqui("numeros-mes"), dica: "Os três números do período escolhido." }],
  },
  {
    id: "perguntar", titulo: "Como fazer uma pergunta",
    palavras: [],
    resumo: "A senhora pode me perguntar qualquer coisa sobre a loja, escrevendo do seu jeito.",
    passos: [
      "Toque no campo \"Escreva sua pergunta aqui\", embaixo.",
      "Escreva a pergunta. Por exemplo: \"Como está a loja hoje?\" ou \"Quem vendeu mais este mês?\".",
      "Toque na setinha ao lado para enviar.",
      "Eu respondo na hora, com os dados da loja.",
    ],
  },
];
