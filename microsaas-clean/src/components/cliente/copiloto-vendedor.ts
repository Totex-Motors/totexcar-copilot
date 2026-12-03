// Assuntos do Copiloto no LINK DO VENDEDOR (/venda/<token>): como registrar a venda do começo ao fim.
// Os passos na tela ficam na própria página (rota "."), destacando os blocos marcados com data-guia.
import type { Topico } from "./copiloto-topicos";

const aqui = (guia: string) => `[data-guia="${guia}"]`;

export const TOPICOS_VENDEDOR: Topico[] = [
  {
    id: "folha", titulo: "Folha de pagamento: o que vale",
    palavras: ["folha", "pagamento", "comissao", "comissão", "salario", "receber", "vale", "validar", "contar", "computar", "processo completo"],
    resumo: "A diretoria só considera para a folha de pagamento as vendas registradas aqui, com o processo completo. Vendeu, mas pulou etapa: a venda não é validada.",
    passos: [
      "1. Registre a venda aqui, no seu link (ela sai no seu nome).",
      "2. Vincule a etiqueta: informe o número dela no cadastro.",
      "3. Na entrega, o cliente escaneia a etiqueta (isso ativa o Co-pilot dele).",
      "4. O cliente faz o checklist de entrega com você e toca em \"Tudo certo\".",
      "5. Venda financiada: as 4 fotos do banco, antes de o carro sair da loja.",
      "Em \"Minhas últimas vendas\", cada venda mostra se já vale para a folha ou o que falta. No topo, o total do mês.",
    ],
    tour: [
      { rota: ".", seletor: '[data-guia="folha"]', dica: "A regra da folha e o seu resumo do mês: registradas e com processo completo." },
      { rota: ".", seletor: '[data-guia="ultimas"]', dica: "Cada venda mostra se vale para a folha ou o que ainda falta." },
    ],
  },
  {
    id: "venda", titulo: "Registrar uma venda",
    palavras: ["registrar", "cadastrar", "venda", "vender", "passo a passo", "como faz", "como faco", "comecar", "inicio"],
    resumo: "São 3 blocos e um botão. Leva menos de 2 minutos, e a venda já sai no seu nome.",
    passos: [
      "Carro vendido: busque pelo modelo ou pela placa e toque no carro.",
      "O carro já saiu do sistema (a venda foi lançada na Autoconf)? Em \"1. Carro vendido\", toque na aba \"Vendidos\": lá ficam os carros que saíram do estoque e ainda não têm a venda registrada aqui.",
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
    id: "financiamento", titulo: "Carro em financiamento: fotos do banco",
    palavras: ["financiamento", "financiado", "financiada", "banco", "proposta", "fotos do banco", "foto da placa", "dianteira", "traseira", "pagamento"],
    resumo: "Carro em financiamento só sai da loja depois das 4 fotos que o banco exige. Sem elas, o banco não paga a proposta.",
    passos: [
      "Você faz a proposta e entrega o processo ao administrativo, como sempre.",
      "Quando for pedir para o carro sair da loja (lavagem, funilaria, laudo...), em \"Pedir serviço ou laudo\", responda \"Sim, financiado\".",
      "O pedido só é enviado com as 4 fotos: placa, dianteira do carro, traseira do carro e painel (carro ligado, com o km).",
      "Tirou uma vez, vale para os próximos pedidos e para o cadastro da venda desse carro.",
      "No cadastro da venda, em \"4. Financiamento\", marque \"Sim, é financiado\". Se as fotos ainda não existem, dá para tirar ali também.",
      "Venda financiada sem as fotos não deixa o carro ir para a oficina nem começar a entrega com o cliente.",
    ],
    tour: [
      { rota: ".", seletor: '[data-guia="solicitacoes-vendedor"]', dica: "Ao pedir a saída do carro, responda se ele está em financiamento. Se estiver, o pedido só vai com as 4 fotos." },
      { rota: ".", seletor: '[data-guia="financiamento-venda"]', dica: "No cadastro da venda, marque se é financiada." },
    ],
  },
  {
    id: "pedido", titulo: "Pedir serviço ou laudo",
    palavras: ["pedido", "pedir", "solicitacao", "lavagem", "polimento", "estetica", "insulfilm", "acessorio", "laudo", "cautelar", "ecv", "vistoria", "martelinho", "funilaria"],
    resumo: "Precisa de lavagem, acessório, laudo cautelar ou ECV para uma venda? Peça por aqui. O Lucas ou o Fuji aprova e a equipe faz.",
    passos: [
      "Em \"Pedir serviço ou laudo\", toque em \"Novo pedido\".",
      "Escolha o que precisa, o carro e descreva. Marque o dia e a hora em que tem que estar pronto.",
      "O pedido vai para a aprovação do Lucas ou do Fuji. O grupo da loja é avisado na hora.",
      "Aprovado, entra na agenda do Leo e do Jorginho. Você vê aqui: aprovado, com quem está e quando ficou pronto.",
      "Recusado, aparece o motivo. Ainda não aprovado? Você pode cancelar.",
    ],
    tour: [{ rota: ".", seletor: '[data-guia="solicitacoes-vendedor"]', dica: "Aqui você pede serviço ou laudo e acompanha os seus pedidos." }],
  },
  {
    id: "entrega", titulo: "Entrega com o cliente", autoExemplo: true,
    palavras: ["entrega", "entregar", "checklist", "check-list", "check list", "qr", "escanear", "tudo certo", "tem problema", "finalizar", "liberar o carro", "final"],
    resumo: "Depois de registrar a venda, a entrega é feita junto com o cliente, no carro. O Copiloto conduz tudo pelo WhatsApp dele; você acompanha do lado.",
    passos: [
      "Cole a etiqueta no para-brisa e peça para o cliente apontar a câmera do celular para o QR. O WhatsApp abre com a mensagem pronta: ele só toca em enviar.",
      "O Copiloto liga o carro ao nome do cliente e começa o checklist de entrega.",
      "Ligue o carro. O cliente manda a foto do painel mostrando o km; o Copiloto confere se há luz de alerta acesa. Se houver, a loja é avisada na hora.",
      "O Copiloto manda a lista para conferir com você: carro liga, painel sem luz, pneus com estepe, macaco, chave de roda e triângulo, faróis e setas, ar e limpador, lataria e interior, chaves e manual.",
      "Se o carro passou pelo scanner, o laudo em PDF chega junto. Se o laudo aponta falha, converse com o cliente antes de ele confirmar.",
      "Tudo conferido, o cliente toca em \"Tudo certo\": fica registrado com data, hora e km, a loja é avisada no grupo e o Copiloto pede a avaliação da loja no Google.",
      "Em seguida o Copiloto diz que em 1 minuto mostra o que faz pelo carro: fique ao lado e peça pro cliente tocar em \"Mostrar\". São 3 passos (carro cadastrado, teste de abastecimento por texto ou áudio, e o canal direto com a loja). Reforce: \"Esse número é o seu canal com a gente, salva como Co-pilot\".",
      "Se ele tocar em \"Tem problema\", a equipe é avisada: resolva antes de liberar o carro.",
      "Fim: a venda aparece como \"Entrega confirmada\" em Minhas últimas vendas. Só libere o carro depois do \"Tudo certo\".",
      "Quer ver cada etapa com a tela do celular do cliente? Abra o \"Roteiro da entrega com o cliente\", no fim da página.",
    ],
    exemplo: [
      { de: "voce", texto: "", anexo: "Escaneou o QR da etiqueta" },
      { de: "copiloto", texto: "Checklist de entrega do seu Polo. Ligue o carro e me mande uma foto do painel mostrando o km." },
      { de: "voce", texto: "", anexo: "Foto do painel" },
      { de: "copiloto", texto: "Painel sem luz de alerta, 20.950 km. Agora confira com o vendedor: carro liga, pneus e estepe, faróis e setas, ar e limpador, lataria, chaves e manual." },
      { de: "voce", texto: "Tudo certo" },
      { de: "copiloto", texto: "Entrega registrada em 02/12/2026 às 15:40, com 20.950 km. Bom proveito do seu carro!" },
    ],
    tour: [
      { rota: ".", seletor: '[data-guia="entrega-proximo"], [data-guia="roteiro"]', dica: "Siga este roteiro com o cliente: cada etapa mostra o que você faz e o que aparece no celular dele, até o \"Tudo certo\"." },
      { rota: ".", seletor: '[data-guia="ultimas"], [data-guia="registrar"]', dica: "No fim, a venda aparece como \"Entrega confirmada\". \"Falta escanear\", \"Checklist em andamento\" ou \"Problema na entrega\" querem dizer que ainda não terminou." },
    ],
  },
  {
    id: "etiqueta", titulo: "Etiqueta QR",
    palavras: ["etiqueta", "qr", "adesivo", "para-brisa", "parabrisa", "escanear", "entrega", "checklist", "falta escanear"],
    resumo: "A etiqueta QR liga o carro ao Copiloto do cliente. É ela que ativa o acompanhamento depois da venda.",
    passos: [
      "Pegue uma etiqueta da loja e digite o número dela no campo Etiqueta nº (ex.: CV-0031).",
      "Na entrega, cole a etiqueta no para-brisa.",
      "Peça para o cliente escanear o QR com o celular. O Copiloto abre no WhatsApp dele.",
      "O Copiloto faz o checklist de entrega com o cliente: foto do painel e \"Tudo certo\".",
      "Só libere o carro depois do checklist. Em Minhas últimas vendas, \"Entrega confirmada\" mostra que deu certo.",
    ],
    tour: [
      { rota: ".", seletor: aqui("etiqueta"), dica: "Digite aqui o número da etiqueta QR que vai no para-brisa." },
      { rota: ".", seletor: `${aqui("ultimas")}, ${aqui("registrar")}`, dica: "Depois da venda, acompanhe aqui: \"Entrega confirmada\" quando o cliente tocou em Tudo certo; \"Falta escanear\" quando ainda não escaneou a etiqueta" },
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
      "A próxima etapa é a entrega com o cliente: veja o assunto \"Entrega com o cliente\".",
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
