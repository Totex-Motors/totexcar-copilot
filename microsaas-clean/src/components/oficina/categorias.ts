// TIPOS DE PARCEIRO da loja: mecânica, estética/funilaria e autoelétrica. Cada tipo só vê os serviços,
// os textos e os exemplos do seu ofício (espelha CATEGORIAS em supabase/functions/_shared/oficina.ts).
export type Categoria = "mecanica" | "estetica" | "eletrica" | "chaveiro";
export const CATEGORIAS: Record<Categoria, {
  nome: string; rotulo: string; local: string; servicos: string[];
  exServico: string; exFeito: string; exExtra: string; exObs: string;
}> = {
  mecanica: {
    nome: "Mecânica", rotulo: "oficina parceira", local: "Na oficina", servicos: ["troca_oleo", "revisao", "outro"],
    exServico: "troca de óleo e filtro", exFeito: "revisão dos freios, pastilhas ok, fluido completado", exExtra: "pastilhas dianteiras no fim, precisam trocar", exObs: "conferir barulho na suspensão",
  },
  estetica: {
    nome: "Estética e funilaria", rotulo: "parceiro de estética e funilaria", local: "Com você", servicos: ["martelinho", "funilaria", "estetica", "outro"],
    exServico: "martelinho de ouro", exFeito: "amassado da porta traseira direita retirado, sem pintura", exExtra: "risco fundo no para-choque, precisa de pintura", exObs: "amassado na porta traseira direita",
  },
  eletrica: {
    nome: "Autoelétrica", rotulo: "parceiro de autoelétrica", local: "Com você", servicos: ["autoeletrica", "injecao", "outro"],
    exServico: "injeção eletrônica", exFeito: "sensor de oxigênio trocado, falhas apagadas, luz da injeção apagou", exExtra: "bateria fraca, precisa trocar", exObs: "luz da injeção acesa",
  },
  chaveiro: {
    nome: "Chaveiro", rotulo: "chaveiro parceiro", local: "Com você", servicos: ["chave_copia", "chave_codificada", "chave_abertura", "outro"],
    exServico: "chave codificada ou telecomando", exFeito: "segunda chave codificada feita e testada, telecomando programado", exExtra: "miolo da porta do motorista gasto, precisa trocar", exObs: "carro veio com uma chave só, fazer a reserva",
  },
};
export const categoriaDe = (c?: string | null): Categoria => (c && c in CATEGORIAS ? (c as Categoria) : "mecanica");
export const ORDEM_CATEGORIAS: Categoria[] = ["mecanica", "estetica", "eletrica", "chaveiro"];
