// TotexCar Co-pilot — Alertas de vencimento via WhatsApp (DUAL: Uazapi OU API oficial Meta)
// Roda diariamente (pg_cron). Para cada usuário/veículo, avisa sobre vencimentos
// de licenciamento, IPVA, seguro e CNH em marcos (30/15/7/1/0 dias) e quando vencido.
// v4: + parcelas de financiamento (5/1/0) e PRAZO DE RECURSO de multas (5/3/1/0).
// v8: + RADAR da Garagem Totex — avisa quando um carro do desejo aparece no estoque do marketplace.
// v9: TODO alerta é iniciado pelo negócio → na API oficial sai por TEMPLATE aprovado (ver _shared/wa.ts).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.50.5";
import { loadWaSettings, waSendTemplate, waSendMenu, waSendImage, waProvider, garantirTemplateImagem, type WaSettings } from "../_shared/wa.ts";
import { composeProactive, loadDossier, pickAngle, type AIConfig } from "../_shared/proactive.ts";
import { careStreak, careDecay, careStatement, lojasAderidas } from "../_shared/care-score.ts";
import { kmMedioDia, syncCalendar, projectRevisions } from "../_shared/calendar.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
import { secretOk, unauthorized } from "../_shared/secret.ts";
import { calcTendencia, tendenciaDaConta, textoAlerta } from "../_shared/fipe-tendencia.ts";
import { registrarOportunidade, diasDesdeCompra, DIAS_PARA_ALERTA_DE_VALOR, variantesTel } from "../_shared/posvenda.ts";
import { kmTick, insightKm, abrirPedidoKm, IMAGEM_REGISTRO_KM, type AcaoKm } from "../_shared/km.ts";
import { aplicarPreparacaoDaJornada } from "../_shared/preparacao.ts";
import { oleoTick, insightOleo, RE_OLEO } from "../_shared/oleo.ts";
const MARKETPLACE = (Deno.env.get("MARKETPLACE_URL") || "https://totexmotors.com").replace(/\/+$/, "");

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

const MARKS = [30, 15, 7, 1, 0];

const onlyDigits = (s: string) => (s || "").replace(/\D/g, "");

let _wa: WaSettings | null = null;
async function waS(): Promise<WaSettings> {
  if (_wa) return _wa;
  _wa = await loadWaSettings(supabase);
  return _wa;
}
// Envia um alerta (iniciado pelo negócio) pelo template certo; no uazapi vira o texto equivalente.
// Devolve se o WhatsApp ACEITOU (tenta 2x). Quem chama só conta como avisado se der true.
async function sendTpl(phone: string, name: string, params: any[]): Promise<boolean> {
  for (let t = 0; t < 2; t++) {
    try { if (await waSendTemplate(await waS(), phone, name, params)) return true; } catch (e) { console.error("sendTpl:", name, e); }
    if (t === 0) await new Promise((r) => setTimeout(r, 1500));
  }
  console.error("sendTpl FALHOU:", name, phone.slice(-4));
  return false;
}

// AVISO SÓ CONTA SE CHEGOU: o notification_log é reservado antes (evita duplicar entre execuções) e,
// se o envio falhar, a reserva é apagada → a próxima rodada tenta de novo.
async function liberarAviso(userId: string, kind: string, dueDate: string) {
  const { error } = await supabase.from("notification_log").delete().eq("user_id", userId).eq("kind", kind).eq("due_date", dueDate);
  if (error) console.error("liberarAviso:", kind, error.message);
}
// Marco da vez: o menor marco >= dias que faltam, aceitando até 2 dias de atraso (se o aviso do
// "faltam 3 dias" falhou, ele ainda sai no dia seguinte, com o texto certo de "faltam 2 dias").
function marcoAtual(days: number, marks: number[]): number | null {
  const m = [...marks].sort((a, b) => a - b).find((x) => x >= days);
  return m != null && m - days <= 2 ? m : null;
}

// ---- PROATIVO COMPOSTO POR IA (MODULO-PROATIVO-TOTEXCAR.md) ----
// O insight vem calculado em código; a IA só ESCREVE a mensagem. Qualquer falha (sem chave,
// JSON inválido, template não aprovado, tom comercial) cai no template fixo antigo — nada quebra.
let _ai: AIConfig | null = null;
async function aiCfg(): Promise<AIConfig> {
  if (_ai) return _ai;
  const { data } = await supabase.from("app_settings")
    .select("ai_provider, ai_model, openai_api_key, anthropic_api_key, gemini_api_key").eq("id", 1).single();
  const provider = data?.ai_provider || "anthropic";
  const key = provider === "openai" ? (data?.openai_api_key || "")
    : provider === "gemini" ? (data?.gemini_api_key || "")
    : (data?.anthropic_api_key || "");
  const defaults: Record<string, string> = { anthropic: "claude-opus-4-8", openai: "gpt-4o", gemini: "gemini-2.5-flash" };
  _ai = { provider, model: data?.ai_model || defaults[provider], key };
  return _ai;
}

// Compõe e envia a proativa via IA. Retorna true se ENVIOU (por IA). `fallback` é chamado quando
// a IA falha; quando a IA decide PULAR: com forceSend=true cai no fallback (prazo legal nunca
// se perde), sem forceSend a mensagem é simplesmente não enviada nesta rodada.
async function sendProactiveIA(u: any, phone: string, insight: any, opts: {
  carro?: string; forceSend?: boolean; assuntoDefault: string; fallback: () => Promise<boolean | void>; variante?: string;
}): Promise<boolean> {
  // true = mensagem ENTREGUE ao WhatsApp (pela IA ou pelo template fixo), ou a IA decidiu pular um aviso opcional
  const fb = async () => (await opts.fallback()) !== false;
  try {
    const cfg = await aiCfg();
    if (!cfg.key) return await fb();
    const d = await loadDossier(supabase, u.id);
    const { data: lastPro } = await supabase.from("whatsapp_events")
      .select("parsed").eq("user_id", u.id).eq("kind", "proativo")
      .order("created_at", { ascending: false }).limit(1);
    const ultima = lastPro?.[0]?.parsed?.texto || "";
    const angulo = pickAngle(u.last_proactive_angle);
    const out = await composeProactive(cfg, {
      insight, angulo, memorias: d.memorias, loops: d.loops, ultima,
      unanswered: Number(u.proactive_unanswered) || 0,
      nome: String(u.name || "").split(" ")[0], carro: opts.carro || "",
      pro: !!u.driver_mode, loja: u.dealership || "",
    });
    if (out === "pular") return opts.forceSend ? await fb() : true;
    if (!out) return await fb();
    if (opts.variante) out.variante = opts.variante; // botões certos pro fluxo (ex.: óleo vencido → Já resolvi | Me ajuda)
    const ok = await waSendTemplate(await waS(), phone, out.variante, [out.texto]);
    if (!ok) return await fb(); // template ainda não aprovado, etc.
    await supabase.from("users").update({
      proactive_unanswered: (Number(u.proactive_unanswered) || 0) + 1,
      last_proactive_angle: out.angulo_usado,
      last_proactive_at: new Date().toISOString(),
    }).eq("id", u.id);
    await supabase.from("whatsapp_events").insert({
      from_phone: phone, user_id: u.id, kind: "proativo", status: "sent",
      raw: { proativo: true }, parsed: { assunto: out.assunto || opts.assuntoDefault, texto: out.texto, variante: out.variante },
    });
    return true;
  } catch (e) {
    console.error("sendProactiveIA:", e);
    try { return await fb(); } catch { return false; }
  }
}

// janela de 24h aberta? (o cliente mandou mensagem nas últimas ~23h → dá pra mandar imagem livre, sem template)
async function janelaAberta(phone: string): Promise<boolean> {
  try {
    const desde = new Date(Date.now() - 23 * 3600_000).toISOString();
    const { data } = await supabase.from("whatsapp_events").select("id").in("from_phone", variantesTel(phone))
      .neq("status", "sent").gte("created_at", desde).limit(1);
    return !!data?.length;
  } catch { return false; }
}

// REFORÇO DO REGISTRO DE KM: a peça visual "registro de km pendente". Na janela de 24h vai como imagem
// livre; fora dela, pelo template copilot_km_registro (header imagem); sem template aprovado, texto.
async function enviarReforcoKm(u: any, phone: string, k: AcaoKm): Promise<boolean> {
  const legenda = `⚠️ *Registro de km pendente*\n\n${k.texto.charAt(0).toUpperCase()}${k.texto.slice(1)}\n\nRegistrar o km faz parte do *controle de manutenção* do seu carro: é com ele que eu aviso a troca de óleo e as revisões na hora certa. Mande a *foto do painel* (ou digite o km) aqui mesmo. 📸`;
  const wa = await waS();
  let ok = false;
  if (await janelaAberta(phone)) ok = await waSendImage(wa, phone, IMAGEM_REGISTRO_KM, legenda);
  if (!ok) ok = await waSendTemplate(wa, phone, "copilot_km_registro", [k.texto], { imageUrl: IMAGEM_REGISTRO_KM });
  if (!ok) ok = await waSendTemplate(wa, phone, "copilot_msg", [`⚠️ Registro de km pendente: ${k.texto} Registrar o km faz parte do controle de manutenção do seu carro — mande a foto do painel (ou digite o km) aqui mesmo.`]);
  if (ok) {
    await supabase.from("whatsapp_events").insert({
      from_phone: phone, user_id: u.id, kind: "proativo", status: "sent",
      raw: { proativo: true, km_reforco: true }, parsed: { assunto: "km_registro", texto: `Registro de km pendente: ${k.texto} Mande a foto do painel ou digite o km.`, variante: "copilot_km_registro" },
    });
  }
  return ok;
}

function daysUntil(dateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [y, m, d] = dateStr.split("-").map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

function fmt(dateStr: string) {
  const [y, m, d] = dateStr.split("-");
  return `${d}/${m}/${y}`;
}

const LABELS: Record<string, string> = {
  licenciamento: "licenciamento",
  ipva: "IPVA",
  seguro: "seguro",
  cnh: "CNH (carta de habilitação)",
};

async function maybeNotify(
  userId: string, phone: string, doc: string, dueDate: string, vehicleName: string,
) {
  const days = daysUntil(dueDate);
  let kind = "";
  let situacao = "";
  const label = LABELS[doc];
  const alvo = doc === "cnh" ? "sua " + label : `o ${label} de ${vehicleName || "seu veículo"}`;

  const marco = days >= 0 ? marcoAtual(days, MARKS) : null;
  if (days < 0) {
    kind = `${doc}_overdue`;
    situacao = "está VENCIDO — regularize o quanto antes para evitar multas";
  } else if (marco != null) {
    kind = `${doc}_d${marco}`;
    situacao = days === 0 ? "vence HOJE" : days === 1 ? "vence AMANHÃ" : `vence em ${days} dias`;
  } else {
    return false;
  }

  // dedup: insere no log; se já existir (unique), pula o envio
  const { error } = await supabase
    .from("notification_log")
    .insert({ user_id: userId, kind, due_date: dueDate, channel: "whatsapp" });
  if (error) {
    if ((error as any).code === "23505") return false; // já notificado
    console.error("erro notification_log:", error);
    return false;
  }
  if (await sendTpl(phone, "vencimento_documento", [alvo, situacao, fmt(dueDate)])) return true;
  await liberarAviso(userId, kind, dueDate);
  return false;
}

// Marcos de alerta da parcela do financiamento (mais curtos que os vencimentos anuais)
const PARCELA_MARKS = [5, 1, 0];

function addMonthsStr(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const base = new Date(y, (m - 1) + months, 1);
  const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  base.setDate(Math.min(d, lastDay));
  const mm = String(base.getMonth() + 1).padStart(2, "0");
  const dd = String(base.getDate()).padStart(2, "0");
  return `${base.getFullYear()}-${mm}-${dd}`;
}

async function maybeNotifyParcela(userId: string, phone: string, f: any, dueDate: string) {
  const days = daysUntil(dueDate);
  const banco = f.banco ? String(f.banco) : "do seu carro";
  const parcelaNum = Number(f.parcelas_pagas) + 1;
  const valor = `R$ ${Number(f.valor_parcela).toFixed(2).replace(".", ",")}`;
  let kind = "";
  let situacao = "";
  if (days < 0) {
    kind = `parcela:${f.id}:overdue`;
    situacao = "está ATRASADA — evite juros e pague o quanto antes";
  } else if (marcoAtual(days, PARCELA_MARKS) != null) {
    kind = `parcela:${f.id}:d${marcoAtual(days, PARCELA_MARKS)}`;
    situacao = days === 0 ? "vence HOJE" : days === 1 ? "vence AMANHÃ" : `vence em ${days} dias`;
  } else {
    return false;
  }
  const { error } = await supabase
    .from("notification_log")
    .insert({ user_id: userId, kind, due_date: dueDate, channel: "whatsapp" });
  if (error) {
    if ((error as any).code === "23505") return false;
    console.error("erro notification_log parcela:", error);
    return false;
  }
  // linha digitável vai junto (copia e cola). Prioridade: boleto da PARCELA CERTA no carnê salvo
  // (mapa boletos {parcela: linha}); fallback: boleto avulso salvo (pode ser de outra parcela).
  const linhaCarne = (f.boletos || {})[String(parcelaNum)];
  const boletoInfo = linhaCarne
    ? `Linha digitável (copia e cola): ${linhaCarne}`
    : f.boleto_linha
    ? `Linha digitável (copia e cola): ${f.boleto_linha} — se este boleto for de outra parcela, me mande o carnê em PDF que eu atualizo.`
    : `Me mande o carnê em PDF (ou a foto do boleto) que eu envio a linha digitável junto com o lembrete, todo mês.`;
  if (await sendTpl(phone, "parcela_financiamento", [banco, `${parcelaNum}/${f.num_parcelas}`, valor, situacao, fmt(dueDate), boletoInfo])) return true;
  await liberarAviso(userId, kind, dueDate);
  return false;
}

// ---- Resumo semanal do Motorista PRO (TotexCar Co-pilot PRO) ----
// Roda às segundas: fatura/gastos/lucro (+ lucro/km) da semana anterior (seg–dom).
const fmtBRL = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

function lastWeekRange(): { de: string; ate: string; weekKey: string } {
  const now = new Date();
  const dow = now.getDay(); // 0=dom
  const monThis = new Date(now); monThis.setDate(now.getDate() - ((dow + 6) % 7)); // segunda desta semana
  const monPrev = new Date(monThis); monPrev.setDate(monThis.getDate() - 7);
  const sunPrev = new Date(monThis); sunPrev.setDate(monThis.getDate() - 1);
  const iso = (d: Date) => d.toISOString().split("T")[0];
  return { de: iso(monPrev), ate: iso(sunPrev), weekKey: iso(monPrev) };
}

// soma receita/despesa/km de um intervalo (insight engine: cálculo é SEMPRE em código)
async function weekTotals(userId: string, de: string, ate: string) {
  const { data: tx } = await supabase.from("transactions")
    .select("amount, type, odometer")
    .eq("user_id", userId).gte("transaction_date", de).lte("transaction_date", ate);
  let receita = 0, despesa = 0;
  const odos: number[] = [];
  (tx || []).forEach((t: any) => {
    if (t.type === "income") receita += Math.abs(Number(t.amount));
    else despesa += Math.abs(Number(t.amount));
    if (Number(t.odometer) > 0) odos.push(Number(t.odometer));
  });
  const km = odos.length >= 2 ? Math.round(Math.max(...odos) - Math.min(...odos)) : null;
  return { receita, despesa, lucro: receita - despesa, km };
}

async function maybeWeeklyPro(u: any, phone: string, carro: string) {
  if (new Date().getDay() !== 1) return false; // só segunda
  const { de, ate, weekKey } = lastWeekRange();
  const cur = await weekTotals(u.id, de, ate);
  // resumo de GANHOS é só pra quem trabalhou com o carro na semana: sem receita, não manda
  // (antes saía "você não teve receita essa semana" pra quem só usa o carro no dia a dia)
  if (!(cur.receita > 0)) return false;

  // dedup por semana
  const { error } = await supabase.from("notification_log")
    .insert({ user_id: u.id, kind: `pro_weekly:${weekKey}`, due_date: weekKey, channel: "whatsapp" });
  if (error) { if ((error as any).code === "23505") return false; console.error("log pro_weekly:", error); return false; }

  // semana ANTERIOR à anterior, pra tendência do lucro/km (o que o template fixo nunca teve)
  const deD = new Date(de + "T12:00:00"); deD.setDate(deD.getDate() - 7);
  const ateD = new Date(de + "T12:00:00"); ateD.setDate(ateD.getDate() - 1);
  const iso = (d: Date) => d.toISOString().split("T")[0];
  const prev = await weekTotals(u.id, iso(deD), iso(ateD));

  const lucroKm = cur.km && cur.km > 0 ? Number((cur.lucro / cur.km).toFixed(2)) : null;
  const lucroKmPrev = prev.km && prev.km > 0 ? Number((prev.lucro / prev.km).toFixed(2)) : null;

  const insight = {
    tipo: "resumo_pro_semanal", periodo: `${fmt(de)} a ${fmt(ate)}`,
    receita: cur.receita, despesa: cur.despesa, lucro: cur.lucro,
    km: cur.km, lucro_km: lucroKm, lucro_km_semana_anterior: lucroKmPrev,
  };
  const fallback = async () => {
    const kmLinha = cur.km && cur.km > 0
      ? `🛣️ ${cur.km.toLocaleString("pt-BR")} km rodados, lucro de ${fmtBRL(cur.lucro / cur.km)} por km.`
      : `Bora pra mais uma semana!`;
    return await sendTpl(phone, "resumo_pro_semanal", [
      `${fmt(de)} a ${fmt(ate)}`, fmtBRL(cur.receita), fmtBRL(cur.despesa),
      `${cur.lucro >= 0 ? "sobrou" : "ficou negativo"} ${fmtBRL(cur.lucro)}`, kmLinha,
    ]);
  };
  if (await sendProactiveIA(u, phone, insight, { carro, assuntoDefault: "resumo_pro", forceSend: true, fallback })) return true;
  await liberarAviso(u.id, `pro_weekly:${weekKey}`, weekKey);
  return false;
}

// ---- Relatório fiscal mensal do PRO (dia 1º–3) + alertas de limite MEI ----
// Gera o relatório do mês FECHADO na edge fiscal-report e convida pela proativa IA
// (variante "Ver agora"); o PDF sai quando o usuário responde (janela de 24h reaberta).
async function maybeMonthlyFiscal(u: any, phone: string, carro: string): Promise<boolean> {
  if (new Date().getDate() > 3) return false;
  const prev = new Date(); prev.setDate(1); prev.setMonth(prev.getMonth() - 1);
  const periodo = prev.toISOString().slice(0, 7);

  const { error } = await supabase.from("notification_log")
    .insert({ user_id: u.id, kind: `fiscal:${periodo}`, due_date: `${periodo}-01`, channel: "whatsapp" });
  if (error) { if ((error as any).code === "23505") return false; console.error("log fiscal:", error); return false; }

  const res = await fetch(`${SUPABASE_URL}/functions/v1/fiscal-report`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICE_ROLE}`, apikey: SERVICE_ROLE },
    body: JSON.stringify({ user_id: u.id, periodo, kind: "mensal" }),
  });
  const r = await res.json().catch(() => ({}));
  if (!r?.ok) return false; // sem movimento no mês = não incomoda

  const t = r.totals || {};
  const insight = {
    tipo: "relatorio_mensal", periodo: r.label, receita: t.receita, despesa: t.despesa,
    lucro: t.lucro, km: t.km, rs_km: t.rs_km, mei_pct: t.mei_pct,
    observacao: "o PDF já está pronto; se ele quiser ver, responde e recebe na conversa",
  };
  const fallback = async () => {
    await sendTpl(phone, "copilot_msg", [
      `Seu relatório de ${r.label} fechou: faturou ${fmtBRL(Number(t.receita) || 0)}, gastou ${fmtBRL(Number(t.despesa) || 0)}, lucro de ${fmtBRL(Number(t.lucro) || 0)}. Quer o PDF pro contador? É só responder "relatório".`,
    ]);
  };
  await sendProactiveIA(u, phone, insight, { carro, assuntoDefault: "relatorio_mensal", forceSend: true, fallback });

  // limite MEI: avisos únicos por ano ao cruzar 70% e 90%
  const pct = Number(t.mei_pct) || 0;
  const ano = periodo.slice(0, 4);
  for (const marco of [90, 70]) {
    if (pct < marco) continue;
    const { error: e2 } = await supabase.from("notification_log")
      .insert({ user_id: u.id, kind: `mei:${ano}:${marco}`, due_date: `${ano}-12-31`, channel: "whatsapp" });
    if (e2) break; // 23505 = já avisado deste marco (e implicitamente do menor)
    const insightMei = { tipo: "mei_limite", pct, marco, ano, observacao: "informação que PROTEGE o motorista — tom de cuidado, sem bronca; sugerir conversar com o contador" };
    await sendProactiveIA(u, phone, insightMei, {
      carro, assuntoDefault: "mei_limite", forceSend: true,
      fallback: async () => {
        await sendTpl(phone, "copilot_msg", [
          `Atenção: sua receita registrada em ${ano} já está em ${pct}% do limite anual do MEI. Vale conferir com seu contador como se organizar até dezembro.`,
        ]);
      },
    });
    break;
  }
  return true;
}

// Marcos do prazo de recurso de multa (curtos: o recurso é urgente)
const MULTA_MARKS = [5, 3, 1, 0];

async function maybeNotifyMulta(u: any, phone: string, m: any, appUrl: string, carro: string) {
  const days = daysUntil(m.prazo_recurso);
  const marco = days >= 0 ? marcoAtual(days, MULTA_MARKS) : null;
  if (marco == null) return false; // prazo vencido não notifica (recurso perdeu o objeto)
  const kind = `multa:${m.id}:d${marco}`;
  const desc = m.descricao || "sua multa";
  const valor = m.valor != null ? ` (R$ ${Number(m.valor).toFixed(2).replace(".", ",")})` : "";
  const quando = days === 0 ? "termina HOJE" : days === 1 ? "termina AMANHÃ" : `termina em ${days} dias`;
  const instrucao = m.recurso_texto
    ? `Seu recurso já está PRONTO no app, é só copiar e protocolar no órgão autuador: ${appUrl}/multas`
    : `Me mande a foto da multa que eu preparo o recurso pra você. 📄`;

  const { error } = await supabase
    .from("notification_log")
    .insert({ user_id: u.id, kind, due_date: m.prazo_recurso, channel: "whatsapp" });
  if (error) {
    if ((error as any).code === "23505") return false; // já notificado
    console.error("erro notification_log multa:", error);
    return false;
  }
  const insight = {
    tipo: "multa_prazo", dias: days, descricao: desc,
    valor: m.valor != null ? Number(m.valor) : null, chance: m.chance || null,
    recurso_pronto: !!m.recurso_texto, link_recurso: m.recurso_texto ? `${appUrl}/multas` : null,
  };
  const fallback = () => sendTpl(phone, "prazo_recurso_multa", [`${desc}${valor}`, quando, fmt(m.prazo_recurso), instrucao]);
  // prazo LEGAL: forceSend — se a IA pular/falhar, o template fixo garante o aviso
  if (await sendProactiveIA(u, phone, insight, { carro, assuntoDefault: "multa_prazo", forceSend: true, fallback })) return true;
  await liberarAviso(u.id, kind, m.prazo_recurso);
  return false;
}

// ---- PEDÁGIO FREE FLOW (sem cancela) ----
// Cobrança que o cliente informou (pedagios): lembra 7/3/1/0 dias antes e 1x depois de vencer, até ele
// dizer que pagou. Sem vencimento: 1 lembrete pra conferir no app CNH do Brasil (5 dias depois de registrar).
const PEDAGIO_MARKS = [7, 3, 1, 0];
const ONDE_PAGAR = "Pague no site ou app da concessionária. Pra conferir: app CNH do Brasil → Veículos → seu carro → Pedágio Eletrônico.";
async function maybeNotifyPedagio(u: any, phone: string, p: any, carro: string): Promise<boolean> {
  const oque = [p.rodovia, p.concessionaria].filter(Boolean).join(" · ") || "pedágio sem cancela (Free Flow)";
  const valor = p.valor != null ? ` de R$ ${Number(p.valor).toFixed(2).replace(".", ",")}` : "";
  let kind = "", texto = "", insight: any;
  if (!p.vencimento) {
    const desde = Math.floor((Date.now() - new Date(p.created_at).getTime()) / 86400000);
    if (desde < 5 || desde > 20) return false;
    kind = `pedagio:${p.id}:sem_venc`;
    texto = `Lembrete do pedágio sem cancela (${oque}): a passagem já apareceu no app CNH do Brasil (Veículos → seu carro → Pedágio Eletrônico)? O prazo pra pagar é de 30 dias depois que fica "pendente de pagamento". Me manda o vencimento que eu te aviso antes. Se já pagou, é só me dizer "paguei o pedágio".`;
    insight = { tipo: "pedagio_conferir", trecho: oque, prazo_normal_dias: 30, como_consultar: "app CNH do Brasil → Veículos → carro → Pedágio Eletrônico", observacao: "o Co-pilot NÃO vê as passagens: pedir pra ele conferir e mandar o vencimento; se já pagou, responder 'paguei o pedágio'" };
  } else {
    const days = daysUntil(p.vencimento);
    if (days < 0) {
      if (days < -3) return false;
      kind = `pedagio:${p.id}:venceu`;
      texto = `⚠️ O pedágio sem cancela${valor} (${oque}) venceu em ${fmt(p.vencimento)}. Pague o quanto antes: a falta de pagamento pode virar multa e pontos na CNH. ${ONDE_PAGAR} Já pagou? Me diga "paguei o pedágio".`;
    } else {
      const marco = marcoAtual(days, PEDAGIO_MARKS);
      if (marco == null) return false;
      kind = `pedagio:${p.id}:d${marco}`;
      const quando = days === 0 ? "vence HOJE" : days === 1 ? "vence AMANHÃ" : `vence em ${days} dias (${fmt(p.vencimento)})`;
      texto = `🚧 O pedágio sem cancela${valor} (${oque}) ${quando}. ${ONDE_PAGAR} Já pagou? Me diga "paguei o pedágio" que eu paro de lembrar.`;
    }
    insight = { tipo: "pedagio_vencimento", trecho: oque, valor: p.valor != null ? Number(p.valor) : null, vencimento: p.vencimento, dias: daysUntil(p.vencimento), onde_pagar: ONDE_PAGAR, observacao: "não pagar pode virar multa e pontos; se já pagou, responder 'paguei o pedágio'. Nunca diga que confirmamos pagamento." };
  }
  const due = p.vencimento || String(p.created_at).split("T")[0];
  const { error } = await supabase.from("notification_log").insert({ user_id: u.id, kind, due_date: due, channel: "whatsapp" });
  if (error) { if ((error as any).code !== "23505") console.error("log pedagio:", error); return false; }
  const ok = await sendProactiveIA(u, phone, insight, { carro, assuntoDefault: "pedagio", forceSend: true, fallback: () => sendTpl(phone, "copilot_msg", [texto]) });
  if (!ok) await liberarAviso(u.id, kind, due);
  return ok;
}

// Depois da VIAGEM planejada no Co-pilot cuja rota tem Free Flow: 1 lembrete pra conferir as passagens.
// (o plano não tem a data da viagem: considera pedido + dias de viagem + 2 dias; só planos dos últimos 25 dias)
async function maybeFreeFlowViagem(u: any, phone: string, carro: string): Promise<boolean> {
  const desde = new Date(Date.now() - 25 * 86400000).toISOString();
  const { data: planos, error: ep } = await supabase.from("viagem_planos").select("id, destino, dias, plano, created_at")
    .eq("user_id", u.id).gte("created_at", desde).order("created_at", { ascending: false }).limit(5);
  if (ep) return false;
  for (const vp of planos || []) {
    const ff = vp.plano?.free_flow;
    if (!ff) continue;
    const dias = Math.min(Math.max(parseInt(String(vp.dias || "2"), 10) || 2, 1), 15);
    if (Date.now() < new Date(vp.created_at).getTime() + (dias + 2) * 86400000) continue;
    const kind = `ff_viagem:${vp.id}`, due = String(vp.created_at).split("T")[0];
    const { error } = await supabase.from("notification_log").insert({ user_id: u.id, kind, due_date: due, channel: "whatsapp" });
    if (error) continue; // já lembrado
    const trechos = (ff.trechos || []).join("; ");
    const texto = `Se você já fez a viagem${vp.destino ? ` pra ${vp.destino}` : ""}: o caminho tem pedágio sem cancela (Free Flow)${trechos ? ` — ${trechos}` : ""}. Sem tag, confira no app CNH do Brasil (Veículos → seu carro → Pedágio Eletrônico) e pague em até 30 dias no canal da concessionária, pra não virar multa. Me manda a cobrança que eu te lembro antes de vencer.`;
    const insight = { tipo: "free_flow_pos_viagem", destino: vp.destino || null, trechos: ff.trechos || [], prazo_normal_dias: 30, como_consultar: "app CNH do Brasil → Veículos → carro → Pedágio Eletrônico", observacao: "não sabemos se ele já viajou: comece com 'se você já fez a viagem'. Ofereça registrar a cobrança. Com tag válida o pagamento é automático." };
    const ok = await sendProactiveIA(u, phone, insight, { carro, assuntoDefault: "free_flow", forceSend: true, fallback: () => sendTpl(phone, "copilot_msg", [texto]) });
    if (!ok) await liberarAviso(u.id, kind, due);
    return ok; // no máximo 1 por rodada
  }
  return false;
}

// ---- RADAR da Garagem Totex ----
// Cruza cada desejo salvo (car_radar) com o estoque AO VIVO do marketplace e avisa no WhatsApp
// quando um carro NOVO (ainda não avisado) casa com o filtro. Dedup por (radar, veículo) no
// notification_log usando a data de criação do radar como âncora estável → avisa 1x por carro.
// mapa nome-da-loja → dealershipId (p/ escopar o radar do cliente pela loja dele), cacheado no isolate
let _dealerIds: Record<string, string> | null = null;
async function dealerIdByName(name?: string | null): Promise<string | null> {
  if (!name) return null;
  if (!_dealerIds) {
    try {
      const res = await fetch(`${MARKETPLACE}/api/dealerships`, { headers: { Accept: "application/json" } });
      const d = await res.json().catch(() => []);
      const arr = Array.isArray(d) ? d : (d?.data || []);
      const m: Record<string, string> = {};
      for (const x of arr) if (x?.id && x?.name) m[String(x.name).trim().toLowerCase()] = x.id;
      _dealerIds = m;
    } catch { _dealerIds = {}; }
  }
  return _dealerIds[String(name).trim().toLowerCase()] || null;
}

// carro abaixo da FIPE = "oferta imperdível" (prioriza na notificação do radar)
const abaixoFipe = (v: any) => v?.fipePrice && Number(v.price) > 0 && Number(v.price) < Number(v.fipePrice);

async function fetchRadarMatches(r: any, dealershipId?: string | null) {
  const u = new URL(`${MARKETPLACE}/api/vehicles`);
  const params: Record<string, unknown> = {
    brand: r.brand || undefined, search: r.model || undefined,
    maxPrice: r.max_price || undefined, minYear: r.min_year || undefined,
    maxMileage: r.max_km || undefined, limit: 6,
    dealershipId: dealershipId || undefined, // cliente de loja → só o estoque dela
  };
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
  }
  const res = await fetch(u.toString(), { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`marketplace_${res.status}`);
  const d = await res.json().catch(() => ({}));
  return Array.isArray(d?.data) ? d.data : [];
}

function carLine(v: any, refCode?: string | null) {
  const title = [v.brand, v.model, v.version].filter(Boolean).join(" ");
  const km = Number(v.mileage) > 0 ? `${Number(v.mileage).toLocaleString("pt-BR")} km` : "";
  const preco = v.price != null ? `R$ ${Number(v.price).toLocaleString("pt-BR")}` : "";
  const url = `${MARKETPLACE}/veiculo/${v.id}${refCode ? `?ref=${encodeURIComponent(refCode)}` : ""}`;
  const info = [v.year, km, preco].filter(Boolean).join(" · ");
  return `*${title} ${v.year || ""}*\n${info}\n🔗 ${url}`;
}

async function maybeNotifyRadar(userId: string, phone: string, r: any, refCode?: string | null, dealership?: string | null) {
  let matches: any[] = [];
  try {
    const scopeId = await dealerIdByName(dealership); // cliente de loja: só notifica match da loja dele
    matches = await fetchRadarMatches(r, scopeId);
  } catch { return false; }
  if (!matches.length) return false;

  const anchor = String(r.created_at || "").split("T")[0] || "2000-01-01"; // data estável p/ dedup
  const novos: any[] = [];
  for (const v of matches) {
    if (!v?.id) continue;
    const { error } = await supabase.from("notification_log").insert({
      user_id: userId, kind: `radar:${r.id}:${v.id}`, due_date: anchor, channel: "whatsapp",
    });
    if (error) { if ((error as any).code === "23505") continue; console.error("log radar:", error); continue; }
    novos.push(v);
  }
  if (!novos.length) return false;

  const desejo = [r.brand, r.model].filter(Boolean).join(" ") || "seu radar";
  // "oferta imperdível" primeiro: carro abaixo da FIPE encabeça a rodada
  novos.sort((a, b) => Number(abaixoFipe(b)) - Number(abaixoFipe(a)));
  // API oficial: 1 template por carro (parâmetro não aceita quebra de linha) — máx. 3 por rodada
  for (const v of novos.slice(0, 3)) {
    const title = [v.brand, v.model, v.version, v.year].filter(Boolean).join(" ");
    const km = Number(v.mileage) > 0 ? `, ${Number(v.mileage).toLocaleString("pt-BR")} km` : "";
    const oferta = abaixoFipe(v) ? " 🔥 abaixo da tabela" : "";
    const preco = v.price != null ? `R$ ${Number(v.price).toLocaleString("pt-BR")}` : "consulte";
    const url = `${MARKETPLACE}/veiculo/${v.id}${refCode ? `?ref=${encodeURIComponent(refCode)}` : ""}`;
    if (!(await sendTpl(phone, "radar_match", [desejo, `${title}${km}${oferta}`, preco, url]))) await liberarAviso(userId, `radar:${r.id}:${v.id}`, anchor);
  }
  // os que não couberam nesta rodada (máx. 3) voltam pra fila
  for (const v of novos.slice(3)) await liberarAviso(userId, `radar:${r.id}:${v.id}`, anchor);
  return true;
}

// ---- Renovação da assinatura (cobrança AVULSA, sem auto-renovar) ----
// Lembra o dono antes de vencer (5/3/1 dias) e, no vencimento, RE-BLOQUEIA (plan free + overdue)
// e avisa pra renovar. Só p/ quem é premium pago (tem plan_expires_at).
const RENEW_MARKS = [5, 3, 1];
async function maybeNotifyRenovacao(u: any, phone: string, appUrl: string, sponsor: { dealership: string | null; sponsored_at: string | null; coupon_code: string | null } | null) {
  if (u.plan !== "premium" || !u.plan_expires_at) return false;
  const dueDate = String(u.plan_expires_at).split("T")[0];
  const days = daysUntil(dueDate);

  // É o vencimento do ANO CORTESIA? (só enquanto o vencimento ainda estiver dentro da janela do 1º ano
  // patrocinado; depois que o cliente renova, plan_expires_at avança e cai no fluxo normal).
  let isCortesia = false;
  if (sponsor?.sponsored_at) {
    const limite = new Date(sponsor.sponsored_at); limite.setDate(limite.getDate() + 380);
    isCortesia = new Date(dueDate) <= limite;
  }
  const loja = sponsor?.dealership || "sua loja";
  const planLink = `${appUrl}/plans${sponsor?.coupon_code ? `?coupon=${encodeURIComponent(sponsor.coupon_code)}` : ""}`;

  if (days <= 0) {
    // venceu: re-bloqueia no servidor (o app já bloqueia em tempo real) + avisa
    const { error } = await supabase.from("notification_log")
      .insert({ user_id: u.id, kind: `sub_expired:${u.id}`, due_date: dueDate, channel: "whatsapp" });
    if (error) { if ((error as any).code === "23505") return false; console.error("log sub_expired:", error); return false; }
    await supabase.from("users").update({ plan: "free", subscription_status: "overdue" }).eq("id", u.id);
    const ok = isCortesia ? await sendTpl(phone, "cortesia_vencida", [loja, planLink]) : await sendTpl(phone, "assinatura_vencida", [`${appUrl}/plans`]);
    if (!ok) await liberarAviso(u.id, `sub_expired:${u.id}`, dueDate);
    return ok;
  }

  const marcoR = marcoAtual(days, RENEW_MARKS);
  if (marcoR == null) return false;
  const kindR = `sub_renew:${u.id}:d${marcoR}`;
  const { error } = await supabase.from("notification_log")
    .insert({ user_id: u.id, kind: kindR, due_date: dueDate, channel: "whatsapp" });
  if (error) { if ((error as any).code === "23505") return false; console.error("log sub_renew:", error); return false; }
  const quando = days === 1 ? "amanhã" : `em ${days} dias`;
  const ok = isCortesia
    ? await sendTpl(phone, "cortesia_vencendo", [loja, quando, fmt(dueDate), planLink])
    : await sendTpl(phone, "assinatura_vencendo", [quando, fmt(dueDate), `${appUrl}/plans`]);
  if (!ok) await liberarAviso(u.id, kindR, dueDate);
  return ok;
}

// ---- Pós-venda / Sucesso do Cliente (Fase 1): NPS no D+atraso e aniversário da compra no D+365 ----
async function runPostsale(): Promise<number> {
  let sent = 0;
  const { data: journeys } = await supabase.from("postsale_journeys")
    .select("*").neq("status", "encerrado");
  if (!journeys?.length) return 0;

  // config por loja (atraso do NPS)
  const { data: cfgs } = await supabase.from("dealership_settings").select("dealership, nps_delay_days");
  const delayByLoja: Record<string, number> = {};
  (cfgs || []).forEach((c: any) => { delayByLoja[c.dealership] = Number(c.nps_delay_days) || 3; });

  // telefones dos lojistas por loja (p/ alertas à loja, ex.: transferência pendente)
  const { data: dealers } = await supabase.from("users").select("phone, dealership").eq("role", "dealer").not("phone", "is", null);
  const dealerPhones: Record<string, string[]> = {};
  (dealers || []).forEach((d: any) => { const p = onlyDigits(d.phone || ""); if (p) (dealerPhones[d.dealership] ||= []).push(p); });

  const daysSince = (d: string) => -daysUntil(d);

  for (const j of journeys) {
    const phone = onlyDigits(j.customer_phone || "");
    if (!phone) continue;
    const nome = j.customer_name ? String(j.customer_name).split(" ")[0] : "";

    // PREPARAÇÃO da oficina ainda não virou lembrete (cliente entrou por outro caminho que não a
    // etiqueta/cortesia): acha a conta pelo telefone e aplica. Silencioso — não conta como envio.
    if (j.preparacao_id && !j.prep_aplicada) {
      try {
        let uid = j.user_id || null;
        if (!uid) {
          const { data: us } = await supabase.from("users").select("id").ilike("phone", `%${phone.slice(-8)}`).limit(2);
          if (us?.length === 1) uid = us[0].id;
        }
        if (uid) await aplicarPreparacaoDaJornada(supabase, j, uid);
      } catch (e) { console.error("preparação (cron):", e); }
    }

    const carroTpl = j.car_desc ? String(j.car_desc) : "carro";

    // 1) NPS — uma vez, no D+atraso (default 3 dias), se ainda não perguntado
    const delay = delayByLoja[j.dealership] ?? 3;
    if (!j.nps_asked_at && j.nps_score == null && daysSince(j.purchase_date) >= delay) {
      // API oficial: FORMULÁRIO nativo (WhatsApp Flow) — mais profissional; uazapi: pergunta em texto
      const npsTpl = waProvider(await waS()) === "meta" ? "nps_pesquisa_flow" : "nps_pesquisa";
      await sendTpl(phone, npsTpl, [nome || "tudo bem", j.dealership]);
      await supabase.from("postsale_journeys").update({ nps_asked_at: new Date().toISOString() }).eq("id", j.id);
      sent++;
      continue; // não manda 2 coisas no mesmo dia
    }

    // 2) Transferência de propriedade pendente há >15 dias → alerta A LOJA (ela é quem processa)
    if (j.transfer_status !== "concluida" && !j.transfer_reminded && daysSince(j.purchase_date) >= 15) {
      const alvo = dealerPhones[j.dealership] || [];
      for (const dp of alvo) {
        await sendTpl(dp, "transferencia_pendente_loja", [j.dealership, j.customer_name || j.customer_phone, carroTpl, String(daysSince(j.purchase_date))]);
      }
      await supabase.from("postsale_journeys").update({ transfer_reminded: true }).eq("id", j.id);
      if (alvo.length) { sent++; continue; }
    }

    // 3) Garantia perto de vencer (≤15 dias) → avisa o CLIENTE
    if (j.warranty_until && !j.warranty_reminded) {
      const d = daysUntil(String(j.warranty_until).split("T")[0]);
      if (d >= 0 && d <= 15) {
        await sendTpl(phone, "garantia_vencendo", [carroTpl, j.dealership, d === 0 ? "HOJE" : `em ${d} dia(s)`, fmt(String(j.warranty_until).split("T")[0])]);
        await supabase.from("postsale_journeys").update({ warranty_reminded: true }).eq("id", j.id);
        // oportunidade pro vendedor: vistoria de fim de garantia / garantia estendida (loja com atendimento ligado)
        await registrarOportunidade(supabase, { phone, tipo: "garantia_vencendo", nome: j.customer_name, carro: j.car_desc, loja: j.dealership,
          detalhe: `A garantia acaba ${d === 0 ? "HOJE" : `em ${d} dia(s)`} (${fmt(String(j.warranty_until).split("T")[0])}). O cliente já foi avisado pelo Co-pilot.` });
        sent++; continue;
      }
    }

    // 4) Próxima revisão agendada (≤7 dias) → avisa o CLIENTE
    if (j.revisao_proxima && !j.revisao_reminded) {
      const d = daysUntil(String(j.revisao_proxima).split("T")[0]);
      if (d >= 0 && d <= 7) {
        await sendTpl(phone, "revisao_proxima", [carroTpl, fmt(String(j.revisao_proxima).split("T")[0]), j.dealership]);
        await supabase.from("postsale_journeys").update({ revisao_reminded: true }).eq("id", j.id);
        sent++; continue;
      }
    }

    // 5) Aniversário da compra — 1 ano
    if (!j.anniversary_sent && daysSince(j.purchase_date) >= 365) {
      await sendTpl(phone, "aniversario_compra", [carroTpl, j.dealership]);
      await supabase.from("postsale_journeys").update({ anniversary_sent: true }).eq("id", j.id);
      await registrarOportunidade(supabase, { phone, tipo: "aniversario", nome: j.customer_name, carro: j.car_desc, loja: j.dealership,
        detalhe: `Faz 1 ano que comprou o ${carroTpl} (${fmt(String(j.purchase_date).split("T")[0])}). O cliente recebeu a mensagem de aniversário.` });
      sent++;
    }
  }
  return sent;
}

// ---- ABONO POR INDICAÇÃO DO CO-PILOT (indique → +30 dias) ----
// Regras: a indicação vale quando o INDICADO (users.referred_by = referral_code de quem indicou)
// (a) tem ≥7 dias de casa, (b) tem telefone, (c) cadastrou um carro (accounts ativo).
// Crédito: 1 por indicado (unique em referral_signup_bonuses), teto de 12/ano por indicador,
// anti-autoindicação (mesmo id ou mesmo telefone por sufixo de 8 dígitos).
// Como a cobrança é AVULSA (sem recorrência no Asaas), o abono é só empurrar a data:
//   premium com plan_expires_at → +30d · trial → trial_ends_at +30d · premium sem vencimento → registra sem crédito.
async function runReferralBonuses(): Promise<number> {
  let credited = 0;
  const seteDias = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
  const { data: indicados } = await supabase
    .from("users")
    .select("id, name, phone, referred_by, created_at")
    .not("referred_by", "is", null)
    .lte("created_at", seteDias)
    .gte("created_at", new Date(Date.now() - 120 * 24 * 3600_000).toISOString());
  for (const ind of indicados || []) {
    try {
      if (!onlyDigits(ind.phone || "")) continue;
      const { count: jaCreditado } = await supabase.from("referral_signup_bonuses")
        .select("id", { count: "exact", head: true }).eq("referred_user_id", ind.id);
      if (jaCreditado) continue;
      const { count: temCarro } = await supabase.from("accounts")
        .select("id", { count: "exact", head: true }).eq("user_id", ind.id).eq("is_active", true);
      if (!temCarro) continue;
      const { data: refs } = await supabase.from("users")
        .select("id, name, phone, plan, plan_expires_at, trial_ends_at")
        .ilike("referral_code", String(ind.referred_by)).limit(1);
      const referrer = refs?.[0];
      if (!referrer || referrer.id === ind.id) continue;
      // anti-autoindicação com 2ª conta: mesmo telefone (sufixo de 8 dígitos)
      const suf = (p: string) => onlyDigits(p || "").slice(-8);
      if (suf(referrer.phone) && suf(referrer.phone) === suf(ind.phone)) continue;
      // teto: 12 abonos por ano por indicador
      const { count: noAno } = await supabase.from("referral_signup_bonuses")
        .select("id", { count: "exact", head: true })
        .eq("referrer_user_id", referrer.id)
        .gte("created_at", new Date(Date.now() - 365 * 24 * 3600_000).toISOString());
      if ((noAno || 0) >= 12) continue;
      // grava ANTES de creditar (unique no indicado = retry do cron não credita 2x)
      const dias30 = 30 * 24 * 3600_000;
      const premium = referrer.plan === "premium";
      const semVencimento = premium && !referrer.plan_expires_at;
      const { error: insErr } = await supabase.from("referral_signup_bonuses").insert({
        referrer_user_id: referrer.id, referred_user_id: ind.id,
        days: semVencimento ? 0 : 30,
        note: semVencimento ? "premium sem vencimento (nada a estender)" : null,
      });
      if (insErr) continue; // conflito = outra rodada já creditou
      if (!semVencimento) {
        if (premium) {
          const base = Math.max(Date.parse(referrer.plan_expires_at) || 0, Date.now());
          await supabase.from("users").update({ plan_expires_at: new Date(base + dias30).toISOString() }).eq("id", referrer.id);
        } else {
          const base = Math.max(Date.parse(referrer.trial_ends_at || "") || 0, Date.now());
          await supabase.from("users").update({ trial_ends_at: new Date(base + dias30).toISOString() }).eq("id", referrer.id);
        }
      }
      credited++;
      const phone = onlyDigits(referrer.phone || "");
      if (phone) {
        const nomeInd = String(ind.name || "sua indicação").split(" ")[0];
        await sendTpl(phone, "copilot_msg", [
          semVencimento
            ? `${nomeInd} entrou no Co-pilot pela sua indicação — valeu! Sua conta já não tem vencimento, então esse abono não foi necessário. 🙌`
            : `${nomeInd} entrou no Co-pilot pela sua indicação e você GANHOU +30 dias no seu plano. Indique mais e pague menos! 🎁`,
        ]);
      }
    } catch (e) { console.error("referral bonus:", e); }
  }
  return credited;
}

// ---------- CADÊNCIA DO PRESENTE DO STAND (nudges gratuitos, dentro da janela de 24h) ----------
// 2 lembretes p/ quem NÃO ativou: nudge 1 (~5h) e nudge 2 (~20h) após o scan. Regras:
//  • mensagem LIVRE (custo zero) → só vale DENTRO da janela de 24h (por isso ageH < 23);
//  • só no horário civil 08–21h (BRT = UTC-3) — se cair de noite, o cron horário segura pra manhã;
//  • para de vez quando a pessoa ativa (vira usuário) ou quando a janela fecha.
const NUDGE_MSGS = [
  `Oi! 👋 Uma pergunta rápida: quando vence o *licenciamento* do seu carro? 🤔\n\nQuase ninguém lembra de cabeça — e esquecer custa *multa, pontos na CNH e o carro no guincho* 😬\n\nCom o TotexCar Co-pilot você é *avisado antes de vencer* e ainda guarda o comprovante no cofre. Nunca mais paga por esquecimento.\n\nSeus *30 dias grátis* ainda estão aqui — ativa em 10 segundos 👇`,
  `Oi de novo! 👋 Já pensou em nunca mais procurar documento do carro em gaveta? 📁\n\nNo Co-pilot você manda a foto do CRLV, IPVA, seguro... e acha tudo aqui na hora que precisar (blitz, venda, sinistro).\n\nSeus *30 dias grátis* seguem te esperando 👇`,
];

async function runStandNudges(): Promise<number> {
  const now = Date.now();
  const localHour = new Date(now - 3 * 3600_000).getUTCHours(); // BRT = UTC-3 (sem horário de verão)
  if (localHour < 8 || localHour >= 21) return 0; // fora do horário civil → segura pro próximo ciclo

  const desde = new Date(now - 23 * 3600_000).toISOString(); // só dentro da janela de 24h
  const { data: gifts } = await supabase.from("whatsapp_events")
    .select("from_phone, created_at").eq("kind", "stand_gift")
    .gte("created_at", desde).order("created_at", { ascending: true });
  if (!gifts?.length) return 0;

  const wa = await waS();
  let sent = 0;
  const seen = new Set<string>();
  for (const g of gifts) {
    const phone = onlyDigits(g.from_phone || "");
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    const ageH = (now - new Date(g.created_at).getTime()) / 3600_000;
    if (ageH < 5 || ageH >= 23) continue;

    // já virou usuário (ativou / já era cliente)? não incomoda
    const variants = phone.startsWith("55") ? [phone, phone.slice(2)] : [phone, "55" + phone];
    const { count: userCount } = await supabase.from("users").select("id", { count: "exact", head: true }).in("phone", variants);
    if (userCount) continue;

    const { data: nd } = await supabase.from("whatsapp_events")
      .select("parsed").eq("from_phone", phone).eq("kind", "stand_nudge");
    const done = new Set((nd || []).map((e: any) => Number(e.parsed?.n)));

    let n = 0;
    if (ageH >= 20 && !done.has(2)) n = 2;
    else if (ageH < 20 && !done.has(1)) n = 1;
    if (!n) continue;

    // grava ANTES (dedup em retry) e envia mensagem LIVRE com botão de ativar
    await supabase.from("whatsapp_events").insert({ from_phone: phone, kind: "stand_nudge", status: "sent", raw: {}, parsed: { n } });
    if (await waSendMenu(wa, phone, NUDGE_MSGS[n - 1], ["Ativar 30 dias grátis"])) sent++;
  }
  return sent;
}

// ---------- VALOR VIVO (opt-in): aviso mensal do valor FIPE de quem consultou a placa ----------
// Dispara SÓ quando a tabela FIPE virou de mês (compara a ref guardada com a ref atual da fipe_tabela).
// Recalcula pelo codigo_fipe guardado — NÃO repaga a consulta de placa. Fora da janela de 24h → TEMPLATE
// aprovado (valor_vivo_mensal, MARKETING). Se o template ainda não estiver aprovado no Meta, o 1º envio
// falha e a rodada para (tenta de novo no próximo ciclo, sem queimar a fila).
async function runValorVivo(): Promise<number> {
  const now = Date.now();
  const localHour = new Date(now - 3 * 3600_000).getUTCHours(); // BRT = UTC-3
  if (localHour < 9 || localHour >= 20) return 0; // horário civil

  // ref atual da tabela (após o fipe-sync mensal todas as linhas têm o mesmo mês/ano)
  const { data: refRow } = await supabase.from("fipe_tabela").select("ref_mes, ref_ano").limit(1);
  const rm = refRow?.[0]?.ref_mes, ra = refRow?.[0]?.ref_ano;
  if (!rm || !ra) return 0;
  const refStr = `${String(rm).padStart(2, "0")}/${ra}`;

  // assinantes ativos que ainda não foram avisados desta referência
  const { data: subs } = await supabase.from("valor_vivo_subs")
    .select("id, phone, placa, carro, ano, codigo_fipe, valor_num, ref, nome")
    .eq("active", true).or(`ref.is.null,ref.neq.${refStr}`)
    .limit(40);
  if (!subs?.length) return 0;

  const brl = (n: number) => `R$ ${Math.round(n).toLocaleString("pt-BR")}`;
  const wa = await waS();
  let sent = 0;

  for (const s of subs) {
    if (!s.codigo_fipe) continue;
    // comprou na loja há menos de 2 meses completos: o aviso mensal de valor só começa no 3º mês
    const diasCompra = await diasDesdeCompra(supabase, String(s.phone || ""));
    if (diasCompra != null && diasCompra < DIAS_PARA_ALERTA_DE_VALOR) continue;
    // valor novo direto da fipe_tabela (grátis)
    let q = supabase.from("fipe_tabela").select("valor_centavos, nome_modelo, ano_modelo").eq("codigo_fipe", s.codigo_fipe);
    if (s.ano) q = q.eq("ano_modelo", s.ano);
    const { data: rows } = await q.limit(1);
    const row = rows?.[0];
    if (!row?.valor_centavos) continue;

    const novo = Math.round(row.valor_centavos / 100);
    const old = Number(s.valor_num) || 0;
    let tend: string;
    if (!old) tend = "confira o valor atualizado";
    else if (novo > old) tend = `subiu ${brl(novo - old)}`;
    else if (novo < old) tend = `caiu ${brl(old - novo)}`;
    else tend = "está estável";
    // com HISTÓRICO mensal: diz também se é queda seguida (alerta de troca)
    try {
      let hq = supabase.from("fipe_historico").select("ref, valor_centavos").eq("codigo_fipe", s.codigo_fipe);
      hq = hq.eq("ano_modelo", s.ano || row.ano_modelo);
      const { data: hist } = await hq.order("ref", { ascending: false }).limit(7);
      const t = calcTendencia((hist || []).map((h: any) => ({ ref: Number(h.ref), valor: Math.round(Number(h.valor_centavos) / 100) })));
      // quem comprou há menos de 1 ano recebe só o valor e a variação, sem sugestão de troca
      if (t.nivel !== "sem_dados") tend = (diasCompra != null && diasCompra < 365) ? t.resumo : textoAlerta(t);
    } catch { /* mantém o texto simples */ }

    const carro = s.carro || row.nome_modelo || "seu carro";
    const ok = await waSendTemplate(wa, s.phone, "valor_vivo_mensal", [carro, brl(novo), tend]);
    if (!ok) { console.error("valor_vivo: envio falhou (template aprovado no Meta?) — segura a rodada"); break; }

    await supabase.from("valor_vivo_subs").update({ valor_num: novo, ref: refStr, last_sent_at: new Date().toISOString() }).eq("id", s.id);
    sent++;
  }
  return sent;
}

// ---------- ALERTA DE QUEDA DA FIPE (donos com carro cadastrado) ----------
// Quando a FIPE vira de mês: 1 queda → "atenção, está em queda"; 2+ quedas seguidas → alerta pra
// avaliar a troca. Só manda em QUEDA (valorização não vira mensagem). Template valor_vivo_mensal
// (MARKETING, aprovado) com os botões "Quero avaliar"/"Parar avisos". Dedup 1x por mês por dono.
// Liga/desliga: app_settings.fipe_alerta_auto. ?teste=<telefone> manda só pra esse número (sem dedup).
async function runFipeTendencia(teste?: string | null): Promise<{ enviados: number; analisados: number; detalhes: any[] }> {
  const out = { enviados: 0, analisados: 0, detalhes: [] as any[] };
  if (!teste) {
    const localHour = new Date(Date.now() - 3 * 3600_000).getUTCHours();
    if (localHour < 9 || localHour >= 20) return out;
    const { data: cfg } = await supabase.from("app_settings").select("fipe_alerta_auto").eq("id", 1).single();
    if (!cfg?.fipe_alerta_auto) return out;
  }
  const { data: refRow } = await supabase.from("fipe_tabela").select("ref_mes, ref_ano").limit(1);
  const rm = refRow?.[0]?.ref_mes, ra = refRow?.[0]?.ref_ano;
  if (!rm || !ra) return out;
  const refAtual = `${String(rm).padStart(2, "0")}/${ra}`;
  const dueMes = `${ra}-${String(rm).padStart(2, "0")}-01`;

  // quem pediu pra parar + quem já recebe o Valor Vivo (esse já leva a tendência no aviso dele)
  const [{ data: offs }, { data: vv }] = await Promise.all([
    supabase.from("whatsapp_events").select("from_phone").eq("kind", "fipe_alerta_off"),
    supabase.from("valor_vivo_subs").select("phone").eq("active", true),
  ]);
  const fora = new Set([...(offs || []).map((o: any) => onlyDigits(o.from_phone)), ...(vv || []).map((o: any) => onlyDigits(o.phone))]);

  let uq = supabase.from("users").select("id, name, phone").not("phone", "is", null);
  if (teste) uq = uq.eq("phone", onlyDigits(teste));
  const { data: users } = await uq;
  const wa = await waS();
  const brl = (n: number) => `R$ ${Math.round(n).toLocaleString("pt-BR")}`;
  const fnBase = `${SUPABASE_URL}/functions/v1`;

  for (const u of users || []) {
    if (out.enviados >= 40) break;
    const phone = onlyDigits(u.phone || "");
    if (!phone || (!teste && fora.has(phone))) continue;
    const { data: accs } = await supabase.from("accounts")
      .select("id, name, placa, marca, modelo, ano_modelo, ano_fabricacao, combustivel, fipe_codigo, fipe_ano")
      .eq("user_id", u.id).eq("is_active", true).limit(1);
    const acc = accs?.[0];
    if (!acc) continue;
    const r = await tendenciaDaConta(supabase, acc, fnBase, SERVICE_ROLE).catch(() => null);
    out.analisados++;
    const t = r?.tendencia;
    const det: any = { user: u.id, carro: [acc.marca, acc.modelo].filter(Boolean).join(" "), nivel: t?.nivel || "sem_vinculo", resumo: t?.resumo || null };
    out.detalhes.push(det);
    if (!r || !t || (t.nivel !== "queda" && t.nivel !== "queda_seguida")) continue;
    if (t.meses.at(-1)?.ref !== refAtual) continue; // histórico ainda sem o mês atual
    // regra da compra recente: alerta de valor só a partir do 3º mês; sugestão de troca só depois de 1 ano
    const diasCompra = await diasDesdeCompra(supabase, phone);
    if (!teste && diasCompra != null && diasCompra < DIAS_PARA_ALERTA_DE_VALOR) { det.pulado = "compra_recente"; continue; }
    const recente = diasCompra != null && diasCompra < 365;

    if (!teste) {
      const { error: dup } = await supabase.from("notification_log").insert({ user_id: u.id, kind: `fipe_tendencia:${refAtual}`, due_date: dueMes, channel: "whatsapp" });
      if (dup) continue; // já avisado neste mês
    }
    const carro = [acc.marca, acc.modelo].filter(Boolean).join(" ") || r.modelo || "seu carro";
    // comprou há menos de 1 ano: só o valor e a variação, sem sugerir troca (e sem oportunidade pro vendedor)
    const ok = await waSendTemplate(wa, phone, "valor_vivo_mensal", [carro, brl(r.valor_atual || t.atual || 0), recente ? t.resumo : textoAlerta(t)]);
    det.enviado = ok;
    if (!ok) { console.error("fipe_tendencia: envio falhou (template?) — segura a rodada"); break; }
    await supabase.from("whatsapp_events").insert({
      from_phone: phone, user_id: u.id, kind: "proativo", status: "sent", raw: { fipe_tendencia: true },
      parsed: { assunto: "fipe_tendencia", texto: `Seu ${carro} agora vale ${brl(r.valor_atual || 0)} na FIPE — ${recente ? t.resumo : textoAlerta(t)}`, nivel: t.nivel },
    });
    out.enviados++;
    // 2+ quedas seguidas: oportunidade de TROCA pro vendedor (se o cliente comprou numa loja com atendimento ligado)
    if (!teste && !recente && t.nivel === "queda_seguida") {
      await registrarOportunidade(supabase, { phone, tipo: "troca_fipe", nome: u.name || null, carro,
        detalhe: `A FIPE do ${carro} caiu ${t.quedas_seguidas} meses seguidos: agora ${brl(r.valor_atual || t.atual || 0)}${t.variacao_periodo_pct != null ? ` (${t.variacao_periodo_pct}% desde ${t.desde})` : ""}. O cliente comprou há mais de 1 ano e recebeu o alerta de valor com a sugestão de avaliar a troca.` });
    }
  }
  return out;
}

Deno.serve(async (req) => {
  _wa = null;
  _ai = null;
  // proteção: aceita secret na query (usado pelo cron) — ou execução manual autenticada
  const url = new URL(req.url);
  if (!secretOk(url)) {
    return new Response("unauthorized", { status: 401 });
  }

  // job horário: só a cadência do presente do stand (não roda os alertas diários)
  if (url.searchParams.get("job") === "stand_nudge") {
    let n = 0;
    try { n = await runStandNudges(); } catch (e) { console.error("stand_nudge:", e); }
    return new Response(JSON.stringify({ ok: true, job: "stand_nudge", sent: n }), { headers: { "Content-Type": "application/json" } });
  }

  // job: aviso mensal do "Valor Vivo" (opt-in). Roda algumas vezes ao dia; só envia quando a FIPE virou de mês.
  if (url.searchParams.get("job") === "valor_vivo") {
    let n = 0;
    try { n = await runValorVivo(); } catch (e) { console.error("valor_vivo:", e); }
    // mesmo ciclo: alerta de queda da FIPE pros donos com carro cadastrado (se ligado)
    let ft: any = null;
    try { ft = await runFipeTendencia(); } catch (e) { console.error("fipe_tendencia:", e); }
    return new Response(JSON.stringify({ ok: true, job: "valor_vivo", sent: n, fipe_tendencia: ft ? { enviados: ft.enviados, analisados: ft.analisados } : null }), { headers: { "Content-Type": "application/json" } });
  }

  // job manual/teste do alerta de queda: ?job=fipe_tendencia[&teste=<telefone>]
  if (url.searchParams.get("job") === "fipe_tendencia") {
    let ft: any = null;
    try { ft = await runFipeTendencia(url.searchParams.get("teste")); } catch (e) { console.error("fipe_tendencia:", e); ft = { erro: String(e) }; }
    return new Response(JSON.stringify({ ok: true, job: "fipe_tendencia", ...ft }), { headers: { "Content-Type": "application/json" } });
  }

  let sent = 0;
  try {
    const { data: cfg } = await supabase.from("app_settings").select("app_url").eq("id", 1).single();
    const appUrl = (cfg?.app_url || "https://copilot.totexmotors.com").replace(/\/+$/, "");

    // Cortesias patrocinadas: user_id → dados da loja, pra personalizar o lembrete de renovação do 1º ano.
    const sponsoredByUser: Record<string, { dealership: string | null; sponsored_at: string | null; coupon_code: string | null }> = {};
    try {
      const { data: spons } = await supabase.from("postsale_journeys")
        .select("user_id, dealership, sponsored_at, coupon_code")
        .eq("sponsored", true).not("user_id", "is", null);
      (spons || []).forEach((s: any) => { sponsoredByUser[s.user_id] = { dealership: s.dealership, sponsored_at: s.sponsored_at, coupon_code: s.coupon_code }; });
    } catch (e) { console.error("erro carregando cortesias:", e); }

    // SELO TOTEX (Fase 4): lojas que ADERIRAM ao programa — clientes das demais não veem o Selo
    let aderidas = new Set<string>();
    try { aderidas = await lojasAderidas(supabase); } catch (e) { console.error("erro lojas aderidas:", e); }

    // template com imagem do registro de km: cria na WABA se ainda não existir (1 GET por rodada)
    try { console.log("template copilot_km_registro:", await garantirTemplateImagem(await waS(), "copilot_km_registro", IMAGEM_REGISTRO_KM)); } catch (e) { console.error("template km:", e); }

    const { data: users } = await supabase
      .from("users")
      .select("id, name, phone, cnh_vencimento, driver_mode, referral_code, plan, plan_expires_at, subscription_status, dealership, proactive_unanswered, last_proactive_angle, care_score, care_tier, care_tier_at, care_last_activity")
      .not("phone", "is", null);

    for (const u of users || []) {
      const phone = onlyDigits(u.phone || "");
      if (!phone) continue;

      const { data: vehicles } = await supabase
        .from("accounts").select("id, name, hodometro, combustivel, licenciamento_vencimento, ipva_vencimento, seguro_vencimento, created_at")
        .eq("user_id", u.id).eq("is_active", true).limit(1);
      const v = vehicles && vehicles.length ? vehicles[0] : null;

      const checks: Array<[string, string | null, string]> = [
        ["licenciamento", v?.licenciamento_vencimento ?? null, v?.name ?? ""],
        ["ipva", v?.ipva_vencimento ?? null, v?.name ?? ""],
        ["seguro", v?.seguro_vencimento ?? null, v?.name ?? ""],
        ["cnh", u.cnh_vencimento ?? null, ""],
      ];

      for (const [doc, date, vname] of checks) {
        if (!date) continue;
        const ok = await maybeNotify(u.id, phone, doc, date as string, vname);
        if (ok) sent++;
      }

      // Parcelas de financiamento (próxima parcela em aberto)
      const { data: fins } = await supabase
        .from("financiamentos")
        .select("id, banco, valor_parcela, num_parcelas, parcelas_pagas, primeira_parcela, boleto_linha, boletos")
        .eq("user_id", u.id).eq("ativo", true);
      for (const f of fins || []) {
        if (Number(f.parcelas_pagas) >= Number(f.num_parcelas)) continue;
        const due = addMonthsStr(f.primeira_parcela, Number(f.parcelas_pagas));
        if (await maybeNotifyParcela(u.id, phone, f, due)) sent++;
      }

      // Resumo semanal do Motorista PRO (segundas) — agora composto por IA (fallback: template fixo)
      if ((u as any).driver_mode) {
        try { if (await maybeWeeklyPro(u, phone, v?.name || "")) sent++; } catch (e) { console.error("erro weekly pro:", e); }
        // Relatório fiscal mensal (dia 1º-3) + alertas de limite MEI
        try { if (await maybeMonthlyFiscal(u, phone, v?.name || "")) sent++; } catch (e) { console.error("erro fiscal mensal:", e); }
      }

      // Prazo de recurso de multas (só as que ainda precisam de ação) — composto por IA (fallback fixo)
      try {
        const { data: multas } = await supabase
          .from("multas")
          .select("id, descricao, valor, prazo_recurso, recurso_texto, status, chance")
          .eq("user_id", u.id)
          .in("status", ["nova", "recurso_gerado"])
          .not("prazo_recurso", "is", null);
        for (const m of multas || []) {
          if (await maybeNotifyMulta(u, phone, m, appUrl, v?.name || "")) sent++;
        }
      } catch (e) { console.error("erro multas alerts:", e); }

      // Pedágio Free Flow: cobranças informadas (lembra até pagar) + conferência depois da viagem planejada
      try {
        const { data: peds, error: pe } = await supabase.from("pedagios")
          .select("id, rodovia, concessionaria, valor, vencimento, created_at").eq("user_id", u.id).eq("status", "pendente");
        if (!pe) for (const p of peds || []) { if (await maybeNotifyPedagio(u, phone, p, v?.name || "")) sent++; }
        if (await maybeFreeFlowViagem(u, phone, v?.name || "")) sent++;
      } catch (e) { console.error("erro pedagio/free flow:", e); }

      // Renovação da assinatura (avulsa): lembra antes e re-bloqueia no vencimento
      try { if (await maybeNotifyRenovacao(u, phone, appUrl, sponsoredByUser[u.id] || null)) sent++; } catch (e) { console.error("erro renovacao:", e); }

      // CALENDÁRIO DO CARRO (Fase 3): sync semanal do motor de datas + projeção de revisões
      // por km médio/dia + proativa quando uma revisão entra na janela (~1000 km OU 15 dias;
      // reforço em ~300 km/5 dias). Docs/parcela/multa continuam nos alertas existentes acima —
      // aqui só entra o que era INÉDITO (revisão projetada). Dedup semanal por usuário.
      try {
        const now = new Date();
        const seg = new Date(now); seg.setDate(now.getDate() - ((now.getDay() + 6) % 7));
        const weekKey = seg.toISOString().split("T")[0];
        const { error: calDup } = await supabase.from("notification_log")
          .insert({ user_id: u.id, kind: `calendar_sync:${weekKey}`, due_date: weekKey, channel: "whatsapp" });
        if (!calDup) {
          const kmDia = await kmMedioDia(supabase, u.id, !!(u as any).driver_mode);
          await syncCalendar(supabase, u, v, fins || [], (f: any) => addMonthsStr(f.primeira_parcela, Number(f.parcelas_pagas)));
          const revs = await projectRevisions(supabase, u.id, v, kmDia, u);
          // revisão mais urgente dentro da janela → 1 proativa no máximo por rodada
          // (a troca de óleo tem o motor próprio, diário, logo abaixo — não entra aqui)
          const emJanela = revs.filter((r) => !RE_OLEO.test(String(r.title || "")))
            .filter((r) => r.km_restante <= 1000 || r.projected_date <= new Date(Date.now() + 15 * 86400000).toISOString().split("T")[0])
            .sort((a, b) => a.km_restante - b.km_restante);
          const alvo = emJanela[0];
          if (alvo) {
            const reforco = alvo.km_restante <= 300 || alvo.projected_date <= new Date(Date.now() + 5 * 86400000).toISOString().split("T")[0];
            const dedupKind = `${reforco ? "cal_rev2" : "cal_rev"}:${alvo.id}`;
            const { error: revDup } = await supabase.from("notification_log")
              .insert({ user_id: u.id, kind: dedupKind, due_date: alvo.projected_date, channel: "whatsapp" });
            if (!revDup) {
              const insight = {
                tipo: "revisao_projetada", item: alvo.title,
                km_restante: Math.max(0, alvo.km_restante), data_projetada: alvo.projected_date,
                km_medio_dia: kmDia, reforco,
                observacao: "projeção pelo ritmo real de uso dele — deixe claro que é estimativa",
              };
              await sendProactiveIA(u, phone, insight, {
                carro: v?.name || "", assuntoDefault: "revisao", forceSend: false,
                fallback: async () => {
                  await sendTpl(phone, "copilot_msg", [
                    `A ${alvo.title} do seu carro está chegando: faltam ~${Math.max(0, alvo.km_restante)} km (previsão ${fmt(alvo.projected_date)}, pelo seu ritmo de uso). Quer que eu procure um lugar de confiança perto de você?`,
                  ]);
                },
              });
              sent++;
            }
          }
        }
      } catch (e) { console.error("erro calendario:", e); }

      // MOTOR DO ÓLEO (diário): estima o km de hoje pelo ritmo real, pede foto do painel quando a
      // troca se aproxima com leitura velha, cobra por km OU tempo (aviso → venceu → atrasada) e, se
      // venceu e o carro é de loja parceira, vira oportunidade pro vendedor (indicar oficina parceira). Dedup no próprio motor.
      try {
        const a = v ? await oleoTick(supabase, u, v) : null;
        if (a) {
          const loja = u.dealership || null;
          const forca = a.acao === "vencida" || a.acao === "atrasada";
          const fallback = async () => {
            await sendTpl(phone, a.variante, [a.fallback]);
            await supabase.from("whatsapp_events").insert({
              from_phone: phone, user_id: u.id, kind: "proativo", status: "sent",
              raw: { proativo: true, fallback: true }, parsed: { assunto: "oleo", texto: a.fallback, variante: a.variante },
            });
          };
          await sendProactiveIA(u, phone, insightOleo(a, loja), {
            carro: v?.name || "", assuntoDefault: "oleo", forceSend: forca || a.acao === "aviso", variante: a.variante, fallback,
          });
          sent++;
          // pedido de foto do painel do óleo também entra no controle de km (reforço em 48h se ignorar)
          if (a.acao === "confirmar_km" && v) await abrirPedidoKm(supabase, u.id, v.id);
          if (a.acao === "vencida" || a.acao === "atrasada") {
            const e = a.estado;
            await registrarOportunidade(supabase, {
              phone, tipo: "troca_oleo", nome: u.name || null, carro: v?.name || null, loja,
              detalhe: `Troca de óleo ${a.acao === "atrasada" ? "ATRASADA" : "vencida"}: última em ${e.ultimaTroca ? `${e.ultimaTroca.km.toLocaleString("pt-BR")} km (${e.ultimaTroca.data.split("-").reverse().join("/")})` : "?"}; próxima era aos ${Number(e.proximaKm).toLocaleString("pt-BR")} km ou até ${String(e.proximaData).split("-").reverse().join("/")}. Km de hoje ≈ ${e.kmHoje.toLocaleString("pt-BR")}${(e.leitura.diasAtras ?? 0) > 1 ? " (estimado)" : ""}. O Co-pilot já avisou o cliente.`,
            }).catch(() => null);
          }
        }
        // ROTINA DE KM (a cada 10 dias): só no dia em que o óleo não falou nada — no máximo 1 mensagem
        // de km/óleo por dia. Pedido → reforço com imagem em 48h → ignorado no fim do ciclo.
        if (!a && v) {
          const k = await kmTick(supabase, u, v);
          if (k?.acao === "pedido") {
            const fallback = async () => {
              await sendTpl(phone, "copilot_msg", [k.texto]);
              await supabase.from("whatsapp_events").insert({
                from_phone: phone, user_id: u.id, kind: "proativo", status: "sent",
                raw: { proativo: true, fallback: true }, parsed: { assunto: "km_atualizacao", texto: k.texto, variante: "copilot_msg" },
              });
            };
            await sendProactiveIA(u, phone, insightKm(k), { carro: v?.name || "", assuntoDefault: "km_atualizacao", forceSend: true, variante: "copilot_msg", fallback });
            sent++;
            if (k.avisarLoja) {
              await registrarOportunidade(supabase, {
                phone, tipo: "km_sem_registro", nome: u.name || null, carro: v?.name || null, loja: u.dealership || null,
                detalhe: `O cliente ignorou ${k.ignoradosSeguidos} pedidos seguidos de atualização de km (a cada ${10} dias)${k.diasSemLeitura != null ? `; última leitura há ${k.diasSemLeitura} dias` : ""}. Sem o km, o aviso da troca de óleo fica estimado.`,
              }).catch(() => null);
            }
          } else if (k?.acao === "reforco") {
            if (await enviarReforcoKm(u, phone, k)) sent++;
          }
        }
      } catch (e) { console.error("erro oleo/km:", e); }

      // Score de Cuidado (fase SILENCIOSA): streak nos primeiros dias do mês + decay de inatividade.
      // Nenhuma mensagem é enviada — só acumula/decai pontos (dedup interno no próprio motor).
      try {
        if (new Date().getDate() <= 3) await careStreak(supabase, u.id);
        await careDecay(supabase, u as any);
      } catch (e) { console.error("erro care score:", e); }

      // SELO TOTEX (Fase 4) — SÓ cliente de loja parceira ADERIDA (regra do dono 2026-07-23)
      try {
        if (u.dealership && aderidas.has(String(u.dealership))) {
          // 1) comemorativa de conquista de Selo (mudou de tier nas últimas 48h)
          if (u.care_tier && u.care_tier !== "none" && (u as any).care_tier_at &&
              Date.now() - new Date((u as any).care_tier_at).getTime() < 48 * 3600_000) {
            const dueT = String((u as any).care_tier_at).split("T")[0];
            const { error: e1 } = await supabase.from("notification_log")
              .insert({ user_id: u.id, kind: `selo_tier:${u.care_tier}`, due_date: dueT, channel: "whatsapp" });
            if (!e1) {
              const st = await careStatement(supabase, u);
              const insight = {
                tipo: "selo_conquista", selo: u.care_tier, faixa: st.faixa_garantida,
                loja: u.dealership, troca12m_ate: st.troca12m_ate,
                observacao: "conquista REAL — comemore de verdade. Faixa é MÍNIMO garantido na recompra da loja parceira, condicionado à vistoria; NUNCA prometa 90% fixo.",
              };
              await sendProactiveIA(u, phone, insight, {
                carro: v?.name || "", assuntoDefault: "selo_conquista", forceSend: true,
                fallback: async () => {
                  const pct = st.faixa_garantida?.min_pct || 82;
                  await sendTpl(phone, "copilot_msg", [
                    `Parabéns! Seu cuidado com o carro conquistou o *Selo ${String(u.care_tier).toUpperCase()}* — garantia mínima de ${pct}% da FIPE na recompra da ${u.dealership} (confirmada na vistoria). Continue registrando que ele só cresce.`,
                  ]);
                },
              });
              sent++;
            }
          }
          // 2) extrato mensal do Selo (dia 1º–3, quem já pontua) — sempre em faixa/R$, nunca só pontos
          if (new Date().getDate() <= 3 && (Number(u.care_score) || 0) > 0) {
            const mesKey = new Date().toISOString().slice(0, 7);
            const { error: e2 } = await supabase.from("notification_log")
              .insert({ user_id: u.id, kind: `selo_extrato:${mesKey}`, due_date: `${mesKey}-01`, channel: "whatsapp" });
            if (!e2) {
              const st = await careStatement(supabase, u);
              const insight = {
                tipo: "extrato_selo", score: st.score, selo: st.tier, delta_mes: st.delta_mes,
                faixa: st.faixa_garantida, proximo_selo: st.proximo_selo, loja: u.dealership,
                observacao: "abra com a conquista/faixa garantida, nunca com número de pontos seco",
              };
              await sendProactiveIA(u, phone, insight, {
                carro: v?.name || "", assuntoDefault: "extrato_selo", forceSend: false,
                fallback: async () => {
                  const prox = st.proximo_selo ? ` Faltam ${st.proximo_selo.faltam_pontos} pontos pro Selo ${st.proximo_selo.tier} (mínimo ${st.proximo_selo.fipe_min_pct}% da FIPE).` : "";
                  await sendTpl(phone, "copilot_msg", [
                    `Seu extrato do Selo: ${st.score} pontos${st.tier !== "none" ? `, Selo ${String(st.tier).toUpperCase()} ativo` : ""}.${prox} Cada cupom e revisão comprovada vale dinheiro na troca.`,
                  ]);
                },
              });
              sent++;
            }
          }
        }
      } catch (e) { console.error("erro selo:", e); }

      // Radar da Garagem Totex (carro do desejo apareceu no estoque)
      try {
        const { data: radars } = await supabase
          .from("car_radar")
          .select("id, brand, model, max_price, min_year, max_km, created_at")
          .eq("user_id", u.id).eq("active", true);
        for (const r of radars || []) {
          if (await maybeNotifyRadar(u.id, phone, r, (u as any).referral_code, (u as any).dealership)) sent++;
        }
      } catch (e) { console.error("erro radar alerts:", e); }
    }

    // Pós-venda / Sucesso do Cliente (NPS + aniversário) — independente dos usuários do app
    try { sent += await runPostsale(); } catch (e) { console.error("erro postsale:", e); }

    // Abono por indicação do Co-pilot (indique → +30 dias no plano)
    try { sent += await runReferralBonuses(); } catch (e) { console.error("erro referral bonuses:", e); }

    return new Response(JSON.stringify({ ok: true, sent }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error("Erro alertas:", e);
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});
