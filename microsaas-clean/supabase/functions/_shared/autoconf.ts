// FICHA DE LANÇAMENTO NO AUTOCONF — cada ordem de serviço concluída vira uma ficha com os campos do formulário
// "Nova ordem de serviço" do Autoconf (Estoque > Veículos > carro > Serviços), na ordem da tela. Quem lança
// (uma pessoa ou o assistente que opera o Autoconf pelo navegador) copia a ficha, cria a OS lá e devolve o
// número aqui. Nada é enviado ao Autoconf por este sistema.
const brl = (n: unknown) => (Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dia = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }) : "");

// serviço do Co-pilot -> item do Autoconf (Avaliação, etapa "Serviços", ou tipo por peça)
const GERAL: Record<string, string> = { troca_oleo: "Serviço - Troca de Óleo", revisao: "Serviço - Revisão", estetica: "Serviço - Polimento" };
const TIPO_POR_PECA = (servicoId: string, nome: string): string => {
  if (servicoId === "s12") return "Martelinho/ micro pintura";
  if (/^p\d/.test(servicoId) || /substitui|troca de/i.test(nome)) return "Substituir";
  if (/pintura|retoque/i.test(nome)) return "Pintura";
  if (/polimento/i.test(nome)) return "Outro serviço (Polimento)";
  return "Funilaria";
};

export function itensAutoconf(os: any, nomes: Record<string, string>): string[] {
  const out: string[] = [];
  for (const m of os.marcacoes?.itens || []) {
    const tipos = [...new Set((m.servicos || []).map((s: any) => TIPO_POR_PECA(String(s.id), String(s.nome))))];
    for (const t of tipos.length ? tipos : ["Outro serviço"]) out.push(`${m.nome} - ${t}`);
  }
  if (!out.length) {
    for (const s of os.servicos || []) out.push(GERAL[s] || `Outro serviço (${nomes[s] || s})`);
  }
  return [...new Set(out)];
}

export function fichaAutoconf(os: any, oficina: any, nomes: Record<string, string>, vendido: boolean) {
  const fim = os.concluida_em || os.devolvida_em || os.enviada_em;
  const d = new Date(new Date(fim).getTime() - 3 * 3600_000);
  // previsão de pagamento: último dia do mês do serviço (regra padrão; ajuste no Autoconf se for outra)
  const pagar = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toLocaleDateString("pt-BR", { timeZone: "UTC" });
  const forn = oficina?.autoconf_fornecedor_nome ? `${oficina.autoconf_fornecedor_nome}${oficina.autoconf_fornecedor_id ? ` (id ${oficina.autoconf_fornecedor_id})` : ""}` : null;
  const mao = os.valor_mao_obra != null ? Number(os.valor_mao_obra) : Number(os.valor) || 0, pecas = Number(os.valor_pecas) || 0;
  const extra = os.extra_status === "aprovado" && Number(os.extra_valor) > 0 ? Number(os.extra_valor) : 0;
  const obs = [`Co-pilot OS #${os.numero}`, os.servico_obs, os.extra_status === "aprovado" ? `Extra aprovado: ${os.extra_descricao}` : null, os.km_servico ? `${Number(os.km_servico).toLocaleString("pt-BR")} km` : null].filter(Boolean).join(" · ").slice(0, 500);
  const itens = itensAutoconf(os, nomes);
  const campos = {
    placa: os.placa, carro: os.car_desc, itens,
    fornecedor: forn, fornecedor_id: oficina?.autoconf_fornecedor_id || null,
    valor_mao_obra: brl(mao + extra), valor_pecas: brl(pecas), total: brl(mao + extra + pecas),
    inicio: dia(os.recebida_em || os.enviada_em), termino: dia(fim), previsao_pagamento: pagar,
    local: "Externo", observacao: obs, revenda: os.dealership, situacao_custo: vendido ? "Pós-venda" : "Custo de Preparação",
  };
  const texto = [
    `LANÇAR NO AUTOCONF · Co-pilot OS #${os.numero}`,
    `Carro: ${os.car_desc || "carro"} · placa ${os.placa} (Estoque > Serviços, buscar a placa, abrir o carro > aba Serviços)`,
    `1. Itens do carro (se não existirem, ADICIONAR ITEM antes): ${itens.join("; ")}`,
    `2. ORDEM DE SERVIÇO > Itens: selecionar os itens acima · Em orçamento: Não`,
    `3. Mão de obra > Fornecedor: ${forn || `NÃO CADASTRADO NO AUTOCONF (${oficina?.nome || "parceiro"}): cadastrar em Financeiro > Fornecedores antes`} · Valor: ${campos.valor_mao_obra}`,
    pecas > 0 ? `4. Peças > Fornecedor: ${forn || "o mesmo"} · Valor: ${campos.valor_pecas}` : `4. Peças: sem valor`,
    `5. Data de execução: ${campos.inicio} a ${campos.termino} · Previsão de pagamento: ${pagar}`,
    `6. Local: Externo · Revenda origem: ${os.dealership}${vendido ? " · Situação do custo: Pós-venda (carro já vendido)" : ""}`,
    `7. Observação: ${obs}`,
    `Total esperado no card: R$ ${campos.total}. Depois de salvar, anote o número da OS do Autoconf.`,
  ].join("\n");
  return { campos, texto, pronto: !!forn && mao + extra + pecas > 0 };
}
