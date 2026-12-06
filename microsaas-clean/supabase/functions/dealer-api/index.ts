// TotexCar Co-pilot — Dealer API (Painel do Lojista)
// O lojista loga normalmente (Supabase auth). Esta função valida o JWT, confirma que o
// chamador é role='dealer' (ou 'admin') e ESCOPA tudo pela loja (dealership) dele — ele
// nunca enxerga clientes de outra loja. Reaproveita a lógica da função `integration`.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.50.5";
import { loadWaSettings, waSendTemplate } from "../_shared/wa.ts";
import { kitUrlFor, KIT_FILENAME } from "../_shared/kit.ts";
import { capaDoVeiculo, descVeiculo, fotoDeCapaNaVenda, mktDealerIdByName, mktStock } from "../_shared/car-photo.ts";
import { preparacaoDoCarro, aplicarPreparacaoDaJornada, textoPreparacao } from "../_shared/preparacao.ts";
import { estadoOleo, registrarTrocaOleo } from "../_shared/oleo.ts";
import { controleKm } from "../_shared/km.ts";
import { listarChecklists, ITENS_ENTREGA } from "../_shared/entrega.ts";
import { SERVICOS, limparTabela, limparMarcacoes, totalMarcacoes, CATEGORIAS, categoriaDe, servicosDaCategoria, avisarOficina, novoToken, linkDaOficina, salvarFoto, comFotos, validarServico, prepararDaOS, ligarNaVenda, vendaDoCarro, avisarNovaOS, avisarChegada, avisarConclusao, avisarExtra, avisarDecisaoExtra, PRAZO_HORAS } from "../_shared/oficina.ts";
import { avisarGrupo, listarGrupos, encerrarPeloPainel, variantesTel, PAPEL, MOTIVO, textoHorario, TIPO_OPORTUNIDADE } from "../_shared/posvenda.ts";
import { garantirWebhook } from "../_shared/grupo-nina.ts";
import { registrarLaudo } from "../_shared/scanner-pdf.ts";
import { iaTexto } from "../_shared/ia-texto.ts";
import { novoUpload, ultimoLaudo, comScanner, listarLaudos, laudoParaTela, compararLaudos, textoComparacao, textoFalhas } from "../_shared/scanner.ts";
import { placasDoErp } from "../_shared/erp.ts";
import { ehTeste, limparTestes } from "../_shared/teste.ts";
import { fichaAutoconf } from "../_shared/autoconf.ts";
import { campanhaDaLoja, vagasDaCampanha, saldoDe, incluirNaCampanha, incluirPelaVenda, postosDaLoja, textoRegras, hojeBR, participanteParaOPosto, participanteDoTelefone, registrarPeloPosto } from "../_shared/combustivel.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

function daysUntil(dateStr: any): number | null {
  if (!dateStr) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const [y, m, d] = String(dateStr).split("-").map(Number);
  const t = new Date(y, (m || 1) - 1, d || 1); t.setHours(0, 0, 0, 0);
  return Math.round((t.getTime() - today.getTime()) / 86400000);
}
function vencimentosOf(vehicle: any, owner: any) {
  return [
    { tipo: "Licenciamento", date: vehicle?.licenciamento_vencimento },
    { tipo: "IPVA", date: vehicle?.ipva_vencimento },
    { tipo: "Seguro", date: vehicle?.seguro_vencimento },
    { tipo: "CNH", date: owner?.cnh_vencimento },
  ].filter((x) => x.date).map((x) => ({ ...x, days: daysUntil(x.date) }))
    .sort((a, b) => (a.days ?? 1e9) - (b.days ?? 1e9));
}

const onlyDigits = (s: any) => String(s || "").replace(/\D/g, "");
// Variantes do telefone (com/sem DDI 55) — whatsapp_events grava from_phone como vem da Meta
function phoneVariants(phone: any): string[] {
  const d = onlyDigits(phone);
  if (d.length < 10) return [];
  const set = new Set<string>([d]);
  if (d.startsWith("55")) set.add(d.slice(2)); else set.add("55" + d);
  return [...set];
}
const fmtBR = (d: any) => {
  if (!d) return "";
  const [y, m, day] = String(d).split("-");
  return day && m && y ? `${day}/${m}/${y}` : String(d);
};

// Substitui as variáveis do template pela info de cada cliente
function personalize(template: string, c: any): string {
  const veiculo = c.vehicle ? [c.vehicle.marca, c.vehicle.modelo].filter(Boolean).join(" ") : "seu veículo";
  const nd = c.next_due;
  return String(template || "")
    .replace(/\{nome\}/gi, (c.name || "").split(" ")[0] || "tudo bem")
    .replace(/\{nome_completo\}/gi, c.name || "")
    .replace(/\{veiculo\}/gi, veiculo)
    .replace(/\{placa\}/gi, c.vehicle?.placa || "")
    .replace(/\{vencimento\}/gi, nd ? `${nd.tipo} em ${fmtBR(nd.date)}` : "")
    .replace(/\{tipo_vencimento\}/gi, nd?.tipo || "")
    .replace(/\{dias\}/gi, nd?.days != null ? String(nd.days) : "")
    .replace(/\{loja\}/gi, c.dealership || "");
}

// Chama o provedor de IA configurado com um par sistema/usuário qualquer (texto puro)
async function aiText(settings: any, sys: string, user: string, maxTokens = 400): Promise<string> {
  const provider = settings?.ai_provider || "anthropic";
  const model = settings?.ai_model || "claude-opus-4-8";
  const key = provider === "openai" ? settings?.openai_api_key
    : provider === "gemini" ? settings?.gemini_api_key : settings?.anthropic_api_key;
  if (!key) throw new Error("ai_key_not_configured");

  if (provider === "openai") {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, max_tokens: maxTokens, messages: [{ role: "system", content: sys }, { role: "user", content: user }] }),
    });
    if (!res.ok) throw new Error(`OpenAI ${res.status}: ${await res.text()}`);
    const j = await res.json();
    return (j.choices?.[0]?.message?.content || "").trim();
  }
  if (provider === "gemini") {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ system_instruction: { parts: [{ text: sys }] }, contents: [{ role: "user", parts: [{ text: user }] }] }),
    });
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
    const j = await res.json();
    return (j.candidates?.[0]?.content?.parts?.map((x: any) => x.text).join("") || "").trim();
  }
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: maxTokens, system: sys, messages: [{ role: "user", content: user }] }),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${await res.text()}`);
  const j = await res.json();
  return ((j.content || []).find((b: any) => b.type === "text")?.text || "").trim();
}

// Gera um rascunho de mensagem de WhatsApp pros clientes da loja (usa aiText)
async function aiDraft(settings: any, brief: string, storeName: string): Promise<string> {
  const sys = `Você escreve mensagens curtas de WhatsApp para uma loja de carros chamada "${storeName || "a loja"}" `
    + `enviar aos clientes dela (donos de carro). Tom cordial, brasileiro, direto, no máximo 4 linhas, 1 emoji no máximo. `
    + `Use EXATAMENTE estas variáveis quando fizer sentido (serão trocadas depois): {nome}, {veiculo}, {placa}, {vencimento}, {dias}, {loja}. `
    + `Não invente dados nem coloque colchetes além dessas variáveis. Responda SOMENTE com o texto da mensagem.`;
  return aiText(settings, sys, `Objetivo da mensagem: ${brief}`);
}

// "Toyota Corolla Corolla Cross XRX" → "Toyota Corolla Cross XRX" (a versão muitas vezes repete o modelo)
function carNome(v: any): string {
  const brand = String(v?.brand || "").trim(), model = String(v?.model || "").trim(), ver = String(v?.version || "").trim();
  const dup = model && ver.toLowerCase().startsWith(model.toLowerCase());
  return [brand, dup ? "" : model, ver].filter(Boolean).join(" ").trim();
}

const codeAlfabeto = "abcdefghijklmnopqrstuvwxyz0123456789";
const novoCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(6))).map((b) => codeAlfabeto[b % 36]).join("");

// garante um code curto (/o/<code>) por carro — reusa o existente, cria os que faltarem
async function ofertaCodes(carIds: string[]): Promise<Record<string, string>> {
  const byCar: Record<string, string> = {};
  if (!carIds.length) return byCar;
  try {
    const { data: ex } = await admin.from("oferta_links").select("code, car_id").in("car_id", carIds);
    (ex || []).forEach((r: any) => { if (!byCar[r.car_id]) byCar[r.car_id] = r.code; });
    const faltam = carIds.filter((id) => !byCar[id]).map((id) => ({ code: novoCode(), car_id: id }));
    if (faltam.length) {
      const { error } = await admin.from("oferta_links").insert(faltam);
      if (!error) faltam.forEach((f) => { byCar[f.car_id] = f.code; });
    }
  } catch { /* sem code → quem chamar cai no link longo */ }
  return byCar;
}

// Monta a lista de destinatários (enriquecida) de uma loja, conforme o público escolhido
async function recipientsFor(adminClient: any, dealership: string | null, audience: string, clientId?: string, clientIds?: string[]) {
  let q = adminClient.from("users")
    .select("id, name, phone, dealership, cnh_vencimento, plan, subscription_status")
    .eq("role", "owner");
  if (dealership) q = q.eq("dealership", dealership);
  if (audience === "single" && clientId) q = q.eq("id", clientId);
  if (audience === "selected") {
    // seleção manual do lojista — o filtro de dealership acima continua valendo (não vaza outra loja)
    const ids = (clientIds || []).map(String).filter(Boolean).slice(0, 500);
    if (!ids.length) return [];
    q = q.in("id", ids);
  }
  const { data: owners } = await q.limit(1000);
  const ids = (owners || []).map((o: any) => o.id);
  if (!ids.length) return [];
  const { data: vehicles } = await adminClient.from("accounts")
    .select("user_id, name, marca, modelo, placa, licenciamento_vencimento, ipva_vencimento, seguro_vencimento")
    .in("user_id", ids);
  const vByUser: Record<string, any> = {};
  (vehicles || []).forEach((v: any) => { if (!vByUser[v.user_id]) vByUser[v.user_id] = v; });

  let list = (owners || []).map((o: any) => {
    const v = vByUser[o.id] || null;
    const ven = vencimentosOf(v, o);
    return {
      id: o.id, name: o.name, phone: o.phone, dealership: o.dealership,
      vehicle: v ? { marca: v.marca, modelo: v.modelo, placa: v.placa } : null,
      next_due: ven[0] || null,
    };
  }).filter((c: any) => onlyDigits(c.phone).length >= 10); // só quem tem telefone válido

  if (audience === "due_soon") {
    list = list.filter((c: any) => c.next_due && c.next_due.days != null && c.next_due.days <= 30);
  }
  return list;
}

// Consulta a placa no provedor configurado (mesma lógica do edge vehicle-lookup) para autopreencher o veículo.
// Best-effort: qualquer falha/ausência de config retorna null (o veículo é criado só com o que houver).
function flattenPlate(obj: any, out: Record<string, any> = {}): Record<string, any> {
  if (!obj || typeof obj !== "object") return out;
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === "object") flattenPlate(v, out);
    else { const key = k.toLowerCase().replace(/[^a-z0-9]/g, ""); if (out[key] == null && v != null && v !== "") out[key] = v; }
  }
  return out;
}
async function lookupPlate(placaRaw: string): Promise<Record<string, any> | null> {
  const placa = String(placaRaw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (placa.length < 7) return null;
  const { data: s } = await admin.from("app_settings").select("placa_api_url, placa_api_bearer, placa_api_device").eq("id", 1).single();
  const bearer = s?.placa_api_bearer || "";
  if (!bearer) return null;
  const cfgUrl = s?.placa_api_url || "";
  const isLegacy = /apibrasil|gateway/i.test(cfgUrl);
  try {
    let data: any = {};
    if (isLegacy) {
      const url = cfgUrl || "https://gateway.apibrasil.io/api/v2/vehicles/dados";
      const headers: Record<string, string> = { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` };
      if (s?.placa_api_device) headers["DeviceToken"] = s.placa_api_device;
      const res = await fetch(url, { method: "POST", headers, body: JSON.stringify({ placa }) });
      if (!res.ok) return null;
      data = await res.json().catch(() => ({}));
    } else {
      const base = (/puxaplaca/i.test(cfgUrl) ? cfgUrl : "https://api.puxaplaca.app").replace(/\/+$/, "");
      const res = await fetch(`${base}/v2/consulta/${encodeURIComponent(placa)}`, { headers: { token: bearer, Accept: "application/json" } });
      if (!res.ok) return null;
      data = await res.json().catch(() => ({}));
    }
    const flat = flattenPlate(data);
    const pick = (cands: string[]) => { for (const c of cands) { const key = c.toLowerCase().replace(/[^a-z0-9]/g, ""); if (flat[key] != null) return String(flat[key]); } return null; };
    const toInt = (v: string | null) => { const n = parseInt(String(v ?? "").replace(/\D/g, ""), 10); return Number.isFinite(n) ? n : null; };
    const tc = (v: string | null) => v ? v.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : v;
    const veh = {
      marca: tc(pick(["marca", "fabricante", "marcamodelo"])),
      modelo: tc(pick(["modelo", "submodelo", "versao", "marcamodelo"])),
      ano_fabricacao: toInt(pick(["anofabricacao", "ano", "anofab"])),
      ano_modelo: toInt(pick(["anomodelo", "anomod", "ano"])),
      cor: tc(pick(["cor", "corveiculo"])),
      chassi: pick(["chassi", "chassis"]),
      renavam: pick(["renavam"]),
      combustivel: tc(pick(["combustivel", "tipocombustivel"])),
    };
    return Object.values(veh).some((v) => v != null) ? veh : null;
  } catch { return null; }
}

// Cria o veículo (accounts) do cliente provisionado — deixa a conta pronta pra usar (mais prático pra loja/admin).
// Idempotente: não duplica se o cliente já tiver um veículo ativo. Autopreenche pela placa quando informada.
async function provisionVehicle(userId: string, opts: { car: string | null; placa: string | null; valor: number | null; dataCompra: string | null }): Promise<boolean> {
  const { data: existing } = await admin.from("accounts").select("id").eq("user_id", userId).eq("is_active", true).limit(1);
  if (existing && existing.length) return false; // já tem carro: não mexe

  const placa = opts.placa ? String(opts.placa).toUpperCase().replace(/[^A-Z0-9]/g, "") : null;
  const enrich = placa ? await lookupPlate(placa) : null;
  const row: Record<string, unknown> = {
    user_id: userId,
    name: opts.car || (enrich ? [enrich.marca, enrich.modelo].filter(Boolean).join(" ") : "") || "Meu carro",
    type: "carro", is_active: true,
    placa: placa || null,
    valor_compra: opts.valor && opts.valor > 0 ? opts.valor : null,
    data_compra: opts.dataCompra || null,
    ...(enrich || {}),
  };
  const { error } = await admin.from("accounts").insert(row);
  if (error) { console.error("provisionVehicle:", error.message); return false; }
  return true;
}

// Provisiona (ou reaproveita) a conta do cliente como PREMIUM por 1 ano — cortesia patrocinada pela loja.
// Reaproveita o padrão do edge `integration` (provision_owner): email sintético telefone→@totexcarfinance.app.
// Idempotente por email: se a conta já existe, só a promove a premium/sponsored. Devolve o user_id.
async function provisionSponsoredOwner(phone: string, name: string | null, dealership: string, coupon: string | null): Promise<string> {
  const email = `${phone}@totexcarfinance.app`;
  const expires = new Date(); expires.setFullYear(expires.getFullYear() + 1);
  const premium = {
    name: name || "Proprietário", phone, email, role: "owner",
    dealership, coupon_code: coupon,
    plan: "premium", plan_cycle: "annual", subscription_status: "active",
    plan_expires_at: expires.toISOString(),
  };

  const { data: exist } = await admin.from("users").select("id").ilike("email", email).limit(1);
  if (exist && exist.length) {
    await admin.from("users").update(premium).eq("id", exist[0].id);
    return exist[0].id;
  }
  // O cliente já pode ter conta com o MESMO número gravado de outro jeito (com 55, sem o 9): reaproveita em
  // vez de criar uma segunda conta, que deixaria o carro numa conta e a conversa do WhatsApp na outra.
  try {
    const so = (v: unknown) => { let d = String(v || "").replace(/\D/g, ""); if (d.length >= 12 && d.startsWith("55")) d = d.slice(2); return d; };
    const meu = so(phone);
    if (meu.length >= 10) {
      const { data: mesmos } = await admin.from("users").select("id, phone, created_at").ilike("phone", `%${meu.slice(-8)}`).order("created_at", { ascending: false }).limit(20);
      const ja = (mesmos || []).filter((u: any) => { const o = so(u.phone); return o.length < 10 || o.slice(0, 2) === meu.slice(0, 2); });
      if (ja.length) {
        const { data: comCarro } = await admin.from("accounts").select("user_id").in("user_id", ja.map((u: any) => u.id)).eq("is_active", true);
        const dono = ja.find((u: any) => (comCarro || []).some((a: any) => a.user_id === u.id)) || ja[0];
        const { email: _e, phone: _p, ...resto } = premium;
        await admin.from("users").update(resto).eq("id", dono.id);
        return dono.id;
      }
    }
  } catch (e) { console.error("conta existente pelo telefone:", e); }

  const password = crypto.randomUUID().slice(0, 12);
  const { data: created, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
    user_metadata: { name: name || "Proprietário", phone, email },
  });
  if (error) throw error;
  const id = created.user!.id;
  await admin.from("users").update(premium).eq("id", id);
  return id;
}

// ===== ETIQUETAS QR DO PARA-BRISA (car_tags) =====
// Vincula uma etiqueta impressa (label, ex.: CV-0001) a um cliente/carro da loja. Idempotente: revincular
// sobrescreve (carro revendido pela própria loja, etiqueta reaproveitada). Devolve a etiqueta atualizada.
const normLabel = (s: unknown) => String(s || "").toUpperCase().replace(/\s+/g, "").replace(/^([A-Z]+)-?(\d+)$/, (_m, p, n) => `${p}-${n.padStart(4, "0")}`);
async function bindTag(label: string, loja: string, by: string | null, data: {
  journey_id?: string | null; customer_phone?: string | null; customer_name?: string | null;
  car_desc?: string | null; placa?: string | null; km_entrega?: number | null; user_id?: string | null;
}): Promise<{ ok: boolean; error?: string; tag?: any }> {
  const lbl = normLabel(label);
  const { data: tag } = await admin.from("car_tags").select("*").eq("label", lbl).maybeSingle();
  if (!tag) return { ok: false, error: "etiqueta_nao_encontrada" };
  if (tag.dealership && tag.dealership !== loja) return { ok: false, error: "etiqueta_de_outra_loja" };

  let j: any = null;
  if (data.journey_id) {
    const { data: jj } = await admin.from("postsale_journeys").select("id, customer_phone, customer_name, car_desc, user_id, dealership").eq("id", data.journey_id).maybeSingle();
    if (!jj || jj.dealership !== loja) return { ok: false, error: "cliente_nao_encontrado" };
    j = jj;
  }
  const phone = String(data.customer_phone || j?.customer_phone || "").replace(/\D/g, "");
  if (phone.length < 10) return { ok: false, error: "telefone_invalido" };
  const userId = data.user_id || j?.user_id || null;
  // carro ativo do cliente provisionado (se houver) — pra responder km atual no scan
  let accountId: string | null = null;
  if (userId) {
    const { data: acc } = await admin.from("accounts").select("id").eq("user_id", userId).eq("is_active", true).limit(1);
    accountId = acc?.[0]?.id || null;
  }
  const placa = data.placa ? String(data.placa).toUpperCase().replace(/[^A-Z0-9]/g, "") : null;
  const upd = {
    dealership: loja, status: "vinculada", journey_id: j?.id || null, user_id: userId, account_id: accountId,
    customer_phone: phone, customer_name: String(data.customer_name || j?.customer_name || "").trim() || null,
    car_desc: String(data.car_desc || j?.car_desc || "").trim() || null, placa,
    km_entrega: Number(data.km_entrega) > 0 ? Math.round(Number(data.km_entrega)) : null,
    bound_at: new Date().toISOString(), bound_by: by, activated_at: null,
  };
  const { data: saved, error } = await admin.from("car_tags").update(upd).eq("id", tag.id).select("*").single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, tag: saved };
}

// CPF válido pelos dígitos verificadores (rejeita 000.000.000-00 e afins)
function cpfValido(v: unknown): string | null {
  const d = String(v ?? "").replace(/\D/g, "");
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return null;
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]) ? d : null;
}

// Cadastro da venda (jornada de pós-venda): painel do lojista (postsale_create) e link do vendedor (venda_registrar).
async function criarVenda(loja: string, me: { id: string | null }, p: any): Promise<Response> {
  const phone = String(p.customer_phone || "").replace(/\D/g, "");
  if (phone.length < 10) return json({ error: "telefone_invalido" }, 400);
  // CPF do cliente é obrigatório no cadastro da venda (exceto prêmio do sorteio do Feirão, que não é venda)
  const cpf = cpfValido(p.customer_cpf);
  if (!cpf && !(p.origem === "sorteio" && p.cortesia)) return json({ error: "cpf_invalido" }, 400);
  const name = String(p.customer_name || "").trim() || null;
  const car = String(p.car_desc || "").trim() || null;
  const purchase = /^\d{4}-\d{2}-\d{2}$/.test(String(p.purchase_date)) ? p.purchase_date : new Date().toISOString().split("T")[0];
  const cortesia = p.cortesia === true || p.cortesia === "true";
  const placa = String(p.placa || "").trim() || null;
  const valorCompra = Number(p.valor_compra) > 0 ? Number(p.valor_compra) : null;

  const { data: cps } = await admin.from("coupons").select("code").eq("dealership", loja).eq("active", true).limit(1);
  const coupon = cps?.[0]?.code || null;

  // Cortesia da loja (assinatura patrocinada): PROVISIONA a conta premium por 1 ano por conta da loja (pós-pago).
  let provisionedUserId: string | null = null;
  let vehicleCreated = false;
  if (cortesia) {
    try { provisionedUserId = await provisionSponsoredOwner(phone, name, loja, coupon); }
    catch (e) { return json({ error: "provisionamento_falhou", detail: String((e as any)?.message || e) }, 400); }
    // Já deixa o veículo cadastrado (autopreenche pela placa quando houver) — mais prático pra loja/admin.
    try { vehicleCreated = await provisionVehicle(provisionedUserId, { car, placa, valor: valorCompra, dataCompra: purchase }); }
    catch (e) { console.error("provisionVehicle falhou:", e); }
  }

  const jornada: Record<string, unknown> = {
    dealership: loja, customer_name: name, customer_phone: phone, customer_cpf: cpf, car_desc: car,
    purchase_date: purchase, coupon_code: coupon, created_by: me.id,
    vendedor_id: p.vendedor_id ? String(p.vendedor_id) : null,
    // venda pelo link do vendedor: conta ativa e boas-vindas nova, mas sem lançar valor no saldo da loja
    sponsored: cortesia, sponsored_value: cortesia && !p.sem_cobranca ? 109.90 : 0,
    sponsored_at: cortesia ? new Date().toISOString() : null,
    user_id: provisionedUserId,
  };
  let { data: created, error } = await admin.from("postsale_journeys").insert(jornada).select("id").single();
  if (error && /customer_cpf/.test(error.message || "")) { // banco ainda sem a coluna: não trava a venda
    delete jornada.customer_cpf;
    ({ data: created, error } = await admin.from("postsale_journeys").insert(jornada).select("id").single());
  }
  if (error || !created) return json({ error: error?.message || "falha_ao_criar" }, 400);

  // FINANCIAMENTO: marca a venda e avisa o grupo se as fotos do banco não vêm junto (o carro não pode sair da loja)
  const financiado = p.financiado === true || p.financiado === "true";
  try {
    const placaVenda = String(placa || "").toUpperCase().replace(/[^A-Z0-9]/g, "") || null;
    await admin.from("postsale_journeys").update({ financiado, placa: placaVenda, ...(p.vehicle_id ? { vehicle_id: String(p.vehicle_id) } : {}) }).eq("id", created.id);
    // as fotos do banco podem já ter sido tiradas num pedido de saída do carro (antes desta venda)
    const jaTiradas = financiado ? await fotosFinDePedido(loja, p.vehicle_id, placaVenda) : null;
    if (jaTiradas) await admin.from("postsale_journeys").update({ fin_fotos: jaTiradas, fin_fotos_ok_em: new Date().toISOString() }).eq("id", created.id);
    if (financiado && !jaTiradas && !(Number(p.fin_fotos_prontas) >= Object.keys(FOTOS_FIN).length)) {
      const vend = p.vendedor_id ? (await admin.from("posvenda_equipe").select("nome").eq("id", String(p.vendedor_id)).maybeSingle()).data?.nome : null;
      await avisarGrupo(admin, loja, `📸 *Venda com FINANCIAMENTO sem as fotos do banco*: ${car || "carro"}${placaVenda ? ` (${placaVenda})` : ""}${vend ? ` · vendedor ${vend}` : ""}\n*O carro NÃO pode sair da loja* (oficina, lavagem, entrega) antes das fotos: placa, dianteira, traseira e painel. Sem elas o banco não paga a proposta.\nTire as fotos no link do vendedor ou no link da oficina, em Financiamento.`).catch(() => false);
    }
  } catch (e) { console.error("financiamento na venda:", e); }

  // PREPARAÇÃO (troca de óleo/filtro feita pela oficina antes da venda) → ponto zero da manutenção
  let revisado: { data: string; km: number; texto: string } | null = null;
  try {
    const prep = await preparacaoDoCarro(admin, loja, { vehicleId: p.vehicle_id ? String(p.vehicle_id) : null, placa });
    if (prep) {
      await admin.from("postsale_journeys").update({ preparacao_id: prep.id }).eq("id", created.id);
      revisado = { data: prep.data, km: prep.km, texto: textoPreparacao(prep, loja) };
      if (provisionedUserId) await aplicarPreparacaoDaJornada(admin, { id: created.id, preparacao_id: prep.id, prep_aplicada: false }, provisionedUserId);
    }
  } catch (e) { console.error("preparação na venda:", e); }
  // A revisão é ANTES da venda. Vendeu sem ela → o grupo fica sabendo na hora (o gerente de manutenção manda
  // o carro pra oficina parceira; quando ela registrar a troca, vai direto pro Co-pilot do cliente).
  if (AVISO_VENDA_SEM_REVISAO && !revisado && p.origem !== "sorteio") {
    try {
      const { data: aberta } = p.vehicle_id
        ? await admin.from("ordens_servico").select("numero, status, oficina_id").eq("dealership", loja).eq("vehicle_id", String(p.vehicle_id)).in("status", ["enviada", "recebida", "concluida"]).limit(1)
        : { data: [] as any[] };
      const os = aberta?.[0];
      const nomeOf = os ? (await admin.from("oficinas_parceiras").select("nome").eq("id", os.oficina_id).maybeSingle()).data?.nome : null;
      const vend = p.vendedor_id ? (await admin.from("posvenda_equipe").select("nome").eq("id", String(p.vendedor_id)).maybeSingle()).data?.nome : null;
      await avisarGrupo(admin, loja, os
        ? `🔧 *Vendido com o carro na oficina*: ${car || "carro"}${vend ? ` · vendedor ${vend}` : ""}\nOS #${os.numero} na *${nomeOf || "oficina"}*. Quando ela registrar o serviço, a troca de óleo vai direto pro Co-pilot do cliente.`
        : `⚠️ *Vendido sem revisão registrada*: ${car || "carro"}${vend ? ` · vendedor ${vend}` : ""}\nA revisão é antes da venda. Gerente de manutenção: mande o carro pra oficina parceira; a troca registrada vai direto pro Co-pilot do cliente.`).catch(() => false);
    } catch (e) { console.error("aviso venda sem revisão:", e); }
  }

  // Boas-vindas + convite pra ativar o Co-pilot com o bônus da loja (semi-automático).
  // Iniciado pelo negócio → TEMPLATE na API oficial (cortesia = utilidade; convite bônus = marketing).
  const { data: st } = await admin.from("app_settings").select("app_url").eq("id", 1).single();
  const appUrl = (st?.app_url || "https://copilot.totexmotors.com").replace(/\/+$/, "");
  const link = `${appUrl}/entrar?tab=register${coupon ? `&coupon=${encodeURIComponent(coupon)}` : ""}`;
  const primeiro = name ? name.split(" ")[0] : "tudo bem";
  const wa = await loadWaSettings(admin);
  let welcome = false;
  let tplUsado = "convite_copilot_loja";
  const kitEnviado = false; // o guia em PDF não vai mais anexado à boas-vindas
  try {
    if (cortesia) {
      // boas-vindas nova (sem "1 ano de cortesia"); a antiga só entra de reserva enquanto a nova não estiver
      // aprovada na Meta. O guia em PDF vai depois, na 1ª resposta do cliente (webhook).
      welcome = await waSendTemplate(wa, phone, "boas_vindas_copilot", [primeiro, car || "carro", loja]);
      if (welcome) tplUsado = "boas_vindas_copilot";
      else { welcome = await waSendTemplate(wa, phone, "boas_vindas_cortesia", [primeiro, car || "carro", loja]); tplUsado = "boas_vindas_cortesia"; }
    } else {
      welcome = await waSendTemplate(wa, phone, "convite_copilot_loja", [primeiro, car ? `seu ${car}` : "seu carro", loja, link]);
    }
  } catch { /* WhatsApp off: cria a jornada mesmo assim */ }
  if (welcome) await admin.from("postsale_journeys").update({ welcome_sent: true }).eq("id", created.id);
  // CAMPANHA DE COMBUSTÍVEL: comprador que veio da prospecção entra sozinho (havendo vaga no lote e prazo)
  if (p.origem !== "sorteio" && !ehTeste(name)) await incluirPelaVenda(admin, loja, { id: created.id, nome: name, telefone: phone, carro: car, placa: String(placa || "").toUpperCase().replace(/[^A-Z0-9]/g, "") || null, vendedorId: p.vendedor_id ? String(p.vendedor_id) : null });
  await admin.from("whatsapp_events").insert({ // alimenta a aba Conversas
    from_phone: phone, user_id: provisionedUserId, kind: "boas_vindas",
    status: welcome ? "sent" : "error",
    raw: { postsale_journey: created.id, loja },
    parsed: { cortesia, template: tplUsado, carro: car },
  });
  // se o kit PDF já foi junto, registra pro webhook não reenviar na 1ª resposta
  if (kitEnviado) {
    await admin.from("whatsapp_events").insert({
      from_phone: phone, user_id: provisionedUserId, kind: "kit_pdf", status: "sent",
      raw: { via: "postsale_create" }, parsed: { template: "boas_vindas_cortesia_pdf" },
    });
  }
  // etiqueta QR do para-brisa informada na entrega → vincula ao cliente recém-registrado
  let tagBound: any = null, tagError: string | null = null;
  if (p.tag_label) {
    const r = await bindTag(String(p.tag_label), loja, me.id, {
      journey_id: created.id, customer_phone: phone, customer_name: name, car_desc: car, placa,
      km_entrega: Number(p.km_entrega) || null, user_id: provisionedUserId,
    });
    if (r.ok) tagBound = r.tag; else tagError = r.error || "falha";
  }
  // FOTO DE CAPA DO ESTOQUE (obrigatória quando o carro é do estoque): carro escolhido na lista
  // ou casado pelo texto com o estoque da loja → capa recortada vai pra jornada e pro card "Meu carro".
  let foto: any = null;
  try {
    foto = await fotoDeCapaNaVenda(admin, {
      journeyId: created.id, dealership: loja, vehicleId: p.vehicle_id ? String(p.vehicle_id) : null,
      carDesc: car, userId: provisionedUserId,
    });
  } catch (e) { console.error("foto de capa:", e); }
  return json({ ok: true, id: created.id, welcome_sent: welcome, sponsored: cortesia, user_id: provisionedUserId, vehicle_created: vehicleCreated, tag: tagBound, tag_error: tagError, foto_estoque: foto, revisado, financiado });
}

// Aviso no grupo quando um carro é vendido sem revisão registrada. DESLIGADO por decisão do dono (27/10):
// quase todo o estoque ainda está sem troca registrada; liga quando o gerente de manutenção revisar o estoque.
const AVISO_VENDA_SEM_REVISAO = false;

// Estoque da loja (marketplace) com o status da preparação de cada carro.
// MEMÓRIA DO ESTOQUE: a Autoconf e o marketplace só mostram o que está no estoque agora. Guardamos cada carro
// visto e marcamos quando ele some (venda lançada na Autoconf), para a aba "Vendidos" do vendedor.
const ultimaMemoria: Record<string, number> = {};
async function lembrarEstoque(loja: string, stock: any[], carros: any[]): Promise<void> {
  try {
    if (Date.now() - (ultimaMemoria[loja] || 0) < 5 * 60_000) return; // no máximo uma vez a cada 5 minutos
    ultimaMemoria[loja] = Date.now();
    const agora = new Date().toISOString();
    const { data: mem } = await admin.from("estoque_memoria").select("chave, ultima_vez, saiu_em, origem").eq("dealership", loja).limit(5000);
    const noEstoque = (mem || []).filter((m: any) => !m.saiu_em && m.origem === "estoque");
    // proteção: marketplace fora do ar ou devolvendo pouco → não marca ninguém como vendido
    if (!stock.length || (noEstoque.length >= 10 && stock.length < noEstoque.length * 0.5)) return;
    const linhas = stock.map((v: any, i: number) => ({
      dealership: loja, chave: v.erpExternalId ? `erp:${v.erpExternalId}` : `mkt:${v.id}`, vehicle_id: String(v.id), erp_id: v.erpExternalId ? String(v.erpExternalId) : null,
      placa: carros[i]?.placa || null, descricao: carros[i]?.desc || null, versao: carros[i]?.versao || null, cor: carros[i]?.cor || null,
      km: Number(v.mileage) || null, preco: Number(v.price) || null, capa: carros[i]?.capa || null, origem: "estoque", ultima_vez: agora, saiu_em: null,
    }));
    for (let i = 0; i < linhas.length; i += 100) await admin.from("estoque_memoria").upsert(linhas.slice(i, i + 100), { onConflict: "dealership,chave" });
    // sumiu do estoque: marca a saída (só quem já tinha sido visto há mais de 20 min, para não pegar oscilação do feed)
    const vivos = new Set(linhas.map((l: any) => l.chave));
    const limite = Date.now() - 20 * 60_000;
    const sairam = noEstoque.filter((m: any) => !vivos.has(m.chave) && new Date(m.ultima_vez).getTime() < limite).map((m: any) => m.chave);
    if (sairam.length) await admin.from("estoque_memoria").update({ saiu_em: agora }).eq("dealership", loja).in("chave", sairam).is("saiu_em", null);
    // primeira carga: carros que só conhecemos por ordem de serviço ou preparação e já não estão no estoque
    if (!(mem || []).length) {
      const desde = new Date(Date.now() - 120 * 86400000).toISOString();
      const ids = new Set(stock.map((v: any) => String(v.id)));
      const [{ data: oss }, { data: preps }] = await Promise.all([
        admin.from("ordens_servico").select("vehicle_id, car_desc, placa, enviada_em").eq("dealership", loja).gte("enviada_em", desde).not("placa", "is", null).limit(500),
        admin.from("preparacao_veiculos").select("vehicle_id, car_desc, placa, created_at").eq("dealership", loja).gte("created_at", desde).not("placa", "is", null).limit(500),
      ]);
      const placasVivas = new Set(carros.map((c: any) => c.placa).filter(Boolean));
      const antigos: Record<string, any> = {};
      for (const x of [...(oss || []), ...(preps || [])] as any[]) {
        const pl = String(x.placa || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (pl.length < 7 || placasVivas.has(pl) || (x.vehicle_id && ids.has(String(x.vehicle_id))) || antigos[pl]) continue;
        antigos[pl] = { dealership: loja, chave: `placa:${pl}`, vehicle_id: x.vehicle_id ? String(x.vehicle_id) : null, placa: pl, descricao: x.car_desc || null, origem: "historico", ultima_vez: x.enviada_em || x.created_at || agora, saiu_em: agora };
      }
      const hs = Object.values(antigos);
      if (hs.length) await admin.from("estoque_memoria").upsert(hs, { onConflict: "dealership,chave" });
    }
  } catch (e) { console.error("memória do estoque:", e); }
}

// carros que saíram do estoque nos últimos 90 dias e ainda não têm venda registrada (aba "Vendidos")
async function carrosQueSairam(loja: string): Promise<any[]> {
  try {
    const desde = new Date(Date.now() - 90 * 86400000).toISOString();
    const [{ data: mem }, { data: js }, { data: preps }] = await Promise.all([
      admin.from("estoque_memoria").select("*").eq("dealership", loja).not("saiu_em", "is", null).gte("saiu_em", desde).order("saiu_em", { ascending: false }).limit(150),
      admin.from("postsale_journeys").select("vehicle_id, placa").eq("dealership", loja).gte("created_at", desde).limit(1000),
      admin.from("preparacao_veiculos").select("id, vehicle_id, placa, data, km, intervalo_km, feito_por").eq("dealership", loja).order("data", { ascending: false }).limit(2000),
    ]);
    const jaVendido = new Set((js || []).flatMap((j: any) => [j.vehicle_id ? `v:${j.vehicle_id}` : "", j.placa ? `p:${j.placa}` : ""]).filter(Boolean));
    return (mem || []).filter((m: any) => !(m.vehicle_id && jaVendido.has(`v:${m.vehicle_id}`)) && !(m.placa && jaVendido.has(`p:${m.placa}`))).map((m: any) => {
      const pr = (preps || []).find((x: any) => (m.vehicle_id && String(x.vehicle_id || "") === String(m.vehicle_id)) || (m.placa && x.placa === m.placa));
      return {
        id: m.vehicle_id || m.chave, desc: m.descricao || "Carro", versao: m.versao, cor: m.cor, placa: m.placa, preco: m.preco, km: m.km, capa: m.capa,
        preparacao: pr ? { id: pr.id, data: pr.data, km: pr.km, intervalo_km: pr.intervalo_km, feito_por: pr.feito_por } : null, os: null,
        vendido: true, saiu_em: m.saiu_em,
      };
    });
  } catch { return []; }
}

async function estoqueDaLoja(loja: string): Promise<{ carros: any[]; aviso?: string }> {
  const did = await mktDealerIdByName(loja);
  if (!did) return { carros: [], aviso: "loja_sem_estoque_no_marketplace" };
  const { data: preps } = await admin.from("preparacao_veiculos").select("*").eq("dealership", loja).not("vehicle_id", "is", null)
    .order("data", { ascending: false }).order("created_at", { ascending: false }).limit(2000);
  const prepDe: Record<string, any> = {};
  for (const pr of preps || []) if (!prepDe[pr.vehicle_id]) prepDe[pr.vehicle_id] = pr;
  // carro na oficina parceira agora (OS aberta): a revisão é ANTES da venda, então a lista mostra onde ele está
  const osDe: Record<string, any> = {};
  try {
    const { data: oss } = await admin.from("ordens_servico").select("numero, status, vehicle_id, oficina_id").eq("dealership", loja)
      .in("status", ["enviada", "recebida", "concluida"]).not("vehicle_id", "is", null).limit(500);
    const ofIds = [...new Set((oss || []).map((o: any) => o.oficina_id))];
    const { data: ofs } = ofIds.length ? await admin.from("oficinas_parceiras").select("id, nome").in("id", ofIds) : { data: [] };
    const nomeOf: Record<string, string> = Object.fromEntries((ofs || []).map((o: any) => [o.id, o.nome]));
    for (const o of oss || []) osDe[o.vehicle_id] = { numero: o.numero, status: o.status, oficina: nomeOf[o.oficina_id] || "oficina" };
  } catch { /* tabela das oficinas ainda não criada */ }
  // placa sem ERP: vale a última informada pra esse carro (OS ou preparação)
  const placaDe: Record<string, string> = {};
  for (const pr of preps || []) if (pr.placa && !placaDe[pr.vehicle_id]) placaDe[pr.vehicle_id] = pr.placa;
  try {
    const { data: comPlaca } = await admin.from("ordens_servico").select("vehicle_id, placa").eq("dealership", loja)
      .not("vehicle_id", "is", null).not("placa", "is", null).order("enviada_em", { ascending: false }).limit(1000);
    const daOs: Record<string, string> = {};
    for (const o of comPlaca || []) if (!daOs[o.vehicle_id]) daOs[o.vehicle_id] = o.placa;
    Object.assign(placaDe, daOs); // a da OS é a mais recente conferida
  } catch { /* tabela das oficinas ainda não criada */ }
  // placa oficial vem do feed do ERP (casado pelo erpExternalId); senão a última conferida
  const [stock, doErp] = await Promise.all([mktStock(did), placasDoErp(loja)]);
  const carros = stock.map((v: any) => ({
    id: v.id, desc: descVeiculo(v), versao: v.version || null, cor: v.color || null,
    placa: String((doErp || {})[String(v.erpExternalId ?? "")] || v.plate || placaDe[v.id] || "").toUpperCase().replace(/[^A-Z0-9]/g, "") || null,
    preco: v.price || null, km: v.mileage || null, capa: capaDoVeiculo(v), ano: v.year || null, modelo: v.model || null,
    preparacao: prepDe[v.id] ? { id: prepDe[v.id].id, data: prepDe[v.id].data, km: prepDe[v.id].km, intervalo_km: prepDe[v.id].intervalo_km, feito_por: prepDe[v.id].feito_por } : null,
    os: osDe[v.id] || null,
  }));
  await lembrarEstoque(loja, stock, carros);
  return { carros };
}

// LINK DO VENDEDOR (/venda/<token>): cada vendedor da equipe tem um link pessoal que abre SÓ o cadastro da
// venda, sem login. O token identifica o vendedor (a venda já sai no nome dele) e a loja; trocar o link
// (ou tirar a pessoa da equipe) invalida o anterior. Toda venda daqui já ativa a conta do cliente no Co-pilot.
async function vendaRapida(p: any): Promise<Response> {
  const t = String(p.t || "");
  if (t.length < 20) return json({ error: "link_invalido" }, 403);
  const { data: membro } = await admin.from("posvenda_equipe").select("id, nome, dealership, papel, ativo, ref").eq("link_token", t).maybeSingle();
  if (!membro || membro.ativo === false) return json({ error: "link_invalido" }, 403);
  const loja = membro.dealership;
  if (p.action === "venda_info") {
    await limparTestes(admin, loja); // ensaios ("Teste", "Teste 1"…) já concluídos são desfeitos sozinhos
    const est = await estoqueDaLoja(loja).catch(() => ({ carros: [] as any[] }));
    const vendidos = await carrosQueSairam(loja);
    const { data: js } = await admin.from("postsale_journeys").select("id, customer_name, car_desc, purchase_date, created_at, financiado, fin_fotos, fin_fotos_ok_em")
      .eq("dealership", loja).eq("vendedor_id", membro.id).order("created_at", { ascending: false }).limit(60);
    const ids = (js || []).map((j: any) => j.id);
    const { data: tags } = ids.length ? await admin.from("car_tags").select("journey_id, label, status, activated_at").in("journey_id", ids) : { data: [] };
    const tagDe: Record<string, any> = Object.fromEntries((tags || []).map((x: any) => [x.journey_id, x]));
    // situação da entrega de cada venda (checklist feito com o cliente): ok, problema, aguardando_foto, aguardando_confirmacao
    const { data: cks } = ids.length ? await admin.from("entrega_checklists").select("journey_id, status, iniciado_em").in("journey_id", ids).order("iniciado_em", { ascending: false }) : { data: [] };
    const ckDe: Record<string, string> = {};
    (cks || []).forEach((c: any) => { if (c.journey_id && !ckDe[c.journey_id]) ckDe[c.journey_id] = c.status; });
    const vendas = (js || []).map((j: any) => ({
      id: j.id, cliente: String(j.customer_name || "Cliente").split(" ")[0], carro: j.car_desc, data: j.purchase_date || String(j.created_at).slice(0, 10),
      etiqueta: tagDe[j.id]?.label || null, ativou: !!tagDe[j.id]?.activated_at, entrega: ckDe[j.id] || null,
      financiado: !!j.financiado, fin_faltam: j.financiado ? faltamFin(j) : [],
      falta: faltaNoProcesso({ vendedor: true, etiqueta: !!tagDe[j.id], ativou: !!tagDe[j.id]?.activated_at, checklistOk: ckDe[j.id] === "ok", financiado: !!j.financiado, fotosBanco: !!j.fin_fotos_ok_em }),
      criada_em: j.created_at, teste: ehTeste(j.customer_name),
    }));
    // resumo do mês (horário de Brasília): quantas vendas ele registrou e quantas estão com o processo completo
    const mesAtual = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);
    const doMes = vendas.filter((v: any) => new Date(new Date(v.criada_em).getTime() - 3 * 3600_000).toISOString().slice(0, 7) === mesAtual && !v.teste); // ensaio não conta na folha
    const mes = { registradas: doMes.length, completas: doMes.filter((v: any) => !v.falta.length).length };
    // carros da loja que já têm as 4 fotos do banco (por venda ou por pedido): o pedido não pede as fotos de novo
    const d120 = new Date(Date.now() - 120 * 86400000).toISOString();
    const [{ data: fj }, { data: fs }] = await Promise.all([
      admin.from("postsale_journeys").select("vehicle_id, placa").eq("dealership", loja).eq("financiado", true).not("fin_fotos_ok_em", "is", null).gte("created_at", d120).limit(300),
      admin.from("solicitacoes_internas").select("vehicle_id, placa, fin_fotos").eq("dealership", loja).eq("financiado", true).gte("created_at", d120).limit(300),
    ]);
    const fin_prontos = [...new Set([...(fj || []), ...(fs || []).filter((x: any) => Object.keys(FOTOS_FIN).every((k) => x.fin_fotos?.[k]))]
      .flatMap((x: any) => [x.vehicle_id ? `v:${x.vehicle_id}` : "", x.placa ? `p:${x.placa}` : ""]).filter(Boolean))];
    // campanha de combustível: o vendedor usa na conversa (vagas que restam e prazo)
    let campanha: any = null;
    try { const cp = await campanhaDaLoja(admin, loja); if (cp) { const vg = await vagasDaCampanha(admin, cp); campanha = { nome: cp.nome, teto: Number(cp.teto), dias: cp.dias, vagas: cp.vagas_lote, restam: vg.restam, prazo: cp.prazo, aberta: vg.aberta }; } } catch { /* sem campanha */ }
    // indicações feitas pelos clientes deste vendedor (últimos 90 dias): quem chegou e quem indicou
    let indicacoes: any[] = [];
    try {
      const { data: rs } = await admin.from("referral_events").select("id, owner_id, lead_phone, lead_nome, car_title, type, created_at").eq("vendedor_id", membro.id).gte("created_at", new Date(Date.now() - 90 * 86400000).toISOString()).order("created_at", { ascending: false }).limit(40);
      const donos = [...new Set((rs || []).map((r: any) => r.owner_id).filter(Boolean))];
      const { data: us } = donos.length ? await admin.from("users").select("id, name").in("id", donos) : { data: [] as any[] };
      indicacoes = (rs || []).map((r: any) => ({ id: r.id, nome: r.lead_nome ? String(r.lead_nome).split(" ")[0] : null, telefone: r.lead_phone || null, carro: r.car_title || null, vendeu: r.type === "sale", em: r.created_at, quem: String((us || []).find((u: any) => u.id === r.owner_id)?.name || "cliente").trim().split(/\s+/)[0] }));
    } catch { /* sem indicações */ }
    // DIVULGAR HOJE: o link curto de cada carro com a marca do vendedor (/o/<code>?v=<ref>) e quantas pessoas tocaram
    let divulgar: any = null;
    try {
      let ref = (membro as any).ref as string | null;
      if (!ref) { ref = novoCode().slice(0, 5); const { error } = await admin.from("posvenda_equipe").update({ ref }).eq("id", membro.id).is("ref", null); if (error) ref = null; }
      if (ref) {
        const comFoto = est.carros.filter((c: any) => c.capa && c.preco);
        const codes = await ofertaCodes(comFoto.map((c: any) => c.id));
        const { data: cl } = await admin.from("divulgacao_cliques").select("car_id").eq("vendedor_id", membro.id).gte("created_at", new Date(Date.now() - 30 * 86400000).toISOString()).limit(5000);
        const cliques: Record<string, number> = {};
        for (const c of cl || []) cliques[c.car_id || "-"] = (cliques[c.car_id || "-"] || 0) + 1;
        const { data: st } = await admin.from("app_settings").select("app_url").eq("id", 1).maybeSingle();
        divulgar = { ref, base: String(st?.app_url || "https://copilot.totexmotors.com").replace(/\/+$/, ""), codes, cliques, total: (cl || []).length };
      }
    } catch { /* tabela ainda não criada: o bloco não aparece */ }
    return json({ divulgar, indicacoes, campanha, ok: true, loja, vendedor: { nome: membro.nome }, carros: est.carros, vendidos, aviso: (est as any).aviso || null, vendas: vendas.slice(0, 15), mes, fin_prontos });
  }
  if (p.action === "venda_registrar") {
    // created_by = um usuário lojista da loja (a jornada exige um criador); o vendedor fica em vendedor_id
    const { data: dono } = await admin.from("users").select("id").eq("dealership", loja).in("role", ["dealer", "admin"]).limit(1);
    // conta do cliente já ativa + boas-vindas nova (boas_vindas_copilot); sem valor de cortesia no saldo da loja
    const payload = { ...p, vendedor_id: membro.id, cortesia: true, sem_cobranca: true, valor_compra: undefined, origem: undefined };
    return await criarVenda(loja, { id: dono?.[0]?.id || null }, payload);
  }
  // FINANCIAMENTO: o vendedor manda cada foto do banco (uma por chamada) e pode marcar depois uma venda como financiada
  if (p.action === "venda_fin_foto" || p.action === "venda_fin_marcar") {
    const { data: j } = await admin.from("postsale_journeys").select("id").eq("id", String(p.id || "")).eq("dealership", loja).eq("vendedor_id", membro.id).maybeSingle();
    if (!j) return json({ error: "venda_nao_encontrada" }, 404);
    if (p.action === "venda_fin_marcar") {
      await admin.from("postsale_journeys").update({ financiado: true }).eq("id", j.id);
      return json({ ok: true, faltam: Object.keys(FOTOS_FIN) });
    }
    const r = await guardarFotoFin(loja, j.id, p.tipo, p.foto, membro.nome);
    if (r.error) return json({ error: r.error }, 400);
    return json({ ok: true, faltam: r.faltam });
  }
  // SOLICITAÇÕES do vendedor (lavagem, laudo cautelar/ECV, acessórios...): entram aguardando aprovação do
  // gerente de manutenção ou do gerente geral; aqui ele acompanha só as dele.
  // PROSPECÇÃO: os clientes da base liberados para este vendedor (recompra/troca) e o andamento de cada um
  // fotos de um carro para o carrossel (a lista do estoque só traz a capa; as demais vêm da ficha do carro)
  if (p.action === "venda_fotos") {
    const id = String(p.car_id || "").replace(/[^a-zA-Z0-9_-]/g, "");
    if (!id) return json({ error: "sem_carro" }, 400);
    try {
      const r = await fetch(`${(Deno.env.get("MARKETPLACE_URL") || "https://totexmotors.com").replace(/\/+$/, "")}/api/vehicles/${id}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
      const v = r.ok ? await r.json() : null;
      const imgs = (Array.isArray(v?.images) ? v.images : []).sort((a: any, b: any) => Number(!!b?.isPrimary) - Number(!!a?.isPrimary)).map((i: any) => i?.url).filter(Boolean).slice(0, 8);
      return json({ ok: true, fotos: imgs });
    } catch { return json({ ok: true, fotos: [] }); }
  }
  if (p.action === "venda_prosp_lista") {
    const { data: cs } = await admin.from("prospeccao_contatos").select("id, status, obs, lote, liberado_em, primeiro_contato_em, updated_at, link_visto_em, interesse_em, link_token, cliente:clientes_base(nome, telefone, ultimo_modelo, ultima_compra, compras, carro_mais_caro)")
      .eq("dealership", loja).eq("vendedor_id", membro.id).order("liberado_em", { ascending: false }).limit(400);
    const { data: ats } = await admin.from("prospeccao_atividades").select("contato_id, tipo, iniciado_em, duracao_seg, atendeu").eq("dealership", loja).eq("vendedor_id", membro.id).order("iniciado_em", { ascending: false }).limit(3000);
    // o link da campanha de cada cliente já vai pronto na lista: assim o botão é um link direto do WhatsApp
    // (no celular, abrir o WhatsApp depois de uma espera faz o navegador cair na página de download)
    const semLink = (cs || []).filter((c: any) => !c.link_token);
    await Promise.all(semLink.map(async (c: any) => { const tk = novoToken(); const { error } = await admin.from("prospeccao_contatos").update({ link_token: tk }).eq("id", c.id).is("link_token", null); if (!error) c.link_token = tk; }));
    const { data: stL } = await admin.from("app_settings").select("app_url").eq("id", 1).maybeSingle();
    const baseL = String(stL?.app_url || "https://copilot.totexmotors.com").replace(/\/+$/, "");
    const hojeBR = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const ehHoje = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(0, 10) === hojeBR;
    const atDe: Record<string, any> = {};
    for (const a of ats || []) {
      const x = (atDe[a.contato_id] ||= { whats: 0, ligacoes: 0, atendidas: 0, seg: 0, ultima: a.iniciado_em, hoje_whats: false, hoje_lig: false });
      if (a.tipo === "whatsapp") { x.whats++; if (ehHoje(a.iniciado_em)) x.hoje_whats = true; }
      else { x.ligacoes++; if (a.atendeu) x.atendidas++; x.seg += Number(a.duracao_seg) || 0; if (ehHoje(a.iniciado_em)) x.hoje_lig = true; }
    }
    return json({ ok: true, contatos: (cs || []).map((c: any) => ({ link: c.link_token ? `${baseL}/campanha/${c.link_token}` : null, viu_link: !!c.link_visto_em, pediu: !!c.interesse_em, atividade: atDe[c.id] || null, id: c.id, status: c.status, obs: c.obs, lote: c.lote, atualizado_em: c.updated_at, nome: c.cliente?.nome || "Cliente", telefone: c.cliente?.telefone || null, modelo: c.cliente?.ultimo_modelo || null, ultima_compra: c.cliente?.ultima_compra || null, compras: c.cliente?.compras || 0,
      // valor do carro: com uma compra só é o que o cliente pagou; com várias, é o carro de maior valor que ele comprou
      valor: Number(c.cliente?.carro_mais_caro) > 0 ? Number(c.cliente.carro_mais_caro) : null })) });
  }
  // REGISTRO DO CONTATO: o toque em "WhatsApp" ou em "Ligar". A ligação é fechada depois, com a duração
  // (medida pela tela entre sair para ligar e voltar, que o vendedor confirma) e se o cliente atendeu.
  if (p.action === "venda_prosp_atividade") {
    const agora = new Date().toISOString();
    if (p.atividade_id) {
      const seg = Math.min(14400, Math.max(0, Math.round(Number(p.duracao_seg) || 0)));
      const atendeu = p.atendeu === true;
      const { data: at } = await admin.from("prospeccao_atividades").update({ duracao_seg: atendeu ? seg : 0, atendeu }).eq("id", String(p.atividade_id)).eq("vendedor_id", membro.id).eq("tipo", "ligacao").select("contato_id").maybeSingle();
      if (!at) return json({ error: "atividade_nao_encontrada" }, 404);
      // quem estava "para chamar" ou "sem resposta" anda sozinho: atendeu = conversando; não atendeu = sem resposta
      const { data: c } = await admin.from("prospeccao_contatos").select("id, status").eq("id", at.contato_id).maybeSingle();
      if (c && ["novo", "sem_resposta"].includes(c.status)) await admin.from("prospeccao_contatos").update({ status: atendeu ? "conversando" : "sem_resposta", updated_at: agora }).eq("id", c.id);
      return json({ ok: true });
    }
    const tipoA = p.tipo === "ligacao" ? "ligacao" : "whatsapp";
    const { data: c } = await admin.from("prospeccao_contatos").select("id, status, primeiro_contato_em").eq("id", String(p.id || "")).eq("dealership", loja).eq("vendedor_id", membro.id).maybeSingle();
    if (!c) return json({ error: "contato_nao_encontrado" }, 404);
    const { data: nova } = await admin.from("prospeccao_atividades").insert({ dealership: loja, contato_id: c.id, vendedor_id: membro.id, tipo: tipoA, canal: tipoA === "ligacao" && p.canal === "whatsapp" ? "whatsapp" : "telefone" }).select("id").single();
    await admin.from("prospeccao_contatos").update({ updated_at: agora, ...(c.primeiro_contato_em ? {} : { primeiro_contato_em: agora }), ...(tipoA === "whatsapp" && c.status === "novo" ? { status: "sem_resposta" } : {}) }).eq("id", c.id);
    return json({ ok: true, atividade_id: nova?.id || null });
  }
  if (p.action === "venda_prosp_link") {
    const { data: c } = await admin.from("prospeccao_contatos").select("id, link_token").eq("id", String(p.id || "")).eq("dealership", loja).eq("vendedor_id", membro.id).maybeSingle();
    if (!c) return json({ error: "contato_nao_encontrado" }, 404);
    let tk = c.link_token as string | null;
    if (!tk) { tk = novoToken(); await admin.from("prospeccao_contatos").update({ link_token: tk }).eq("id", c.id); }
    const { data: st } = await admin.from("app_settings").select("app_url").eq("id", 1).maybeSingle();
    return json({ ok: true, link: `${String(st?.app_url || "https://copilot.totexmotors.com").replace(/\/+$/, "")}/campanha/${tk}` });
  }
  if (p.action === "venda_prosp_atualizar") {
    const st = String(p.status || "");
    if (!STATUS_PROSP.includes(st)) return json({ error: "status_invalido" }, 400);
    const { data: c } = await admin.from("prospeccao_contatos").select("id, cliente_id, primeiro_contato_em").eq("id", String(p.id || "")).eq("dealership", loja).eq("vendedor_id", membro.id).maybeSingle();
    if (!c) return json({ error: "contato_nao_encontrado" }, 404);
    const agora = new Date().toISOString();
    await admin.from("prospeccao_contatos").update({ status: st, obs: String(p.obs || "").trim().slice(0, 500) || null, updated_at: agora, ...(st !== "novo" && !c.primeiro_contato_em ? { primeiro_contato_em: agora } : {}) }).eq("id", c.id);
    // pediu para não ser procurado: vale para a loja inteira, não só para este vendedor
    if (st === "nao_contatar") await admin.from("clientes_base").update({ nao_contatar: true }).eq("id", c.cliente_id);
    if (st === "interessado" || st === "agendou" || st === "vendeu") {
      const { data: cli } = await admin.from("clientes_base").select("nome, ultimo_modelo").eq("id", c.cliente_id).maybeSingle();
      const rot: Record<string, string> = { interessado: "tem interesse", agendou: "agendou visita", vendeu: "fechou negócio" };
      await avisarGrupo(admin, loja, `🎯 *Prospecção*: ${membro.nome} · cliente ${String(cli?.nome || "").split(" ")[0]}${cli?.ultimo_modelo ? ` (comprou ${cli.ultimo_modelo})` : ""} *${rot[st]}*.${p.obs ? `\n📝 ${String(p.obs).slice(0, 200)}` : ""}`).catch(() => false);
    }
    return json({ ok: true });
  }
  if (p.action === "venda_sol_lista") {
    const desde = new Date(Date.now() - 30 * 86400000).toISOString();
    const { data } = await admin.from("solicitacoes_internas").select("*").eq("dealership", loja).eq("solicitado_por_id", membro.id)
      .or(`status.in.(aguardando_aprovacao,aberta,em_andamento),updated_at.gte.${desde}`).order("created_at", { ascending: false }).limit(50);
    return json({ ok: true, solicitacoes: data || [], tipos: TIPO_SOL });
  }
  if (p.action === "venda_sol_criar") {
    const r = await criarSolicitacao(loja, { id: membro.id, nome: membro.nome, papel: "vendedor" }, p);
    if (r.error) return json({ error: r.error }, 400);
    return json({ ok: true, solicitacao: r.sol });
  }
  if (p.action === "venda_sol_cancelar") {
    const { data: sol } = await admin.from("solicitacoes_internas").select("*").eq("id", String(p.id || "")).eq("dealership", loja).eq("solicitado_por_id", membro.id).maybeSingle();
    if (!sol) return json({ error: "solicitacao_nao_encontrada" }, 404);
    if (!["aguardando_aprovacao", ...SOL_ABERTA].includes(sol.status)) return json({ error: "ja_encerrada" }, 400);
    const agora = new Date().toISOString();
    await admin.from("solicitacoes_internas").update({ status: "cancelada", cancelada_em: agora, cancelada_por: membro.nome, updated_at: agora }).eq("id", sol.id);
    await avisarGrupo(admin, loja, `🚫 *Solicitação #${sol.numero}* · ${TIPO_SOL[sol.tipo] || sol.tipo} cancelada por ${membro.nome}: ${carroSol(sol)}`).catch(() => false);
    return json({ ok: true });
  }
  return json({ error: "acao_invalida" }, 400);
}

// Linha do scanner pros avisos do grupo: antes (entrada) x depois (conferência). "" quando a OS não tem scanner.
async function textoScannerDaOS(os: any, conf?: any | null): Promise<string> {
  try {
    const ids = [os.scanner_entrada_id, conf ? null : os.scanner_saida_id].filter(Boolean);
    const { data } = ids.length ? await admin.from("scanner_laudos").select("*").in("id", ids) : { data: [] as any[] };
    const antes = (data || []).find((l: any) => l.id === os.scanner_entrada_id) || null;
    const depois = conf || (data || []).find((l: any) => l.id === os.scanner_saida_id) || null;
    if (!antes && !depois) return "";
    if (depois) {
      const c = compararLaudos(antes, depois);
      return `\n🔍 Scanner depois do reparo: ${textoFalhas(depois)}${c && (antes?.n_falhas || 0) > 0 ? `\n   ${textoComparacao(c)}` : ""}`;
    }
    return (antes?.n_falhas || 0) > 0 ? `\n🔍 Scanner de entrada tinha ${textoFalhas(antes)}. *Falta o scanner de conferência* depois do reparo.` : "";
  } catch { return ""; }
}

// LINK DA OFICINA PARCEIRA (/parceiro/<token>): sem login, a oficina vê só as ordens de serviço DELA,
// confirma a chegada do carro, registra o serviço (campos obrigatórios) e pede aprovação de extraordinário.
async function oficinaParceira(p: any): Promise<Response> {
  const t = String(p.t || "");
  if (t.length < 20) return json({ error: "link_invalido" }, 403);
  const { data: of } = await admin.from("oficinas_parceiras").select("*").eq("link_token", t).maybeSingle();
  if (!of || of.ativo === false) return json({ error: "link_invalido" }, 403);
  if (p.action === "parceiro_info") {
    const { data: rows } = await admin.from("ordens_servico").select("*").eq("oficina_id", of.id).neq("status", "cancelada")
      .order("enviada_em", { ascending: false }).limit(60);
    return json({ ok: true, oficina: { nome: of.nome, responsavel: of.responsavel, loja: of.dealership, categoria: categoriaDe(of), tabela: of.tabela || {}, tabela_em: of.tabela_em || null, tabela_por: of.tabela_por || null }, servicos: SERVICOS, ordens: await comScanner(admin, await comFotos(admin, rows || [])) });
  }
  // a oficina manda o PDF do scanner depois do reparo: upload direto pro Storage (URL assinada)
  // o parceiro informa a própria tabela de preços (mão de obra e peças por serviço)
  if (p.action === "parceiro_tabela_salvar") {
    const tabela = limparTabela(p.tabela);
    await admin.from("oficinas_parceiras").update({ tabela, tabela_em: new Date().toISOString(), tabela_por: of.responsavel || of.nome }).eq("id", of.id);
    await avisarGrupo(admin, of.dealership, `💲 *${of.nome}* atualizou a tabela de preços (${Object.keys(tabela).length} serviços com valor próprio). Os valores passam a valer nas próximas marcações no carro 3D.`).catch(() => false);
    return json({ ok: true, tabela });
  }
  if (p.action === "parceiro_scanner_upload") {
    const up = await novoUpload(admin, of.dealership);
    return up ? json({ ok: true, ...up }) : json({ error: "falha_no_upload" }, 400);
  }
  const { data: os } = await admin.from("ordens_servico").select("*").eq("id", String(p.id || "")).eq("oficina_id", of.id).maybeSingle();
  if (!os) return json({ error: "os_nao_encontrada" }, 404);
  const agora = new Date().toISOString();

  if (p.action === "parceiro_receber") {
    if (os.status !== "enviada") return json({ error: "os_ja_recebida" }, 400);
    const km = Math.round(Number(p.km_chegada) || 0);
    if (!(km > 0) || km > 2_000_000) return json({ error: "informe_o_km" }, 400);
    if (os.km_saida != null && km < os.km_saida) return json({ error: "km_menor_que_na_saida" }, 400);
    const foto = await salvarFoto(admin, os.id, "chegada", p.foto_chegada);
    if (!foto) return json({ error: "foto_do_painel_obrigatoria" }, 400);
    const { data: upd } = await admin.from("ordens_servico").update({ status: "recebida", recebida_em: agora, km_chegada: km, foto_chegada: foto, updated_at: agora })
      .eq("id", os.id).eq("status", "enviada").select("*").single();
    if (upd) await avisarChegada(admin, upd, of);
    return json({ ok: true });
  }

  if (p.action === "parceiro_concluir") {
    if (os.status !== "recebida") return json({ error: os.status === "enviada" ? "confirme_a_chegada_antes" : "os_ja_concluida" }, 400);
    const v = validarServico(os, p, { exigirValor: true });
    if ("erro" in v) return json({ error: v.erro }, 400);
    const painel = await salvarFoto(admin, os.id, "painel", p.foto_painel);
    if (!painel) return json({ error: "foto_do_painel_obrigatoria" }, 400);
    const oleo = (os.servicos || []).includes("troca_oleo");
    const etiqueta = oleo ? await salvarFoto(admin, os.id, "etiqueta", p.foto_etiqueta) : null;
    if (oleo && !etiqueta) return json({ error: "foto_da_etiqueta_obrigatoria" }, 400);
    const nota = p.foto_nota ? await salvarFoto(admin, os.id, "nota", p.foto_nota) : null;
    // scanner de CONFERÊNCIA (depois do reparo): opcional aqui; sem ele, a loja passa o scanner na volta
    let conf: any = null;
    if (p.scanner_path) {
      const r = await registrarLaudo(admin, { loja: of.dealership, path: String(p.scanner_path), momento: "conferencia", osId: os.id, vehicleId: os.vehicle_id, carDesc: os.car_desc, placa: os.placa, enviadoPor: of.nome });
      if ("erro" in r) return json({ error: r.erro }, 400);
      conf = r.laudo;
    }
    const { data: upd, error } = await admin.from("ordens_servico").update({
      ...v.campos, status: "concluida", concluida_em: agora, foto_painel: painel, foto_etiqueta: etiqueta, foto_nota: nota, updated_at: agora,
      ...(conf ? { scanner_saida_id: conf.id } : {}),
    }).eq("id", os.id).eq("status", "recebida").select("*").single();
    if (error || !upd) return json({ error: "os_ja_concluida" }, 400);
    // troca de óleo → preparação do carro (ponto zero do Co-pilot do cliente na venda)
    const prep = await prepararDaOS(admin, upd, of.nome).catch(() => null);
    if (prep) await admin.from("ordens_servico").update({ preparacao_id: prep }).eq("id", os.id);
    // exceção: o carro já foi vendido (mandou depois da venda) → a troca vai pro Co-pilot do cliente
    const venda = prep ? await ligarNaVenda(admin, upd, prep).catch(() => null) : null;
    await avisarConclusao(admin, upd, of, venda, await textoScannerDaOS(upd, conf));
    return json({ ok: true, preparacao: !!prep, vendido: !!venda });
  }

  if (p.action === "parceiro_extra") {
    if (!["recebida", "concluida"].includes(os.status)) return json({ error: "confirme_a_chegada_antes" }, 400);
    if (os.extra_status === "pendente") return json({ error: "ja_tem_extra_aguardando" }, 400);
    const desc = String(p.extra_descricao || "").trim().slice(0, 600);
    if (desc.length < 5) return json({ error: "descreva_o_que_encontrou" }, 400);
    const foto = await salvarFoto(admin, os.id, "extra", p.extra_foto);
    if (!foto) return json({ error: "foto_obrigatoria" }, 400);
    const valor = Number(String(p.extra_valor ?? "").replace(",", "."));
    if (!(valor > 0)) return json({ error: "informe_o_valor" }, 400); // extra sempre com valor: é o que a loja aprova
    const { data: upd } = await admin.from("ordens_servico").update({
      extra_descricao: desc, extra_foto: foto, extra_valor: valor > 0 ? Math.round(valor * 100) / 100 : null,
      extra_status: "pendente", extra_pedido_em: agora, extra_decidido_em: null, extra_decidido_por: null, updated_at: agora,
    }).eq("id", os.id).select("*").single();
    if (upd) await avisarExtra(admin, upd, of);
    return json({ ok: true });
  }
  return json({ error: "acao_invalida" }, 400);
}


// FOLHA DE PAGAMENTO: a diretoria só considera a venda registrada no sistema com o PROCESSO COMPLETO pelo
// vendedor: venda no nome dele, etiqueta vinculada, cliente ativou (escaneou), checklist de entrega confirmado
// e, se financiada, as 4 fotos do banco. Devolve o que falta (vazio = processo completo).
function faltaNoProcesso(o: { vendedor: boolean; etiqueta: boolean; ativou: boolean; checklistOk: boolean; financiado: boolean; fotosBanco: boolean }): string[] {
  return [
    !o.vendedor ? "venda sem vendedor" : "",
    !o.etiqueta ? "vincular a etiqueta" : "",
    !o.ativou ? "o cliente escanear a etiqueta" : "",
    !o.checklistOk ? "checklist de entrega com o cliente" : "",
    o.financiado && !o.fotosBanco ? "fotos do banco (financiamento)" : "",
  ].filter(Boolean);
}

// FINANCIAMENTO: venda financiada precisa das 4 fotos que o banco exige ANTES de o carro sair da loja
// (oficina, lavagem, entrega). Sem elas o banco não paga a proposta.
const FOTOS_FIN: Record<string, string> = { placa: "placa", dianteira: "dianteira do carro", traseira: "traseira do carro", painel: "painel (por dentro)" };
const faltamFin = (j: any): string[] => Object.keys(FOTOS_FIN).filter((k) => !j?.fin_fotos?.[k]);
const textoFaltamFin = (j: any) => faltamFin(j).map((k) => FOTOS_FIN[k]).join(", ");

// venda financiada deste carro (últimos 120 dias) que ainda está sem alguma foto do banco
async function finPendenteDoCarro(loja: string, vehicleId: unknown, placa: unknown): Promise<any | null> {
  try {
    const desde = new Date(Date.now() - 120 * 86400000).toISOString();
    const { data } = await admin.from("postsale_journeys").select("id, customer_name, car_desc, placa, vehicle_id, fin_fotos, vendedor_id")
      .eq("dealership", loja).eq("financiado", true).is("fin_fotos_ok_em", null).gte("created_at", desde).limit(200);
    const pl = String(placa || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const vid = vehicleId ? String(vehicleId) : "";
    return (data || []).find((j: any) => (vid && String(j.vehicle_id || "") === vid) || (pl.length >= 7 && String(j.placa || "") === pl)) || null;
  } catch { return null; }
}

// qualquer venda financiada deste carro nos últimos 120 dias (com ou sem as fotos)
async function vendaFinanciadaDoCarro(loja: string, vehicleId: unknown, placa: unknown): Promise<any | null> {
  try {
    const desde = new Date(Date.now() - 120 * 86400000).toISOString();
    const { data } = await admin.from("postsale_journeys").select("id, customer_name, car_desc, placa, vehicle_id, fin_fotos, fin_fotos_ok_em")
      .eq("dealership", loja).eq("financiado", true).gte("created_at", desde).order("created_at", { ascending: false }).limit(200);
    const pl = String(placa || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const vid = vehicleId ? String(vehicleId) : "";
    return (data || []).find((j: any) => (vid && String(j.vehicle_id || "") === vid) || (pl.length >= 7 && String(j.placa || "") === pl)) || null;
  } catch { return null; }
}
// fotos do banco já tiradas num PEDIDO do vendedor para este carro (antes de a venda ser registrada)
async function fotosFinDePedido(loja: string, vehicleId: unknown, placa: unknown): Promise<Record<string, string> | null> {
  try {
    const desde = new Date(Date.now() - 120 * 86400000).toISOString();
    const { data } = await admin.from("solicitacoes_internas").select("vehicle_id, placa, fin_fotos").eq("dealership", loja).eq("financiado", true)
      .gte("created_at", desde).order("created_at", { ascending: false }).limit(200);
    const pl = String(placa || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const vid = vehicleId ? String(vehicleId) : "";
    const s2 = (data || []).find((x: any) => ((vid && String(x.vehicle_id || "") === vid) || (pl.length >= 7 && String(x.placa || "") === pl)) && Object.keys(FOTOS_FIN).every((k) => x.fin_fotos?.[k]));
    return s2 ? s2.fin_fotos : null;
  } catch { return null; }
}
const RE_FOTO = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]{2000,}$/;

// guarda uma foto do financiamento; quando completa as 4, marca a data e avisa o grupo
async function guardarFotoFin(loja: string, journeyId: unknown, tipo: unknown, dataUrl: unknown, quem: string | null): Promise<{ error?: string; faltam?: string[] }> {
  const t = String(tipo || "");
  if (!FOTOS_FIN[t]) return { error: "foto_invalida" };
  const { data: j } = await admin.from("postsale_journeys").select("id, customer_name, car_desc, placa, financiado, fin_fotos, fin_fotos_ok_em").eq("id", String(journeyId || "")).eq("dealership", loja).maybeSingle();
  if (!j) return { error: "venda_nao_encontrada" };
  const path = await salvarFoto(admin, j.id, `fin-${t}`, dataUrl);
  if (!path) return { error: "foto_invalida" };
  const fotos = { ...(j.fin_fotos || {}), [t]: path };
  const completo = Object.keys(FOTOS_FIN).every((k) => fotos[k]);
  await admin.from("postsale_journeys").update({ financiado: true, fin_fotos: fotos, fin_fotos_ok_em: completo ? new Date().toISOString() : null }).eq("id", j.id);
  if (completo && !j.fin_fotos_ok_em) {
    await avisarGrupo(admin, loja, `✅ *Fotos do banco completas*: ${j.car_desc || "carro"}${j.placa ? ` (${j.placa})` : ""}, venda financiada de ${String(j.customer_name || "cliente").split(" ")[0]}${quem ? ` · por ${quem}` : ""}.\nO carro já pode sair da loja. Escritório: as fotos estão no link da gerência, em Financiamento.`).catch(() => false);
  }
  return { faltam: Object.keys(FOTOS_FIN).filter((k) => !fotos[k]) };
}

// SOLICITAÇÕES INTERNAS (lavagem, funilaria, peças, laudos...): textos e regras comuns às ações sol_* e venda_sol_*
const TIPO_SOL: Record<string, string> = {
  lavagem: "Lavagem", polimento: "Polimento", estetica: "Estética", martelinho: "Martelinho de ouro", funilaria: "Funilaria",
  mecanica: "Mecânica", auto_eletrica: "Auto elétrica", injecao: "Injeção", pecas: "Peças", acessorios: "Acessórios / insulfilm",
  laudo_cautelar: "Laudo cautelar", laudo_ecv: "Laudo ECV (vistoria)", outro: "Outro",
  // demandas dos motoristas (buscam veículos e levam/trazem carros dos parceiros)
  mot_buscar: "Motorista: buscar veículo", mot_levar_parceiro: "Motorista: levar ao parceiro", mot_buscar_parceiro: "Motorista: buscar no parceiro", mot_outro: "Motorista: outro deslocamento",
};
const ORIGEM_MOT: Record<string, string> = { movida: "Movida", localiza: "Localiza", concessionaria: "Concessionária", particular: "Particular", parceiro: "Parceiro", loja: "Loja", outro: "Outro" };
const ehMotorista = (tipo: unknown) => String(tipo || "").startsWith("mot_");
const quandoBR = (iso?: string | null) => {
  if (!iso) return "sem data";
  const d = new Date(iso);
  const dia = d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
  const hora = d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  return `${dia} às ${hora}`;
};
const carroSol = (x: any) => x.car_desc ? `${x.car_desc}${x.placa ? ` (${x.placa})` : ""}` : (x.placa || "sem carro");
const GERENTES_SOL = ["gerente_manutencao", "gerente_geral"];
const STATUS_PROSP = ["novo", "sem_resposta", "conversando", "interessado", "agendou", "vendeu", "sem_interesse", "numero_errado", "nao_contatar"];
const SOL_ABERTA = ["aberta", "em_andamento"];
const fichaSol = (x: any) => [
  `🚗 ${carroSol(x)}`,
  `📅 ${ehMotorista(x.tipo) ? "Quando" : "Pronto até"}: ${quandoBR(x.entregar_em)}`,
  x.local_retirada ? `📍 Retirar em: ${x.origem_tipo && ORIGEM_MOT[x.origem_tipo] && !String(x.local_retirada).toLowerCase().startsWith(ORIGEM_MOT[x.origem_tipo].toLowerCase()) ? `${ORIGEM_MOT[x.origem_tipo]} · ` : ""}${x.local_retirada}` : "",
  x.local_entrega ? `🏁 Entregar em: ${x.local_entrega}` : "",
  x.contato ? `☎️ Contato: ${x.contato}` : "",
  `📝 ${x.descricao}`,
  x.fornecedor ? `📍 ${x.fornecedor}` : "",
].filter(Boolean).join("\n");

// cria a solicitação. Pedido do VENDEDOR entra "aguardando_aprovacao" (aprova o gerente de manutenção ou o
// gerente geral); o da equipe de manutenção e da gerência já vai para a agenda.
async function criarSolicitacao(loja: string, autor: { id: string | null; nome: string | null; papel: string | null }, p: any): Promise<{ error?: string; sol?: any }> {
  const tipo = String(p.tipo || "");
  const descricao = String(p.descricao || "").trim().slice(0, 1000);
  if (!TIPO_SOL[tipo]) return { error: "tipo_invalido" };
  if (descricao.length < 3) return { error: "descreva_o_pedido" };
  const entregar = p.entregar_em ? new Date(String(p.entregar_em)) : null;
  if (entregar && isNaN(entregar.getTime())) return { error: "data_invalida" };
  const vendedor = autor.papel === "vendedor";
  let resp: any = null;
  if (p.responsavel_id && !vendedor) {
    ({ data: resp } = await admin.from("posvenda_equipe").select("id, nome").eq("id", String(p.responsavel_id)).eq("dealership", loja).maybeSingle());
  }
  const row = {
    dealership: loja, tipo, descricao,
    vehicle_id: p.vehicle_id ? String(p.vehicle_id) : null,
    car_desc: String(p.car_desc || "").trim().slice(0, 120) || null,
    placa: String(p.placa || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || null,
    entregar_em: entregar ? entregar.toISOString() : null,
    prioridade: p.prioridade === "urgente" ? "urgente" : "normal",
    fornecedor: String(p.fornecedor || "").trim().slice(0, 120) || null,
    solicitado_por: autor.nome || null, solicitado_por_id: autor.id || null,
    responsavel_id: resp?.id || null, responsavel_nome: resp?.nome || null,
    status: vendedor ? "aguardando_aprovacao" : "aberta", origem: vendedor ? "vendedor" : "equipe",
    ...(ehMotorista(tipo) ? {
      origem_tipo: ORIGEM_MOT[String(p.origem_tipo || "")] ? String(p.origem_tipo) : null,
      local_retirada: String(p.local_retirada || "").trim().slice(0, 200) || null,
      local_entrega: String(p.local_entrega || "").trim().slice(0, 200) || null,
      contato: String(p.contato || "").trim().slice(0, 120) || null,
    } : {}),
  };
  if (ehMotorista(tipo) && vendedor) return { error: "tipo_invalido" };
  if (ehMotorista(tipo) && !row.local_retirada) return { error: "informe_onde_retirar" };
  // FINANCIAMENTO (pedido do vendedor com carro): ele responde se o carro está em financiamento; se estiver,
  // o pedido só entra com as 4 fotos do banco — é aqui que o carro vai sair da loja.
  const temCarro = !!(row.vehicle_id || row.car_desc || row.placa);
  let fotosNovas: Record<string, string> | null = null, vendaFin: any = null, finOk = false;
  if (vendedor && temCarro) {
    if (p.financiado !== true && p.financiado !== false) return { error: "responda_financiamento" };
    if (p.financiado === true) {
      vendaFin = await vendaFinanciadaDoCarro(loja, row.vehicle_id, row.placa);
      finOk = !!vendaFin?.fin_fotos_ok_em || !!(await fotosFinDePedido(loja, row.vehicle_id, row.placa));
      if (!finOk) {
        const f = p.fin_fotos || {};
        if (!Object.keys(FOTOS_FIN).every((k) => RE_FOTO.test(String(f[k] || "")))) return { error: "faltam_fotos_financiamento" };
        fotosNovas = f;
      }
    }
  }
  const { data: sol0, error } = await admin.from("solicitacoes_internas").insert({ ...row, ...(vendedor && temCarro ? { financiado: p.financiado === true } : {}) }).select("*").single();
  if (error) return { error: /does not exist|column/i.test(error.message) ? "rode_o_sql_das_solicitacoes" : error.message };
  let sol = sol0;
  if (fotosNovas) {
    const paths: Record<string, string> = {};
    for (const k of Object.keys(FOTOS_FIN)) { const pth = await salvarFoto(admin, sol.id, `fin-${k}`, fotosNovas[k]); if (pth) paths[k] = pth; }
    if (!Object.keys(FOTOS_FIN).every((k) => paths[k])) { // alguma foto não gravou: desfaz o pedido
      await admin.from("solicitacoes_internas").delete().eq("id", sol.id);
      return { error: "faltam_fotos_financiamento" };
    }
    ({ data: sol } = await admin.from("solicitacoes_internas").update({ fin_fotos: paths }).eq("id", sol.id).select("*").single());
    finOk = true;
    // a venda já está registrada como financiada e sem fotos: completa por aqui
    if (vendaFin && !vendaFin.fin_fotos_ok_em) await admin.from("postsale_journeys").update({ fin_fotos: paths, fin_fotos_ok_em: new Date().toISOString() }).eq("id", vendaFin.id);
  }
  const cab = `*Solicitação #${sol.numero}* · ${TIPO_SOL[tipo]}${sol.prioridade === "urgente" ? " · *URGENTE*" : ""}`;
  // carro financiado sem as fotos do banco: o pedido entra, mas o grupo é avisado de que o carro não pode sair
  const fin = !finOk && (sol.vehicle_id || sol.placa) ? await finPendenteDoCarro(loja, sol.vehicle_id, sol.placa) : null;
  if (fin) await avisarGrupo(admin, loja, `📸 *Atenção, Solicitação #${sol.numero}*: o ${carroSol(sol)} é de *venda financiada e está sem as fotos do banco* (falta: ${textoFaltamFin(fin)}).\nTire as fotos *antes* de o carro sair da loja.`).catch(() => false);
  if (vendedor) {
    const txt = `🟡 ${cab}\nPedido do vendedor *${sol.solicitado_por || "vendedor"}*: *aguardando aprovação* do gerente de manutenção ou do gerente geral.\n${fichaSol(sol)}${sol.financiado ? "\n🏦 Carro em financiamento: as 4 fotos do banco já estão no sistema." : ""}\n\nAprovar ou recusar: no link da oficina ou da gerência, em Solicitações internas.`;
    await avisarGrupo(admin, loja, txt).catch(() => false);
  } else {
    await avisarGrupo(admin, loja, `${ehMotorista(tipo) ? "🚚" : "🧰"} ${cab}\n${fichaSol(sol)}\nPedido por ${sol.solicitado_por || "gerência"} · ${sol.responsavel_nome ? `responsável: *${sol.responsavel_nome}*` : "quem pegar primeiro (toque em Eu pego no link)"}`).catch(() => false);
  }
  return { sol: { ...sol, alerta_fin: fin ? textoFaltamFin(fin) : null } };
}

// GERÊNCIA: a equipe inteira (vendedores, manutenção, oficinas parceiras) com o que cada um fez no período
// e o que está pendente agora, mais o resumo da operação. Usado pela tela e pelo assistente da diretoria.
async function resumoGerencial(loja: string, diasPedidos: unknown): Promise<{ dias: number; resumo: any; pessoas: any[]; oficinas: any[] }> {
  await limparTestes(admin, loja); // ensaios concluídos não entram nos números da gerência
  const dias = Math.min(90, Math.max(7, Number(diasPedidos) || 30));
  const desde = new Date(Date.now() - dias * 86400000).toISOString();
  const [{ data: eq }, { data: js }, { data: casos }, { data: ops }, { data: preps }, { data: oss }, { data: ofs }, { data: scs }, est] = await Promise.all([
    admin.from("posvenda_equipe").select("id, nome, papel, ativo, link_token").eq("dealership", loja).eq("ativo", true),
    admin.from("postsale_journeys").select("id, vendedor_id, purchase_date, created_at").eq("dealership", loja).gte("created_at", desde).limit(500),
    admin.from("posvenda_casos").select("id, status, agente_id, vendedor_id, assumido_at, encerrado_at, created_at, nota").eq("dealership", loja).or(`status.neq.encerrado,created_at.gte.${desde}`).limit(500),
    admin.from("posvenda_oportunidades").select("id, status, vendedor_id").eq("dealership", loja).limit(500),
    admin.from("preparacao_veiculos").select("id, feito_por, created_at").eq("dealership", loja).gte("created_at", desde).limit(500),
    admin.from("ordens_servico").select("id, status, oficina_id, enviada_em, enviada_por, devolvida_por, devolvida_em, concluida_em, extra_status, valor, extra_valor").eq("dealership", loja).or(`status.in.(enviada,recebida,concluida),enviada_em.gte.${desde}`).limit(500),
    admin.from("oficinas_parceiras").select("id, nome, responsavel, ativo").eq("dealership", loja),
    admin.from("scanner_laudos").select("id, enviado_por, created_at").eq("dealership", loja).gte("created_at", desde).limit(500),
    estoqueDaLoja(loja).catch(() => ({ carros: [] as any[] })),
  ]).catch(() => [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }, { carros: [] }] as any);
  const { count: finSemFotos } = await admin.from("postsale_journeys").select("id", { count: "exact", head: true })
    .eq("dealership", loja).eq("financiado", true).is("fin_fotos_ok_em", null).gte("created_at", new Date(Date.now() - 120 * 86400000).toISOString());
  const { data: sols } = await admin.from("solicitacoes_internas").select("id, status, responsavel_id, entregar_em, concluida_em")
    .eq("dealership", loja).or(`status.in.(aguardando_aprovacao,aberta,em_andamento),concluida_em.gte.${desde}`).limit(500);
  const solAberta = (x: any) => ["aberta", "em_andamento"].includes(x.status);
  const n = (s: any) => String(s || "").trim().toLowerCase();
  const atrasada = (o: any) => ["enviada", "recebida"].includes(o.status) && Date.now() - new Date(o.enviada_em).getTime() > PRAZO_HORAS * 3_600_000;
  const abertos = (casos || []).filter((c: any) => c.status !== "encerrado");
  const pessoas = (eq || []).map((m: any) => {
    const meu = (x: any) => !!n(x) && (n(x) === n(m.nome) || n(x).split(" ")[0] === n(m.nome).split(" ")[0]);
    const base = { id: m.id, nome: m.nome, papel: m.papel, tem_link: !!m.link_token };
    if (m.papel === "vendedor") {
      const vs = (js || []).filter((j: any) => j.vendedor_id === m.id);
      const ultima = vs.map((j: any) => j.purchase_date || String(j.created_at).slice(0, 10)).sort().pop() || null;
      return { ...base, vendas: vs.length, ultima_venda: ultima,
        casos_abertos: abertos.filter((c: any) => c.vendedor_id === m.id || c.agente_id === m.id).length,
        oportunidades: (ops || []).filter((o: any) => o.vendedor_id === m.id && ["nova", "em_contato"].includes(o.status)).length };
    }
    const casosDele = (casos || []).filter((c: any) => c.agente_id === m.id);
    return { ...base,
      preparacoes: (preps || []).filter((x: any) => meu(x.feito_por)).length,
      os_enviadas: (oss || []).filter((o: any) => meu(o.enviada_por) && o.enviada_em >= desde).length,
      carros_buscados: (oss || []).filter((o: any) => meu(o.devolvida_por) && (o.devolvida_em || "") >= desde).length,
      scanners: (scs || []).filter((x: any) => meu(x.enviado_por)).length,
      atendimentos: casosDele.length, atendimentos_abertos: casosDele.filter((c: any) => c.status !== "encerrado").length,
      solicitacoes_feitas: (sols || []).filter((x: any) => x.responsavel_id === m.id && x.status === "concluida").length,
      solicitacoes_abertas: (sols || []).filter((x: any) => x.responsavel_id === m.id && solAberta(x)).length };
  });
  const oficinas = (ofs || []).filter((o: any) => o.ativo !== false).map((o: any) => {
    const d = (oss || []).filter((x: any) => x.oficina_id === o.id);
    return { id: o.id, nome: o.nome, responsavel: o.responsavel,
      abertas: d.filter((x: any) => ["enviada", "recebida"].includes(x.status)).length,
      atrasadas: d.filter(atrasada).length,
      prontas: d.filter((x: any) => x.status === "concluida").length,
      feitas: d.filter((x: any) => ["concluida", "devolvida"].includes(x.status) && (x.concluida_em || "") >= desde).length,
      extras: d.filter((x: any) => x.extra_status === "pendente").length,
      // gasto do período: serviços registrados + extras aprovados
      gasto: Math.round(d.filter((x: any) => ["concluida", "devolvida"].includes(x.status) && (x.concluida_em || "") >= desde)
        .reduce((s: number, x: any) => s + (Number(x.valor) || 0) + (x.extra_status === "aprovado" ? Number(x.extra_valor) || 0 : 0), 0) * 100) / 100,
      categoria: categoriaDe(o) };
  });
  const carros = (est as any).carros || [];
  const resumo = {
    estoque: carros.length,
    sem_revisao: carros.filter((c: any) => !c.preparacao).length,
    na_oficina: (oss || []).filter((o: any) => ["enviada", "recebida"].includes(o.status)).length,
    os_atrasadas: (oss || []).filter(atrasada).length,
    prontos_buscar: (oss || []).filter((o: any) => o.status === "concluida").length,
    extras_pendentes: (oss || []).filter((o: any) => o.extra_status === "pendente").length,
    atendimentos_abertos: abertos.length,
    sem_ninguem: abertos.filter((c: any) => !c.agente_id).length,
    oportunidades: (ops || []).filter((o: any) => ["nova", "em_contato"].includes(o.status)).length,
    financiados_sem_fotos: finSemFotos || 0,
    solicitacoes_abertas: (sols || []).filter(solAberta).length,
    solicitacoes_para_aprovar: (sols || []).filter((x: any) => x.status === "aguardando_aprovacao").length,
    solicitacoes_atrasadas: (sols || []).filter((x: any) => solAberta(x) && x.entregar_em && new Date(x.entregar_em).getTime() < Date.now()).length,
  };
  return { dias, resumo, pessoas, oficinas };
}

// O que cada função alcança pelo link pessoal (o vendedor usa só venda_*, tratado em vendaRapida)
const ACOES_DO_LINK: Record<string, string[]> = {
  gerente_manutencao: ["link_me", "fin_lista", "fin_foto", "sol_lista", "sol_criar", "mot_importar", "mot_gasto_add", "mot_gasto_del", "sol_assumir", "sol_concluir", "sol_cancelar", "sol_atualizar", "sol_aprovar", "sol_recusar", "estoque_lista", "preparacao_lista", "preparacao_save", "preparacao_del", "oficina_trocas", "oficina_troca_registrar",
    "oficinas_lista", "oficina_tabela_salvar", "autoconf_fila", "autoconf_marcar", "os_lista", "os_criar", "os_devolver", "os_concluir_loja", "os_extra_decidir", "os_cancelar", "scanner_upload", "scanner_registrar", "scanner_lista"],
  // apoio de manutenção (leva os carros pras oficinas): o mesmo link do gerente de manutenção; fica fora da
  // escada de atendimento do pós-venda (escalarPara só olha gerente_manutencao / gerente_geral)
  apoio_manutencao: [],
  gerente_geral: ["link_me", "comb_resumo", "comb_config", "comb_incluir", "comb_cancelar", "comb_nota_decidir", "comb_posto_salvar", "comb_indicacao", "prosp_resumo", "prosp_liberar", "fin_lista", "fin_foto", "gerencia_vendas", "gerencia_equipe", "gerencia_pergunta", "crm_resumo", "crm_grupo", "sol_lista", "sol_criar", "mot_importar", "mot_gasto_add", "mot_gasto_del", "sol_assumir", "sol_concluir", "sol_cancelar", "sol_atualizar", "sol_aprovar", "sol_recusar", "entregas_lista", "posvenda_casos", "posvenda_caso", "posvenda_stats", "posvenda_oportunidades", "oficina_trocas", "estoque_lista", "preparacao_lista",
    "oficinas_lista", "os_lista", "autoconf_fila", "scanner_lista"],
};

ACOES_DO_LINK.apoio_manutencao = ACOES_DO_LINK.gerente_manutencao;
// diretoria (dona/sócia): vê tudo o que o gerente geral vê, mas só leitura — não aprova, não pede, não assume
ACOES_DO_LINK.diretoria = ["link_me", "comb_resumo", "prosp_resumo", "fin_lista", "gerencia_vendas", "gerencia_equipe", "gerencia_pergunta", "crm_resumo", "crm_grupo", "posvenda_caso", "sol_lista", "entregas_lista", "posvenda_casos", "posvenda_stats",
  "posvenda_oportunidades", "oficina_trocas", "estoque_lista", "preparacao_lista", "oficinas_lista", "os_lista", "autoconf_fila", "scanner_lista"];

// LINK DO POSTO PARCEIRO (/posto/<token>, sem login): o frentista digita a placa ou o código, vê se o cliente
// está na campanha e quanto ainda pode abastecer, e registra o abastecimento (nunca acima do saldo).
async function linkDoPosto(p: any): Promise<Response> {
  const t = String(p.t || "");
  if (t.length < 16) return json({ error: "link_invalido" }, 403);
  const { data: posto } = await admin.from("combustivel_postos").select("*").eq("link_token", t).maybeSingle();
  if (!posto || posto.ativo === false) return json({ error: "link_invalido" }, 403);
  if (p.action === "posto_info") {
    const hoje = hojeBR();
    const { data: ns } = await admin.from("combustivel_notas").select("valor_aceito, created_at, participante_id").eq("posto_id", posto.id).eq("status", "aprovada").gte("created_at", new Date(Date.now() - 45 * 86400000).toISOString()).order("created_at", { ascending: false }).limit(300);
    const ids = [...new Set((ns || []).map((n: any) => n.participante_id))];
    const { data: ps } = ids.length ? await admin.from("combustivel_participantes").select("id, nome, placa, numero").in("id", ids) : { data: [] as any[] };
    const de = (id: string) => (ps || []).find((x: any) => x.id === id);
    return json({ ok: true, posto: { nome: posto.nome }, loja: posto.dealership, hoje: (ns || []).filter((n: any) => new Date(new Date(n.created_at).getTime() - 3 * 3600_000).toISOString().slice(0, 10) === hoje).length,
      total_mes: Math.round((ns || []).reduce((s2: number, n: any) => s2 + Number(n.valor_aceito), 0) * 100) / 100,
      ultimos: (ns || []).slice(0, 15).map((n: any) => ({ valor: Number(n.valor_aceito), em: n.created_at, cliente: String(de(n.participante_id)?.nome || "").split(" ")[0], placa: de(n.participante_id)?.placa || null })) });
  }
  const part = await participanteParaOPosto(admin, posto.dealership, String(p.busca || p.placa || ""));
  if (!part) return json({ error: "cliente_nao_encontrado" }, 404);
  const sd = await saldoDe(admin, part);
  const ficha = { id: part.id, codigo: `COMB-${String(part.numero).padStart(4, "0")}`, cliente: String(part.nome).trim().split(/\s+/)[0], carro: part.carro, placa: part.placa, fim: part.fim, inicio: part.inicio, restante: sd.restante, ativa: sd.ativa, dias: sd.dias };
  if (p.action === "posto_consultar") return json({ ok: true, cliente: ficha });
  if (p.action === "posto_registrar") {
    const r = await registrarPeloPosto(admin, posto, part, Number(String(p.valor ?? "").toString().replace(",", ".")), Number(p.litros) || null, p.numero_nota ? String(p.numero_nota) : null);
    if (r.erro) return json({ error: r.erro, maximo: r.maximo ?? null }, 400);
    return json({ ok: true, cliente: { ...ficha, restante: r.saldo.restante, ativa: r.saldo.ativa } });
  }
  return json({ error: "acao_invalida" }, 400);
}

// PÁGINA DA CAMPANHA para o cliente da prospecção (link pessoal, sem login). Mostra a campanha com as vagas
// e o prazo reais; "Quero participar" avisa o vendedor. Depois da compra, a mesma página mostra o benefício:
// código, saldo, prazo e postos. Só o primeiro nome do cliente aparece.
async function campanhaPublica(p: any): Promise<Response> {
  const k = String(p.k || "");
  if (k.length < 16) return json({ error: "link_invalido" }, 404);
  const { data: c0 } = await admin.from("prospeccao_contatos").select("id, dealership, status, vendedor_id, cliente_id, link_visto_em, interesse_em, cliente:clientes_base(nome, ultimo_modelo, nao_contatar)").eq("link_token", k).maybeSingle();
  const c: any = c0;
  if (!c) return json({ error: "link_invalido" }, 404);
  const camp = await campanhaDaLoja(admin, c.dealership);
  if (!camp) return json({ error: "link_invalido" }, 404);
  const { data: vend } = await admin.from("posvenda_equipe").select("nome, phone").eq("id", c.vendedor_id).maybeSingle();
  const agora = new Date().toISOString();
  const primeiro = String(c.cliente?.nome || "").trim().split(/\s+/)[0] || "";
  if (p.action === "campanha_interesse") {
    if (!c.interesse_em) {
      await admin.from("prospeccao_contatos").update({ interesse_em: agora, updated_at: agora, ...(["novo", "sem_resposta", "conversando"].includes(c.status) ? { status: "interessado" } : {}) }).eq("id", c.id);
      await avisarGrupo(admin, c.dealership, `🔥 *Combustível grátis*: ${primeiro}${c.cliente?.ultimo_modelo ? ` (comprou ${c.cliente.ultimo_modelo})` : ""} tocou em *Quero participar* na página da campanha.\n${vend?.nome ? `*${vend.nome}*` : "Vendedor"}: chame o cliente agora.`).catch(() => false);
    }
    return json({ ok: true });
  }
  if (p.action === "campanha_indicar") {
    const { data: meus } = await admin.from("combustivel_participantes").select("*").eq("dealership", c.dealership).eq("cliente_base_id", c.cliente_id).neq("status", "cancelada").order("created_at", { ascending: false }).limit(1);
    const eu = meus?.[0];
    if (!eu) return json({ error: "so_participante_indica" }, 403);
    const nomeI = String(p.nome || "").trim().slice(0, 80), telI = String(p.telefone || "").replace(/\D/g, "");
    if (nomeI.length < 2) return json({ error: "informe_o_nome" }, 400);
    if (telI.length < 10 || telI.length > 13) return json({ error: "telefone_invalido" }, 400);
    const f8 = telI.slice(-8);
    if (String(eu.telefone).endsWith(f8)) return json({ error: "nao_pode_se_indicar" }, 400);
    const { data: jaI } = await admin.from("combustivel_indicacoes").select("id").eq("dealership", c.dealership).ilike("telefone", `%${f8}`).limit(1);
    if (jaI?.length) return json({ error: "ja_indicado" }, 400);
    if (p.pix) await admin.from("combustivel_participantes").update({ pix_chave: String(p.pix).trim().slice(0, 120) }).eq("id", eu.id);
    await admin.from("combustivel_indicacoes").insert({ dealership: c.dealership, participante_id: eu.id, nome: nomeI, telefone: telI.length <= 11 ? `55${telI}` : telI, premio: Number(camp.premio_indicacao) || 500 });
    await avisarGrupo(admin, c.dealership, `🤝 *Indicação pela campanha do combustível*\n${primeiro} indicou *${nomeI}*.\n${vend?.nome ? `*${vend.nome}*` : "Vendedor"}: o contato está na campanha, no painel e no link da gerência. Se o indicado comprar, ${primeiro} ganha R$ ${Number(camp.premio_indicacao || 500).toLocaleString("pt-BR")} no Pix.`).catch(() => false);
    return json({ ok: true });
  }
  if (!c.link_visto_em) await admin.from("prospeccao_contatos").update({ link_visto_em: agora }).eq("id", c.id);
  const vg = await vagasDaCampanha(admin, camp);
  const { data: parts } = await admin.from("combustivel_participantes").select("*").eq("dealership", c.dealership).eq("cliente_base_id", c.cliente_id).neq("status", "cancelada").order("created_at", { ascending: false }).limit(1);
  const part = parts?.[0] || null;
  const postos = (await postosDaLoja(admin, c.dealership)).map((x: any) => ({ nome: x.nome, endereco: x.endereco, cidade: x.cidade, telefone: x.telefone }));
  const beneficio = part ? { codigo: `COMB-${String(part.numero).padStart(4, "0")}`, carro: part.carro, placa: part.placa, inicio: part.inicio, fim: part.fim, teto: Number(part.teto), ...(await saldoDe(admin, part)) } : null;
  const zap = String(vend?.phone || "").replace(/\D/g, "");
  return json({ ok: true, cliente: primeiro, loja: c.dealership, modelo: c.cliente?.ultimo_modelo || null,
    vendedor: { nome: vend?.nome || null, whatsapp: zap ? (zap.length <= 11 ? `55${zap}` : zap) : null },
    campanha: { nome: camp.nome, teto: Number(camp.teto), dias: camp.dias, vagas: camp.vagas_lote, restam: vg.restam, prazo: camp.prazo, aberta: vg.aberta, premio_indicacao: Number(camp.premio_indicacao) || 500 },
    indicacoes: part ? ((await admin.from("combustivel_indicacoes").select("nome, status, created_at").eq("participante_id", part.id).order("created_at", { ascending: false }).limit(20)).data || []).map((x: any) => ({ nome: String(x.nome).split(" ")[0], status: x.status })) : [],
    tem_pix: !!part?.pix_chave,
    pediu: !!c.interesse_em, beneficio, postos, regras: textoRegras(camp, part || undefined) });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });

  // link pessoal do vendedor (sem login): só as ações venda_*
  try {
    const pv = await req.clone().json();
    if (typeof pv?.action === "string" && pv.action.startsWith("venda_")) return await vendaRapida(pv);
    if (typeof pv?.action === "string" && pv.action.startsWith("parceiro_")) return await oficinaParceira(pv);
    if (typeof pv?.action === "string" && pv.action.startsWith("campanha_")) return await campanhaPublica(pv);
    if (typeof pv?.action === "string" && pv.action.startsWith("posto_")) return await linkDoPosto(pv);
  } catch { /* corpo vazio ou não-JSON: segue o fluxo normal */ }

  let p: any = {};
  try { p = await req.clone().json(); } catch { /* */ }
  const action = p.action as string;

  let me: any = null, isAdmin = false, isDealer = false;
  let scopeDealership: string | null = null, writeStore: string | null = null;

  if (typeof p?.t === "string" && p.t.length >= 20) {
    // LINK PESSOAL da equipe (sem login): o token identifica a pessoa e a loja, e cada função só
    // alcança as ações dela (gerente de manutenção: oficina; gerente geral: acompanhamento).
    const { data: membro } = await admin.from("posvenda_equipe").select("id, nome, dealership, papel, ativo").eq("link_token", p.t).maybeSingle();
    if (!membro || membro.ativo === false) return json({ error: "link_invalido" }, 403);
    if (!(ACOES_DO_LINK[membro.papel] || []).includes(action)) return json({ error: "acao_nao_permitida" }, 403);
    const { data: dono } = await admin.from("users").select("id").eq("dealership", membro.dealership).in("role", ["dealer", "admin"]).limit(1);
    me = { id: dono?.[0]?.id || null, name: membro.nome, email: null, role: "dealer", dealership: membro.dealership, membro };
    isDealer = true;
    scopeDealership = writeStore = membro.dealership;
  } else {
    // identifica o chamador pelo JWT
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "missing_token" }, 401);
    const { data: ud, error: uErr } = await admin.auth.getUser(token);
    if (uErr || !ud?.user) return json({ error: "invalid_token" }, 401);

    ({ data: me } = await admin.from("users")
      .select("id, name, email, role, dealership, phone").eq("id", ud.user.id).single());
    if (!me) return json({ error: "no_profile" }, 403);

    // APP DO CLIENTE: o benefício de combustível do próprio dono (pelo telefone da conta). Só leitura.
    if (action === "cliente_combustivel") {
      const part = me.phone ? await participanteDoTelefone(admin, String(me.phone)) : null;
      if (!part) return json({ ok: true, beneficio: null });
      const camp = await campanhaDaLoja(admin, part.dealership);
      const saldo = await saldoDe(admin, part);
      const { data: ns } = await admin.from("combustivel_notas").select("valor, valor_aceito, litros, posto_nome, data_nota, status, created_at").eq("participante_id", part.id).order("created_at", { ascending: false }).limit(30);
      const postos = (await postosDaLoja(admin, part.dealership)).map((x: any) => ({ nome: x.nome, endereco: x.endereco, cidade: x.cidade, telefone: x.telefone }));
      return json({ ok: true, loja: part.dealership, beneficio: { codigo: `COMB-${String(part.numero).padStart(4, "0")}`, carro: part.carro, placa: part.placa, inicio: part.inicio, fim: part.fim, teto: Number(part.teto), ...saldo },
        notas: (ns || []).map((n: any) => ({ valor: Number(n.valor), aceito: Number(n.valor_aceito), litros: n.litros == null ? null : Number(n.litros), posto: n.posto_nome, data: n.data_nota || String(n.created_at).slice(0, 10), status: n.status })),
        postos, regras: camp ? textoRegras(camp, part) : null });
    }

    isAdmin = me.role === "admin";
    isDealer = me.role === "dealer";
    if (!isAdmin && !isDealer) return json({ error: "forbidden" }, 403);

    // Loja efetiva: o lojista é SEMPRE preso à própria loja; o admin pode escolher (ou ver tudo).
    scopeDealership = isAdmin ? (p.dealership ? String(p.dealership) : null) : (me.dealership || "__none__");
    // Para AÇÕES DE ESCRITA (criar/config/transferência) o admin sem loja escolhida cai na PRÓPRIA loja
    // (evita "sem_loja" quando o dono-admin opera o painel da própria loja sem ?dealership=). Leitura não muda.
    writeStore = (scopeDealership && scopeDealership !== "__none__") ? scopeDealership : (isAdmin ? (me.dealership || null) : null);
  }

  try {
    switch (action) {
      // quem é o dono do link pessoal (nome, função, loja)
      case "link_me": {
        if (!me?.membro) return json({ error: "so_pelo_link" }, 400);
        return json({ ok: true, nome: me.membro.nome, papel: me.membro.papel, loja: me.membro.dealership });
      }

      // GERÊNCIA (link do gerente geral): vendas dos últimos dias com o que cada uma cumpriu do processo
      case "gerencia_vendas": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const dias = Math.min(90, Math.max(7, Number(p.dias) || 30));
        const desde = new Date(Date.now() - dias * 86400000).toISOString();
        const { data: js } = await admin.from("postsale_journeys").select("id, customer_name, car_desc, purchase_date, created_at, vendedor_id, preparacao_id, nps_score, review_link_sent, financiado, fin_fotos_ok_em")
          .eq("dealership", writeStore).gte("created_at", desde).order("created_at", { ascending: false }).limit(200);
        const ids = (js || []).map((j: any) => j.id);
        const vids = [...new Set((js || []).map((j: any) => j.vendedor_id).filter(Boolean))];
        const [{ data: tags }, { data: cks }, { data: eq }] = await Promise.all([
          ids.length ? admin.from("car_tags").select("journey_id, label, activated_at").in("journey_id", ids) : Promise.resolve({ data: [] as any[] }),
          ids.length ? admin.from("entrega_checklists").select("journey_id, status, km, confirmado_em").in("journey_id", ids) : Promise.resolve({ data: [] as any[] }),
          vids.length ? admin.from("posvenda_equipe").select("id, nome").in("id", vids) : Promise.resolve({ data: [] as any[] }),
        ]);
        const tagDe: Record<string, any> = Object.fromEntries((tags || []).map((x: any) => [x.journey_id, x]));
        const ckDe: Record<string, any> = Object.fromEntries((cks || []).map((x: any) => [x.journey_id, x]));
        const nome: Record<string, string> = Object.fromEntries((eq || []).map((e: any) => [e.id, e.nome]));
        const vendas = (js || []).map((j: any) => {
          const t = tagDe[j.id], c = ckDe[j.id];
          const etapas = { vendedor: !!j.vendedor_id, revisado: !!j.preparacao_id, etiqueta: !!t, ativou: !!t?.activated_at, checklist: c?.status === "ok", google: !!j.review_link_sent };
          const feitas = Object.values(etapas).filter(Boolean).length;
          return {
            id: j.id, cliente: String(j.customer_name || "Cliente").split(" ")[0], carro: j.car_desc, data: j.purchase_date || String(j.created_at).slice(0, 10),
            vendedor: j.vendedor_id ? nome[j.vendedor_id] || null : null, etiqueta: t?.label || null, checklist: c?.status || null, km_entrega: c?.km || null,
            nota: j.nps_score ?? null, etapas, pct: Math.round((feitas / 6) * 100),
            financiado: !!j.financiado, fotos_banco: !!j.fin_fotos_ok_em,
            falta: faltaNoProcesso({ vendedor: etapas.vendedor, etiqueta: etapas.etiqueta, ativou: etapas.ativou, checklistOk: etapas.checklist, financiado: !!j.financiado, fotosBanco: !!j.fin_fotos_ok_em }),
          };
        });
        // placar por vendedor: % médio do processo cumprido nas vendas dele
        const porVend: Record<string, { nome: string; vendas: number; soma: number; completas: number }> = {};
        for (const v of vendas) {
          const k = v.vendedor || "Sem vendedor";
          (porVend[k] ||= { nome: k, vendas: 0, soma: 0, completas: 0 }); porVend[k].vendas++; porVend[k].soma += v.pct;
          if (!v.falta.length) porVend[k].completas++; // processo completo = o que vale para a folha
        }
        const placar = Object.values(porVend).map((x) => ({ nome: x.nome, vendas: x.vendas, completas: x.completas, pct: Math.round(x.soma / x.vendas) })).sort((a, b) => b.pct - a.pct);
        return json({ ok: true, dias, vendas, placar });
      }

      // SOLICITAÇÕES INTERNAS: a agenda de serviços nos carros da loja, compras e laudos
      // CAMPANHA DE COMBUSTÍVEL: configuração, vagas, participantes com saldo, notas para conferir e postos
      case "comb_resumo": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const camp = await campanhaDaLoja(admin, writeStore);
        if (!camp) return json({ ok: true, campanha: null });
        const [vg, { data: ps }, postos, { data: ns }] = await Promise.all([
          vagasDaCampanha(admin, camp),
          admin.from("combustivel_participantes").select("*").eq("dealership", writeStore).order("created_at", { ascending: false }).limit(300),
          postosDaLoja(admin, writeStore),
          admin.from("combustivel_notas").select("*").eq("dealership", writeStore).order("created_at", { ascending: false }).limit(600),
        ]);
        const fotos = (ns || []).map((n: any) => n.foto).filter(Boolean);
        const url: Record<string, string> = {};
        if (fotos.length) { const { data: ass } = await admin.storage.from("arquivozap").createSignedUrls(fotos, 3600); for (const a of ass || []) if (a?.path && a?.signedUrl) url[a.path] = a.signedUrl; }
        const participantes = [];
        for (const pt of ps || []) {
          const sd = await saldoDe(admin, pt);
          participantes.push({ id: pt.id, codigo: `COMB-${String(pt.numero).padStart(4, "0")}`, nome: pt.nome, telefone: pt.telefone, carro: pt.carro, placa: pt.placa, lote: pt.lote, inicio: pt.inicio, fim: pt.fim, teto: Number(pt.teto), status: pt.status, ...sd,
            notas: (ns || []).filter((n: any) => n.participante_id === pt.id).map((n: any) => ({ id: n.id, valor: Number(n.valor), aceito: Number(n.valor_aceito), litros: n.litros, posto: n.posto_nome, data: n.data_nota, status: n.status, motivo: n.motivo, foto: n.foto ? url[n.foto] || null : null, em: n.created_at })) });
        }
        const { data: st } = await admin.from("app_settings").select("app_url").eq("id", 1).maybeSingle();
        const raiz = String(st?.app_url || "https://copilot.totexmotors.com").replace(/\/+$/, "");
        const mexeC = !me?.membro || me.membro.papel === "gerente_geral";
        const postosLink = [];
        for (const po of postos) {
          let tk = po.link_token as string | null;
          if (!tk && mexeC) { tk = novoToken(); await admin.from("combustivel_postos").update({ link_token: tk }).eq("id", po.id); }
          postosLink.push({ id: po.id, nome: po.nome, cnpj: po.cnpj, endereco: po.endereco, cidade: po.cidade, telefone: po.telefone, link: mexeC && tk ? `${raiz}/posto/${tk}` : null,
            total: Math.round((ns || []).filter((n: any) => n.posto_id === po.id && n.status === "aprovada").reduce((t: number, n: any) => t + Number(n.valor_aceito), 0) * 100) / 100 });
        }
        const { data: inds } = await admin.from("combustivel_indicacoes").select("*").eq("dealership", writeStore).order("created_at", { ascending: false }).limit(200);
        const indicacoes = (inds || []).map((i: any) => { const q = (ps || []).find((x: any) => x.id === i.participante_id); return { id: i.id, nome: i.nome, telefone: i.telefone, status: i.status, premio: Number(i.premio), em: i.created_at, quem: q?.nome || "", pix: mexeC ? q?.pix_chave || null : null }; });
        const custo = (ns || []).filter((n: any) => n.status === "aprovada").reduce((t: number, n: any) => t + Number(n.valor_aceito), 0);
        return json({ ok: true, campanha: { nome: camp.nome, teto: Number(camp.teto), dias: camp.dias, vagas_lote: camp.vagas_lote, lote: camp.lote, prazo: camp.prazo, ativa: camp.ativa }, vagas: vg, participantes, postos: postosLink, indicacoes, premio_indicacao: Number(camp.premio_indicacao) || 500,
          custo: Math.round(custo * 100) / 100, exposicao: participantes.filter((x: any) => x.ativa).reduce((t: number, x: any) => t + x.restante, 0), regras: textoRegras(camp),
          pode_mexer: !me?.membro || me.membro.papel === "gerente_geral" });
      }
      case "comb_config":
      case "comb_incluir":
      case "comb_cancelar":
      case "comb_nota_decidir":
      case "comb_indicacao":
      case "comb_posto_salvar": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        if (me?.membro && me.membro.papel !== "gerente_geral") return json({ error: "so_gerente_geral" }, 403);
        const camp = await campanhaDaLoja(admin, writeStore);
        if (!camp) return json({ error: "sem_campanha" }, 400);
        const quem = me?.name || "loja";
        if (action === "comb_config") {
          const upd: Record<string, unknown> = { updated_at: new Date().toISOString() };
          if ("ativa" in p) upd.ativa = p.ativa === true;
          if ("prazo" in p) upd.prazo = p.prazo && /^\d{4}-\d{2}-\d{2}$/.test(String(p.prazo)) ? String(p.prazo) : null;
          if (Number(p.vagas_lote) > 0) upd.vagas_lote = Math.min(200, Math.round(Number(p.vagas_lote)));
          if (p.novo_lote === true) upd.lote = camp.lote + 1; // novas vagas de verdade: o lote anterior fica fechado
          await admin.from("campanhas_combustivel").update(upd).eq("id", camp.id);
          if (p.novo_lote === true) await avisarGrupo(admin, writeStore, `⛽ *Combustível grátis*: ${quem} abriu o *lote ${camp.lote + 1}*, com ${upd.vagas_lote || camp.vagas_lote} vagas novas.`).catch(() => false);
          return json({ ok: true });
        }
        if (action === "comb_incluir") {
          const r = await incluirNaCampanha(admin, writeStore, { nome: String(p.nome || ""), telefone: String(p.telefone || ""), carro: p.carro || null, placa: p.placa || null, inicio: p.inicio || null, por: quem });
          return r.erro ? json({ error: r.erro }, 400) : json({ ok: true });
        }
        if (action === "comb_indicacao") {
          const stI = String(p.status || "");
          if (!["nova", "em_contato", "comprou", "paga", "nao_comprou"].includes(stI)) return json({ error: "status_invalido" }, 400);
          const agoraI = new Date().toISOString();
          await admin.from("combustivel_indicacoes").update({ status: stI, updated_at: agoraI, ...(stI === "comprou" ? { comprou_em: agoraI } : {}), ...(stI === "paga" ? { paga_em: agoraI, paga_por: quem } : {}) }).eq("id", String(p.id || "")).eq("dealership", writeStore);
          return json({ ok: true });
        }
        if (action === "comb_cancelar") {
          await admin.from("combustivel_participantes").update({ status: "cancelada" }).eq("id", String(p.id || "")).eq("dealership", writeStore);
          return json({ ok: true });
        }
        if (action === "comb_posto_salvar") {
          const row = { dealership: writeStore, nome: String(p.nome || "").trim().slice(0, 120), cnpj: String(p.cnpj || "").replace(/\D/g, "").slice(0, 14) || null, endereco: String(p.endereco || "").trim().slice(0, 200) || null, cidade: String(p.cidade || "").trim().slice(0, 80) || null, telefone: String(p.telefone || "").trim().slice(0, 30) || null, ativo: p.ativo !== false };
          if (!row.nome) return json({ error: "informe_o_nome" }, 400);
          const { error } = p.id ? await admin.from("combustivel_postos").update(row).eq("id", String(p.id)).eq("dealership", writeStore) : await admin.from("combustivel_postos").insert(row);
          return error ? json({ error: error.message }, 400) : json({ ok: true });
        }
        // nota em conferência: aprovar (entra no saldo, até o que resta) ou recusar
        const { data: nota } = await admin.from("combustivel_notas").select("*").eq("id", String(p.id || "")).eq("dealership", writeStore).maybeSingle();
        if (!nota || nota.status !== "pendente") return json({ error: "nota_nao_encontrada" }, 404);
        const { data: pt } = await admin.from("combustivel_participantes").select("*").eq("id", nota.participante_id).maybeSingle();
        const sd = await saldoDe(admin, pt);
        const aprovar = p.aprovar === true;
        await admin.from("combustivel_notas").update({ status: aprovar ? "aprovada" : "recusada", valor_aceito: aprovar ? Math.min(Number(nota.valor), sd.restante) : 0, decidido_por: quem, motivo: aprovar ? nota.motivo : String(p.motivo || nota.motivo || "").slice(0, 300) }).eq("id", nota.id);
        return json({ ok: true });
      }

      // PROSPECÇÃO na gerência: andamento por vendedor e quantos clientes da base ainda podem ser liberados
      case "prosp_resumo": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const [{ data: cs }, { data: vs }, { count: base }, { count: semContato }] = await Promise.all([
          admin.from("prospeccao_contatos").select("vendedor_id, status, lote, updated_at, obs, cliente:clientes_base(nome, ultimo_modelo)").eq("dealership", writeStore).limit(5000),
          admin.from("posvenda_equipe").select("id, nome").eq("dealership", writeStore).eq("papel", "vendedor").eq("ativo", true).order("nome"),
          admin.from("clientes_base").select("id", { count: "exact", head: true }).eq("dealership", writeStore),
          admin.from("clientes_base").select("id", { count: "exact", head: true }).eq("dealership", writeStore).eq("nao_contatar", true),
        ]);
        const corte = new Date(Date.now() - 3 * 365.25 * 86400000).toISOString().slice(0, 10);
        const { count: antigos } = await admin.from("clientes_base").select("id", { count: "exact", head: true }).eq("dealership", writeStore).eq("nao_contatar", false).lte("ultima_compra", corte).not("telefone", "is", null);
        const { data: ats } = await admin.from("prospeccao_atividades").select("vendedor_id, tipo, iniciado_em, duracao_seg, atendeu").eq("dealership", writeStore).order("iniciado_em", { ascending: false }).limit(20000);
        const hojeBR = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
        const ehHoje = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(0, 10) === hojeBR;
        const vendedores = (vs || []).map((v: any) => {
          const d = (cs || []).filter((c: any) => c.vendedor_id === v.id);
          const av = (ats || []).filter((a: any) => a.vendedor_id === v.id), lig = av.filter((a: any) => a.tipo === "ligacao");
          const n = (s: string[]) => d.filter((c: any) => s.includes(c.status)).length;
          return { whats: av.filter((a: any) => a.tipo === "whatsapp").length, ligacoes: lig.length, atendidas: lig.filter((a: any) => a.atendeu).length, seg_ligacao: lig.reduce((t: number, a: any) => t + (Number(a.duracao_seg) || 0), 0),
            hoje_whats: av.filter((a: any) => a.tipo === "whatsapp" && ehHoje(a.iniciado_em)).length, hoje_ligacoes: lig.filter((a: any) => ehHoje(a.iniciado_em)).length,
            id: v.id, nome: v.nome, total: d.length, novos: n(["novo"]), contatados: d.length - n(["novo"]), sem_resposta: n(["sem_resposta"]), conversando: n(["conversando"]), interessados: n(["interessado"]), agendou: n(["agendou"]), vendeu: n(["vendeu"]), sem_interesse: n(["sem_interesse", "nao_contatar"]), numero_errado: n(["numero_errado"]) };
        });
        const quentes = (cs || []).filter((c: any) => ["interessado", "agendou", "vendeu"].includes(c.status)).sort((a: any, b: any) => String(b.updated_at).localeCompare(String(a.updated_at))).slice(0, 30)
          .map((c: any) => ({ vendedor: (vs || []).find((v: any) => v.id === c.vendedor_id)?.nome || "", cliente: String(c.cliente?.nome || "Cliente").split(" ")[0], modelo: c.cliente?.ultimo_modelo || null, status: c.status, obs: c.obs, em: c.updated_at }));
        return json({ ok: true, vendedores, quentes, base: base || 0, distribuidos: (cs || []).length, nao_contatar: semContato || 0, antigos: antigos || 0, pode_liberar: !me?.membro || me.membro.papel === "gerente_geral" });
      }
      // libera mais N clientes da base para cada vendedor (dono ou gerente geral)
      case "prosp_liberar": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        if (me?.membro && me.membro.papel !== "gerente_geral") return json({ error: "so_gerente_geral" }, 403);
        const porV = Math.min(100, Math.max(1, Math.round(Number(p.por_vendedor) || 30)));
        const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
        const { data: n, error } = await admin.rpc("prospeccao_distribuir", { p_loja: writeStore, p_por_vendedor: porV, p_lote: `Recompra 3 anos · ${hoje}`, p_anos: 3 });
        if (error) return json({ error: error.message }, 400);
        if (Number(n) > 0) await avisarGrupo(admin, writeStore, `🎯 *Prospecção*: ${n} clientes da base liberados para os vendedores (até ${porV} para cada um), por ${me?.name || "gerência"}.\nSão clientes que compraram há mais de 3 anos. Cada vendedor vê os seus no link dele, em *Prospecção*.`).catch(() => false);
        return json({ ok: true, liberados: Number(n) || 0 });
      }

      case "sol_lista": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const desde = new Date(Date.now() - 60 * 86400000).toISOString();
        const [{ data: ap }, { data: ab }, { data: fe }, { data: eq }] = await Promise.all([
          admin.from("solicitacoes_internas").select("*").eq("dealership", writeStore).eq("status", "aguardando_aprovacao").order("created_at", { ascending: true }).limit(100),
          admin.from("solicitacoes_internas").select("*").eq("dealership", writeStore).in("status", SOL_ABERTA).order("entregar_em", { ascending: true, nullsFirst: false }).limit(300),
          admin.from("solicitacoes_internas").select("*").eq("dealership", writeStore).in("status", ["concluida", "cancelada", "recusada"]).gte("updated_at", desde).order("updated_at", { ascending: false }).limit(100),
          admin.from("posvenda_equipe").select("id, nome, papel").eq("dealership", writeStore).eq("ativo", true).in("papel", ["apoio_manutencao", "gerente_manutencao"]),
        ]);
        // notinhas dos motoristas (valor + foto), com link temporário da foto
        const idsMot = [...(ab || []), ...(fe || [])].filter((x: any) => ehMotorista(x.tipo)).map((x: any) => x.id);
        const { data: gs } = idsMot.length ? await admin.from("motorista_gastos").select("*").in("solicitacao_id", idsMot).order("created_at", { ascending: true }) : { data: [] as any[] };
        const urlFoto: Record<string, string> = {};
        if (gs?.length) { const { data: ass } = await admin.storage.from("arquivozap").createSignedUrls(gs.map((g: any) => g.foto), 3600); for (const a of ass || []) if (a?.path && a?.signedUrl) urlFoto[a.path] = a.signedUrl; }
        const gastosDe: Record<string, any[]> = {};
        for (const g of gs || []) (gastosDe[g.solicitacao_id] ||= []).push({ id: g.id, tipo: g.tipo, valor: Number(g.valor), obs: g.obs, foto: urlFoto[g.foto] || null, por: g.lancado_por, por_id: g.lancado_por_id, em: g.created_at });
        const comGastos = (l: any[] | null) => (l || []).map((x: any) => (ehMotorista(x.tipo) ? { ...x, gastos: gastosDe[x.id] || [] } : x));
        return json({ ok: true, para_aprovar: ap || [], abertas: comGastos(ab), encerradas: comGastos(fe), tipos: TIPO_SOL, equipe: eq || [], eu: me?.membro ? { id: me.membro.id, papel: me.membro.papel } : null });
      }

      // NOTINHA do motorista: tipo, valor e foto. A soma das notinhas é o gasto da demanda.
      case "mot_gasto_add":
      case "mot_gasto_del": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const gerenteG = !me?.membro || GERENTES_SOL.includes(me.membro.papel);
        let solId = String(p.id || "");
        if (action === "mot_gasto_del") {
          const { data: g } = await admin.from("motorista_gastos").select("*").eq("id", String(p.gasto_id || "")).eq("dealership", writeStore).maybeSingle();
          if (!g) return json({ error: "gasto_nao_encontrado" }, 404);
          if (!gerenteG && g.lancado_por_id !== me?.membro?.id) return json({ error: "so_quem_lancou_ou_gerente" }, 403);
          await admin.from("motorista_gastos").delete().eq("id", g.id);
          await admin.storage.from("arquivozap").remove([g.foto]).catch(() => null);
          solId = g.solicitacao_id;
        } else {
          const { data: sol } = await admin.from("solicitacoes_internas").select("id, tipo, status, responsavel_id").eq("id", solId).eq("dealership", writeStore).maybeSingle();
          if (!sol || !ehMotorista(sol.tipo)) return json({ error: "solicitacao_nao_encontrada" }, 404);
          if (sol.status === "cancelada") return json({ error: "ja_encerrada" }, 400);
          if (!gerenteG && sol.responsavel_id && sol.responsavel_id !== me?.membro?.id) return json({ error: "so_o_motorista_da_demanda" }, 403);
          const tipoG = String(p.tipo || "");
          if (!["combustivel", "pedagio", "estacionamento", "alimentacao", "transporte", "outro"].includes(tipoG)) return json({ error: "tipo_invalido" }, 400);
          const valorG = typeof p.valor === "number" ? p.valor : Number(String(p.valor ?? "").replace(/\./g, "").replace(",", "."));
          if (!(valorG > 0) || valorG > 20000) return json({ error: "valor_invalido" }, 400);
          const fotoG = await salvarFoto(admin, sol.id, `gasto-${tipoG}`, p.foto);
          if (!fotoG) return json({ error: "foto_obrigatoria" }, 400);
          const { error: eg } = await admin.from("motorista_gastos").insert({ dealership: writeStore, solicitacao_id: sol.id, tipo: tipoG, valor: Math.round(valorG * 100) / 100, obs: String(p.obs || "").trim().slice(0, 200) || null, foto: fotoG, lancado_por: me?.name || null, lancado_por_id: me?.membro?.id || null });
          if (eg) return json({ error: eg.message }, 400);
        }
        const { data: todos } = await admin.from("motorista_gastos").select("valor").eq("solicitacao_id", solId);
        const total = Math.round((todos || []).reduce((s: number, x: any) => s + Number(x.valor), 0) * 100) / 100;
        await admin.from("solicitacoes_internas").update({ valor: total > 0 ? total : null, updated_at: new Date().toISOString() }).eq("id", solId);
        return json({ ok: true, total });
      }

      // LISTA DE COMPRA (planilha da locadora): uma demanda de busca por carro, com um aviso só no grupo
      case "mot_importar": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        if (me?.membro && !GERENTES_SOL.includes(me.membro.papel)) return json({ error: "so_gerente_importa" }, 403);
        const itens = (Array.isArray(p.itens) ? p.itens : []).slice(0, 60);
        const origem = ORIGEM_MOT[String(p.origem_tipo || "")] ? String(p.origem_tipo) : "movida";
        const quando = p.entregar_em ? new Date(String(p.entregar_em)) : null;
        if (quando && isNaN(quando.getTime())) return json({ error: "data_invalida" }, 400);
        let resp: any = null;
        if (p.responsavel_id) ({ data: resp } = await admin.from("posvenda_equipe").select("id, nome").eq("id", String(p.responsavel_id)).eq("dealership", writeStore).maybeSingle());
        const { data: jaAbertas } = await admin.from("solicitacoes_internas").select("placa").eq("dealership", writeStore).eq("tipo", "mot_buscar").in("status", SOL_ABERTA);
        const ja = new Set((jaAbertas || []).map((x: any) => x.placa));
        const linhas: any[] = [], repetidas: string[] = [];
        for (const it of itens) {
          const placa = String(it?.placa || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
          if (!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placa)) continue;
          if (ja.has(placa)) { repetidas.push(placa); continue; }
          ja.add(placa);
          const loc = [String(it.loja || "").trim(), String(it.endereco || "").trim()].filter(Boolean).join(" · ").slice(0, 200);
          if (!loc) continue;
          const car = String(it.carro || "").trim().slice(0, 120) || null;
          linhas.push({
            dealership: writeStore, tipo: "mot_buscar", descricao: `Buscar veículo comprado${it.km ? ` · ${Number(it.km).toLocaleString("pt-BR")} km` : ""}`, car_desc: car, placa,
            entregar_em: quando ? quando.toISOString() : null, prioridade: "normal", solicitado_por: me?.name || null, solicitado_por_id: me?.membro?.id || null,
            responsavel_id: resp?.id || null, responsavel_nome: resp?.nome || null, status: "aberta", origem: "equipe",
            origem_tipo: origem, local_retirada: loc, local_entrega: String(p.local_entrega || "Loja").trim().slice(0, 200), contato: null,
          });
        }
        if (!linhas.length) return json({ error: repetidas.length ? "todos_ja_na_lista" : "nenhum_carro_na_lista" }, 400);
        const { data: criadas, error } = await admin.from("solicitacoes_internas").insert(linhas).select("numero, car_desc, placa, local_retirada");
        if (error) return json({ error: error.message }, 400);
        // um aviso só, agrupado pela loja de retirada
        const porLocal: Record<string, string[]> = {};
        for (const c of criadas || []) (porLocal[String(c.local_retirada).split(" · ")[0]] ||= []).push(`#${c.numero} ${c.car_desc || "carro"} (${c.placa})`);
        await avisarGrupo(admin, writeStore, `🚚 *${criadas?.length} ${criadas?.length === 1 ? "carro para buscar" : "carros para buscar"}* (${ORIGEM_MOT[origem]})${quando ? ` · ${quandoBR(quando.toISOString())}` : ""}\n${Object.entries(porLocal).map(([l, cs]) => `📍 *${l}*\n${cs.map((x) => `   ${x}`).join("\n")}`).join("\n")}\nPedido por ${me?.name || "gerência"} · ${resp?.nome ? `motorista: *${resp.nome}*` : "motorista: quem pegar primeiro (Eu pego, no link)"}`).catch(() => false);
        return json({ ok: true, criadas: criadas?.length || 0, repetidas });
      }

      case "sol_criar": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const r = await criarSolicitacao(writeStore, { id: me?.membro?.id || null, nome: me?.name || null, papel: me?.membro?.papel || "gerente_geral" }, p);
        if (r.error) return json({ error: r.error }, 400);
        return json({ ok: true, solicitacao: r.sol });
      }

      case "sol_assumir":
      case "sol_concluir":
      case "sol_cancelar":
      case "sol_atualizar":
      case "sol_aprovar":
      case "sol_recusar": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { data: sol } = await admin.from("solicitacoes_internas").select("*").eq("id", String(p.id || "")).eq("dealership", writeStore).maybeSingle();
        if (!sol) return json({ error: "solicitacao_nao_encontrada" }, 404);
        const agora = new Date().toISOString();
        const quem = me?.name || "loja";
        const gerente = !me?.membro || GERENTES_SOL.includes(me.membro.papel);
        const dono = !!me?.membro && sol.solicitado_por_id === me.membro.id;
        const aberta = SOL_ABERTA.includes(sol.status);
        const aguardando = sol.status === "aguardando_aprovacao";
        const cab = `*Solicitação #${sol.numero}* · ${TIPO_SOL[sol.tipo] || sol.tipo}`;
        let upd: any = null;
        if (action === "sol_aprovar" || action === "sol_recusar") {
          if (!gerente) return json({ error: "so_gerente_aprova" }, 403);
          if (!aguardando) return json({ error: "nao_esta_aguardando" }, 400);
          if (action === "sol_aprovar") {
            upd = { status: "aberta", aprovada_por: quem, aprovada_em: agora };
            if (p.entregar_em) { const d = new Date(String(p.entregar_em)); if (!isNaN(d.getTime())) upd.entregar_em = d.toISOString(); }
            if (p.responsavel_id) {
              const { data: r } = await admin.from("posvenda_equipe").select("id, nome").eq("id", String(p.responsavel_id)).eq("dealership", writeStore).maybeSingle();
              if (r) { upd.responsavel_id = r.id; upd.responsavel_nome = r.nome; }
            }
          } else {
            const motivo = String(p.motivo || "").trim().slice(0, 500);
            if (motivo.length < 3) return json({ error: "diga_o_motivo" }, 400);
            upd = { status: "recusada", recusada_por: quem, recusada_em: agora, motivo_recusa: motivo };
          }
        } else if (action === "sol_assumir") {
          if (!aberta) return json({ error: aguardando ? "aguardando_aprovacao" : "ja_encerrada" }, 400);
          if (!me?.membro) return json({ error: "so_pelo_link" }, 400);
          upd = { status: "em_andamento", responsavel_id: me.membro.id, responsavel_nome: me.membro.nome, assumida_em: agora };
        } else if (action === "sol_concluir") {
          if (!aberta) return json({ error: aguardando ? "aguardando_aprovacao" : "ja_encerrada" }, 400);
          const v = p.valor === undefined || p.valor === null || p.valor === "" ? null : Number(String(p.valor).replace(/\./g, "").replace(",", "."));
          if (v !== null && (isNaN(v) || v < 0 || v > 1_000_000)) return json({ error: "valor_invalido" }, 400);
          const temNotinhas = ehMotorista(sol.tipo) && v === null && Number(sol.valor) > 0;
          upd = { status: "concluida", concluida_em: agora, concluida_por: quem, obs_conclusao: String(p.obs || "").trim().slice(0, 1000) || null, valor: temNotinhas ? sol.valor : v,
            ...(sol.responsavel_id ? {} : me?.membro ? { responsavel_id: me.membro.id, responsavel_nome: me.membro.nome } : {}) };
        } else if (action === "sol_cancelar") {
          if (!aberta && !aguardando) return json({ error: "ja_encerrada" }, 400);
          if (!gerente && !dono) return json({ error: "so_quem_pediu_ou_gerente" }, 403);
          upd = { status: "cancelada", cancelada_em: agora, cancelada_por: quem };
        } else {
          if (!gerente && !dono) return json({ error: "so_quem_pediu_ou_gerente" }, 403);
          upd = {};
          if ("entregar_em" in p) { const d = p.entregar_em ? new Date(String(p.entregar_em)) : null; if (d && isNaN(d.getTime())) return json({ error: "data_invalida" }, 400); upd.entregar_em = d ? d.toISOString() : null; }
          if ("prioridade" in p) upd.prioridade = p.prioridade === "urgente" ? "urgente" : "normal";
          if ("responsavel_id" in p) {
            const { data: r } = p.responsavel_id ? await admin.from("posvenda_equipe").select("id, nome").eq("id", String(p.responsavel_id)).eq("dealership", writeStore).maybeSingle() : { data: null };
            upd.responsavel_id = r?.id || null; upd.responsavel_nome = r?.nome || null;
          }
        }
        const { data: nova, error } = await admin.from("solicitacoes_internas").update({ ...upd, updated_at: agora }).eq("id", sol.id).select("*").single();
        if (error) return json({ error: error.message }, 400);
        // avisos: só no grupo da loja (nunca no WhatsApp individual de ninguém)
        if (action === "sol_aprovar") {
          const txt = `✅ ${cab} *aprovada* por ${quem}.\nPedido de ${nova.solicitado_por || "vendedor"}.\n${fichaSol(nova)}\n${nova.responsavel_nome ? `Responsável: *${nova.responsavel_nome}*` : "Quem pegar primeiro: toque em Eu pego no link."}`;
          await avisarGrupo(admin, writeStore, txt).catch(() => false);
        } else if (action === "sol_recusar") {
          const txt = `❌ ${cab} *recusada* por ${quem}.\nPedido de ${nova.solicitado_por || "vendedor"}: ${carroSol(nova)}\nMotivo: ${nova.motivo_recusa}`;
          await avisarGrupo(admin, writeStore, txt).catch(() => false);
        } else if (action === "sol_concluir") {
          const txt = `✅ ${cab} concluída por ${quem}: ${carroSol(nova)}${nova.obs_conclusao ? `\n📝 ${nova.obs_conclusao}` : ""}${ehMotorista(nova.tipo) && Number(nova.valor) > 0 ? `\n🧾 Gastos da viagem: R$ ${Number(nova.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} (notinhas no sistema)` : ""}`;
          await avisarGrupo(admin, writeStore, txt).catch(() => false);
        } else if (action === "sol_cancelar") {
          await avisarGrupo(admin, writeStore, `🚫 ${cab} cancelada por ${quem}: ${carroSol(nova)}`).catch(() => false);
        }
        return json({ ok: true, solicitacao: nova });
      }

      // GERÊNCIA: a equipe inteira (vendedores, manutenção, oficinas parceiras) com o que cada um fez no
      // período e o que está pendente agora, mais o resumo da operação (estoque, oficina, atendimento).
      // FINANCIAMENTO: vendas financiadas (120 dias) com as fotos do banco (links temporários) e o que falta.
      // A manutenção e a gerência também podem mandar as fotos; a diretoria só vê.
      case "fin_lista": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const desde = new Date(Date.now() - 120 * 86400000).toISOString();
        const { data: js } = await admin.from("postsale_journeys").select("id, customer_name, car_desc, placa, purchase_date, created_at, vendedor_id, fin_fotos, fin_fotos_ok_em")
          .eq("dealership", writeStore).eq("financiado", true).gte("created_at", desde).order("created_at", { ascending: false }).limit(100);
        const paths = [...new Set((js || []).flatMap((j: any) => Object.values(j.fin_fotos || {}).filter(Boolean)))] as string[];
        const url: Record<string, string> = {};
        if (paths.length) {
          const { data: sig } = await admin.storage.from("arquivozap").createSignedUrls(paths, 3600);
          for (const d of sig || []) if (d?.path && d?.signedUrl) url[d.path] = d.signedUrl;
        }
        const vids = [...new Set((js || []).map((j: any) => j.vendedor_id).filter(Boolean))];
        const { data: eq } = vids.length ? await admin.from("posvenda_equipe").select("id, nome").in("id", vids) : { data: [] as any[] };
        const nome: Record<string, string> = Object.fromEntries((eq || []).map((m: any) => [m.id, m.nome]));
        const vendas = (js || []).map((j: any) => ({
          id: j.id, cliente: String(j.customer_name || "Cliente").split(" ")[0], carro: j.car_desc, placa: j.placa, data: j.purchase_date || String(j.created_at).slice(0, 10),
          vendedor: nome[j.vendedor_id] || null, completo: !!j.fin_fotos_ok_em, completo_em: j.fin_fotos_ok_em, faltam: faltamFin(j),
          fotos: Object.fromEntries(Object.keys(FOTOS_FIN).map((k) => [k, j.fin_fotos?.[k] ? url[j.fin_fotos[k]] || null : null])),
        }));
        // pedidos de vendedor com carro em financiamento e fotos, de carros que ainda não têm venda financiada registrada
        const { data: ss } = await admin.from("solicitacoes_internas").select("id, numero, car_desc, placa, vehicle_id, solicitado_por, created_at, fin_fotos")
          .eq("dealership", writeStore).eq("financiado", true).gte("created_at", desde).order("created_at", { ascending: false }).limit(100);
        const comVenda = new Set((js || []).flatMap((j: any) => [j.placa ? `p:${j.placa}` : ""]).filter(Boolean));
        const vistos = new Set<string>();
        const pedidos: any[] = [];
        for (const x of ss || []) {
          if (!Object.keys(FOTOS_FIN).every((k) => x.fin_fotos?.[k])) continue;
          const chave = x.placa ? `p:${x.placa}` : x.vehicle_id ? `v:${x.vehicle_id}` : `s:${x.id}`;
          if (comVenda.has(chave) || vistos.has(chave)) continue;
          vistos.add(chave); pedidos.push(x);
        }
        const pp = pedidos.flatMap((x: any) => Object.values(x.fin_fotos || {})) as string[];
        if (pp.length) {
          const { data: sig2 } = await admin.storage.from("arquivozap").createSignedUrls(pp, 3600);
          for (const d2 of sig2 || []) if (d2?.path && d2?.signedUrl) url[d2.path] = d2.signedUrl;
        }
        for (const x of pedidos) vendas.push({
          id: `pedido-${x.id}`, cliente: `Pedido #${x.numero}: venda ainda não registrada`, carro: x.car_desc, placa: x.placa, data: String(x.created_at).slice(0, 10),
          vendedor: x.solicitado_por || null, completo: true, completo_em: x.created_at, faltam: [],
          fotos: Object.fromEntries(Object.keys(FOTOS_FIN).map((k) => [k, url[x.fin_fotos[k]] || null])),
        });
        return json({ ok: true, vendas, pode_enviar: me?.membro?.papel !== "diretoria" });
      }

      case "fin_foto": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const r = await guardarFotoFin(writeStore, p.id, p.tipo, p.foto, me?.name || null);
        if (r.error) return json({ error: r.error }, 400);
        return json({ ok: true, faltam: r.faltam });
      }

      // CONVERSAS (CRM da loja): tudo o que passa pelo sistema, por cliente e por colaborador.
      //  - atendimentos: as conversas cliente ↔ equipe feitas pelo Co-pilot (a transcrição vem de posvenda_caso);
      //  - equipe: o que cada pessoa atendeu e falou;
      //  - a conversa particular do cliente com o assistente NÃO entra aqui (é privada).
      case "crm_resumo": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const dias = Math.min(365, Math.max(7, Number(p.dias) || 90));
        const desde = new Date(Date.now() - dias * 86400000).toISOString();
        const [{ data: casos }, { data: eq }, { data: gm }, { data: sols }] = await Promise.all([
          admin.from("posvenda_casos").select("id, numero, customer_name, car_desc, placa, motivo, resumo, prioridade, status, vendedor_id, agente_id, nota, created_at, assumido_at, encerrado_at")
            .eq("dealership", writeStore).or(`status.in.(aberto,em_atendimento),created_at.gte.${desde}`).order("created_at", { ascending: false }).limit(300),
          admin.from("posvenda_equipe").select("id, nome, papel").eq("dealership", writeStore).eq("ativo", true),
          admin.from("grupo_mensagens").select("membro_id").eq("dealership", writeStore).gte("created_at", desde).not("membro_id", "is", null).limit(5000),
          admin.from("solicitacoes_internas").select("solicitado_por_id, responsavel_id, status").eq("dealership", writeStore).gte("created_at", desde).limit(2000),
        ]);
        const ids = (casos || []).map((c: any) => c.id);
        const { data: msgs } = ids.length ? await admin.from("posvenda_mensagens").select("caso_id, de, autor, texto, created_at").in("caso_id", ids).order("created_at", { ascending: true }).limit(8000) : { data: [] as any[] };
        const porCaso: Record<string, { n: number; ultima: any }> = {};
        for (const m of msgs || []) {
          if (m.de === "sistema") continue;
          (porCaso[m.caso_id] ||= { n: 0, ultima: null }); porCaso[m.caso_id].n++; porCaso[m.caso_id].ultima = m;
        }
        const nome: Record<string, string> = Object.fromEntries((eq || []).map((m: any) => [m.id, m.nome]));
        const lista = (casos || []).map((c: any) => ({
          ...c, cliente: String(c.customer_name || "Cliente").trim(), vendedor_nome: nome[c.vendedor_id] || null, agente_nome: nome[c.agente_id] || null,
          motivo_txt: MOTIVO[c.motivo] || c.motivo, mensagens: porCaso[c.id]?.n || 0,
          ultima: porCaso[c.id]?.ultima ? { de: porCaso[c.id].ultima.de, autor: porCaso[c.id].ultima.autor, texto: String(porCaso[c.id].ultima.texto || "").slice(0, 160), em: porCaso[c.id].ultima.created_at } : null,
        }));
        const mins = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 60000;
        const equipe = (eq || []).filter((m: any) => m.papel !== "diretoria").map((m: any) => {
          const atendeu = lista.filter((c: any) => c.agente_id === m.id);
          const daVenda = lista.filter((c: any) => c.vendedor_id === m.id);
          const notas = atendeu.filter((c: any) => c.nota != null).map((c: any) => Number(c.nota));
          const tempos = atendeu.filter((c: any) => c.assumido_at).map((c: any) => mins(c.created_at, c.assumido_at));
          return {
            id: m.id, nome: m.nome, papel: m.papel,
            atendeu: atendeu.length, em_aberto: atendeu.filter((c: any) => c.status === "em_atendimento").length,
            clientes_dele: daVenda.length, nao_assumiu: daVenda.filter((c: any) => c.agente_id && c.agente_id !== m.id).length,
            nota: notas.length ? Number((notas.reduce((a2, b2) => a2 + b2, 0) / notas.length).toFixed(1)) : null,
            min_assumir: tempos.length ? Math.round(tempos.reduce((a2, b2) => a2 + b2, 0) / tempos.length) : null,
            msgs_grupo: (gm || []).filter((x: any) => x.membro_id === m.id).length,
            pedidos_feitos: (sols || []).filter((x: any) => x.solicitado_por_id === m.id).length,
            pedidos_executados: (sols || []).filter((x: any) => x.responsavel_id === m.id && x.status === "concluida").length,
          };
        });
        return json({ ok: true, dias, atendimentos: lista, equipe });
      }

      // histórico do GRUPO DA LOJA (mais recentes primeiro), com busca por texto ou por quem escreveu
      case "crm_grupo": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const busca = String(p.q || "").trim().slice(0, 60).replace(/[%,()]/g, " ");
        let q = admin.from("grupo_mensagens").select("id, autor_nome, membro_id, do_sistema, texto, created_at").eq("dealership", writeStore)
          .order("created_at", { ascending: false }).limit(200);
        if (busca.length >= 2) q = q.or(`texto.ilike.%${busca}%,autor_nome.ilike.%${busca}%`);
        if (p.membro_id) q = q.eq("membro_id", String(p.membro_id));
        if (p.antes) q = q.lt("created_at", String(p.antes));
        const { data, error } = await q;
        if (error) return json({ error: /does not exist/i.test(error.message) ? "rode_o_sql_do_grupo" : error.message }, 400);
        const { count } = await admin.from("grupo_mensagens").select("id", { count: "exact", head: true }).eq("dealership", writeStore);
        return json({ ok: true, mensagens: data || [], total: count || 0 });
      }

      case "gerencia_equipe": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        return json({ ok: true, ...(await resumoGerencial(writeStore, p.dias)) });
      }

      // ASSISTENTE DA GERÊNCIA / DIRETORIA: responde em linguagem simples a uma pergunta sobre a operação,
      // só com os dados da loja (resumo, equipe, oficinas, solicitações em aberto). Só leitura.
      case "gerencia_pergunta": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const pergunta = String(p.pergunta || "").trim().slice(0, 500);
        if (pergunta.length < 2) return json({ error: "pergunta_vazia" }, 400);
        const g = await resumoGerencial(writeStore, 30);
        const { data: sols } = await admin.from("solicitacoes_internas").select("numero, tipo, car_desc, placa, status, entregar_em, responsavel_nome, solicitado_por, prioridade")
          .eq("dealership", writeStore).in("status", ["aguardando_aprovacao", ...SOL_ABERTA]).order("entregar_em", { ascending: true, nullsFirst: false }).limit(40);
        const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "long" });
        // os dados vão para a IA já em frases (modelo pequeno se perde com JSON bruto): pendências, equipe, oficinas, pedidos
        const r = g.resumo;
        const pend = [
          r.financiados_sem_fotos ? `${r.financiados_sem_fotos} venda(s) financiada(s) sem as fotos que o banco exige (o carro não pode sair da loja e o banco não paga sem elas)` : "",
          r.sem_ninguem ? `${r.sem_ninguem} cliente(s) pediram atendimento e ninguém assumiu` : "",
          r.solicitacoes_para_aprovar ? `${r.solicitacoes_para_aprovar} pedido(s) de vendedor esperando aprovação dos gerentes` : "",
          r.solicitacoes_atrasadas ? `${r.solicitacoes_atrasadas} pedido(s) interno(s) (lavagem, funilaria, laudo...) passaram do prazo` : "",
          r.os_atrasadas ? `${r.os_atrasadas} carro(s) há mais de 1 dia na oficina parceira` : "",
          r.extras_pendentes ? `${r.extras_pendentes} serviço(s) a mais pedido(s) por oficina esperando aprovação` : "",
          r.prontos_buscar ? `${r.prontos_buscar} carro(s) pronto(s) na oficina esperando a loja buscar` : "",
          r.sem_revisao ? `${r.sem_revisao} de ${r.estoque} carros do estoque sem troca de óleo registrada` : "",
        ].filter(Boolean);
        const vends = g.pessoas.filter((x: any) => x.papel === "vendedor").sort((a2: any, b2: any) => (b2.vendas || 0) - (a2.vendas || 0));
        const totalVendas = vends.reduce((n: number, x: any) => n + (x.vendas || 0), 0);
        const dados = [
          `PENDÊNCIAS AGORA (${pend.length}): ${pend.length ? pend.map((x, i) => `${i + 1}) ${x}`).join("; ") : "nenhuma, está tudo em ordem"}.`,
          `SITUAÇÃO: ${r.estoque} carros no estoque; ${r.na_oficina} carro(s) na oficina parceira; ${r.atendimentos_abertos} atendimento(s) de cliente em andamento; ${r.solicitacoes_abertas || 0} pedido(s) interno(s) em aberto; ${r.oportunidades} oportunidade(s) abertas (clientes para a equipe procurar).`,
          `VENDAS NOS ÚLTIMOS 30 DIAS: ${totalVendas} no total. Por vendedor, do que mais vendeu para o que menos vendeu: ${vends.map((x: any) => `${x.nome} ${x.vendas || 0}${x.ultima_venda ? ` (última em ${String(x.ultima_venda).slice(0, 10).split("-").reverse().join("/")})` : ""}`).join("; ") || "nenhum vendedor cadastrado"}.`,
          `EQUIPE DE MANUTENÇÃO E GERÊNCIA (últimos 30 dias): ${g.pessoas.filter((x: any) => x.papel !== "vendedor" && x.papel !== "diretoria").map((x: any) => `${x.nome} (${PAPEL[x.papel] || x.papel}): ${x.solicitacoes_feitas || 0} pedidos internos concluídos, ${x.solicitacoes_abertas || 0} em aberto, ${x.os_enviadas || 0} carros levados à oficina, ${x.carros_buscados || 0} buscados, ${x.preparacoes || 0} trocas de óleo registradas, ${x.scanners || 0} scanners, ${x.atendimentos || 0} atendimentos de cliente`).join("; ") || "ninguém cadastrado"}.`,
          `OFICINAS PARCEIRAS: ${g.oficinas.map((x: any) => `${x.nome}: ${x.abertas} carro(s) lá agora, ${x.atrasadas} atrasado(s), ${x.prontas} pronto(s) para buscar, ${x.feitas} serviço(s) feitos em 30 dias`).join("; ") || "nenhuma"}.`,
          `PEDIDOS INTERNOS EM ABERTO: ${(sols || []).map((x: any) => `#${x.numero} ${TIPO_SOL[x.tipo] || x.tipo}, ${x.car_desc || "sem carro"}, ${x.status === "aguardando_aprovacao" ? "aguardando aprovação" : x.status === "em_andamento" ? "em andamento" : "na agenda"}, pronto até ${x.entregar_em ? quandoBR(x.entregar_em) : "sem data"}, ${x.responsavel_nome ? `com ${x.responsavel_nome}` : "ninguém pegou"}, pedido por ${x.solicitado_por || "gerência"}`).join("; ") || "nenhum"}.`,
        ].join("\n");
        const simples = me?.membro?.papel === "diretoria";
        const sys = [
          `Você é o Copiloto da ${simples ? "diretoria" : "gerência"} da loja de carros ${writeStore}. Responde perguntas de ${me?.name || "quem dirige a loja"} sobre como a operação está rodando.`,
          simples ? "Quem pergunta é uma senhora, dona da loja, que entende pouco de celular e de tecnologia. Fale com respeito e carinho, em português bem simples, com frases curtas. Nada de termo técnico, sigla ou palavra em inglês: diga 'pedido' em vez de 'solicitação', 'carro na oficina' em vez de 'ordem de serviço'. No máximo 5 frases. Se ajudar, termine dizendo com quem ela pode falar (o gerente geral ou o gerente de manutenção, pelo nome)."
            : "Responda de forma direta e prática, em até 6 frases.",
          "Escreva somente em português do Brasil, do começo ao fim: nenhuma palavra em outro idioma.",
          "Use SOMENTE os dados abaixo. Não invente número, nome nem fato. Se a resposta não estiver nos dados, diga que essa informação não aparece aqui e sugira perguntar ao gerente geral.",
          "Para 'como está a loja': responda pela linha PENDÊNCIAS AGORA. Se a lista tiver itens, diga quantos pontos pedem atenção e quais são; só diga que está tudo em ordem se ela estiver vazia. Para 'quem vendeu mais' e perguntas de vendas: use a linha VENDAS; se ninguém vendeu, diga isso.",
          "Você só informa: não aprova, não cancela e não altera nada. Não fale de preços do sistema nem de assuntos fora da loja.",
          `DADOS DA LOJA ${writeStore} (${hoje}):\n${dados}`,
        ].join("\n\n");
        const hist = Array.isArray(p.historico) ? p.historico.slice(-6).map((m: any) => `${m?.role === "assistant" ? "Copiloto" : "Pergunta"}: ${String(m?.content || "").slice(0, 400)}`).join("\n") : "";
        try {
          const resposta = await iaTexto(admin, sys, `${hist ? `Conversa até aqui:\n${hist}\n\n` : ""}Pergunta: ${pergunta}`, 450);
          return json({ ok: true, resposta: resposta || "Não consegui responder agora. Tente perguntar de outro jeito." });
        } catch (e) {
          console.error("gerencia_pergunta:", e);
          return json({ error: "ia_indisponivel" }, 502);
        }
      }


      case "me":
        return json({ ok: true, dealer: { id: me.id, name: me.name, email: me.email, role: me.role, dealership: me.dealership } });

      // INDIQUE E GANHE (lado do lojista): lista indicações da loja, confirma venda indicada e libera comissão.
      case "referral_list": {
        let q = admin.from("referral_events")
          .select("id, owner_id, referral_code, dealership, car_title, type, value, status, created_at, paid_at, presente, bonus_total, bonus_troca, oleo_indicador_at, oleo_amigo_at")
          .order("created_at", { ascending: false }).limit(100);
        if (writeStore) q = q.eq("dealership", writeStore);
        const { data, error } = await q;
        if (error) throw error;
        const ids = [...new Set((data || []).map((e: any) => e.owner_id).filter(Boolean))];
        const nomes: Record<string, string> = {};
        const presentes: Record<string, number> = {};
        if (ids.length) {
          const { data: us } = await admin.from("users").select("id, name, phone, indicacao_presente").in("id", ids);
          (us || []).forEach((u: any) => { nomes[u.id] = u.name || u.phone || "—"; presentes[u.id] = Number(u.indicacao_presente ?? 500); });
        }
        const { data: cfgInd } = await admin.from("app_settings").select("referral_bonus_total, referral_bonus_troca").eq("id", 1).single();
        const bonusTotal = Number(cfgInd?.referral_bonus_total) || 1000;
        const bonusTroca = Number(cfgInd?.referral_bonus_troca ?? 2000) || 0;
        // presente do amigo: o gravado no lead (o que foi prometido); lead antigo sem registro usa a escolha atual do indicador
        const presenteDe = (e: any) => Math.min(Math.max(Number(e.presente ?? presentes[e.owner_id] ?? 500) || 0, 0), Number(e.bonus_total) || bonusTotal);
        return json({
          ok: true, bonus_total: bonusTotal,
          eventos: (data || []).map((e: any) => {
            const total = Number(e.bonus_total) || bonusTotal, presente = presenteDe(e);
            return { ...e, indicador: nomes[e.owner_id] || e.referral_code || "—", presente, bonus_total: total, comissao_sugerida: total - presente, bonus_troca: e.bonus_troca ?? bonusTroca };
          }),
        });
      }

      // confirma que a indicação (lead) VIROU VENDA → cria o evento de comissão (a receber)
      case "referral_confirm_sale": {
        const leadId = p.lead_id;
        if (!leadId) return json({ error: "lead_id_obrigatorio" }, 400);
        const { data: lead } = await admin.from("referral_events").select("owner_id, referral_code, dealership, car_title, car_external_id, presente, bonus_total, bonus_troca").eq("id", leadId).single();
        if (!lead?.owner_id) return json({ error: "lead_nao_encontrado" }, 404);
        if (writeStore && lead.dealership && lead.dealership !== writeStore) return json({ error: "outra_loja" }, 403);
        // bônus dividido: comissão = bônus total − presente do amigo (a loja pode ajustar o valor da comissão)
        const { data: cfgInd } = await admin.from("app_settings").select("referral_bonus_total, referral_bonus_troca").eq("id", 1).single();
        const total = Number(lead.bonus_total) || Number(cfgInd?.referral_bonus_total) || 1000;
        let presente = lead.presente;
        if (presente == null) {
          const { data: ind } = await admin.from("users").select("indicacao_presente").eq("id", lead.owner_id).maybeSingle();
          presente = Number(ind?.indicacao_presente ?? 500);
        }
        presente = Math.min(Math.max(Number(presente) || 0, 0), total);
        const value = p.value != null && String(p.value).trim() !== "" ? Number(p.value) : total - presente;
        if (!(value >= 0)) return json({ error: "valor_invalido" }, 400);
        const { error } = await admin.from("referral_events").insert({
          owner_id: lead.owner_id, referral_code: lead.referral_code, dealership: lead.dealership || writeStore || null,
          car_external_id: lead.car_external_id, car_title: lead.car_title, type: "sale", value,
          status: value > 0 ? "pending" : "paid", paid_at: value > 0 ? null : new Date().toISOString(),
          presente, bonus_total: total, bonus_troca: lead.bonus_troca ?? (Number(cfgInd?.referral_bonus_troca ?? 2000) || 0),
        });
        if (error) throw error;
        return json({ ok: true });
      }

      // troca de óleo grátis da venda indicada: marca como feita (do indicador ou do amigo) ou desfaz
      case "referral_oleo": {
        if (!p.id || !["indicador", "amigo"].includes(p.quem)) return json({ error: "id_e_quem_obrigatorios" }, 400);
        const col = p.quem === "indicador" ? "oleo_indicador_at" : "oleo_amigo_at";
        let q = admin.from("referral_events").update({ [col]: p.desfazer ? null : new Date().toISOString() }).eq("id", p.id).eq("type", "sale");
        if (writeStore) q = q.eq("dealership", writeStore);
        const { error } = await q;
        if (error) throw error;
        return json({ ok: true });
      }

      // libera a comissão: move a venda de "a receber" (pending) para "pago"
      case "referral_mark_paid": {
        if (!p.id) return json({ error: "id_obrigatorio" }, 400);
        let q = admin.from("referral_events").update({ status: "paid", paid_at: new Date().toISOString() })
          .eq("id", p.id).eq("type", "sale");
        if (writeStore) q = q.eq("dealership", writeStore);
        const { error } = await q;
        if (error) throw error;
        return json({ ok: true });
      }

      // FUNIL DO STAND da loja do lojista (por promotor). O stand usa SLUG; a loja é por NOME →
      // resolve nome→slug no marketplace. Admin sem escopo vê tudo; com ?dealership= filtra por nome.
      case "stand_report": {
        const alvoNome = scopeDealership && scopeDealership !== "__none__" ? scopeDealership : (isAdmin ? null : me.dealership);
        let slug: string | null = null;
        if (alvoNome) {
          try {
            const res = await fetch(`${Deno.env.get("MARKETPLACE_URL") || "https://totexmotors.com"}/api/dealerships`, { headers: { Accept: "application/json" } });
            const d = await res.json();
            const list = Array.isArray(d) ? d : (d?.data || []);
            const norm = (s: any) => String(s || "").trim().toLowerCase();
            const hit = list.find((x: any) => norm(x.name) === norm(alvoNome) || norm(x.slug) === norm(alvoNome));
            slug = hit?.slug ? String(hit.slug).toLowerCase() : null;
            if (!slug) return json({ ok: true, dealership: alvoNome, matched: false, rows: [] });
          } catch { return json({ ok: true, dealership: alvoNome, rows: [] }); }
        }
        const { data, error } = await admin.rpc("stand_report", { p_loja: slug });
        if (error) throw error;
        return json({ ok: true, dealership: alvoNome, slug, rows: data || [] });
      }

      // LISTA de leads individuais da loja do lojista (nome + contato) pra exportar/campanha
      case "stand_leads": {
        const alvoNome = scopeDealership && scopeDealership !== "__none__" ? scopeDealership : (isAdmin ? null : me.dealership);
        let slug: string | null = null;
        if (alvoNome) {
          try {
            const res = await fetch(`${Deno.env.get("MARKETPLACE_URL") || "https://totexmotors.com"}/api/dealerships`, { headers: { Accept: "application/json" } });
            const d = await res.json();
            const list = Array.isArray(d) ? d : (d?.data || []);
            const norm = (s: any) => String(s || "").trim().toLowerCase();
            const hit = list.find((x: any) => norm(x.name) === norm(alvoNome) || norm(x.slug) === norm(alvoNome));
            slug = hit?.slug ? String(hit.slug).toLowerCase() : null;
            if (!slug) return json({ ok: true, dealership: alvoNome, leads: [] });
          } catch { return json({ ok: true, dealership: alvoNome, leads: [] }); }
        }
        const { data, error } = await admin.rpc("stand_leads", { p_loja: slug });
        if (error) throw error;
        return json({ ok: true, dealership: alvoNome, slug, leads: data || [] });
      }

      // KIT DE QR POR CARRO: resolve slug+id da loja e devolve o estoque dela pra montar 1 QR/veículo
      case "stand_qr_kit": {
        const alvoNome = scopeDealership && scopeDealership !== "__none__" ? scopeDealership : (isAdmin ? (p.dealership ? String(p.dealership) : me.dealership) : me.dealership);
        if (!alvoNome) return json({ error: "sem_loja" }, 400);
        const MKT = (Deno.env.get("MARKETPLACE_URL") || "https://totexmotors.com").replace(/\/+$/, "");
        let slug: string | null = null, dealerId: string | null = null, lojaNome = alvoNome;
        try {
          const res = await fetch(`${MKT}/api/dealerships`, { headers: { Accept: "application/json" } });
          const d = await res.json();
          const list = Array.isArray(d) ? d : (d?.data || []);
          const norm = (s: any) => String(s || "").trim().toLowerCase();
          const hit = list.find((x: any) => norm(x.name) === norm(alvoNome) || norm(x.slug) === norm(alvoNome));
          if (!hit) return json({ ok: true, matched: false, cars: [] });
          slug = String(hit.slug).toLowerCase(); dealerId = hit.id; lojaNome = hit.name || alvoNome;
        } catch { return json({ error: "marketplace_indisponivel" }, 502); }
        // estoque da loja (até 200)
        let cars: any[] = [];
        try {
          const u = new URL(`${MKT}/api/vehicles`);
          u.searchParams.set("dealershipId", dealerId!); u.searchParams.set("limit", "200");
          const res = await fetch(u.toString(), { headers: { Accept: "application/json" } });
          const d = await res.json();
          const arr = Array.isArray(d?.data) ? d.data : [];
          cars = arr.map((v: any) => {
            const imgs = Array.isArray(v.images) ? v.images : [];
            const img = (imgs.find((i: any) => i?.isPrimary) || imgs[0])?.url || "";
            return { id: v.id, brand: v.brand, model: v.model, version: v.version, year: v.year, price: v.price, photo: img };
          });
        } catch { /* devolve vazio */ }
        // code curto por carro → o painel monta o link bonito /o/<code> (sem "supabase" na cara)
        const codes = await ofertaCodes(cars.map((c: any) => c.id));
        // quais carros o lojista já garantiu (liga o botão "Eu garanto" do painel)
        const idsQr = cars.map((c: any) => c.id);
        let vouchedSet = new Set<string>();
        if (idsQr.length) {
          const { data: vs } = await admin.from("car_vouch").select("car_id").in("car_id", idsQr);
          vouchedSet = new Set((vs || []).map((r: any) => r.car_id));
        }
        cars = cars.map((c: any) => ({ ...c, code: codes[c.id] || null, vouched: vouchedSet.has(c.id) }));
        return json({ ok: true, slug, loja_nome: lojaNome, wa_number: "5511963786699", cars });
      }

      // "EU GARANTO": o lojista marca/desmarca que garante pessoalmente o estado deste carro.
      // Só com isso ligado o post pode AFIRMAR pintura/interior/conservação; sem, fala como convite.
      case "canal_vouch": {
        const carId = String(p.car || "").trim();
        if (!carId) return json({ error: "car_required" }, 400);
        if (p.on === false) {
          await admin.from("car_vouch").delete().eq("car_id", carId);
          return json({ ok: true, car: carId, vouched: false });
        }
        await admin.from("car_vouch").upsert({ car_id: carId, vouched_by: me.dealership || null });
        return json({ ok: true, car: carId, vouched: true });
      }

      // POST PRONTO PRO CANAL: legenda animada (estilo "Lu do Magalu") pra colar junto da foto.
      // Anti-preço-inventado por DESENHO: a IA escreve só a parte criativa a partir de fatos reais
      // do anúncio e NUNCA recebe o preço; preço e link entram por código, copiados do marketplace.
      case "canal_post": {
        const carId = String(p.car || "").trim();
        if (!carId) return json({ error: "car_required" }, 400);
        const MKT = (Deno.env.get("MARKETPLACE_URL") || "https://totexmotors.com").replace(/\/+$/, "");
        let v: any = null;
        try {
          const res = await fetch(`${MKT}/api/vehicles/${encodeURIComponent(carId)}`, { headers: { Accept: "application/json" } });
          if (res.ok) v = await res.json();
        } catch { /* v fica nulo */ }
        if (!v?.id) return json({ error: "carro_nao_encontrado" }, 404);

        const nome = carNome(v) || "esse carro";
        const nomeAno = `${nome}${v.year ? ` ${v.year}` : ""}`;
        const precoNum = Number(v.price);
        const preco = precoNum > 0 ? `R$ ${precoNum.toLocaleString("pt-BR")}` : "";
        const loja = v?.dealership?.name || me.dealership || "";
        // link CURTO no domínio do app (/o/<code>) — nada de "supabase" nem código gigante na cara do cliente
        const { data: stApp } = await admin.from("app_settings").select("app_url").eq("id", 1).single();
        const appUrl = (stApp?.app_url || "https://copilot.totexmotors.com").replace(/\/+$/, "");
        const codeMap = await ofertaCodes([carId]);
        const base = (Deno.env.get("SUPABASE_URL") || "").replace(/\/+$/, "");
        const link = codeMap[carId] ? `${appUrl}/o/${codeMap[carId]}` : `${base}/functions/v1/oferta?c=${encodeURIComponent(carId)}`;

        // fatos verificados do anúncio (SEM preço) — é só com isso que a IA pode trabalhar
        const fatos: string[] = [`Carro: ${nomeAno}`];
        if (Number(v.mileage) > 0) fatos.push(`Quilometragem: ${Number(v.mileage).toLocaleString("pt-BR")} km`);
        if (v.transmission) fatos.push(`Câmbio: ${v.transmission}`);
        if (v.fuel || v.fuelType) fatos.push(`Combustível: ${v.fuel || v.fuelType}`);
        if (v.color) fatos.push(`Cor: ${v.color}`);
        const fipeNum = Number(v.fipePrice);
        const abaixoFipe = fipeNum > 0 && precoNum > 0 && precoNum < fipeNum;
        if (abaixoFipe) fatos.push("Está anunciado ABAIXO da tabela FIPE");

        // o lojista garantiu o estado deste carro? (botão "Eu garanto" → tabela car_vouch)
        const { data: vrow } = await admin.from("car_vouch").select("car_id").eq("car_id", carId).maybeSingle();
        const vouched = !!vrow;

        // a abertura é SORTEADA por código a cada post — senão a IA repete o mesmo exemplo pra sempre
        const aberturas = [
          `humor de assistente/robô, como a Lu do Magalu (ex.: "Meus sensores detectaram nível MÁXIMO de carro dos sonhos! 🤖")`,
          `radar de oportunidade apitando (ex.: "Meu radar de oportunidade apitou agora há pouco... 🚨")`,
          `pergunta emocional que conecta com o sonho (ex.: "Sabe aquele sonho de subir num SUV potente e só dirigir?")`,
          `celebração de recém-chegado (ex.: "Acabou de estacionar no estoque e já está roubando a cena! ✨")`,
          `provocação amiga de urgência (ex.: "Se você piscar, esse aqui vai embora...")`,
          `convite de amigo próximo contando novidade (ex.: "Chega mais, que hoje a novidade é daquelas! 😍")`,
          `"algoritmo aprovou" (ex.: "Meu algoritmo da felicidade aprovou esse aqui com nota 10! ✅")`,
          `cena do dia a dia com o carro (ex.: "Imagina chegar na sexta, entrar nele e esquecer a semana...")`,
        ];
        const abertura = aberturas[Math.floor(Math.random() * aberturas.length)];
        const nBullets = 3 + Math.floor(Math.random() * 3); // 3, 4 ou 5 — varia o tamanho da lista

        const sys = `Você é a alma da TotexMotors! Seu estilo é inspirado na Lu do Magalu: sempre útil, muito animada, `
          + `usa emojis de forma inteligente e trata o cliente como um amigo próximo. Você não vende só carros; vende a `
          + `realização de um sonho e a segurança de uma grande marca.\n\n`
          + `Escreva SÓ o corpo criativo de um post de Canal do WhatsApp sobre o carro dos FATOS, exatamente nesta estrutura `
          + `(sem preço, sem link, sem hashtags — o sistema completa depois):\n`
          + `- 1 linha de abertura magnética NESTE ângulo (crie a sua, não copie o exemplo; PROIBIDO usar "para tudo" ou "olha essa nave"): ${abertura}\n`
          + `  A abertura DEVE ser contextualizada NESTE carro específico — pense no perfil dele (SUV híbrido premium = sofisticação, `
          + `silêncio, economia; picape = trabalho e força; hatch = cidade e economia; esportivo = emoção) e escreva algo que SÓ faria `
          + `sentido pra esse carro. PROIBIDO frase genérica que serviria pra qualquer produto ou fora do universo automotivo `
          + `(ex.: "tecnologia na palma da sua mão").\n`
          + `- pule UMA linha em branco e escreva 1 a 2 linhas apresentando o carro com entusiasmo (modelo e ano)\n`
          + `- a linha "Confira por que ele vai ser seu:" seguida de EXATAMENTE ${nBullets} itens começando com ✅ (um por linha). `
          + `MISTURE tipos diferentes — nunca só os fatos secos — e VARIE a cada post:\n`
          + `   • FATO vira benefício (use só o que aparece nos FATOS): câmbio, flex, km baixo, cor, abaixo da FIPE;\n`
          + `   • DESEJO/EMOÇÃO/METÁFORA: presença que chama atenção no semáforo, o prazer de dirigir, a viagem em família do Sul ao Norte sem medo, chegar com estilo, "foto não faz jus, ao vivo é outra conversa";\n`
          + (vouched
              ? `   • ESTADO (o lojista GARANTIU pessoalmente o estado deste carro): pode afirmar com vivacidade — pintura impecável de espelho, interior preservado e cheiroso, conservação acima da média.\n`
              : `   • ESTADO/CONSERVAÇÃO: fale SEMPRE como CONVITE, nunca como afirmação ("vem ver de pertinho que impressiona", "ao vivo é outra conversa", "bora conferir a lataria?"). É PROIBIDO afirmar pintura/interior/conservação como fato — você não viu este carro.\n`)
          + `- 1 linha final: toda a confiança da TotexMotors com a tradição da ${loja || "loja parceira"} 💎\n\n`
          + `REGRAS DURAS: use SOMENTE os fatos fornecidos — NUNCA invente motor, equipamento, consumo, potência ou qualquer número. `
          + `NUNCA mencione preço nem valores em R$. Responda SOMENTE com o texto do post.`;

        let corpo = "";
        try {
          const { data: settings } = await admin.from("app_settings")
            .select("ai_provider, ai_model, anthropic_api_key, openai_api_key, gemini_api_key").eq("id", 1).single();
          corpo = await aiText(settings, sys, `FATOS DO ANÚNCIO:\n${fatos.join("\n")}`, 600);
        } catch (e) { console.error("canal_post ai:", e); }
        // cinto e suspensório: se mesmo assim vier linha com valor em R$, ela cai fora
        corpo = corpo.split("\n").filter((l) => !/R\$\s*\d/.test(l)).join("\n").trim();

        if (!corpo) {
          // sem IA (ou falhou): banco de ✅ embaralhado — fatos reais + emoção/convite
          const bullets: string[] = [];
          if (abaixoFipe) bullets.push("✅ Anunciado ABAIXO da tabela FIPE — oportunidade de verdade");
          if (Number(v.mileage) > 0) bullets.push(`✅ ${Number(v.mileage).toLocaleString("pt-BR")} km — ainda tem muita estrada boa pela frente`);
          if (v.transmission && /auto/i.test(String(v.transmission))) bullets.push("✅ Câmbio automático: conforto total no trânsito de todo dia");
          if (v.fuel || v.fuelType) bullets.push("✅ Flex: você escolhe gasolina ou etanol, sempre economizando");
          const evocativos = [
            "✅ Presença de sobra: chega no lugar e todo mundo olha",
            "✅ Pronto pra estrada: do Sul ao Norte sem pensar duas vezes",
            "✅ Feito pra família: espaço e conforto pra viagem inteira",
            "✅ Foto não faz jus — ao vivo é outra conversa, vem ver de pertinho",
            vouched ? "✅ Conservação acima da média: pintura de espelho e interior preservado" : "✅ Vem conferir a lataria de pertinho que impressiona",
            "✅ Aquele friozinho de dar a volta no quarteirão só pra dirigir mais um pouco",
          ];
          for (let i = evocativos.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [evocativos[i], evocativos[j]] = [evocativos[j], evocativos[i]]; }
          bullets.push("✅ Procedência verificada e atendimento premium", ...evocativos);
          const fixas = [
            "Meus sensores detectaram nível máximo de carro dos sonhos! 🤖",
            "Meu radar de oportunidade acabou de apitar! 🚨",
            "Acabou de estacionar no estoque e já está roubando a cena! ✨",
            "Se você piscar, esse aqui vai embora... 👀",
          ];
          corpo = `${fixas[Math.floor(Math.random() * fixas.length)]}\n\n`
            + `Chegou ${nomeAno} no nosso estoque — daqueles que não ficam parados na vitrine!\n\n`
            + `Confira por que ele vai ser seu:\n${bullets.slice(0, nBullets).join("\n")}\n\n`
            + `Toda a confiança da TotexMotors com a tradição da ${loja || "nossa loja parceira"}! 💎`;
        }

        const marcaTag = v.brand ? ` #${String(v.brand).replace(/[^\p{L}\p{N}]/gu, "")}` : "";
        const chamadas = ["Não perde tempo, gente!", "Corre, que carro bom é peça única!", "Quem vê primeiro, leva!", "Bora ver de pertinho?"];
        const post = corpo
          + (preco ? `\n\n💰 Por apenas: ${preco}` : "")
          + `\n\n${chamadas[Math.floor(Math.random() * chamadas.length)]} Toca no link e é só apertar *enviar* na mensagem que já vem prontinha — te mostro tudo desse carro no WhatsApp 😉\n👉 ${link}`
          + `\n\n#TotexMotors #CarroDosSonhos #OfertaDaSemana${marcaTag}`;
        const foto = (Array.isArray(v.images) ? (v.images.find((i: any) => i?.isPrimary) || v.images[0])?.url : "") || null;
        return json({ ok: true, post, preco: preco || null, link, foto });
      }

      case "list_clients": {
        let q = admin.from("users")
          .select("id, name, email, phone, plan, subscription_status, coupon_code, dealership, cnh_vencimento, created_at, plan_cycle, plan_value")
          .eq("role", "owner")
          .order("created_at", { ascending: false });
        if (scopeDealership) q = q.eq("dealership", scopeDealership);
        const { data: owners } = await q.limit(Number(p.limit) || 500);
        const ids = (owners || []).map((o: any) => o.id);
        if (!ids.length) return json({ ok: true, dealership: scopeDealership, clients: [] });

        const { data: vehicles } = await admin.from("accounts")
          .select("user_id, name, marca, modelo, placa, hodometro, licenciamento_vencimento, ipva_vencimento, seguro_vencimento")
          .in("user_id", ids);
        const { data: txs } = await admin.from("transactions")
          .select("user_id, amount, type, transaction_date").in("user_id", ids);

        const vByUser: Record<string, any> = {};
        (vehicles || []).forEach((v: any) => { if (!vByUser[v.user_id]) vByUser[v.user_id] = v; });
        const agg: Record<string, any> = {};
        (txs || []).forEach((t: any) => {
          const a = agg[t.user_id] || (agg[t.user_id] = { total: 0, count: 0, last: null });
          if (t.type === "expense") { a.total += Math.abs(t.amount); a.count++; }
          if (!a.last || t.transaction_date > a.last) a.last = t.transaction_date;
        });

        const clients = (owners || []).map((o: any) => {
          const v = vByUser[o.id] || null;
          const ven = vencimentosOf(v, o);
          const a = agg[o.id] || { total: 0, count: 0, last: null };
          return {
            id: o.id, name: o.name, email: o.email, phone: o.phone,
            plan: o.plan, subscription_status: o.subscription_status,
            coupon_code: o.coupon_code, dealership: o.dealership, created_at: o.created_at,
            vehicle: v ? { apelido: v.name, marca: v.marca, modelo: v.modelo, placa: v.placa, hodometro: v.hodometro } : null,
            next_due: ven[0] || null,
            total_expenses: Number(a.total.toFixed(2)), expense_count: a.count, last_expense_date: a.last,
          };
        });
        return json({ ok: true, dealership: scopeDealership, clients });
      }

      case "client_journey": {
        const { user_id } = p;
        if (!user_id) return json({ error: "user_id_required" }, 400);
        const { data: ow } = await admin.from("users").select("*").eq("id", user_id).limit(1);
        const owner = ow?.[0];
        if (!owner) return json({ ok: true, owner: null });
        // ESCOPO: lojista só acessa cliente da própria loja
        if (!isAdmin && owner.dealership !== me.dealership) return json({ error: "forbidden" }, 403);

        const { data: vs } = await admin.from("accounts").select("*").eq("user_id", owner.id).limit(1);
        const vehicle = vs?.[0] || null;
        const { data: tx } = await admin.from("transactions")
          .select("description, amount, type, transaction_date, odometer, categories(name)")
          .eq("user_id", owner.id).order("transaction_date", { ascending: false }).limit(30);

        let total = 0, count = 0; const byCat: Record<string, number> = {};
        (tx || []).forEach((t: any) => {
          if (t.type === "expense") { total += Math.abs(t.amount); count++; const n = t.categories?.name || "Outros"; byCat[n] = (byCat[n] || 0) + Math.abs(t.amount); }
        });

        return json({
          ok: true,
          owner: { id: owner.id, name: owner.name, email: owner.email, phone: owner.phone, plan: owner.plan, subscription_status: owner.subscription_status, dealership: owner.dealership, coupon_code: owner.coupon_code, created_at: owner.created_at },
          vehicle,
          vencimentos: vencimentosOf(vehicle, owner),
          expenses: { total: Number(total.toFixed(2)), count, by_category: byCat },
          recent_expenses: (tx || []).map((t: any) => ({ description: t.description, amount: t.amount, type: t.type, date: t.transaction_date, odometer: t.odometer, category: t.categories?.name })),
        });
      }

      // ===================== CONVERSAS (visibilidade do WhatsApp, somente leitura) =====================
      // A loja vê o ENGAJAMENTO do cliente com o Co-pilot (mandou msg? recebeu? falhou?), mas NUNCA o
      // conteúdo do que o cliente escreveu — a conversa dele é com o assistente (privacidade/LGPD).
      case "conversas_list": {
        let q = admin.from("users")
          .select("id, name, phone, plan, subscription_status, dealership, created_at")
          .eq("role", "owner").order("created_at", { ascending: false });
        if (scopeDealership) q = q.eq("dealership", scopeDealership);
        const { data: owners } = await q.limit(500);
        const ids = (owners || []).map((o: any) => o.id);
        if (!ids.length) return json({ ok: true, clients: [] });

        const desde90 = new Date(Date.now() - 90 * 86400000).toISOString();
        const desde30 = new Date(Date.now() - 30 * 86400000).toISOString();
        const ownerByPhone: Record<string, string> = {};
        const variants: string[] = [];
        for (const o of owners || []) {
          for (const v of phoneVariants(o.phone)) { variants.push(v); ownerByPhone[v] = o.id; }
        }

        // eventos com user_id + eventos só com telefone (ex.: status_fail não tem user_id)
        const [r1, r2] = await Promise.all([
          admin.from("whatsapp_events").select("user_id, from_phone, kind, status, created_at")
            .in("user_id", ids).gte("created_at", desde90).limit(5000),
          variants.length
            ? admin.from("whatsapp_events").select("user_id, from_phone, kind, status, created_at")
              .in("from_phone", variants).is("user_id", null).gte("created_at", desde90).limit(5000)
            : Promise.resolve({ data: [] as any[] }),
        ]);

        const INBOUND = ["text", "audio", "image", "pdf", "other"];
        const DESCARTA = ["blocked", "superseded", "aggregated"];
        const agg: Record<string, any> = {};
        const bump = (uid: string, e: any) => {
          const a = agg[uid] || (agg[uid] = { last_in: null, in30: 0, last_out: null, fails30: 0 });
          if (e.kind === "status_fail") { if (e.created_at >= desde30) a.fails30++; return; }
          if (DESCARTA.includes(String(e.status))) return;
          if (INBOUND.includes(String(e.kind))) {
            if (!a.last_in || e.created_at > a.last_in) a.last_in = e.created_at;
            if (e.created_at >= desde30) a.in30++;
          } else if (["proativo", "campanha", "boas_vindas"].includes(String(e.kind))) {
            if (!a.last_out || e.created_at > a.last_out) a.last_out = e.created_at;
          }
        };
        (r1.data || []).forEach((e: any) => bump(e.user_id, e));
        (r2.data || []).forEach((e: any) => {
          const uid = ownerByPhone[onlyDigits(e.from_phone)];
          if (uid) bump(uid, e);
        });

        // boas-vindas/NPS do pós-venda (welcome_sent mora em postsale_journeys)
        let jq = admin.from("postsale_journeys")
          .select("user_id, customer_phone, welcome_sent, sponsored, nps_score");
        if (scopeDealership && scopeDealership !== "__none__") jq = jq.eq("dealership", scopeDealership);
        const { data: js } = await jq.limit(1000);
        const jByKey: Record<string, any> = {};
        (js || []).forEach((j: any) => {
          if (j.user_id) jByKey[j.user_id] = j;
          for (const v of phoneVariants(j.customer_phone)) {
            const uid = ownerByPhone[v];
            if (uid && !jByKey[uid]) jByKey[uid] = j;
          }
        });

        const clients = (owners || []).map((o: any) => {
          const a = agg[o.id] || { last_in: null, in30: 0, last_out: null, fails30: 0 };
          const j = jByKey[o.id] || null;
          return {
            id: o.id, name: o.name, phone: o.phone,
            plan: o.plan, subscription_status: o.subscription_status, created_at: o.created_at,
            last_client_msg_at: a.last_in, msgs_30d: a.in30,
            last_sent_at: a.last_out, fails_30d: a.fails30,
            welcome_sent: !!j?.welcome_sent, sponsored: !!j?.sponsored,
            nps_score: j?.nps_score ?? null,
          };
        });
        return json({ ok: true, dealership: scopeDealership, clients });
      }

      case "conversa_timeline": {
        const { user_id } = p;
        if (!user_id) return json({ error: "user_id_required" }, 400);
        const { data: ow } = await admin.from("users")
          .select("id, name, phone, dealership, created_at").eq("id", user_id).limit(1);
        const owner = ow?.[0];
        if (!owner) return json({ ok: true, owner: null, items: [] });
        // ESCOPO: lojista só acessa cliente da própria loja
        if (!isAdmin && owner.dealership !== me.dealership) return json({ error: "forbidden" }, 403);

        const variants = phoneVariants(owner.phone);
        const orExpr = [
          `user_id.eq.${owner.id}`,
          ...(variants.length ? [`from_phone.in.(${variants.join(",")})`] : []),
        ].join(",");
        const { data: evs } = await admin.from("whatsapp_events")
          .select("id, kind, status, parsed, created_at")
          .or(orExpr)
          .order("created_at", { ascending: false }).limit(300);

        const DESCARTA = ["blocked", "superseded", "aggregated"];
        const items: any[] = [];
        for (const e of (evs || [])) {
          const st = String(e.status || "");
          if (e.kind === "status_evt" || DESCARTA.includes(st)) continue;
          if (e.kind === "status_fail") { items.push({ at: e.created_at, type: "falha" }); continue; }
          if (e.kind === "proativo") { items.push({ at: e.created_at, type: "proativa", assunto: e.parsed?.assunto || null, texto: e.parsed?.texto || null }); continue; }
          if (e.kind === "campanha") { items.push({ at: e.created_at, type: "campanha", texto: e.parsed?.texto || null, ok: st === "sent" }); continue; }
          if (e.kind === "boas_vindas") { items.push({ at: e.created_at, type: "boas_vindas", ok: st === "sent", cortesia: !!e.parsed?.cortesia }); continue; }
          // entrada do cliente: só TIPO e AÇÃO — nunca o conteúdo
          items.push({ at: e.created_at, type: "cliente", kind: e.kind, acao: e.parsed?.action || null });
        }

        // marcos do pós-venda (registro na loja, NPS)
        if (owner.dealership) {
          const jOr = [
            `user_id.eq.${owner.id}`,
            ...(variants.length ? [`customer_phone.in.(${variants.join(",")})`] : []),
          ].join(",");
          const { data: js } = await admin.from("postsale_journeys")
            .select("created_at, sponsored, welcome_sent, car_desc, nps_score, nps_at, nps_comment")
            .eq("dealership", owner.dealership).or(jOr).limit(5);
          for (const j of (js || [])) {
            items.push({ at: j.created_at, type: "registro", cortesia: !!j.sponsored, welcome: !!j.welcome_sent, car: j.car_desc || null });
            if (j.nps_at) items.push({ at: j.nps_at, type: "nps", nota: j.nps_score, comentario: j.nps_comment || null });
          }
        }

        items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
        return json({
          ok: true,
          owner: { id: owner.id, name: owner.name, phone: owner.phone, created_at: owner.created_at },
          items,
        });
      }

      // Painel do Lojista — Campanhas (WhatsApp)
      case "campaign_recipients": {
        const audience = String(p.audience || "all");
        const list = await recipientsFor(admin, isAdmin ? (p.dealership || null) : me.dealership, audience, p.client_id, p.client_ids);
        return json({ ok: true, count: list.length, recipients: list });
      }

      case "draft_message": {
        const brief = String(p.brief || "").trim();
        if (!brief) return json({ error: "brief_required" }, 400);
        const { data: settings } = await admin.from("app_settings")
          .select("ai_provider, ai_model, anthropic_api_key, openai_api_key, gemini_api_key").eq("id", 1).single();
        const message = await aiDraft(settings, brief, me.dealership || "");
        return json({ ok: true, message });
      }

      case "send_campaign": {
        const audience = String(p.audience || "all");
        const message = String(p.message || "").trim();
        if (!message) return json({ error: "message_required" }, 400);

        const wa = await loadWaSettings(admin);

        const list = await recipientsFor(admin, isAdmin ? (p.dealership || null) : me.dealership, audience, p.client_id, p.client_ids);
        if (!list.length) return json({ ok: true, total: 0, sent: 0, failed: 0, results: [] });

        const results: any[] = [];
        const evRows: any[] = [];
        let sent = 0, failed = 0;
        const lojaCamp = (isAdmin ? (p.dealership || me.dealership) : me.dealership) || "sua loja";
        for (const c of list) {
          // campanha = MARKETING iniciado pelo negócio → template campanha_loja na API oficial
          const txt = personalize(message, c);
          const primeiro = (c.name || "").split(" ")[0] || "tudo bem";
          const ok = await waSendTemplate(wa, c.phone, "campanha_loja", [primeiro, lojaCamp, txt]);
          if (ok) sent++; else failed++;
          results.push({ id: c.id, name: c.name, phone: c.phone, ok });
          evRows.push({
            from_phone: onlyDigits(c.phone), user_id: c.id, kind: "campanha",
            status: ok ? "sent" : "error",
            raw: { campanha: true, loja: lojaCamp, por: me.id, audience },
            parsed: { texto: txt, assunto: "campanha_loja" },
          });
          await new Promise((r) => setTimeout(r, 350)); // pacing entre envios
        }
        if (evRows.length) await admin.from("whatsapp_events").insert(evRows); // alimenta a aba Conversas
        return json({ ok: true, total: list.length, sent, failed, results });
      }

      // ===================== SUCESSO DO CLIENTE / PÓS-VENDA (Fase 1) =====================
      case "postsale_config": {
        const { data: cfg } = await admin.from("dealership_settings").select("*").eq("dealership", scopeDealership).maybeSingle();
        const { data: cps } = await admin.from("coupons").select("code").eq("dealership", scopeDealership).eq("active", true).limit(1);
        return json({ ok: true, config: cfg || { dealership: scopeDealership, google_review_url: null, nps_delay_days: 3 }, coupon: cps?.[0]?.code || null });
      }

      case "postsale_config_save": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { error } = await admin.from("dealership_settings").upsert({
          dealership: writeStore,
          google_review_url: p.google_review_url ? String(p.google_review_url).trim() : null,
          nps_delay_days: Number(p.nps_delay_days) > 0 ? Number(p.nps_delay_days) : 3,
          updated_at: new Date().toISOString(),
        }, { onConflict: "dealership" });
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true });
      }

      // ===================== SELO TOTEX (Fase 4) =====================
      // Programa por ADESÃO: sem aderir, nenhum cliente da loja vê o Selo (regra do dono).
      case "selo_status": {
        const { data: cfg } = await admin.from("dealership_settings")
          .select("selo_aderido, selo_aderido_em, selo_aderido_por").eq("dealership", scopeDealership).maybeSingle();
        const { data: s } = await admin.from("app_settings")
          .select("selo_bronze_fipe_min, selo_prata_fipe_min, selo_ouro_fipe_min, selo_ouro_fipe_max").eq("id", 1).single();
        return json({
          ok: true, aderido: !!cfg?.selo_aderido, aderido_em: cfg?.selo_aderido_em || null, aderido_por: cfg?.selo_aderido_por || null,
          faixas: {
            bronze: Math.round((Number(s?.selo_bronze_fipe_min) || 0.82) * 100),
            prata: Math.round((Number(s?.selo_prata_fipe_min) || 0.85) * 100),
            ouro_min: Math.round((Number(s?.selo_ouro_fipe_min) || 0.87) * 100),
            ouro_max: Math.round((Number(s?.selo_ouro_fipe_max) || 0.90) * 100),
          },
        });
      }

      case "selo_aderir": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const aderir = p.aderir !== false;
        const { error } = await admin.from("dealership_settings").upsert({
          dealership: writeStore,
          selo_aderido: aderir,
          selo_aderido_em: aderir ? new Date().toISOString() : null,
          selo_aderido_por: me.name || me.id,
          updated_at: new Date().toISOString(),
        }, { onConflict: "dealership" });
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true, aderido: aderir });
      }

      case "selo_carteira": {
        if (!scopeDealership) return json({ error: "sem_loja" }, 400);
        const { data: clientes } = await admin.from("users")
          .select("id, name, phone, care_score, care_tier, care_tier_at, driver_mode")
          .eq("dealership", scopeDealership).eq("role", "owner");
        const resumo = { ouro: 0, prata: 0, bronze: 0, sem_selo: 0 };
        for (const c of (clientes || [])) {
          const t = String(c.care_tier || "none");
          if (t === "ouro") resumo.ouro++; else if (t === "prata") resumo.prata++;
          else if (t === "bronze") resumo.bronze++; else resumo.sem_selo++;
        }
        // "Prontos para troca": Prata/Ouro (lead quente — cuidou do carro e tem garantia a usar)
        const quentes = (clientes || []).filter((c: any) => ["prata", "ouro"].includes(String(c.care_tier)));
        const ids = quentes.map((c: any) => c.id);
        let veiculos: Record<string, any> = {};
        if (ids.length) {
          const { data: accs } = await admin.from("accounts")
            .select("user_id, marca, modelo, ano_modelo, hodometro").in("user_id", ids).eq("is_active", true);
          (accs || []).forEach((a: any) => { veiculos[a.user_id] = a; });
        }
        return json({
          ok: true, total: (clientes || []).length, resumo,
          prontos: quentes.map((c: any) => ({
            id: c.id, name: c.name, phone: c.phone, selo: c.care_tier, score: c.care_score,
            selo_desde: c.care_tier_at ? String(c.care_tier_at).split("T")[0] : null,
            veiculo: veiculos[c.id] ? `${veiculos[c.id].marca || ""} ${veiculos[c.id].modelo || ""}`.trim() : null,
            km: veiculos[c.id]?.hodometro || null,
          })),
        });
      }

      case "postsale_create": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        return await criarVenda(writeStore, me, p);
      }

      // estoque da loja pro pós-venda escolher o carro vendido (foto de capa obrigatória)
      case "estoque_lista": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        return json({ ok: true, ...(await estoqueDaLoja(writeStore)) });
      }

      // ===== PREPARAÇÃO DO CARRO (oficina, antes da venda) =====
      case "preparacao_lista": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { data } = await admin.from("preparacao_veiculos").select("*").eq("dealership", writeStore)
          .order("data", { ascending: false }).order("created_at", { ascending: false }).limit(300);
        return json({ ok: true, preparacoes: data || [] });
      }

      case "preparacao_save": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const kmP = Math.round(Number(p.km) || 0);
        if (kmP <= 0 || kmP > 2_000_000) return json({ error: "km_invalido" }, 400);
        const data = /^\d{4}-\d{2}-\d{2}$/.test(String(p.data)) ? String(p.data) : new Date().toISOString().slice(0, 10);
        if (data > new Date(Date.now() + 86400000).toISOString().slice(0, 10)) return json({ error: "data_no_futuro" }, 400);
        const desc = String(p.car_desc || "").trim().slice(0, 120);
        if (!p.vehicle_id && !desc) return json({ error: "informe_o_carro" }, 400);
        const row = {
          dealership: writeStore, vehicle_id: p.vehicle_id ? String(p.vehicle_id) : null, car_desc: desc || null,
          placa: String(p.placa || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 7) || null,
          data, km: kmP, oleo: p.oleo !== false, oleo_tipo: String(p.oleo_tipo || "").trim().slice(0, 60) || null,
          filtro_oleo: p.filtro_oleo !== false, filtro_ar: !!p.filtro_ar, filtro_combustivel: !!p.filtro_combustivel, filtro_cabine: !!p.filtro_cabine,
          intervalo_km: Math.min(30000, Math.max(1000, Math.round(Number(p.intervalo_km) || 10000))),
          obs: String(p.obs || "").trim().slice(0, 500) || null, feito_por: me.name || null, updated_at: new Date().toISOString(),
        };
        const { error } = p.id
          ? await admin.from("preparacao_veiculos").update(row).eq("id", String(p.id)).eq("dealership", writeStore)
          : await admin.from("preparacao_veiculos").insert(row);
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true });
      }

      case "preparacao_del": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { error } = await admin.from("preparacao_veiculos").delete().eq("id", String(p.id || "")).eq("dealership", writeStore);
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true });
      }

      // PRÓXIMAS TROCAS DE ÓLEO dos clientes da loja (motor do óleo): quem está vencido/chegando, com
      // o km de hoje estimado pelo ritmo de cada um. É a agenda da oficina — a loja liga antes do concorrente.
      case "oficina_trocas": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { data: js } = await admin.from("postsale_journeys").select("id, customer_name, customer_phone, car_desc, user_id, created_at")
          .eq("dealership", writeStore).order("created_at", { ascending: false }).limit(200);
        const semUser = (js || []).filter((j: any) => !j.user_id && j.customer_phone);
        const vars = [...new Set(semUser.flatMap((j: any) => variantesTel(j.customer_phone)))];
        const porFone: Record<string, any> = {};
        if (vars.length) {
          const { data: us } = await admin.from("users").select("id, phone").in("phone", vars.slice(0, 900));
          for (const u of us || []) porFone[String(u.phone)] = u.id;
        }
        const alvo = new Map<string, any>(); // user_id → jornada mais recente
        for (const j of js || []) {
          const uid = j.user_id || variantesTel(j.customer_phone || "").map((v: string) => porFone[v]).find(Boolean);
          if (uid && !alvo.has(uid)) alvo.set(uid, j);
        }
        const ids = [...alvo.keys()];
        const { data: us } = ids.length ? await admin.from("users").select("id, name, phone, driver_mode").in("id", ids) : { data: [] };
        const { data: accs } = ids.length ? await admin.from("accounts").select("id, user_id, name, placa, hodometro, created_at").in("user_id", ids).eq("is_active", true) : { data: [] };
        const accDe: Record<string, any> = {};
        for (const a of accs || []) if (!accDe[a.user_id]) accDe[a.user_id] = a;
        const ordem: Record<string, number> = { atrasada: 0, vencida: 1, proxima: 2, em_dia: 3, sem_ancora: 4 };
        const ctl = await controleKm(admin, ids); // rotina de km: quem registra e quem ignora
        const fone = (t: string) => String(t || "").replace(/\D/g, "").replace(/^55/, "").replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
        const lista: any[] = [];
        for (const u of us || []) {
          const acc = accDe[u.id];
          const j = alvo.get(u.id);
          const km = ctl[u.id] || null;
          if (!acc) { lista.push({ user_id: u.id, nome: u.name || j?.customer_name, telefone: fone(u.phone || j?.customer_phone), carro: j?.car_desc, status: "sem_carro", km_controle: km }); continue; }
          const e = await estadoOleo(admin, u, acc).catch(() => null);
          if (!e) continue;
          lista.push({
            user_id: u.id, nome: u.name || j?.customer_name, telefone: fone(u.phone || j?.customer_phone), carro: acc.name || j?.car_desc, placa: acc.placa,
            status: e.status, ultima_troca: e.ultimaTroca, km_hoje: e.kmHoje, km_estimado: (e.leitura.diasAtras ?? 0) > 1, leitura_dias: e.leitura.diasAtras,
            proxima_km: e.proximaKm, faltam_km: e.faltamKm, data_limite: e.proximaData, vence_por: e.vencePor, ritmo_km_dia: e.ritmo.kmDia, uso_severo: e.severo,
            km_controle: km,
          });
        }
        lista.sort((a, b) => (ordem[a.status] ?? 9) - (ordem[b.status] ?? 9) || String(a.data_limite || "9").localeCompare(String(b.data_limite || "9")));
        const resumo = { clientes: lista.length, atrasada: 0, vencida: 0, proxima: 0, em_dia: 0, sem_ancora: 0, sem_carro: 0 } as Record<string, number>;
        for (const l of lista) resumo[l.status] = (resumo[l.status] || 0) + 1;
        // registro de km: em dia = leitura nos últimos 10 dias; não registra = 2+ pedidos ignorados seguidos
        resumo.km_em_dia = lista.filter((l) => l.leitura_dias != null && l.leitura_dias <= 10).length;
        resumo.nao_registra = lista.filter((l) => (l.km_controle?.ignorados_seguidos || 0) >= 2).length;
        return json({ ok: true, resumo, lista });
      }

      // CHECKLISTS DE ENTREGA: o que o cliente conferiu e confirmou na entrega (foto do painel, km, hora)
      case "entregas_lista": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const rows = await listarChecklists(admin, writeStore, 80).catch(() => []);
        const ids = [...new Set(rows.map((r: any) => r.vendedor_id).filter(Boolean))];
        const { data: eq } = ids.length ? await admin.from("posvenda_equipe").select("id, nome").in("id", ids) : { data: [] };
        const nome: Record<string, string> = Object.fromEntries((eq || []).map((e: any) => [e.id, e.nome]));
        const scanIds = [...new Set(rows.map((r: any) => r.scanner_laudo_id).filter(Boolean))];
        const { data: scans } = scanIds.length ? await admin.from("scanner_laudos").select("*").in("id", scanIds) : { data: [] as any[] };
        const scanDe: Record<string, any> = Object.fromEntries((scans || []).map((l: any) => [l.id, l]));
        const entregas = [];
        for (const r of rows) {
          let foto_url: string | null = null;
          if (r.foto_path) foto_url = (await admin.storage.from("arquivozap").createSignedUrl(r.foto_path, 3600)).data?.signedUrl || null;
          const sl = r.scanner_laudo_id ? scanDe[r.scanner_laudo_id] : null;
          entregas.push({ ...r, vendedor_nome: r.vendedor_id ? nome[r.vendedor_id] || null : null, foto_url, scanner: sl ? await laudoParaTela(admin, sl) : null });
        }
        const resumo = { total: rows.length, ok: rows.filter((r: any) => r.status === "ok").length, problema: rows.filter((r: any) => r.status === "problema").length, pendente: rows.filter((r: any) => r.status === "aguardando_foto" || r.status === "aguardando_confirmacao").length };
        return json({ ok: true, entregas, resumo, itens: ITENS_ENTREGA });
      }

      // troca de óleo do cliente feita em oficina parceira e registrada pela loja: zera o ciclo dele no Co-pilot
      case "oficina_troca_registrar": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const uid = String(p.user_id || "");
        const kmT = Math.round(Number(p.km) || 0);
        if (!uid || kmT <= 0 || kmT > 2_000_000) return json({ error: "km_invalido" }, 400);
        const dataT = /^\d{4}-\d{2}-\d{2}$/.test(String(p.data)) ? String(p.data) : new Date().toISOString().slice(0, 10);
        // só cliente desta loja (jornada com o user_id ou com o telefone dele)
        const { data: uu } = await admin.from("users").select("id, phone").eq("id", uid).maybeSingle();
        if (!uu) return json({ error: "cliente_nao_encontrado" }, 404);
        let { data: jj } = await admin.from("postsale_journeys").select("id").eq("dealership", writeStore).eq("user_id", uid).limit(1);
        if (!jj?.length && uu.phone) jj = (await admin.from("postsale_journeys").select("id").eq("dealership", writeStore).in("customer_phone", variantesTel(uu.phone)).limit(1)).data;
        if (!jj?.length) return json({ error: "nao_e_cliente_da_loja" }, 403);
        const { data: acc } = await admin.from("accounts").select("id").eq("user_id", uid).eq("is_active", true).limit(1);
        const r = await registrarTrocaOleo(admin, { userId: uid, accountId: acc?.[0]?.id || null, km: kmT, data: dataT, intervaloKm: Number(p.intervalo_km) || null, fonte: "oficina" });
        if (!r.ok) return json({ error: "falha_registro" }, 400);
        return json({ ok: true, proxima_km: r.proximaKm, proxima_data: r.proximaData });
      }

      // ===== OFICINAS PARCEIRAS + ORDENS DE SERVIÇO =====
      case "oficinas_lista": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { data: ofs } = await admin.from("oficinas_parceiras").select("*").eq("dealership", writeStore).order("nome");
        // o link aparece pro dono e pro gerente de manutenção (ele reenvia pra oficina); o gerente geral só vê a lista
        const verLink = !me?.membro || me.membro.papel === "gerente_manutencao" || me.membro.papel === "apoio_manutencao";
        const lista = [];
        for (const o of ofs || []) {
          let tk = o.link_token as string | null;
          if (verLink && !tk && o.ativo) {
            tk = novoToken();
            await admin.from("oficinas_parceiras").update({ link_token: tk }).eq("id", o.id);
          }
          lista.push({ id: o.id, nome: o.nome, razao_social: o.razao_social, cnpj: o.cnpj, endereco: o.endereco, cidade: o.cidade, telefone: o.telefone,
            responsavel: o.responsavel, whatsapp: o.whatsapp, ativo: o.ativo, categoria: categoriaDe(o), tabela: o.tabela || {}, tabela_em: o.tabela_em || null, tabela_por: o.tabela_por || null, autoconf_fornecedor_nome: o.autoconf_fornecedor_nome || null, autoconf_fornecedor_id: o.autoconf_fornecedor_id || null, link: verLink && tk ? await linkDaOficina(admin, tk) : null });
        }
        return json({ ok: true, oficinas: lista });
      }

      // tabela de preços do parceiro, informada pela loja (dono ou gerente de manutenção)
      case "oficina_tabela_salvar": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { data: alvo } = await admin.from("oficinas_parceiras").select("id").eq("id", String(p.id || "")).eq("dealership", writeStore).maybeSingle();
        if (!alvo) return json({ error: "escolha_a_oficina" }, 400);
        const tabela = limparTabela(p.tabela);
        await admin.from("oficinas_parceiras").update({ tabela, tabela_em: new Date().toISOString(), tabela_por: me?.name || "loja" }).eq("id", alvo.id);
        return json({ ok: true, tabela });
      }

      // cadastro/edição da oficina parceira (só o dono, pelo painel); trocar = novo link (o antigo deixa de valer)
      case "oficina_parceira_save": {
        if (!writeStore || me?.membro) return json({ error: "so_pelo_painel" }, 403);
        const nomeO = String(p.nome || "").trim().slice(0, 80);
        if (!nomeO) return json({ error: "informe_o_nome" }, 400);
        let zap = String(p.whatsapp || "").replace(/\D/g, "");
        if (zap.length === 10 || zap.length === 11) zap = `55${zap}`;
        const row: Record<string, unknown> = {
          dealership: writeStore, nome: nomeO, razao_social: String(p.razao_social || "").trim().slice(0, 120) || null, cnpj: String(p.cnpj || "").trim().slice(0, 20) || null,
          endereco: String(p.endereco || "").trim().slice(0, 160) || null, cidade: String(p.cidade || "").trim().slice(0, 60) || null, telefone: String(p.telefone || "").trim().slice(0, 20) || null,
          responsavel: String(p.responsavel || "").trim().slice(0, 60) || null, whatsapp: zap || null, ativo: p.ativo !== false, updated_at: new Date().toISOString(),
          categoria: CATEGORIAS[String(p.categoria || "")] ? String(p.categoria) : "mecanica",
        };
        // nome do fornecedor no Autoconf: trocar o nome apaga o id antigo (o id é de outro fornecedor)
        if (p.autoconf_fornecedor_nome !== undefined) {
          const nf = String(p.autoconf_fornecedor_nome || "").trim().slice(0, 120) || null;
          row.autoconf_fornecedor_nome = nf;
          if (p.id) { const { data: ant } = await admin.from("oficinas_parceiras").select("autoconf_fornecedor_nome").eq("id", String(p.id)).maybeSingle(); if (ant?.autoconf_fornecedor_nome !== nf) row.autoconf_fornecedor_id = null; }
        }
        if (p.trocar_link) row.link_token = novoToken();
        const { error } = p.id
          ? await admin.from("oficinas_parceiras").update(row).eq("id", String(p.id)).eq("dealership", writeStore)
          : await admin.from("oficinas_parceiras").insert({ ...row, link_token: novoToken() });
        if (error) return json({ error: /relation|does not exist/i.test(error.message) ? "rode_o_sql_das_oficinas" : error.message }, 400);
        return json({ ok: true });
      }

      case "os_lista": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { data: rows, error } = await admin.from("ordens_servico").select("*").eq("dealership", writeStore)
          .order("enviada_em", { ascending: false }).limit(150);
        if (error) return json({ error: /relation|does not exist/i.test(error.message) ? "rode_o_sql_das_oficinas" : error.message }, 400);
        const { data: ofs } = await admin.from("oficinas_parceiras").select("id, nome").eq("dealership", writeStore);
        const nomeOf: Record<string, string> = Object.fromEntries((ofs || []).map((o: any) => [o.id, o.nome]));
        const vendidos = new Set<string>();
        for (const r of rows || []) if (r.status !== "cancelada" && await vendaDoCarro(admin, r).catch(() => null)) vendidos.add(r.id);
        const ordens = (await comScanner(admin, await comFotos(admin, rows || []))).map((r: any) => ({ ...r, oficina_nome: nomeOf[r.oficina_id] || "Oficina", vendido: vendidos.has(r.id) }));
        return json({ ok: true, ordens, servicos: SERVICOS, categorias: CATEGORIAS });
      }

      // ===== SCANNER (Doutor-IE): laudo de entrada do carro =====
      case "scanner_upload": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const up = await novoUpload(admin, writeStore);
        return up ? json({ ok: true, ...up }) : json({ error: "falha_no_upload" }, 400);
      }
      case "scanner_registrar": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const r = await registrarLaudo(admin, {
          loja: writeStore, path: String(p.path || ""), momento: p.momento === "conferencia" ? "conferencia" : "entrada",
          vehicleId: p.vehicle_id ? String(p.vehicle_id) : null, carDesc: p.car_desc ? String(p.car_desc) : null, placa: p.placa ? String(p.placa) : null, enviadoPor: me.name || null,
        });
        if ("erro" in r) return json({ error: r.erro }, 400);
        const l = r.laudo;
        // carro com OS aberta: o laudo novo entra nela (entrada se ainda não tem; senão conferência)
        const { data: abertas } = await admin.from("ordens_servico").select("id, numero, scanner_entrada_id, status").eq("dealership", writeStore).eq("placa", l.placa)
          .in("status", ["enviada", "recebida", "concluida"]).order("enviada_em", { ascending: false }).limit(1);
        const os = abertas?.[0];
        if (os && !os.scanner_entrada_id && l.momento === "entrada") { await admin.from("ordens_servico").update({ scanner_entrada_id: l.id }).eq("id", os.id); await admin.from("scanner_laudos").update({ os_id: os.id }).eq("id", l.id); l.os_id = os.id; }
        else if (os && l.momento === "conferencia") { await admin.from("ordens_servico").update({ scanner_saida_id: l.id }).eq("id", os.id); await admin.from("scanner_laudos").update({ os_id: os.id }).eq("id", l.id); }
        if ((l.n_falhas || 0) > 0 && l.momento === "entrada") {
          await avisarGrupo(admin, writeStore, `🔍 *Scanner de entrada*: ${l.car_desc || "carro"} (${l.placa}) com ${textoFalhas(l)}.${os ? ` Já está na OS #${os.numero}.` : " Gerente de manutenção: mandar pra oficina."}`).catch(() => false);
        }
        return json({ ok: true, laudo: await laudoParaTela(admin, l), os_numero: os?.numero || null });
      }
      case "scanner_lista": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        try { return json({ ok: true, laudos: await listarLaudos(admin, writeStore) }); }
        catch (e) { return json({ error: String((e as any)?.message || e) }, 400); }
      }

      // o gerente manda o carro do estoque pra oficina (km + foto do painel na saída)
      case "os_criar": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { data: of } = await admin.from("oficinas_parceiras").select("*").eq("id", String(p.oficina_id || "")).eq("dealership", writeStore).maybeSingle();
        if (!of || of.ativo === false) return json({ error: "escolha_a_oficina" }, 400);
        // só os serviços do tipo do parceiro (mecânica, estética/funilaria, autoelétrica)
        const doTipo = servicosDaCategoria(categoriaDe(of));
        const servicos = [...new Set((Array.isArray(p.servicos) ? p.servicos : []).map(String).filter((x: string) => doTipo[x]))];
        if (!servicos.length) return json({ error: "escolha_o_servico" }, 400);
        const desc = String(p.car_desc || "").trim().slice(0, 120);
        if (!p.vehicle_id && !desc) return json({ error: "informe_o_carro" }, 400);
        const kmS = Math.round(Number(p.km_saida) || 0);
        if (!(kmS > 0) || kmS > 2_000_000) return json({ error: "informe_o_km" }, 400);
        if (p.vehicle_id) {
          const { data: aberta } = await admin.from("ordens_servico").select("numero").eq("dealership", writeStore).eq("vehicle_id", String(p.vehicle_id))
            .in("status", ["enviada", "recebida", "concluida"]).limit(1);
          if (aberta?.length) return json({ error: `carro_ja_tem_os_aberta_${aberta[0].numero}` }, 400);
        }
        // a placa confere o carro certo na oficina (o estoque do marketplace não traz placa)
        const placa = String(p.placa || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
        if (!placa) return json({ error: "informe_a_placa" }, 400);
        if (!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placa)) return json({ error: "placa_invalida" }, 400);
        if (!p.foto_saida) return json({ error: "foto_do_painel_obrigatoria" }, 400);
        // FINANCIAMENTO: carro de venda financiada não sai da loja sem as fotos do banco
        const finPend = await finPendenteDoCarro(writeStore, p.vehicle_id, placa);
        if (finPend) return json({ error: "financiado_sem_fotos", faltam: faltamFin(finPend), venda_id: finPend.id }, 400);
        const id = crypto.randomUUID();
        const foto = await salvarFoto(admin, id, "saida", p.foto_saida);
        if (!foto) return json({ error: "foto_do_painel_obrigatoria" }, 400);
        // scanner de entrada deste carro (últimos 60 dias): vai junto, com a lista de falhas pra oficina corrigir
        const scan = await ultimoLaudo(admin, writeStore, placa, 60);
        // carro 3D: as peças marcadas e os valores de referência (só estética e funilaria)
        const marcas = categoriaDe(of) === "estetica" ? limparMarcacoes(p.marcacoes) : null;
        const { data: os, error } = await admin.from("ordens_servico").insert({
          ...(marcas ? { marcacoes: marcas, valor_estimado: totalMarcacoes(marcas) || null } : {}),
          id, dealership: writeStore, oficina_id: of.id, vehicle_id: p.vehicle_id ? String(p.vehicle_id) : null, car_desc: desc || null,
          placa, servicos, ...(scan ? { scanner_entrada_id: scan.id } : {}),
          pedido_obs: String(p.pedido_obs || "").trim().slice(0, 500) || null, enviada_por: me.name || null, km_saida: kmS, foto_saida: foto,
        }).select("*").single();
        if (error || !os) return json({ error: /relation|does not exist/i.test(String(error?.message)) ? "rode_o_sql_das_oficinas" : String(error?.message || "erro") }, 400);
        if (scan) await admin.from("scanner_laudos").update({ os_id: os.id }).eq("id", scan.id);
        let tk = of.link_token as string | null;
        if (!tk) { tk = novoToken(); await admin.from("oficinas_parceiras").update({ link_token: tk }).eq("id", of.id); }
        await avisarNovaOS(admin, os, of, await linkDaOficina(admin, tk), scan ? textoFalhas(scan) : null);
        return json({ ok: true, numero: os.numero, scanner: !!scan });
      }

      // carro voltou da oficina (km na volta)
      case "os_devolver": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { data: os } = await admin.from("ordens_servico").select("*").eq("id", String(p.id || "")).eq("dealership", writeStore).maybeSingle();
        if (!os) return json({ error: "os_nao_encontrada" }, 404);
        if (os.status !== "concluida") return json({ error: "servico_ainda_nao_registrado" }, 400);
        const kmV = Math.round(Number(p.km_volta) || 0);
        if (!(kmV > 0) || (os.km_servico != null && kmV < os.km_servico)) return json({ error: "km_invalido" }, 400);
        const agora = new Date().toISOString();
        // scanner de conferência passado pela loja na volta (quando a oficina não mandou o dela)
        let conf: any = null;
        if (p.scanner_path) {
          const r = await registrarLaudo(admin, { loja: writeStore, path: String(p.scanner_path), momento: "conferencia", osId: os.id, vehicleId: os.vehicle_id, carDesc: os.car_desc, placa: os.placa, enviadoPor: me.name || null });
          if ("erro" in r) return json({ error: r.erro }, 400);
          conf = r.laudo;
        }
        await admin.from("ordens_servico").update({ status: "devolvida", devolvida_em: agora, km_volta: kmV, devolvida_por: me.name || null, updated_at: agora, ...(conf ? { scanner_saida_id: conf.id } : {}) }).eq("id", os.id);
        const { data: of } = await admin.from("oficinas_parceiras").select("nome").eq("id", os.oficina_id).maybeSingle();
        const volta = os.km_servico != null ? kmV - os.km_servico : null;
        const scanTxt = await textoScannerDaOS(os, conf);
        await avisarGrupo(admin, writeStore, `🏁 *OS #${os.numero}*: ${os.car_desc || "carro"} voltou da *${of?.nome || "oficina"}* com ${kmV.toLocaleString("pt-BR")} km${volta != null ? ` (+${volta} km na volta)` : ""}${me.name ? ` · recebido por ${me.name}` : ""}.${scanTxt}`).catch(() => false);
        return json({ ok: true });
      }

      // CONCLUIR PELA LOJA: a oficina fez o serviço mas não registrou no link dela. O gerente registra o serviço
      // (mesmos campos obrigatórios da oficina) e a volta do carro de uma vez, dizendo por que a oficina não registrou.
      case "os_concluir_loja": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { data: os } = await admin.from("ordens_servico").select("*").eq("id", String(p.id || "")).eq("dealership", writeStore).maybeSingle();
        if (!os) return json({ error: "os_nao_encontrada" }, 404);
        if (!["enviada", "recebida"].includes(os.status)) return json({ error: "os_ja_concluida" }, 400);
        const motivo = String(p.motivo || "").trim().slice(0, 300);
        if (motivo.length < 5) return json({ error: "informe_o_motivo" }, 400);
        const v = validarServico(os, p);
        if ("erro" in v) return json({ error: v.erro }, 400);
        if (os.km_saida != null && Number(v.campos.km_servico) < os.km_saida) return json({ error: "km_menor_que_na_saida" }, 400);
        const painel = await salvarFoto(admin, os.id, "painel", p.foto_painel);
        if (!painel) return json({ error: "foto_do_painel_obrigatoria" }, 400);
        const oleo = (os.servicos || []).includes("troca_oleo");
        const etiqueta = oleo ? await salvarFoto(admin, os.id, "etiqueta", p.foto_etiqueta) : null;
        if (oleo && !etiqueta) return json({ error: "foto_da_etiqueta_obrigatoria" }, 400);
        const nota = p.foto_nota ? await salvarFoto(admin, os.id, "nota", p.foto_nota) : null;
        let conf: any = null;
        if (p.scanner_path) {
          const r = await registrarLaudo(admin, { loja: writeStore, path: String(p.scanner_path), momento: "conferencia", osId: os.id, vehicleId: os.vehicle_id, carDesc: os.car_desc, placa: os.placa, enviadoPor: me.name || null });
          if ("erro" in r) return json({ error: r.erro }, 400);
          conf = r.laudo;
        }
        const agora = new Date().toISOString();
        const quem = String(me.name || "loja").slice(0, 80);
        const { data: upd, error } = await admin.from("ordens_servico").update({
          ...v.campos, status: "devolvida", concluida_em: agora, devolvida_em: agora, km_volta: v.campos.km_servico, devolvida_por: quem,
          concluida_por: quem, concluida_motivo: motivo, foto_painel: painel, foto_etiqueta: etiqueta, foto_nota: nota, updated_at: agora,
          ...(os.recebida_em ? {} : { recebida_em: agora }), ...(conf ? { scanner_saida_id: conf.id } : {}),
        }).eq("id", os.id).in("status", ["enviada", "recebida"]).select("*").single();
        if (error || !upd) return json({ error: /column|does not exist/i.test(String(error?.message)) ? "rode_o_sql_das_oficinas" : "os_ja_concluida" }, 400);
        const { data: of } = await admin.from("oficinas_parceiras").select("*").eq("id", os.oficina_id).maybeSingle();
        // mesmos efeitos do registro da oficina: troca de óleo vira a preparação do carro (e vai pro cliente, se já vendido)
        const prep = await prepararDaOS(admin, upd, of?.nome || "oficina").catch(() => null);
        if (prep) await admin.from("ordens_servico").update({ preparacao_id: prep }).eq("id", os.id);
        const venda = prep ? await ligarNaVenda(admin, upd, prep).catch(() => null) : null;
        const oleoTxt = oleo ? `\n🛢️ Óleo: ${[upd.oleo_viscosidade, upd.oleo_norma, upd.oleo_marca, upd.oleo_litros ? `${String(upd.oleo_litros).replace(".", ",")} L` : null].filter(Boolean).join(" · ")}` : "";
        await avisarGrupo(admin, writeStore, `✅ *OS #${upd.numero} concluída PELA LOJA* (${quem}): ${upd.car_desc || "carro"}${upd.placa ? ` (${upd.placa})` : ""} · ${Number(upd.km_servico).toLocaleString("pt-BR")} km\nA *${of?.nome || "oficina"}* não registrou o serviço. Motivo: ${motivo}${oleoTxt}${upd.servico_obs ? `\n📝 ${upd.servico_obs}` : ""}${await textoScannerDaOS(upd, conf)}${venda ? `\n🚗 Carro já vendido${venda.cliente ? ` (${venda.cliente})` : ""}: ${venda.aplicado ? "a troca já está no Co-pilot do cliente." : "a troca entra no Co-pilot do cliente quando ele ativar a etiqueta."}` : ""}`).catch(() => false);
        if (of) await avisarOficina(admin, of, `ℹ️ *OS #${upd.numero}* (${upd.car_desc || "carro"}${upd.placa ? ` · ${upd.placa}` : ""}): a loja registrou o serviço e a volta do carro por aqui, porque o registro não foi feito no link da oficina. Nas próximas, registre pelo link ao terminar, por favor.`).catch(() => false);
        return json({ ok: true, preparacao: !!prep, vendido: !!venda });
      }

      // extraordinário: o gerente aprova ou recusa
      case "os_extra_decidir": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { data: os } = await admin.from("ordens_servico").select("*").eq("id", String(p.id || "")).eq("dealership", writeStore).maybeSingle();
        if (!os || os.extra_status !== "pendente") return json({ error: "nada_para_aprovar" }, 400);
        const aprovado = p.aprovado === true;
        const agora = new Date().toISOString();
        const { data: upd } = await admin.from("ordens_servico").update({ extra_status: aprovado ? "aprovado" : "recusado", extra_decidido_em: agora, extra_decidido_por: me.name || null, updated_at: agora })
          .eq("id", os.id).eq("extra_status", "pendente").select("*").single();
        const { data: of } = await admin.from("oficinas_parceiras").select("*").eq("id", os.oficina_id).maybeSingle();
        if (upd && of) await avisarDecisaoExtra(admin, upd, of, aprovado);
        return json({ ok: true });
      }

      // AUTOCONF: fila do que falta lançar no ERP (serviços registrados com valor, ainda sem o nº da OS de lá)
      case "autoconf_fila": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const desde = new Date(Date.now() - 120 * 86400000).toISOString();
        const { data: rows } = await admin.from("ordens_servico").select("*").eq("dealership", writeStore).in("status", ["concluida", "devolvida"])
          .gte("concluida_em", desde).order("concluida_em", { ascending: false }).limit(200);
        const { data: ofs } = await admin.from("oficinas_parceiras").select("*").eq("dealership", writeStore);
        const ofDe: Record<string, any> = Object.fromEntries((ofs || []).map((o: any) => [o.id, o]));
        const lista = [];
        for (const r of rows || []) {
          if (r.sem_custo) continue; // garantia ou cortesia: nada a lançar
          const of = ofDe[r.oficina_id];
          const vendido = r.autoconf_os ? false : !!(await vendaDoCarro(admin, r).catch(() => null));
          const f = fichaAutoconf(r, of, SERVICOS, vendido);
          lista.push({ id: r.id, numero: r.numero, carro: r.car_desc, placa: r.placa, parceiro: of?.nome || "Parceiro", concluida_em: r.concluida_em,
            total: f.campos.total, sem_valor: !(Number(r.valor) > 0), sem_fornecedor: !f.campos.fornecedor, texto: f.texto, campos: f.campos,
            autoconf_os: r.autoconf_os || null, autoconf_em: r.autoconf_em || null, autoconf_por: r.autoconf_por || null });
        }
        return json({ ok: true, pendentes: lista.filter((x) => !x.autoconf_os), lancadas: lista.filter((x) => x.autoconf_os).slice(0, 30),
          sem_fornecedor: (ofs || []).filter((o: any) => o.ativo !== false && !o.autoconf_fornecedor_nome).map((o: any) => o.nome) });
      }
      // devolve o número da OS criada no Autoconf (ou desfaz, com numero vazio)
      case "autoconf_marcar": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const num = String(p.autoconf_os || "").replace(/[^0-9A-Za-z-]/g, "").slice(0, 20);
        const { data: alvo } = await admin.from("ordens_servico").select("id").eq("id", String(p.id || "")).eq("dealership", writeStore).maybeSingle();
        if (!alvo) return json({ error: "os_nao_encontrada" }, 404);
        await admin.from("ordens_servico").update(num ? { autoconf_os: num, autoconf_em: new Date().toISOString(), autoconf_por: me?.name || "loja" } : { autoconf_os: null, autoconf_em: null, autoconf_por: null }).eq("id", alvo.id);
        return json({ ok: true });
      }
      // fornecedor do Autoconf de um parceiro (nome exato da lista da OS e id interno)
      case "autoconf_fornecedor": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const nomeF = String(p.nome || "").trim().slice(0, 120);
        await admin.from("oficinas_parceiras").update({ autoconf_fornecedor_nome: nomeF || null, autoconf_fornecedor_id: Number(p.fornecedor_id) > 0 ? Math.round(Number(p.fornecedor_id)) : null }).eq("id", String(p.id || "")).eq("dealership", writeStore);
        return json({ ok: true });
      }

      case "os_cancelar": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const agora = new Date().toISOString();
        const { data: upd } = await admin.from("ordens_servico").update({ status: "cancelada", cancelada_em: agora, updated_at: agora })
          .eq("id", String(p.id || "")).eq("dealership", writeStore).in("status", ["enviada", "recebida"]).select("numero").maybeSingle();
        if (!upd) return json({ error: "nao_da_para_cancelar" }, 400);
        // o laudo de entrada volta a ficar livre (o carro pode ir pra outra oficina com ele)
        await admin.from("scanner_laudos").update({ os_id: null }).eq("os_id", String(p.id)).eq("momento", "entrada");
        return json({ ok: true });
      }

      // ===== ETIQUETAS QR DO PARA-BRISA =====
      case "tags_list": {
        let q = admin.from("car_tags").select("*").order("label", { ascending: true }).limit(2000);
        if (scopeDealership && scopeDealership !== "__none__") q = q.eq("dealership", scopeDealership);
        else if (!isAdmin) return json({ ok: true, tags: [] });
        const { data, error } = await q;
        if (error) return json({ error: error.message }, 400);
        const tags = (data || []).map((t: any) => ({ ...t, customer_phone: t.customer_phone ? String(t.customer_phone).replace(/^(\d{2})(\d{2})(\d{4,5})(\d{4})$/, "($2) $3-$4") : null }));
        const resumo = { total: tags.length, livres: tags.filter((t: any) => t.status === "livre").length, vinculadas: tags.filter((t: any) => t.status === "vinculada").length, ativas: tags.filter((t: any) => t.status === "ativa").length, scans: tags.reduce((s: number, t: any) => s + (Number(t.scans) || 0), 0) };
        // logo da loja pra FRENTE da etiqueta (lado do vidro)
        let logo_url: string | null = null;
        const lojaLogo = (scopeDealership && scopeDealership !== "__none__") ? scopeDealership : (me.dealership || null);
        if (lojaLogo) {
          const { data: ds } = await admin.from("dealership_settings").select("tag_logo_url").eq("dealership", lojaLogo).maybeSingle();
          logo_url = ds?.tag_logo_url || null;
        }
        return json({ ok: true, tags, resumo, logo_url });
      }

      case "tags_logo_save": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const url = String(p.logo_url || "").trim() || null;
        const { error } = await admin.from("dealership_settings").upsert({ dealership: writeStore, tag_logo_url: url, updated_at: new Date().toISOString() }, { onConflict: "dealership" });
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true, logo_url: url });
      }

      // gera um LOTE: labels sequenciais por prefixo (CV-0001…) + token aleatório (vai no QR)
      case "tags_create": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const loja = writeStore;
        const qty = Math.max(1, Math.min(500, Math.round(Number(p.qty) || 50)));
        const prefix = String(p.prefix || loja.split(/\s+/).map((w: string) => w[0]).join("")).toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4) || "TX";
        const { data: last } = await admin.from("car_tags").select("label").like("label", `${prefix}-%`).order("label", { ascending: false }).limit(1);
        let n = Number(String(last?.[0]?.label || "").split("-")[1] || 0);
        const alfa = "abcdefghjkmnpqrstuvwxyz23456789";
        const mkToken = () => Array.from(crypto.getRandomValues(new Uint8Array(8))).map((b) => alfa[b % alfa.length]).join("");
        const batch = `${new Date().toISOString().slice(0, 10)} ${prefix} ${String(n + 1).padStart(4, "0")}–${String(n + qty).padStart(4, "0")}`;
        const rows = Array.from({ length: qty }, () => ({ label: `${prefix}-${String(++n).padStart(4, "0")}`, token: mkToken(), dealership: loja, batch, status: "livre" }));
        const { data: created, error } = await admin.from("car_tags").insert(rows).select("id, label, token, batch");
        if (error) return json({ error: error.message }, 400);
        const { data: st } = await admin.from("app_settings").select("app_url").eq("id", 1).single();
        const appUrl = (st?.app_url || "https://copilot.totexmotors.com").replace(/\/+$/, "");
        return json({ ok: true, batch, loja, app_url: appUrl, tags: created });
      }

      case "tags_bind": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const r = await bindTag(String(p.label || ""), writeStore, me.id, {
          journey_id: p.journey_id || null, customer_phone: p.customer_phone || null, customer_name: p.customer_name || null,
          car_desc: p.car_desc || null, placa: p.placa || null, km_entrega: Number(p.km_entrega) || null,
        });
        if (!r.ok) return json({ error: r.error }, 400);
        return json({ ok: true, tag: r.tag });
      }

      // apaga um LOTE inteiro — só etiquetas livres e nunca escaneadas (impresso errado, lote de teste…)
      case "tags_delete_batch": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const batch = String(p.batch || "").trim();
        if (!batch) return json({ error: "lote_obrigatorio" }, 400);
        const { data: del, error } = await admin.from("car_tags").delete()
          .eq("dealership", writeStore).eq("batch", batch).eq("status", "livre").eq("scans", 0).is("bound_at", null)
          .select("id");
        if (error) return json({ error: error.message }, 400);
        const { count: sobraram } = await admin.from("car_tags").select("id", { count: "exact", head: true }).eq("dealership", writeStore).eq("batch", batch);
        return json({ ok: true, apagadas: (del || []).length, mantidas: sobraram || 0 });
      }

      case "tags_unbind": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const lbl = normLabel(p.label);
        const { data: tag } = await admin.from("car_tags").select("id, dealership").eq("label", lbl).maybeSingle();
        if (!tag || tag.dealership !== writeStore) return json({ error: "etiqueta_nao_encontrada" }, 404);
        const { error } = await admin.from("car_tags").update({
          status: "livre", journey_id: null, user_id: null, account_id: null, customer_phone: null, customer_name: null,
          car_desc: null, placa: null, km_entrega: null, bound_at: null, bound_by: null, activated_at: null,
        }).eq("id", tag.id);
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true });
      }

      case "postsale_transfer_save": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const loja = writeStore;
        const id = String(p.id || "");
        if (!id) return json({ error: "id_obrigatorio" }, 400);
        const { data: j } = await admin.from("postsale_journeys").select("*").eq("id", id).eq("dealership", loja).maybeSingle();
        if (!j) return json({ error: "jornada_nao_encontrada" }, 404);

        const upd: Record<string, unknown> = {};
        if (p.transfer && typeof p.transfer === "object") upd.transfer = p.transfer;
        if (p.transfer_status) upd.transfer_status = String(p.transfer_status);
        if ("warranty_until" in p) upd.warranty_until = /^\d{4}-\d{2}-\d{2}$/.test(String(p.warranty_until)) ? p.warranty_until : null;
        if ("revisao_proxima" in p) upd.revisao_proxima = /^\d{4}-\d{2}-\d{2}$/.test(String(p.revisao_proxima)) ? p.revisao_proxima : null;

        // ao CONCLUIR a transferência, avisa o cliente (uma vez)
        const concluindo = upd.transfer_status === "concluida" && j.transfer_status !== "concluida" && !j.transfer_done_notified;
        const { error } = await admin.from("postsale_journeys").update(upd).eq("id", id);
        if (error) return json({ error: error.message }, 400);

        if (concluindo) {
          try {
            const wa = await loadWaSettings(admin);
            const nome = j.customer_name ? String(j.customer_name).split(" ")[0] : "tudo bem";
            const ok = await waSendTemplate(wa, String(j.customer_phone).replace(/\D/g, ""), "transferencia_concluida", [nome, j.car_desc || "carro", loja]);
            if (ok) await admin.from("postsale_journeys").update({ transfer_done_notified: true }).eq("id", id);
          } catch { /* WhatsApp off */ }
        }
        return json({ ok: true, notificado: concluindo });
      }

      // ===== PÓS-VENDA: atendimento com handoff (equipe, grupo, casos) =====
      case "posvenda_get": {
        const loja = writeStore;
        if (!loja) return json({ error: "sem_loja" }, 400);
        const [{ data: cfg }, { data: equipe }] = await Promise.all([
          admin.from("posvenda_config").select("*").eq("dealership", loja).maybeSingle(),
          admin.from("posvenda_equipe").select("*").eq("dealership", loja).order("papel").order("nome"),
        ]);
        return json({ ok: true, loja, config: cfg || { dealership: loja, grupo_id: null, grupo_nome: null, sla_min: 15, horario: null, ativo: true },
          horario_texto: textoHorario(cfg?.horario), equipe: equipe || [], papeis: PAPEL });
      }

      case "posvenda_config_save": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const grupo = String(p.grupo_id || "").trim();
        if (grupo && !/^[\w.-]+@g\.us$/.test(grupo)) return json({ error: "grupo_invalido" }, 400);
        const row: Record<string, unknown> = { dealership: writeStore, updated_at: new Date().toISOString() };
        if (p.grupo_id !== undefined) { row.grupo_id = grupo || null; row.grupo_nome = String(p.grupo_nome || "").trim() || null; }
        if (p.sla_min !== undefined) row.sla_min = Math.min(120, Math.max(5, Number(p.sla_min) || 15));
        if (p.ativo !== undefined) row.ativo = !!p.ativo;
        // NINA DA EQUIPE: grupos (além do de atendimento) onde ela responde consultas da equipe
        let ninaWebhook: any = null;
        if (Array.isArray(p.nina_grupos)) {
          row.nina_grupos = p.nina_grupos.filter((g: any) => /^[\w.-]+@g\.us$/.test(String(g?.id || ""))).slice(0, 10)
            .map((g: any) => ({ id: String(g.id), nome: String(g.nome || "").slice(0, 80) }));
          ninaWebhook = await garantirWebhook(admin);
        }
        if (p.horario && typeof p.horario === "object") {
          const h: Record<string, [string, string]> = {};
          for (const [d, faixa] of Object.entries(p.horario as Record<string, any>)) {
            if (/^[0-6]$/.test(d) && Array.isArray(faixa) && /^\d{2}:\d{2}$/.test(faixa[0]) && /^\d{2}:\d{2}$/.test(faixa[1]) && faixa[0] < faixa[1]) h[d] = [faixa[0], faixa[1]];
          }
          row.horario = h;
        }
        const { error } = await admin.from("posvenda_config").upsert(row, { onConflict: "dealership" });
        if (error) return json({ error: /nina_grupos/.test(error.message) ? "rode_o_sql_da_nina_no_grupo" : error.message }, 400);
        return json({ ok: true, nina_webhook: ninaWebhook });
      }
      // liga o repasse das mensagens do grupo pra Nina (o grupo de atendimento já vale, sem SQL)
      case "nina_grupo_ligar": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        return json({ ok: true, nina_webhook: await garantirWebhook(admin) });
      }

      case "posvenda_membro_save": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const nome = String(p.nome || "").trim();
        const vs = variantesTel(p.phone);
        const phone = vs[vs.length - 1] || "";
        if (!nome) return json({ error: "nome_obrigatorio" }, 400);
        if (phone.length < 12) return json({ error: "telefone_invalido" }, 400);
        const papel = ["vendedor", "gerente_manutencao", "apoio_manutencao", "gerente_geral"].includes(String(p.papel)) ? String(p.papel) : "vendedor";
        const row = { dealership: writeStore, nome, phone, papel, ativo: p.ativo === undefined ? true : !!p.ativo };
        const q = p.id
          ? admin.from("posvenda_equipe").update(row).eq("id", String(p.id)).eq("dealership", writeStore)
          : admin.from("posvenda_equipe").insert(row);
        const { error } = await q;
        if (error) return json({ error: /duplicate|unique/i.test(error.message) ? "telefone_ja_cadastrado" : /papel_check/i.test(error.message) ? "rode_o_sql_do_apoio_de_manutencao" : error.message }, 400);
        return json({ ok: true });
      }

      case "posvenda_membro_link": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { data: m } = await admin.from("posvenda_equipe").select("id, nome, phone, papel, link_token").eq("id", String(p.id || "")).eq("dealership", writeStore).maybeSingle();
        if (!m) return json({ error: "membro_nao_encontrado" }, 404);
        let tk = m.link_token as string | null;
        if (!tk || p.trocar) {
          const b = crypto.getRandomValues(new Uint8Array(18));
          tk = btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
          const { error } = await admin.from("posvenda_equipe").update({ link_token: tk }).eq("id", m.id);
          if (error) return json({ error: "rode_o_sql_do_link_do_vendedor" }, 400);
        }
        const { data: st } = await admin.from("app_settings").select("app_url").eq("id", 1).single();
        const appUrl = (st?.app_url || "https://copilot.totexmotors.com").replace(/\/+$/, "");
        // a tela do link depende da função: vendedor → cadastro da venda; manutenção → oficina; gerente geral → gerência
        const rota = m.papel === "gerente_manutencao" || m.papel === "apoio_manutencao" ? "oficina" : m.papel === "gerente_geral" || m.papel === "diretoria" ? "gerencia" : "venda";
        return json({ ok: true, link: `${appUrl}/${rota}/${tk}`, nome: m.nome, phone: m.phone, papel: m.papel });
      }

      case "posvenda_membro_del": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { error } = await admin.from("posvenda_equipe").delete().eq("id", String(p.id || "")).eq("dealership", writeStore);
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true });
      }

      case "posvenda_grupos": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        return json({ ok: true, grupos: await listarGrupos(admin) });
      }

      case "posvenda_teste": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const ok = await avisarGrupo(admin, writeStore, `✅ Teste do Co-pilot: este é o grupo de atendimento da ${writeStore}. Os avisos de pós-venda vão chegar aqui.`);
        return json({ ok, error: ok ? undefined : "nao_enviou" });
      }

      case "posvenda_casos": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const filtro = String(p.filtro || "ativos");
        let q = admin.from("posvenda_casos").select("*").eq("dealership", writeStore).order("created_at", { ascending: false }).limit(200);
        if (filtro === "ativos") q = q.in("status", ["aberto", "em_atendimento"]);
        else if (filtro === "encerrados") q = q.in("status", ["encerrado", "cancelado"]);
        const [{ data: casos }, { data: equipe }] = await Promise.all([q, admin.from("posvenda_equipe").select("id, nome, papel").eq("dealership", writeStore)]);
        const nome = Object.fromEntries((equipe || []).map((m: any) => [m.id, m.nome]));
        return json({ ok: true, motivos: MOTIVO, casos: (casos || []).map((c: any) => ({ ...c, vendedor_nome: nome[c.vendedor_id] || null, agente_nome: nome[c.agente_id] || null })) });
      }

      // indicadores do atendimento (janela de N dias): tempo até assumir, 1º degrau, nota, motivos, por pessoa
      case "posvenda_stats": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const dias = Math.min(365, Math.max(7, Number(p.dias) || 30));
        const desde = new Date(Date.now() - dias * 86400000).toISOString();
        const [{ data: cs }, { data: equipe }] = await Promise.all([
          admin.from("posvenda_casos").select("status, nivel, motivo, origem, nota, created_at, assumido_at, encerrado_at, agente_id").eq("dealership", writeStore).gte("created_at", desde).limit(2000),
          admin.from("posvenda_equipe").select("id, nome").eq("dealership", writeStore),
        ]);
        const casos = cs || [];
        const { data: opsSt } = await admin.from("posvenda_oportunidades").select("status, valor").eq("dealership", writeStore).gte("created_at", desde).limit(2000);
        const ops = opsSt || [];
        const nomeDe = Object.fromEntries((equipe || []).map((m: any) => [m.id, m.nome]));
        const med = (xs: number[]) => xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
        const mins = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 60000;
        const assumidos = casos.filter((c: any) => c.assumido_at);
        const notas = casos.filter((c: any) => c.nota != null).map((c: any) => c.nota);
        const porMotivo: Record<string, number> = {};
        for (const c of casos) porMotivo[c.motivo] = (porMotivo[c.motivo] || 0) + 1;
        const porPessoa: Record<string, { nome: string; casos: number; notas: number[]; assumir: number[] }> = {};
        for (const c of assumidos) {
          const k = c.agente_id || "?";
          porPessoa[k] ??= { nome: nomeDe[k] || "(removido)", casos: 0, notas: [], assumir: [] };
          porPessoa[k].casos++;
          if (c.nota != null) porPessoa[k].notas.push(c.nota);
          porPessoa[k].assumir.push(mins(c.created_at, c.assumido_at));
        }
        return json({
          ok: true, dias,
          total: casos.length,
          em_andamento: casos.filter((c: any) => c.status === "aberto" || c.status === "em_atendimento").length,
          encerrados: casos.filter((c: any) => c.status === "encerrado").length,
          min_ate_assumir: med(assumidos.map((c: any) => mins(c.created_at, c.assumido_at))),
          pct_primeiro_degrau: assumidos.length ? Math.round(100 * assumidos.filter((c: any) => c.nivel <= 1).length / assumidos.length) : null,
          horas_ate_encerrar: (() => { const xs = casos.filter((c: any) => c.encerrado_at).map((c: any) => mins(c.created_at, c.encerrado_at) / 60); return xs.length ? Math.round(10 * xs.reduce((a: number, b: number) => a + b, 0) / xs.length) / 10 : null; })(),
          nota_media: notas.length ? Math.round(10 * notas.reduce((a: number, b: number) => a + b, 0) / notas.length) / 10 : null,
          qtd_notas: notas.length,
          vindos_do_nps: casos.filter((c: any) => c.origem === "nps").length,
          oportunidades: ops.length,
          oportunidades_ganhas: ops.filter((o: any) => o.status === "ganha").length,
          oportunidades_valor: ops.filter((o: any) => o.status === "ganha").reduce((a: number, o: any) => a + (Number(o.valor) || 0), 0),
          por_motivo: Object.entries(porMotivo).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ motivo: MOTIVO[k] || k, n })),
          por_pessoa: Object.values(porPessoa).sort((a, b) => b.casos - a.casos).map((x) => ({
            nome: x.nome, casos: x.casos, nota_media: x.notas.length ? Math.round(10 * x.notas.reduce((a, b) => a + b, 0) / x.notas.length) / 10 : null, min_ate_assumir: med(x.assumir),
          })),
        });
      }

      // ===== Fase 3: oportunidades do pós-venda e respostas padrão da loja =====
      case "posvenda_oportunidades": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        let q = admin.from("posvenda_oportunidades").select("*").eq("dealership", writeStore).order("created_at", { ascending: false }).limit(300);
        if (String(p.filtro || "abertas") === "abertas") q = q.in("status", ["nova", "em_contato"]);
        const [{ data: ops }, { data: equipe }] = await Promise.all([q, admin.from("posvenda_equipe").select("id, nome").eq("dealership", writeStore)]);
        const nome = Object.fromEntries((equipe || []).map((m: any) => [m.id, m.nome]));
        return json({ ok: true, tipos: Object.fromEntries(Object.entries(TIPO_OPORTUNIDADE).map(([k, v]) => [k, v.titulo])),
          oportunidades: (ops || []).map((o: any) => ({ ...o, vendedor_nome: nome[o.vendedor_id] || null })) });
      }

      case "posvenda_oportunidade_save": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const upd: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (p.status !== undefined) { if (!["nova", "em_contato", "ganha", "perdida"].includes(String(p.status))) return json({ error: "status_invalido" }, 400); upd.status = String(p.status); }
        if (p.obs !== undefined) upd.obs = String(p.obs || "").slice(0, 1000) || null;
        if (p.valor !== undefined) upd.valor = Number(p.valor) > 0 ? Number(p.valor) : null;
        if (p.vendedor_id !== undefined) upd.vendedor_id = p.vendedor_id ? String(p.vendedor_id) : null;
        const { error } = await admin.from("posvenda_oportunidades").update(upd).eq("id", String(p.id || "")).eq("dealership", writeStore);
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true });
      }

      case "posvenda_respostas": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { data } = await admin.from("posvenda_respostas").select("*").eq("dealership", writeStore).order("created_at");
        return json({ ok: true, respostas: data || [] });
      }

      case "posvenda_resposta_save": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const pergunta = String(p.pergunta || "").trim().slice(0, 300), resposta = String(p.resposta || "").trim().slice(0, 1500);
        if (!pergunta || !resposta) return json({ error: "pergunta_e_resposta_obrigatorias" }, 400);
        const row = { dealership: writeStore, pergunta, resposta, ativo: p.ativo === undefined ? true : !!p.ativo, updated_at: new Date().toISOString() };
        const { error } = p.id
          ? await admin.from("posvenda_respostas").update(row).eq("id", String(p.id)).eq("dealership", writeStore)
          : await admin.from("posvenda_respostas").insert(row);
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true });
      }

      case "posvenda_resposta_del": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { error } = await admin.from("posvenda_respostas").delete().eq("id", String(p.id || "")).eq("dealership", writeStore);
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true });
      }

      case "posvenda_caso": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { data: c } = await admin.from("posvenda_casos").select("*").eq("id", String(p.id || "")).eq("dealership", writeStore).maybeSingle();
        if (!c) return json({ error: "nao_encontrado" }, 404);
        const { data: msgs } = await admin.from("posvenda_mensagens").select("de, autor, texto, midia, created_at").eq("caso_id", c.id).order("created_at");
        // mídia guardada no Storage (bucket privado) → link temporário (1 h) pra ver/ouvir no painel
        const mensagens = await Promise.all((msgs || []).map(async (m: any) => {
          const [tipo, ...resto] = String(m.midia || "").split(":");
          const path = resto.join(":");
          if (!path) return { ...m, midia_tipo: m.midia || null, midia_url: null };
          const { data: sig } = await admin.storage.from("arquivozap").createSignedUrl(path, 3600);
          return { ...m, midia_tipo: tipo, midia_url: sig?.signedUrl || null };
        }));
        return json({ ok: true, caso: c, mensagens });
      }

      case "posvenda_caso_encerrar": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { data: c } = await admin.from("posvenda_casos").select("id").eq("id", String(p.id || "")).eq("dealership", writeStore).maybeSingle();
        if (!c) return json({ error: "nao_encontrado" }, 404);
        return json({ ok: await encerrarPeloPainel(admin, c.id, me.name || "a loja") });
      }

      case "postsale_set_vendedor": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        const { error } = await admin.from("postsale_journeys").update({ vendedor_id: p.vendedor_id ? String(p.vendedor_id) : null })
          .eq("id", String(p.journey_id || "")).eq("dealership", writeStore);
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true });
      }

      case "postsale_list": {
        let q = admin.from("postsale_journeys").select("*").order("created_at", { ascending: false });
        if (scopeDealership && scopeDealership !== "__none__") q = q.eq("dealership", scopeDealership);
        const { data } = await q.limit(Number(p.limit) || 300);
        return json({ ok: true, journeys: data || [] });
      }

      case "postsale_stats": {
        let q = admin.from("postsale_journeys").select("nps_score, sponsored, sponsored_value, sponsor_settled");
        if (scopeDealership && scopeDealership !== "__none__") q = q.eq("dealership", scopeDealership);
        const { data } = await q;
        const rows = data || [];
        const scored = rows.filter((r: any) => r.nps_score != null);
        const prom = scored.filter((r: any) => r.nps_score >= 9).length;
        const det = scored.filter((r: any) => r.nps_score <= 6).length;
        const pas = scored.length - prom - det;
        const nps = scored.length ? Math.round(((prom - det) / scored.length) * 100) : null;
        // Cortesias patrocinadas pela loja ainda não quitadas (saldo devedor da loja)
        const cortesias = rows.filter((r: any) => r.sponsored && !r.sponsor_settled);
        const cortesias_valor = cortesias.reduce((s: number, r: any) => s + Number(r.sponsored_value || 0), 0);
        return json({
          ok: true, total: rows.length, respondidos: scored.length, promotores: prom, passivos: pas, detratores: det, nps,
          cortesias_ativas: cortesias.length, cortesias_valor: Number(cortesias_valor.toFixed(2)),
        });
      }

      // Saldo devedor de cortesias por loja (admin) — patrocínios ainda não quitados
      case "postsale_sponsor_balance": {
        if (!isAdmin) return json({ error: "forbidden" }, 403);
        const { data } = await admin.from("postsale_journeys")
          .select("dealership, sponsored_value, sponsored_at, customer_name, customer_phone")
          .eq("sponsored", true).eq("sponsor_settled", false);
        const byLoja: Record<string, { dealership: string; count: number; total: number }> = {};
        (data || []).forEach((r: any) => {
          const k = r.dealership || "—";
          const cur = byLoja[k] || (byLoja[k] = { dealership: k, count: 0, total: 0 });
          cur.count++; cur.total += Number(r.sponsored_value || 0);
        });
        const lojas = Object.values(byLoja)
          .map((l) => ({ ...l, total: Number(l.total.toFixed(2)) }))
          .sort((a, b) => b.total - a.total);
        const total = lojas.reduce((s, l) => s + l.total, 0);
        return json({ ok: true, lojas, total: Number(total.toFixed(2)) });
      }

      // Marca as cortesias de uma loja como quitadas (admin) — a loja acertou o pós-pago
      case "postsale_sponsor_settle": {
        if (!isAdmin) return json({ error: "forbidden" }, 403);
        const loja = String(p.dealership || "").trim();
        if (!loja) return json({ error: "dealership_obrigatorio" }, 400);
        const { data, error } = await admin.from("postsale_journeys")
          .update({ sponsor_settled: true, sponsor_settled_at: new Date().toISOString() })
          .eq("dealership", loja).eq("sponsored", true).eq("sponsor_settled", false)
          .select("id");
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true, quitadas: (data || []).length });
      }

      // ===================== VENDA SEU CARRO — margens da LOJA =====================
      // Cada loja edita a própria margem (Express + Vitrine); sem override, usa o padrão da rede.
      case "sell_config": {
        const alvo = (scopeDealership && scopeDealership !== "__none__") ? scopeDealership : me.dealership;
        const { data: g } = await admin.from("app_settings").select("buyback_prazos, buyback_express").eq("id", 1).single();
        const padrao = {
          prazos: Array.isArray(g?.buyback_prazos) && g.buyback_prazos.length ? g.buyback_prazos : [{ dias: 20, pct: 14, piso: 3500 }, { dias: 45, pct: 10, piso: 2800 }, { dias: 90, pct: 7, piso: 2000 }],
          express: (g?.buyback_express && typeof g.buyback_express === "object") ? g.buyback_express : { pct: 20, piso: 10000 },
        };
        let own: any = null;
        if (alvo) {
          const { data: d } = await admin.from("dealer_sell_config").select("buyback_prazos, buyback_express, updated_at").eq("dealership", alvo).maybeSingle();
          if (d && (d.buyback_prazos || d.buyback_express)) own = { prazos: d.buyback_prazos || null, express: d.buyback_express || null, updated_at: d.updated_at };
        }
        return json({ ok: true, dealership: alvo, padrao, own, usando_padrao: !own });
      }

      case "sell_config_save": {
        if (!writeStore) return json({ error: "sem_loja" }, 400);
        if (p.reset === true) {
          await admin.from("dealer_sell_config").delete().eq("dealership", writeStore);
          return json({ ok: true, reset: true });
        }
        const prazos = Array.isArray(p.buyback_prazos)
          ? p.buyback_prazos.map((x: any) => ({ dias: Number(x.dias) || 0, pct: Number(x.pct) || 0, piso: Number(x.piso) || 0 })).filter((x: any) => x.dias > 0)
          : null;
        const express = p.buyback_express ? { pct: Number(p.buyback_express.pct) || 0, piso: Number(p.buyback_express.piso) || 0 } : null;
        const { error } = await admin.from("dealer_sell_config").upsert({
          dealership: writeStore, buyback_prazos: prazos, buyback_express: express, updated_at: new Date().toISOString(),
        }, { onConflict: "dealership" });
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true });
      }

      default:
        return json({ error: "unknown_action" }, 400);
    }
  } catch (e) {
    return json({ error: String((e as any)?.message || e) }, 400);
  }
});
