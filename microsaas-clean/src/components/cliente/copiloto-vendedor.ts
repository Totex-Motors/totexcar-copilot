// Assuntos do Copiloto no LINK DO VENDEDOR (/venda/<token>): como registrar a venda do começo ao fim.
// Os passos na tela ficam na própria página (rota "."), destacando os blocos marcados com data-guia.
import type { Topico } from "./copiloto-topicos";

const aqui = (guia: string) => `[data-guia="${guia}"]`;

export const TOPICOS_VENDEDOR: Topico[] = [
  {
    id: "venda", titulo: "Registrar uma venda",
    palavras: ["registrar", "cadastrar", "venda", "vender", "passo a passo", "como faz", "como faco", "comecar", "inicio"],
    resumo: "São 3 blocos e um botão. Leva menos de 2 minutos, e a venda já sai no seu nome.",
    passos: [
      "Carro vendido: busque pelo modelo ou pela placa e toque no carro.",
      "Confira a revisão do carro: verde é revisado; amarelo, avise o gerente de manutenção antes de entregar.",
      "Cliente: nome completo, WhatsApp com DDD e CPF (obrigatório).",
      "Entrega: número da etiqueta, placa e km do carro na entrega.",
      "Toque em Registrar venda. O cliente recebe as boas-vindas do Copiloto no WhatsApp na hora.",
      "Na entrega: cole a etiqueta no para-brisa e peça para o cliente escanear. O Copiloto faz o checklist de entrega com ele.",
    ],
    tour: [
      { rota: ".", seletor: aqui("carro"), dica: "Passo 1: escolha o carro vendido. Busque pelo modelo ou pela placa e toque nele." },
      { rota: ".", seletor: aqui("fora"), dica: "O carro não aparece na lista? Marque esta opção e escreva o modelo e o ano." },
      { rota: ".", seletor: aqui("cliente"), dica: "Passo 2: nome completo do cliente, WhatsApp com DDD e CPF. O CPF é obrigatório." },
      { rota: ".", seletor: aqui("entrega"), dica: "Passo 3: número da etiqueta QR, placa e km na entrega. Sem a etiqueta, vincule no painel antes de entregar." },
      { rota: ".", seletor: aqui("registrar"), dica: "Toque aqui para registrar. O cliente recebe na hora a mensagem de boas-vindas no WhatsApp." },
    ],
  },
  {
    id: "etiqueta", titulo: "Etiqueta QR e entrega",
    palavras: ["etiqueta", "qr", "adesivo", "para-brisa", "parabrisa", "escanear", "entrega", "checklist", "falta escanear"],
    resumo: "A etiqueta QR liga o carro ao Copiloto do cliente. É ela que ativa o acompanhamento depois da venda.",
    passos: [
      "Pegue uma etiqueta da loja e digite o número dela no campo Etiqueta nº (ex.: CV-0031).",
      "Na entrega, cole a etiqueta no para-brisa.",
      "Peça para o cliente escanear o QR com o celular. O Copiloto abre no WhatsApp dele.",
      "O Copiloto faz o checklist de entrega com o cliente: foto do painel e \"Tudo certo\".",
      "Só libere o carro depois do checklist. Em Minhas últimas vendas, \"Ativou\" mostra que deu certo.",
    ],
    tour: [
      { rota: ".", seletor: aqui("etiqueta"), dica: "Digite aqui o número da etiqueta QR que vai no para-brisa." },
      { rota: ".", seletor: `${aqui("ultimas")}, ${aqui("registrar")}`, dica: "Depois da venda, acompanhe aqui: \"Ativou\" quando o cliente escaneou, \"Falta escanear\" quando ainda não." },
    ],
  },
  {
    id: "fora", titulo: "Carro fora do estoque",
    palavras: ["fora do estoque", "nao aparece", "nao acho", "nao encontro", "sumiu", "nao esta na lista", "outro carro"],
    resumo: "Se o carro não aparece na lista, você registra mesmo assim, escrevendo o modelo.",
    passos: [
      "Tente buscar pela placa antes: às vezes o nome no anúncio é diferente.",
      "Não achou? Marque \"O carro não está no estoque\".",
      "Escreva o modelo, o ano e a cor (ex.: Onix 2020 prata) e siga com o cliente e a entrega.",
    ],
    tour: [
      { rota: ".", seletor: aqui("busca"), dica: "Busque primeiro pela placa ou pelo modelo." },
      { rota: ".", seletor: aqui("fora"), dica: "Não achou? Marque aqui e escreva o modelo, o ano e a cor." },
    ],
  },
  {
    id: "cliente-recebe", titulo: "O que o cliente recebe",
    palavras: ["cliente recebe", "boas-vindas", "boas vindas", "mensagem", "whatsapp do cliente", "o que acontece", "depois da venda", "pos-venda", "pos venda"],
    resumo: "Ao registrar, o cliente passa a ter o Copiloto no WhatsApp, ligado ao carro que comprou.",
    passos: [
      "Na hora: mensagem de boas-vindas no WhatsApp, com o nome da loja e o carro.",
      "Na entrega: checklist pelo QR da etiqueta (foto do painel e confirmação).",
      "Depois: lembretes de troca de óleo e vencimentos, e o canal direto com a loja no pós-venda.",
      "A venda conta no seu nome nos relatórios da loja.",
    ],
    exemplo: [
      { de: "copiloto", texto: "Oi, Ana! Parabéns pelo seu Polo. Sou o Copiloto da loja e vou cuidar do seu carro com você por aqui." },
      { de: "copiloto", texto: "Na entrega, escaneie a etiqueta no para-brisa que eu faço o checklist com você." },
      { de: "voce", texto: "Combinado!" },
    ],
  },
  {
    id: "erro", titulo: "Deu erro, e agora?",
    palavras: ["erro", "nao deu", "nao foi", "invalido", "cpf", "telefone", "link", "nao abre", "travou", "problema"],
    resumo: "Os erros mais comuns têm solução rápida:",
    passos: [
      "CPF inválido: confira os números com o cliente. O campo fica vermelho quando o CPF não existe.",
      "WhatsApp inválido: use DDD + número, só o celular do cliente.",
      "Etiqueta não vinculada: confira o número; etiqueta de outra loja não vale. A venda fica registrada e a etiqueta pode ser ligada no painel.",
      "\"Este link não vale mais\": o gerente trocou o seu link. Peça o novo para ele.",
      "Sem internet: os dados não se perdem enquanto a tela estiver aberta. Tente Registrar de novo.",
    ],
    tour: [
      { rota: ".", seletor: aqui("cliente"), dica: "Confira aqui o WhatsApp com DDD e o CPF do cliente." },
    ],
  },
];

export function acharTopicoVendedor(texto: string): Topico | null {
  const t = texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  let melhor: { t: Topico; n: number } | null = null;
  for (const topico of TOPICOS_VENDEDOR) {
    const n = topico.palavras.reduce((s, p) => s + (t.includes(p) ? (p.length > 5 ? 2 : 1) : 0), 0);
    if (n > 0 && (!melhor || n > melhor.n)) melhor = { t: topico, n };
  }
  return melhor ? melhor.t : null;
}
