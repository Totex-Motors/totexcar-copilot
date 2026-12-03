// VENDA DE TESTE — cliente cadastrado com o nome "Teste", "Teste 1", "Teste 2"… é um ensaio do processo
// (venda → etiqueta → checklist de entrega → primeiros passos). O ensaio roda igual ao real e, depois de
// concluído, é DESFEITO sozinho: a venda sai da lista do vendedor e da folha, a etiqueta volta a ficar
// livre e o carro continua no estoque como estava. Nada de cliente de verdade é tocado.

export const ehTeste = (nome: unknown) => /^\s*teste(\s*\d+)?\s*$/i.test(String(nome || ""));

const MIN_APOS_CONCLUIR = 20;  // tempo para terminar os "primeiros passos" depois do "Tudo certo"
const HORAS_SEM_CONCLUIR = 24; // ensaio abandonado no meio

const variantes = (fone: string) => {
  let d = String(fone || "").replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  return [...new Set([d, `55${d}`])].filter((x) => x.length >= 10);
};

// Desfaz UMA venda de teste. Só age se o nome do cliente for de teste.
export async function restaurarTeste(sb: any, jornadaId: string): Promise<boolean> {
  const { data: j } = await sb.from("postsale_journeys").select("id, customer_name, customer_phone, user_id, created_at").eq("id", jornadaId).maybeSingle();
  if (!j || !ehTeste(j.customer_name)) return false;
  const desde = new Date(new Date(j.created_at).getTime() - 120_000).toISOString();

  await sb.from("entrega_checklists").delete().eq("journey_id", j.id);
  await sb.from("posvenda_oportunidades").delete().eq("journey_id", j.id);
  await sb.from("posvenda_casos").delete().eq("journey_id", j.id);
  // etiqueta volta a ficar livre, pronta para um carro de verdade
  await sb.from("car_tags").update({
    status: "livre", journey_id: null, user_id: null, account_id: null, customer_phone: null, customer_name: null,
    car_desc: null, placa: null, km_entrega: null, bound_at: null, bound_by: null, activated_at: null,
  }).eq("journey_id", j.id);
  // o carro e a conta que o ensaio criou: o carro é desativado; a conta sai da lista de clientes da loja.
  // Conta que já existia antes do ensaio (número de alguém da equipe, por exemplo) não é alterada.
  if (j.user_id) {
    await sb.from("accounts").update({ is_active: false }).eq("user_id", j.user_id).gte("created_at", desde);
    await sb.from("users").update({ dealership: null, coupon_code: null }).eq("id", j.user_id).gte("created_at", desde);
  }
  // marcas do ensaio na conversa (boas-vindas, leitura da etiqueta, primeiros passos): o próximo começa do zero
  const fones = variantes(j.customer_phone);
  if (fones.length) {
    await sb.from("whatsapp_events").delete().in("from_phone", fones).gte("created_at", desde)
      .in("kind", ["boas_vindas", "etiqueta_scan", "etiqueta_pending", "primeiros_passos"]);
  }
  const { error } = await sb.from("postsale_journeys").delete().eq("id", j.id);
  return !error;
}

// Passa pelas vendas de teste da loja e desfaz as que já terminaram (ou foram abandonadas).
export async function limparTestes(sb: any, loja: string): Promise<number> {
  try {
    const { data: js } = await sb.from("postsale_journeys").select("id, customer_name, created_at").eq("dealership", loja).ilike("customer_name", "teste%").limit(50);
    const testes = (js || []).filter((j: any) => ehTeste(j.customer_name));
    if (!testes.length) return 0;
    const { data: cks } = await sb.from("entrega_checklists").select("journey_id, status, confirmado_em").in("journey_id", testes.map((j: any) => j.id));
    const agora = Date.now();
    let n = 0;
    for (const j of testes) {
      const ok = (cks || []).find((c: any) => c.journey_id === j.id && c.status === "ok" && c.confirmado_em);
      const concluiu = ok && agora - new Date(ok.confirmado_em).getTime() > MIN_APOS_CONCLUIR * 60_000;
      const abandonou = agora - new Date(j.created_at).getTime() > HORAS_SEM_CONCLUIR * 3600_000;
      if ((concluiu || abandonou) && await restaurarTeste(sb, j.id)) n++;
    }
    return n;
  } catch (e) { console.error("limpar testes:", e); return 0; }
}
