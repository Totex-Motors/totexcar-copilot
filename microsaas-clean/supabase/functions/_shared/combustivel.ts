// CAMPANHA "1 MÊS DE COMBUSTÍVEL GRÁTIS" — benefício para o cliente da prospecção (já comprou na loja e
// comprou de novo): combustível nos postos parceiros por 30 dias a partir da entrega ou até o teto (R$ 2.000),
// o que acontecer primeiro. O cliente abastece no posto parceiro (o posto cobra a loja), fotografa a nota e
// manda no WhatsApp do Co-pilot, que soma no saldo. Lotes de vagas reais: acabou o lote, só entra quem a
// gerência incluir depois de abrir outro.
import { avisarGrupo, variantesTel, janelaAberta } from "./posvenda.ts";
import { loadWaSettings, waSendText, waSendTemplate } from "./wa.ts";

export const reais = (n: unknown) => `R$ ${(Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBR = (d: string | Date) => new Date(typeof d === "string" && d.length === 10 ? `${d}T12:00:00Z` : d).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
export const hojeBR = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const soDigitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const fone8 = (v: unknown) => soDigitos(v).slice(-8);

export async function campanhaDaLoja(sb: any, loja: string): Promise<any | null> {
  const { data } = await sb.from("campanhas_combustivel").select("*").eq("dealership", loja).maybeSingle();
  return data || null;
}
// vagas do lote atual: quantos já entraram e quantas restam; aberta = ligada, com vaga e dentro do prazo
export async function vagasDaCampanha(sb: any, camp: any): Promise<{ usadas: number; restam: number; aberta: boolean; motivo: string | null }> {
  const { count } = await sb.from("combustivel_participantes").select("id", { count: "exact", head: true }).eq("dealership", camp.dealership).eq("lote", camp.lote).neq("status", "cancelada");
  const usadas = count || 0, restam = Math.max(0, camp.vagas_lote - usadas);
  const vencida = !!camp.prazo && camp.prazo < hojeBR();
  return { usadas, restam, aberta: !!camp.ativa && restam > 0 && !vencida, motivo: !camp.ativa ? "campanha desligada" : vencida ? "prazo encerrado" : restam <= 0 ? "lote esgotado" : null };
}

export async function saldoDe(sb: any, part: any): Promise<{ usado: number; pendente: number; restante: number; dias: number; ativa: boolean; notas: number }> {
  const { data } = await sb.from("combustivel_notas").select("valor, valor_aceito, status").eq("participante_id", part.id);
  const usado = (data || []).filter((n: any) => n.status === "aprovada").reduce((s: number, n: any) => s + Number(n.valor_aceito), 0);
  const pendente = (data || []).filter((n: any) => n.status === "pendente").reduce((s: number, n: any) => s + Number(n.valor), 0);
  const restante = Math.max(0, Math.round((Number(part.teto) - usado) * 100) / 100);
  const dias = Math.max(0, Math.ceil((new Date(`${part.fim}T23:59:59-03:00`).getTime() - Date.now()) / 86400000));
  return { usado: Math.round(usado * 100) / 100, pendente, restante, dias, ativa: part.status === "ativa" && restante > 0 && part.fim >= hojeBR() && part.inicio <= hojeBR(), notas: (data || []).length };
}

// participação em andamento deste telefone (a mais recente)
export async function participanteDoTelefone(sb: any, phone: string): Promise<any | null> {
  try {
    const f8 = fone8(phone);
    if (f8.length < 8) return null;
    const { data } = await sb.from("combustivel_participantes").select("*").eq("status", "ativa").ilike("telefone", `%${f8}`).order("created_at", { ascending: false }).limit(5);
    const meu = (data || []).find((p: any) => variantesTel(p.telefone).some((v) => variantesTel(phone).includes(v)) || fone8(p.telefone) === f8);
    return meu || null;
  } catch { return null; }
}

export async function postosDaLoja(sb: any, loja: string): Promise<any[]> {
  const { data } = await sb.from("combustivel_postos").select("*").eq("dealership", loja).eq("ativo", true).order("nome");
  return data || [];
}
export const textoPostos = (postos: any[]) => postos.length
  ? postos.map((p) => `⛽ *${p.nome}*${p.endereco ? `\n   ${p.endereco}${p.cidade ? `, ${p.cidade}` : ""}` : ""}${p.telefone ? `\n   ☎️ ${p.telefone}` : ""}${p.endereco ? `\n   🗺️ https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.nome} ${p.endereco} ${p.cidade || ""}`)}` : ""}`).join("\n")
  : "A lista de postos parceiros está sendo fechada. A loja te avisa assim que estiver pronta.";

export function textoRegras(camp: any, part?: any): string {
  return [
    `📋 *Regras · ${camp.nome}*`,
    `1. O benefício vale por *${camp.dias} dias corridos* a partir da entrega do carro${part ? ` (de ${dataBR(part.inicio)} a ${dataBR(part.fim)})` : ""} ou até *${reais(part?.teto ?? camp.teto)}* em combustível, o que acontecer primeiro.`,
    `2. Vale só para abastecer *o carro comprado na campanha*${part?.placa ? ` (placa ${part.placa})` : ""}, nos *postos parceiros* da lista.`,
    `3. No posto, avise que é da campanha da ${camp.dealership} e mostre o seu código. O posto cobra a loja: você não paga o abastecimento.`,
    `4. Depois de abastecer, *tire a foto da nota e mande aqui* no WhatsApp. É ela que registra o uso e atualiza o seu saldo.`,
    `5. Conta só *combustível*. Loja de conveniência, óleo, lavagem e outros produtos não entram.`,
    `6. O benefício é pessoal, não vale dinheiro e o saldo que sobrar não é devolvido nem transferido.`,
    `7. Passou do valor ou do prazo, o que exceder é por conta do cliente.`,
    `8. Uso fora das regras (outro carro, nota repetida ou adulterada) cancela o benefício.`,
    `9. *Indique e ganhe:* quem está na campanha e indica um amigo recebe *${reais(camp.premio_indicacao ?? 500)} no Pix* se o indicado comprar um carro na ${camp.dealership}. O Pix sai depois da entrega do carro do indicado. Vale a primeira indicação registrada de cada pessoa, e o indicado não pode já estar em atendimento na loja.`,
  ].join("\n");
}
export async function textoSaldo(sb: any, part: any): Promise<string> {
  const s = await saldoDe(sb, part);
  if (part.inicio > hojeBR()) return `⛽ Seu benefício de combustível começa em ${dataBR(part.inicio)} e vale até ${dataBR(part.fim)}: ${reais(part.teto)}. Código: *COMB-${String(part.numero).padStart(4, "0")}*.`;
  if (!s.ativa) return `⛽ Seu benefício de combustível terminou (${s.restante <= 0 ? "você usou todo o valor" : `o prazo foi até ${dataBR(part.fim)}`}). Você usou ${reais(s.usado)}.`;
  return `⛽ *Seu combustível grátis*\nCódigo: *COMB-${String(part.numero).padStart(4, "0")}*\nUsado: ${reais(s.usado)} de ${reais(part.teto)}\nDisponível: *${reais(s.restante)}*\nVale até: *${dataBR(part.fim)}* (${s.dias} ${s.dias === 1 ? "dia" : "dias"})${s.pendente > 0 ? `\nEm conferência pela loja: ${reais(s.pendente)}` : ""}`;
}

// Inclui o cliente na campanha. Devolve o participante, ou o motivo de não ter entrado.
export async function incluirNaCampanha(sb: any, loja: string, d: { nome: string; telefone: string; carro?: string | null; placa?: string | null; journeyId?: string | null; clienteBaseId?: string | null; vendedorId?: string | null; inicio?: string | null; por?: string | null; forcar?: boolean }): Promise<{ part?: any; erro?: string }> {
  const camp = await campanhaDaLoja(sb, loja);
  if (!camp) return { erro: "sem_campanha" };
  const tel = soDigitos(d.telefone);
  if (tel.length < 10) return { erro: "telefone_invalido" };
  const { data: ja } = await sb.from("combustivel_participantes").select("id").eq("dealership", loja).neq("status", "cancelada").ilike("telefone", `%${tel.slice(-8)}`).limit(1);
  if (ja?.length) return { erro: "ja_participa" };
  const v = await vagasDaCampanha(sb, camp);
  if (!v.aberta && !d.forcar) return { erro: v.motivo === "lote esgotado" ? "lote_esgotado" : v.motivo === "prazo encerrado" ? "prazo_encerrado" : "campanha_desligada" };
  const inicio = d.inicio && /^\d{4}-\d{2}-\d{2}$/.test(d.inicio) ? d.inicio : hojeBR();
  const fim = new Date(new Date(`${inicio}T12:00:00Z`).getTime() + (camp.dias - 1) * 86400000).toISOString().slice(0, 10);
  const { data: part, error } = await sb.from("combustivel_participantes").insert({
    dealership: loja, cliente_base_id: d.clienteBaseId || null, journey_id: d.journeyId || null, vendedor_id: d.vendedorId || null,
    nome: String(d.nome || "Cliente").trim().slice(0, 120), telefone: tel.length <= 11 ? `55${tel}` : tel, carro: d.carro ? String(d.carro).slice(0, 120) : null,
    placa: d.placa ? String(d.placa).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) : null, lote: camp.lote, inicio, fim, teto: camp.teto, incluido_por: d.por || null,
  }).select("*").single();
  if (error) return { erro: error.message };
  const depois = await vagasDaCampanha(sb, camp);
  await avisarGrupo(sb, loja, `⛽ *Combustível grátis*: ${String(part.nome).split(" ")[0]} entrou na campanha${part.carro ? ` (${part.carro})` : ""}. Código COMB-${String(part.numero).padStart(4, "0")}, de ${dataBR(part.inicio)} a ${dataBR(part.fim)}, até ${reais(part.teto)}.\nVagas do lote ${camp.lote}: ${depois.usadas} de ${camp.vagas_lote} usadas${depois.restam === 0 ? " · *lote esgotado*" : ` · restam ${depois.restam}`}.`).catch(() => false);
  return { part };
}

// VENDA REGISTRADA: se o comprador é um cliente da prospecção, entra sozinho na campanha (havendo vaga e prazo)
export async function incluirPelaVenda(sb: any, loja: string, j: { id: string; nome: string | null; telefone: string; carro: string | null; placa: string | null; vendedorId: string | null }): Promise<any | null> {
  try {
    const f8 = fone8(j.telefone);
    if (f8.length < 8) return null;
    const { data: cs } = await sb.from("prospeccao_contatos").select("id, cliente_id, cliente:clientes_base(telefone)").eq("dealership", loja).limit(5000);
    const c = (cs || []).find((x: any) => fone8(x.cliente?.telefone) === f8);
    if (!c) return null; // só clientes da prospecção têm direito
    await sb.from("prospeccao_contatos").update({ status: "vendeu", updated_at: new Date().toISOString() }).eq("id", c.id);
    const r = await incluirNaCampanha(sb, loja, { nome: j.nome || "Cliente", telefone: j.telefone, carro: j.carro, placa: j.placa, journeyId: j.id, clienteBaseId: c.cliente_id, vendedorId: j.vendedorId, por: "venda registrada" });
    if (r.erro && ["lote_esgotado", "prazo_encerrado"].includes(r.erro)) {
      await avisarGrupo(sb, loja, `⛽ *Combustível grátis*: ${String(j.nome || "cliente").split(" ")[0]} é da prospecção e comprou${j.carro ? ` (${j.carro})` : ""}, mas *não entrou na campanha*: ${r.erro === "lote_esgotado" ? "o lote de vagas acabou" : "o prazo terminou"}. A gerência decide se abre novo lote e inclui.`).catch(() => false);
    }
    return r.part || null;
  } catch (e) { console.error("campanha na venda:", e); return null; }
}

// NOTA DO ABASTECIMENTO (lida da foto). Posto parceiro e dentro das regras = aprovada na hora; o resto fica
// para a loja conferir. O valor aceito nunca passa do saldo.
export async function registrarNota(sb: any, part: any, n: { valor: number; litros?: number | null; cnpj?: string | null; posto?: string | null; data?: string | null; numero?: string | null; soCombustivel?: boolean; origem?: string }): Promise<{ nota?: any; erro?: string; texto: string }> {
  const valor = Math.round((Number(n.valor) || 0) * 100) / 100;
  if (!(valor > 0)) return { erro: "valor", texto: "Não consegui ler o valor da nota. Pode mandar outra foto, mais de perto e sem reflexo?" };
  const s = await saldoDe(sb, part);
  if (part.inicio > hojeBR()) return { erro: "nao_comecou", texto: `Seu benefício começa em ${dataBR(part.inicio)}. Esta nota não entra.` };
  if (!s.ativa) return { erro: "encerrada", texto: s.restante <= 0 ? "Você já usou todo o valor do benefício. Esta nota não entra." : `O prazo do benefício terminou em ${dataBR(part.fim)}. Esta nota não entra.` };
  const cnpj = soDigitos(n.cnpj).slice(0, 14) || null;
  const dataNota = n.data && /^\d{4}-\d{2}-\d{2}$/.test(n.data) ? n.data : null;
  const numero = n.numero ? String(n.numero).replace(/\s/g, "").slice(0, 40) : null;
  // repetida: mesma nota (número + CNPJ) ou mesmo valor, dia e posto
  const { data: outras } = await sb.from("combustivel_notas").select("id, valor, cnpj, data_nota, numero_nota, status").eq("dealership", part.dealership).neq("status", "recusada").gte("created_at", new Date(Date.now() - 60 * 86400000).toISOString()).limit(2000);
  const repetida = (outras || []).some((o: any) => (numero && o.numero_nota === numero && (!cnpj || o.cnpj === cnpj)) || (Number(o.valor) === valor && dataNota && o.data_nota === dataNota && cnpj && o.cnpj === cnpj));
  if (repetida) return { erro: "repetida", texto: "Essa nota já foi registrada antes. Cada nota vale uma vez só." };
  const postos = await postosDaLoja(sb, part.dealership);
  const posto = cnpj ? postos.find((p) => soDigitos(p.cnpj) === cnpj) : null;
  const motivos: string[] = [];
  if (!posto) motivos.push(cnpj ? "posto fora da lista de parceiros" : "não deu para ler o CNPJ do posto");
  if (dataNota && (dataNota < part.inicio || dataNota > part.fim)) motivos.push("data da nota fora do período do benefício");
  if (!dataNota) motivos.push("não deu para ler a data da nota");
  if (n.soCombustivel === false) motivos.push("a nota tem itens que não são combustível");
  const aprovada = !motivos.length;
  const aceito = aprovada ? Math.min(valor, s.restante) : 0;
  const { data: nota, error } = await sb.from("combustivel_notas").insert({
    dealership: part.dealership, participante_id: part.id, valor, valor_aceito: aceito, litros: Number(n.litros) > 0 ? Math.round(Number(n.litros) * 100) / 100 : null,
    posto_id: posto?.id || null, posto_nome: (posto?.nome || n.posto || "").slice(0, 120) || null, cnpj, data_nota: dataNota, numero_nota: numero,
    status: aprovada ? "aprovada" : "pendente", motivo: aprovada ? null : motivos.join("; "), origem: n.origem || "whatsapp",
  }).select("*").single();
  if (error) return { erro: error.message, texto: "Não consegui registrar a nota agora. Tente de novo em instantes." };
  const depois = await saldoDe(sb, part);
  if (!aprovada) {
    await avisarGrupo(sb, part.dealership, `⛽ *Combustível grátis: nota para conferir*\n${String(part.nome).split(" ")[0]} (COMB-${String(part.numero).padStart(4, "0")}) mandou uma nota de ${reais(valor)}${n.posto ? ` · ${n.posto}` : ""}.\nMotivo: ${motivos.join("; ")}.\nAprovar ou recusar: na campanha, no painel ou no link da gerência.`).catch(() => false);
    return { nota, texto: `Recebi a nota de ${reais(valor)}, mas ela ficou *para a loja conferir* (${motivos.join("; ")}). Assim que decidirem, o saldo é atualizado.` };
  }
  const passou = valor > aceito;
  if (depois.restante <= 0) await sb.from("combustivel_participantes").update({ status: "encerrada" }).eq("id", part.id);
  const perto = depois.restante > 0 && (depois.dias <= 5 || depois.restante <= 300);
  if (perto && !part.aviso_fim_em) await sb.from("combustivel_participantes").update({ aviso_fim_em: new Date().toISOString() }).eq("id", part.id);
  return { nota, texto: `${perto ? `⚠️ Seu benefício está perto do fim: ${depois.dias <= 5 ? `faltam ${depois.dias} ${depois.dias === 1 ? "dia" : "dias"}` : `restam ${reais(depois.restante)}`}.\n` : ""}✅ Nota de ${reais(valor)} registrada${posto ? ` · ${posto.nome}` : ""}.${passou ? ` Entraram ${reais(aceito)}, que era o que restava do benefício; a diferença de ${reais(valor - aceito)} é por sua conta.` : ""}\nUsado: ${reais(depois.usado)} de ${reais(part.teto)} · disponível: *${reais(depois.restante)}*${depois.restante > 0 ? ` · vale até ${dataBR(part.fim)} (${depois.dias} ${depois.dias === 1 ? "dia" : "dias"})` : "\nVocê usou todo o valor do benefício. Obrigado por participar!"}` };
}

// AVISO DE FIM (tick): faltando 5 dias ou R$ 300, o cliente é avisado uma vez. Conversa aberta nas últimas
// 24h = texto livre; fora dela, o modelo aprovado de mensagem do Co-pilot.
export async function avisosFimTick(sb: any): Promise<number> {
  let n = 0;
  try {
    const { data: ps } = await sb.from("combustivel_participantes").select("*").eq("status", "ativa").is("aviso_fim_em", null).lte("inicio", hojeBR()).limit(100);
    for (const p of ps || []) {
      const s = await saldoDe(sb, p);
      if (!s.ativa) { if (p.fim < hojeBR() || s.restante <= 0) await sb.from("combustivel_participantes").update({ status: "encerrada" }).eq("id", p.id); continue; }
      if (!(s.dias <= 5 || s.restante <= 300)) continue;
      const { data: travou } = await sb.from("combustivel_participantes").update({ aviso_fim_em: new Date().toISOString() }).eq("id", p.id).is("aviso_fim_em", null).select("id");
      if (!travou?.length) continue;
      const nome = String(p.nome).trim().split(/\s+/)[0];
      const txt = `${nome}, seu combustível grátis da ${p.dealership} está perto do fim: ${s.dias <= 5 ? `faltam ${s.dias} ${s.dias === 1 ? "dia" : "dias"} (vale até ${dataBR(p.fim)})` : `restam ${reais(s.restante)}`}. Disponível: ${reais(s.restante)}. Aproveite nos postos parceiros e mande a foto da nota aqui.`;
      const wa = await loadWaSettings(sb), fone = soDigitos(p.telefone);
      const foi = (await janelaAberta(sb, fone)) ? await waSendText(wa, fone, `⛽ ${txt}`).catch(() => false) : await waSendTemplate(wa, fone, "copilot_msg", [txt]).catch(() => false);
      if (foi) n++;
    }
  } catch (e) { console.error("avisos de fim do combustível:", e); }
  return n;
}

// LINK DO POSTO: o frentista acha o cliente pela placa ou pelo código e vê o que ainda pode abastecer
export async function participanteParaOPosto(sb: any, loja: string, busca: string): Promise<any | null> {
  const b = String(busca || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (b.length < 4) return null;
  const { data } = await sb.from("combustivel_participantes").select("*").eq("dealership", loja).neq("status", "cancelada").order("created_at", { ascending: false }).limit(500);
  const num = /^(COMB)?0*(\d{1,6})$/.exec(b)?.[2];
  return (data || []).find((p: any) => (p.placa && p.placa === b) || (num && String(p.numero) === num)) || null;
}
// abastecimento registrado pelo próprio posto: entra aprovado, limitado ao saldo
export async function registrarPeloPosto(sb: any, posto: any, part: any, valor: number, litros: number | null, numero: string | null): Promise<{ erro?: string; maximo?: number; saldo?: any }> {
  const v = Math.round((Number(valor) || 0) * 100) / 100;
  if (!(v > 0) || v > 5000) return { erro: "valor_invalido" };
  const s = await saldoDe(sb, part);
  if (!s.ativa) return { erro: "beneficio_encerrado" };
  if (v > s.restante + 0.005) return { erro: "acima_do_saldo", maximo: s.restante };
  const { error } = await sb.from("combustivel_notas").insert({ dealership: part.dealership, participante_id: part.id, valor: v, valor_aceito: v, litros: Number(litros) > 0 ? Math.round(Number(litros) * 100) / 100 : null,
    posto_id: posto.id, posto_nome: posto.nome, cnpj: soDigitos(posto.cnpj) || null, data_nota: hojeBR(), numero_nota: numero ? String(numero).replace(/\s/g, "").slice(0, 40) : null, status: "aprovada", origem: "posto" });
  if (error) return { erro: error.message };
  const depois = await saldoDe(sb, part);
  if (depois.restante <= 0) await sb.from("combustivel_participantes").update({ status: "encerrada" }).eq("id", part.id);
  return { saldo: depois };
}
