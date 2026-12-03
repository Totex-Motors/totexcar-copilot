// TotexCar Co-pilot — Transporte de WhatsApp DUAL PROVIDER
// Provider "uazapi" (não-oficial, legado) OU "meta" (API oficial / Cloud API do BM).
// A escolha vem de app_settings.wa_provider — dá pra virar a chave no /admin sem redeploy.
//
// Regra de ouro da API oficial: mensagem INICIADA PELO NEGÓCIO (cron, boas-vindas, campanha)
// só sai por TEMPLATE aprovado no BM. Resposta dentro da janela de 24h (o cliente falou antes)
// pode ser texto livre/interativa. Por isso este módulo expõe:
//   waSendText     → texto livre (usar SÓ em resposta a mensagem do cliente)
//   waSendMenu     → texto + menu interativo (idem, só em resposta)
//   waSendTemplate → template aprovado (usar em TODA mensagem iniciada pelo negócio);
//                    no provider uazapi, renderiza o texto equivalente e envia normal.

export type WaSettings = {
  wa_provider?: string | null;          // "uazapi" (default) | "meta"
  uazapi_url?: string | null;
  uazapi_token?: string | null;
  meta_wa_token?: string | null;        // token permanente (system user) do BM
  meta_wa_phone_id?: string | null;     // Phone Number ID (não é o número!)
  meta_wa_verify_token?: string | null; // verify token do webhook (você inventa)
  meta_waba_id?: string | null;         // WhatsApp Business Account ID (gestão de templates)
};

const GRAPH = "https://graph.facebook.com/v21.0";

export function waProvider(s: WaSettings): "meta" | "uazapi" {
  return String(s?.wa_provider || "").toLowerCase() === "meta" ? "meta" : "uazapi";
}

export async function loadWaSettings(supabase: any): Promise<WaSettings> {
  const { data } = await supabase.from("app_settings")
    .select("wa_provider, uazapi_url, uazapi_token, meta_wa_token, meta_wa_phone_id, meta_wa_verify_token, meta_waba_id")
    .eq("id", 1).single();
  return data || {};
}

const onlyDigits = (s: any) => String(s || "").replace(/\D/g, "");

// Meta rejeita parâmetro de template com quebra de linha / tab / 4+ espaços.
const cleanParam = (s: any) => String(s ?? "").replace(/[\n\r\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, 1000);

// ---------------- envio: texto livre (resposta em janela de 24h) ----------------
export async function waSendText(s: WaSettings, phone: string, text: string): Promise<boolean> {
  const to = onlyDigits(phone);
  if (!to) return false;
  if (waProvider(s) === "meta") {
    return metaPost(s, { messaging_product: "whatsapp", to, type: "text", text: { body: String(text).slice(0, 4096), preview_url: true } });
  }
  return uazapiPost(s, "/send/text", { number: to, text });
}

// ---------------- envio: menu interativo (resposta em janela de 24h) ----------------
// Meta: lista interativa (até 10 opções, título ≤24 chars). Uazapi: /send/menu (list/button).
export async function waSendMenu(s: WaSettings, phone: string, text: string, choices: string[], footerText?: string): Promise<boolean> {
  const to = onlyDigits(phone);
  if (!to) return false;
  if (waProvider(s) === "meta") {
    const rows = choices.slice(0, 10).map((c, i) => ({ id: `qa_${i}`, title: String(c).slice(0, 24) }));
    const ok = await metaPost(s, {
      messaging_product: "whatsapp", to, type: "interactive",
      interactive: {
        type: "list",
        body: { text: String(text).slice(0, 4000) },
        ...(footerText ? { footer: { text: String(footerText).slice(0, 60) } } : {}),
        action: { button: "Selecione", sections: [{ title: "Ações rápidas", rows }] },
      },
    });
    // lista falhou (ex.: fora da janela)? tenta texto simples pra não perder a resposta
    return ok || waSendText(s, phone, text);
  }
  const asList = choices.length > 3;
  const ok = await uazapiPost(s, "/send/menu", { number: to, type: asList ? "list" : "button", text, choices, footerText: footerText || "" });
  return ok || uazapiPost(s, "/send/text", { number: to, text });
}

// BOTÕES de resposta (até 3, 1 toque) — mais direto que a lista "Selecione". Se a Meta recusar, cai na lista.
export async function waSendButtons(s: WaSettings, phone: string, text: string, choices: string[]): Promise<boolean> {
  const to = onlyDigits(phone);
  if (!to) return false;
  if (waProvider(s) === "meta" && choices.length >= 1 && choices.length <= 3) {
    const ok = await metaPost(s, {
      messaging_product: "whatsapp", to, type: "interactive",
      interactive: { type: "button", body: { text: String(text).slice(0, 1024) },
        action: { buttons: choices.map((c, i) => ({ type: "reply", reply: { id: `bt_${i}`, title: String(c).slice(0, 20) } })) } },
    });
    if (ok) return true;
  }
  return waSendMenu(s, phone, text, choices);
}

// ---------------- envio: TEMPLATE (mensagem iniciada pelo negócio) ----------------
// No meta envia o template aprovado; no uazapi renderiza o texto equivalente (registry abaixo).
export async function waSendTemplate(
  s: WaSettings, phone: string, name: string, params: any[],
  opts?: { documentUrl?: string; documentFilename?: string; imageUrl?: string },
): Promise<boolean> {
  const to = onlyDigits(phone);
  if (!to) return false;
  const tpl = WA_TEMPLATES[name];
  if (!tpl) { console.error(`template desconhecido: ${name}`); return false; }
  const clean = params.map(cleanParam);
  if (waProvider(s) === "meta") {
    const components: any[] = [];
    // template com header DOCUMENT (ex.: kit de boas-vindas em PDF)
    if (opts?.documentUrl) {
      components.push({
        type: "header",
        parameters: [{ type: "document", document: { link: opts.documentUrl, filename: (opts.documentFilename || "documento.pdf").slice(0, 240) } }],
      });
    }
    // template com header IMAGE (ex.: copilot_km_registro)
    if (opts?.imageUrl) components.push({ type: "header", parameters: [{ type: "image", image: { link: opts.imageUrl } }] });
    if (clean.length) components.push({ type: "body", parameters: clean.map((t) => ({ type: "text", text: t })) });
    return metaPost(s, {
      messaging_product: "whatsapp", to, type: "template",
      template: { name, language: { code: "pt_BR" }, components },
    });
  }
  if (opts?.imageUrl) return uazapiPost(s, "/send/media", { number: to, type: "image", file: opts.imageUrl, text: tpl.render(clean) });
  const ok = await uazapiPost(s, "/send/text", { number: to, text: tpl.render(clean) });
  if (ok && opts?.documentUrl) {
    await uazapiPost(s, "/send/media", { number: to, type: "document", file: opts.documentUrl, docName: opts.documentFilename || "documento.pdf", text: "" });
  }
  return ok;
}

// ---------------- envio: IMAGEM com legenda (vitrine de carros; janela de 24h) ----------------
export async function waSendImage(s: WaSettings, phone: string, imageUrl: string, caption?: string, mediaId?: string): Promise<boolean> {
  const to = onlyDigits(phone);
  if (!to || (!imageUrl && !mediaId)) return false;
  if (waProvider(s) === "meta") {
    return metaPost(s, {
      messaging_product: "whatsapp", to, type: "image",
      image: { ...(mediaId ? { id: mediaId } : { link: imageUrl }), ...(caption ? { caption: caption.slice(0, 1024) } : {}) },
    });
  }
  // uazapi: /send/media (type image) — best-effort
  return uazapiPost(s, "/send/media", { number: to, type: "image", file: imageUrl, text: caption || "" });
}

// ---------------- envio: PINO DE LOCALIZAÇÃO (janela de 24h) ----------------
// Modo Carro: um toque no pino abre Google Maps/Waze/Apple Maps e a ROTA aparece na tela do carro
// (navegação é categoria permitida no CarPlay/Android Auto; foto e link de WhatsApp não aparecem lá).
export async function waSendLocation(s: WaSettings, phone: string, lat: number, lng: number, name: string, address?: string): Promise<boolean> {
  const to = onlyDigits(phone);
  if (!to || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (waProvider(s) === "meta") {
    return metaPost(s, {
      messaging_product: "whatsapp", to, type: "location",
      location: { latitude: lat, longitude: lng, name: String(name || "").slice(0, 100), ...(address ? { address: String(address).slice(0, 200) } : {}) },
    });
  }
  return uazapiPost(s, "/send/location", { number: to, name: name || "", address: address || "", latitude: lat, longitude: lng });
}

// ---------------- envio: CARTÃO DE CONTATO (vCard; janela de 24h) ----------------
// Modo Carro: a Siri (CarPlay) e o Gemini (Android Auto) só acham contato SALVO na agenda —
// mandamos o cartão do próprio Co-pilot com um nome fácil de falar ("Copiloto").
export async function waSendContact(s: WaSettings, phone: string, contactName: string, contactPhone: string): Promise<boolean> {
  const to = onlyDigits(phone);
  const num = onlyDigits(contactPhone);
  if (!to || !num) return false;
  if (waProvider(s) === "meta") {
    return metaPost(s, {
      messaging_product: "whatsapp", to, type: "contacts",
      contacts: [{
        name: { formatted_name: contactName, first_name: contactName },
        phones: [{ phone: `+${num}`, wa_id: num, type: "WORK" }],
      }],
    });
  }
  return uazapiPost(s, "/send/contact", { number: to, fullName: contactName, phoneNumber: num });
}

// ---------------- upload de MÍDIA (media id da Meta; vale ~30 dias) ----------------
// Usado pela vitrine quando a foto do estoque é WebP: a Meta rejeita WebP em header de card
// tanto por link quanto por media id — o chamador converte pra PNG e sobe os bytes aqui.
export async function waUploadMedia(s: WaSettings, bytes: Uint8Array, mime: string, filename: string): Promise<string | null> {
  const token = s.meta_wa_token || "";
  const phoneId = s.meta_wa_phone_id || "";
  if (!token || !phoneId) return null;
  try {
    const fd = new FormData();
    fd.append("messaging_product", "whatsapp");
    fd.append("file", new Blob([bytes.buffer as ArrayBuffer], { type: mime }), filename);
    const res = await fetch(`${GRAPH}/${phoneId}/media`, {
      method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd,
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.id) { console.error("waUploadMedia falhou:", res.status, JSON.stringify(j?.error || j)); return null; }
    return String(j.id);
  } catch (e) { console.error("waUploadMedia:", e); return null; }
}

// ---------------- envio: MÍDIA já hospedada na Meta (media id) ----------------
// Usado pela ponte do pós-venda: a mídia recebida é baixada (metaDownloadMedia), sobe de novo
// (waUploadMedia) e sai pro outro lado por id. Só Cloud API; no uazapi devolve false.
export async function waSendMediaId(s: WaSettings, phone: string, tipo: "image" | "audio" | "document" | "video", mediaId: string, caption?: string, filename?: string): Promise<boolean> {
  const to = onlyDigits(phone);
  if (!to || !mediaId || waProvider(s) !== "meta") return false;
  const obj: Record<string, unknown> = { id: mediaId };
  if (caption && tipo !== "audio") obj.caption = caption.slice(0, 1024);
  if (tipo === "document") obj.filename = (filename || "arquivo.pdf").slice(0, 240);
  return metaPost(s, { messaging_product: "whatsapp", to, type: tipo, [tipo]: obj });
}

// ---------------- envio: CARROSSEL de cards (vitrine deslizável; template aprovado) ----------------
// UMA mensagem com 2 a 10 cards (foto + legenda + botão "Ver carro"). Regra da Meta: o template
// de carrossel é aprovado com um número FIXO de cards e o envio deve ter EXATAMENTE essa
// quantidade (enviar N≠aprovado renderiza só o 1º card, sem deslizar). Por isso existe um
// template por tamanho — `vitrine_carros_2`…`vitrine_carros_10` (scripts/create-carousel-template.mjs)
// — e aqui escolhemos pelo nº de cards. Template pendente/erro → retorna false e o chamador
// cai nas fotos individuais (nada quebra).
export async function waSendCarousel(s: WaSettings, phone: string, cards: { imageUrl: string; imageId?: string; texto: string; urlSuffix: string }[]): Promise<boolean> {
  const to = onlyDigits(phone);
  if (!to || cards.length < 2 || waProvider(s) !== "meta") return false;
  const n = Math.min(cards.length, 10);
  return metaPost(s, {
    messaging_product: "whatsapp", to, type: "template",
    template: {
      name: `vitrine_carros_${n}`, language: { code: "pt_BR" },
      components: [{
        type: "carousel",
        cards: cards.slice(0, n).map((c, i) => ({
          card_index: i,
          components: [
            // imageId (media já hospedada na Meta) tem prioridade — usado p/ fotos WebP convertidas
            { type: "header", parameters: [{ type: "image", image: c.imageId ? { id: c.imageId } : { link: c.imageUrl } }] },
            { type: "body", parameters: [{ type: "text", text: cleanParam(c.texto) }] },
            { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: c.urlSuffix }] },
          ],
        })),
      }],
    },
  });
}

// ---------------- envio: DOCUMENTO (PDF de relatório etc.; janela de 24h) ----------------
export async function waSendDocument(s: WaSettings, phone: string, docUrl: string, filename: string, caption?: string): Promise<boolean> {
  const to = onlyDigits(phone);
  if (!to || !docUrl) return false;
  if (waProvider(s) === "meta") {
    return metaPost(s, {
      messaging_product: "whatsapp", to, type: "document",
      document: { link: docUrl, filename: filename.slice(0, 240), ...(caption ? { caption: caption.slice(0, 1024) } : {}) },
    });
  }
  return uazapiPost(s, "/send/media", { number: to, type: "document", file: docUrl, docName: filename, text: caption || "" });
}

// ---------------- envio: FLOW interativo (resposta em janela de 24h) ----------------
// Abre um formulário nativo (WhatsApp Flow). No uazapi (sem flows), cai no texto de fallback.
export async function waSendFlow(s: WaSettings, phone: string, opts: {
  body: string; cta: string; flowId: string; token?: string; header?: string; screen?: string;
  data?: Record<string, unknown>; fallbackText?: string;
}): Promise<boolean> {
  const to = onlyDigits(phone);
  if (!to) return false;
  if (waProvider(s) === "meta") {
    return metaPost(s, {
      messaging_product: "whatsapp", to, type: "interactive",
      interactive: {
        type: "flow",
        ...(opts.header ? { header: { type: "text", text: opts.header.slice(0, 60) } } : {}),
        body: { text: opts.body.slice(0, 1024) },
        action: {
          name: "flow",
          parameters: {
            flow_message_version: "3",
            flow_id: opts.flowId,
            flow_cta: opts.cta.slice(0, 30),
            ...(opts.token ? { flow_token: opts.token } : {}),
            ...(opts.screen
              ? { flow_action: "navigate", flow_action_payload: { screen: opts.screen, ...(opts.data ? { data: opts.data } : {}) } }
              : { flow_action: "data_exchange" }),
          },
        },
      },
    });
  }
  return waSendText(s, phone, opts.fallbackText || opts.body);
}

// ---------------- transporte bruto ----------------
async function metaPost(s: WaSettings, body: unknown): Promise<boolean> {
  return (await metaPostId(s, body)).ok;
}
// igual ao metaPost, devolvendo também o id da mensagem na Meta (wamid) — é a chave dos retornos
// de status (enviada/entregue/lida/falhou) que chegam depois pelo webhook
async function metaPostId(s: WaSettings, body: unknown): Promise<{ ok: boolean; id: string | null }> {
  const token = s.meta_wa_token || "";
  const phoneId = s.meta_wa_phone_id || "";
  if (!token || !phoneId) { console.error("Meta WA não configurado (token/phone_id)"); return { ok: false, id: null }; }
  try {
    const res = await fetch(`${GRAPH}/${phoneId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) { console.error("Meta send falhou:", res.status, await res.text()); return { ok: false, id: null }; }
    const j = await res.json().catch(() => null);
    return { ok: true, id: j?.messages?.[0]?.id ? String(j.messages[0].id) : null };
  } catch (e) { console.error("Erro Meta send:", e); return { ok: false, id: null }; }
}

// TEMPLATE com acompanhamento: devolve o id da mensagem pra gravar e cruzar com os retornos de status.
// (só texto no corpo; no uazapi não há id → ok sem acompanhamento)
export async function waSendTemplateId(s: WaSettings, phone: string, name: string, params: any[]): Promise<{ ok: boolean; id: string | null }> {
  const to = onlyDigits(phone);
  if (!to) return { ok: false, id: null };
  if (waProvider(s) !== "meta") return { ok: await waSendTemplate(s, phone, name, params), id: null };
  if (!WA_TEMPLATES[name]) { console.error(`template desconhecido: ${name}`); return { ok: false, id: null }; }
  const clean = params.map(cleanParam);
  return metaPostId(s, {
    messaging_product: "whatsapp", to, type: "template",
    template: { name, language: { code: "pt_BR" }, components: clean.length ? [{ type: "body", parameters: clean.map((t) => ({ type: "text", text: t })) }] : [] },
  });
}

// STATUS de uma mensagem acompanhada (evento whatsapp_events kind=msg_rastreada, chave wa_message_id).
// Nunca volta atrás: lida > entregue > enviada; "falhou" só vale se ainda não tinha sido entregue.
export const STATUS_MSG: Record<string, string> = { sent: "enviada", delivered: "entregue", read: "lida", failed: "falhou" };
const ORDEM_STATUS: Record<string, number> = { enviada: 1, falhou: 2, entregue: 3, lida: 4 };
export async function registrarStatusMsg(sb: any, st: any): Promise<void> {
  const novo = STATUS_MSG[String(st?.status || "")];
  if (!novo || !st?.id) return;
  const { data: ev } = await sb.from("whatsapp_events").select("id, parsed").eq("wa_message_id", String(st.id)).eq("kind", "msg_rastreada").maybeSingle();
  if (!ev) return; // mensagem comum, não acompanhada
  const p = ev.parsed || {};
  const quando = st.timestamp ? new Date(Number(st.timestamp) * 1000).toISOString() : new Date().toISOString();
  const patch: Record<string, unknown> = { ...p, [`${novo}_em`]: p[`${novo}_em`] || quando };
  if ((ORDEM_STATUS[novo] || 0) > (ORDEM_STATUS[String(p.status)] || 0)) patch.status = novo;
  if (novo === "falhou") { const e = st.errors?.[0] || {}; patch.erro = { code: e.code ?? null, titulo: String(e.title || e.message || "").slice(0, 160), detalhe: String(e.error_data?.details || "").slice(0, 240) }; }
  await sb.from("whatsapp_events").update({ parsed: patch }).eq("id", ev.id);
}

async function uazapiPost(s: WaSettings, path: string, body: unknown): Promise<boolean> {
  const url = String(s.uazapi_url || "").replace(/\/+$/, "");
  const token = s.uazapi_token || "";
  if (!url || !token) { console.error("Uazapi não configurado"); return false; }
  try {
    const res = await fetch(`${url}${path}`, {
      method: "POST", headers: { "Content-Type": "application/json", token }, body: JSON.stringify(body),
    });
    if (!res.ok) { console.error(`Uazapi ${path} falhou:`, res.status, await res.text()); return false; }
    return true;
  } catch (e) { console.error("Erro Uazapi:", e); return false; }
}

// ---------------- mídia (inbound Meta): media_id → base64 ----------------
export async function metaDownloadMedia(s: WaSettings, mediaId: string): Promise<{ data: string; media_type: string } | null> {
  const token = s.meta_wa_token || "";
  if (!token || !mediaId) return null;
  try {
    const meta = await fetch(`${GRAPH}/${mediaId}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!meta.ok) { console.error("Meta media meta falhou:", meta.status, await meta.text()); return null; }
    const j = await meta.json();
    if (!j?.url) return null;
    const bin = await fetch(j.url, { headers: { Authorization: `Bearer ${token}` } });
    if (!bin.ok) { console.error("Meta media download falhou:", bin.status); return null; }
    const mt = (bin.headers.get("content-type") || j.mime_type || "application/octet-stream").split(";")[0];
    const buf = new Uint8Array(await bin.arrayBuffer());
    let b = "";
    const CHUNK = 0x8000;
    for (let i = 0; i < buf.length; i += CHUNK) b += String.fromCharCode(...buf.subarray(i, i + CHUNK));
    return { data: btoa(b), media_type: mt };
  } catch (e) { console.error("Erro metaDownloadMedia:", e); return null; }
}

// ---------------- inbound Meta → formato normalizado do webhook ----------------
// Devolve null se o payload NÃO for da Cloud API (aí o webhook tenta o parser Uazapi).
export type MetaReferral = {
  source_id: string; source_type: string; headline: string; body: string; source_url: string; ctwa_clid: string;
};
export function parseMetaInbound(body: any): {
  provider: "meta"; fromMe: boolean; phone: string; kind: "text" | "image" | "audio" | "pdf" | "other";
  text: string; transcription: string; mediaId: string; mimetype: string; messageid: string;
  statusOnly: boolean; phoneNumberId: string; flowReply: Record<string, any> | null; isMenuReply: boolean;
  referral: MetaReferral | null; contactName: string;
} | null {
  if (body?.object !== "whatsapp_business_account") return null;
  const value = body?.entry?.[0]?.changes?.[0]?.value;
  const phoneNumberId = String(value?.metadata?.phone_number_id || "");
  const contactName = String(value?.contacts?.[0]?.profile?.name || "");
  const m = value?.messages?.[0];
  if (!m) {
    // eventos de status (sent/delivered/read) ou outros — reconhecer e ignorar
    return { provider: "meta", fromMe: false, phone: "", kind: "other", text: "", transcription: "", mediaId: "", mimetype: "", messageid: "", statusOnly: true, phoneNumberId, flowReply: null, isMenuReply: false, referral: null, contactName };
  }
  // CTWA: mensagem vinda de um anúncio de clique-para-WhatsApp traz um objeto `referral`
  // com o id do anúncio (source_id). Usado para identificar o carro/campanha do lead.
  const r = m.referral;
  const referral: MetaReferral | null = (r && r.source_id) ? {
    source_id: String(r.source_id), source_type: String(r.source_type || ""),
    headline: String(r.headline || ""), body: String(r.body || ""),
    source_url: String(r.source_url || ""), ctwa_clid: String(r.ctwa_clid || ""),
  } : null;
  const phone = onlyDigits(m.from || "");
  const type = String(m.type || "");
  let kind: "text" | "image" | "audio" | "pdf" | "other" = "other";
  let text = "";
  let mediaId = "";
  let mimetype = "";
  let flowReply: Record<string, any> | null = null;
  if (type === "text") { kind = "text"; text = m.text?.body || ""; }
  else if (type === "image") { kind = "image"; mediaId = m.image?.id || ""; mimetype = m.image?.mime_type || "image/jpeg"; text = m.image?.caption || ""; }
  else if (type === "audio") { kind = "audio"; mediaId = m.audio?.id || ""; mimetype = m.audio?.mime_type || "audio/ogg"; }
  else if (type === "document") {
    mimetype = m.document?.mime_type || "";
    mediaId = m.document?.id || ""; text = m.document?.caption || "";
    if (/pdf/i.test(mimetype)) kind = "pdf";               // outros documentos: kind "other" (só a ponte do pós-venda usa)
  } else if (type === "video") {
    // vídeo: kind "other" (o assistente não lê vídeo) — mediaId pra ponte do pós-venda repassar
    mediaId = m.video?.id || ""; mimetype = m.video?.mime_type || "video/mp4"; text = m.video?.caption || "";
  } else if (type === "interactive") {
    kind = "text";
    text = m.interactive?.list_reply?.title || m.interactive?.button_reply?.title || "";
    // Resposta de WhatsApp FLOW (formulário nativo): payload JSON em nfm_reply.response_json
    if (m.interactive?.type === "nfm_reply" && m.interactive?.nfm_reply?.response_json) {
      try { flowReply = JSON.parse(m.interactive.nfm_reply.response_json); } catch { /* payload inválido: ignora */ }
    }
  } else if (type === "button") { kind = "text"; text = m.button?.text || ""; }
  // toque em botão/lista/flow = ação intencional (não passa pelo debounce de mensagens picadas)
  const isMenuReply = type === "interactive" || type === "button";
  return { provider: "meta", fromMe: false, phone, kind, text: String(text), transcription: "", mediaId, mimetype, messageid: String(m.id || ""), statusOnly: false, phoneNumberId, flowReply, isMenuReply, referral, contactName };
}

// Verificação do webhook (GET do Meta ao cadastrar a URL): responde o hub.challenge.
export function metaVerifyChallenge(url: URL, s: WaSettings): Response | null {
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode !== "subscribe" || !challenge) return null;
  if (token && s.meta_wa_verify_token && token === s.meta_wa_verify_token) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("forbidden", { status: 403 });
}

// ---------------- REGISTRY DE TEMPLATES ----------------
// Fonte da verdade dos templates do BM. O corpo com {{n}} é o que se cadastra no gerenciador;
// render() é o fallback em texto pro provider uazapi (mesmos parâmetros, mesma ordem).
// Categorias: UTILITY (transacional) e MARKETING — separadas conforme regra do Meta.
type WaTemplate = { category: "UTILITY" | "MARKETING"; body: string; render: (p: string[]) => string; buttons?: string[]; headerImage?: boolean; example?: string[] };

export const WA_TEMPLATES: Record<string, WaTemplate> = {
  // ============ TEMPLATE-CURINGA do proativo composto por IA (MODULO-PROATIVO §6) ============
  // 4 variantes: o rótulo de quick reply é FIXO na criação (a Meta NÃO aceita texto dinâmico
  // em botão) — o compositor escolhe a variante, e {{1}} recebe o texto que a IA escreveu.
  // Categoria UTILITY: conteúdo de serviço/conta. Guarda anti-marketing na edge antes de enviar.
  copilot_msg: {
    category: "UTILITY",
    body: "Olá! {{1}} — TotexCar Co-pilot 🚗",
    render: (p) => `Olá! ${p[0]}`,
  },
  copilot_msg_sim: {
    category: "UTILITY",
    body: "Olá! {{1}} É só tocar num botão abaixo. — TotexCar Co-pilot 🚗",
    buttons: ["Sim, quero", "Agora não"],
    render: (p) => `Olá! ${p[0]}\n\n(Responda: *Sim, quero* ou *Agora não*)`,
  },
  copilot_msg_feito: {
    category: "UTILITY",
    body: "Olá! {{1}} Me conta pelos botões abaixo. — TotexCar Co-pilot 🚗",
    buttons: ["Já resolvi", "Me ajuda"],
    render: (p) => `Olá! ${p[0]}\n\n(Responda: *Já resolvi* ou *Me ajuda*)`,
  },
  copilot_msg_ver: {
    category: "UTILITY",
    body: "Olá! {{1}} Toque abaixo pra escolher. — TotexCar Co-pilot 🚗",
    buttons: ["Ver agora", "Depois"],
    render: (p) => `Olá! ${p[0]}\n\n(Responda: *Ver agora* ou *Depois*)`,
  },
  // REGISTRO DE KM (controle de manutenção): HEADER IMAGE com a peça "registro obrigatório de km".
  // Vai quando o cliente não respondeu ao pedido de km do ciclo de 10 dias. Criado sozinho na WABA
  // pelo cron (garantirTemplateImagem) — enquanto não estiver APPROVED, cai no copilot_msg de texto.
  copilot_km_registro: {
    category: "UTILITY",
    headerImage: true,
    body: "⚠️ Registro de km pendente: {{1}} Registrar o km faz parte do controle de manutenção do seu carro. Toque abaixo ou mande a foto do painel. — TotexCar Co-pilot 🚗",
    buttons: ["Mandar foto do painel", "Digitar o km"],
    example: ["seu Onix está sem atualização de quilometragem há 12 dias e a troca de óleo está chegando."],
    render: (p) => `⚠️ *Registro de km pendente*\n\n${p[0]}\n\nRegistrar o km faz parte do *controle de manutenção* do seu carro. Mande a *foto do painel* (ou digite o km) aqui mesmo.`,
  },
  // ORDEM DE SERVIÇO pra oficina parceira (fora da janela de 24h): {{1}} nº da OS · {{2}} loja · {{3}} carro ·
  // {{4}} serviço pedido · {{5}} link da oficina. Dentro da janela vai como texto livre (oficina.ts).
  copilot_os_oficina: {
    category: "UTILITY",
    body: "🔧 Ordem de serviço {{1}} da {{2}}: o {{3}} está indo para a sua oficina. Serviço pedido: {{4}}. Pelo link da oficina você confirma a chegada e registra o serviço: {{5}} Obrigado pela parceria!",
    example: ["#12", "Cardoso Veículos", "Onix 2022 prata", "troca de óleo e filtro", "https://copilot.totexmotors.com/parceiro/abc123"],
    render: (p) => `🔧 *Ordem de serviço ${p[0]}* · ${p[1]}

O *${p[2]}* está indo para a sua oficina.
Serviço pedido: ${p[3]}

Pelo link da oficina você confirma a chegada e registra o serviço:
${p[4]}

Obrigado pela parceria!`,
  },
  // parceiros que não são oficina mecânica (martelinho, funilaria, estética, autoelétrica): texto sem "oficina"
  copilot_os_parceiro: {
    category: "UTILITY",
    body: "Ordem de serviço {{1}} da {{2}}: o {{3}} foi enviado para você. Serviço pedido: {{4}}. Pelo seu link você confirma a chegada e registra o serviço: {{5}} Obrigado pela parceria!",
    example: ["#12", "Cardoso Veículos", "Onix 2022 prata", "martelinho de ouro", "https://copilot.totexmotors.com/parceiro/abc123"],
    render: (p) => `*Ordem de serviço ${p[0]}* · ${p[1]}

O *${p[2]}* foi enviado para você.
Serviço pedido: ${p[3]}

Pelo seu link você confirma a chegada e registra o serviço:
${p[4]}

Obrigado pela parceria!`,
  },
  // ===================== MARKETING (opt-in) =====================
  // "Valor Vivo": aviso mensal, SÓ pra quem pediu, quando o valor FIPE do carro mudou.
  // {{1}} saudação/nome · {{2}} carro · {{3}} valor novo · {{4}} tendência (subiu/caiu/estável)
  valor_vivo_mensal: {
    category: "MARKETING",
    body: "📊 Valor Vivo TotexMotors 🚗 Seu {{1}} agora vale {{2}} na tabela FIPE — {{3}}. Quer avaliar pra vender ou trocar sem dor de cabeça? É só tocar num botão abaixo.",
    buttons: ["Quero avaliar", "Parar avisos"],
    render: (p) => `📊 *Valor Vivo TotexMotors* 🚗\n\nSeu *${p[0]}* agora vale *${p[1]}* na tabela FIPE — ${p[2]}.\n\nQuer avaliar pra vender ou trocar sem dor de cabeça? Responde *Quero avaliar*. (Pra parar os avisos, responda *Parar avisos*.)`,
  },
  // ===================== UTILIDADE =====================
  vencimento_documento: {
    category: "UTILITY",
    body: "🔔 Lembrete TotexCar Co-pilot: {{1}} {{2}} ({{3}}). Precisa de ajuda? É só responder por aqui.",
    render: (p) => `🔔 Lembrete TotexCar Co-pilot: ${p[0]} ${p[1]} (${p[2]}). Precisa de ajuda? É só responder por aqui.`,
  },
  parcela_financiamento: {
    category: "UTILITY",
    body: "🔔 Lembrete do seu financiamento {{1}}: a parcela {{2}}, no valor de {{3}}, {{4}} ({{5}}). Sobre o boleto: {{6}} Se precisar de ajuda com o financiamento, é só responder esta mensagem. 🚗",
    render: (p) => `🔔 Lembrete do seu financiamento ${p[0]}: a parcela ${p[1]}, no valor de ${p[2]}, ${p[3]} (${p[4]}).\n\n${p[5]}`,
  },
  prazo_recurso_multa: {
    category: "UTILITY",
    body: "⚖️ Atenção ao prazo da sua multa: o período para recorrer de {{1}} {{2}} ({{3}}). Próximo passo: {{4}} Estou aqui para ajudar com o recurso, é só responder. 📄",
    render: (p) => `⚖️ O prazo para recorrer de ${p[0]} ${p[1]} (${p[2]}).\n\n${p[3]}`,
  },
  assinatura_vencendo: {
    category: "UTILITY",
    body: "🔔 Sua assinatura do TotexCar Co-pilot vence {{1}} ({{2}}). Renove em {{3}} para não perder o acesso ao seu assistente. 🚗",
    render: (p) => `🔔 Sua assinatura do TotexCar Co-pilot vence ${p[0]} (${p[1]}). Renove pra não perder o acesso:\n${p[2]}`,
  },
  assinatura_vencida: {
    category: "UTILITY",
    body: "⚠️ Sua assinatura do TotexCar Co-pilot venceu. Para continuar registrando gastos, consumo e usando o assistente, renove em {{1}} e volte a ficar em dia. 🚗",
    render: (p) => `⚠️ Sua assinatura do TotexCar Co-pilot venceu. Pra continuar registrando gastos, consumo e usar o assistente, é só renovar:\n${p[0]}`,
  },
  cortesia_vencendo: {
    category: "UTILITY",
    body: "🔔 Seu ano de cortesia do TotexCar Co-pilot, oferecido pela {{1}}, termina {{2}} ({{3}}). Continue com o preço de membro de R$ 10,99/mês renovando em {{4}} e siga com tudo em dia. 🚗",
    render: (p) => `🔔 Seu ano de cortesia do *TotexCar Co-pilot* (oferecido pela ${p[0]}) termina ${p[1]} (${p[2]}). Continue com o preço de membro, *R$ 10,99/mês*, e não perca o acesso:\n${p[3]}`,
  },
  cortesia_vencida: {
    category: "UTILITY",
    body: "⚠️ Seu ano de cortesia do TotexCar Co-pilot, oferecido pela {{1}}, chegou ao fim. Continue com tudo (gastos, consumo, revisões e multas) por R$ 10,99/mês, preço de membro, renovando em {{2}}. Até já! 🚗",
    render: (p) => `⚠️ Seu ano de cortesia do *TotexCar Co-pilot* (oferecido pela ${p[0]}) chegou ao fim. Você pode continuar com tudo — gastos, consumo, revisões e multas — por apenas *R$ 10,99/mês* (preço de membro):\n${p[1]}`,
  },
  resumo_pro_semanal: {
    category: "UTILITY",
    body: "📊 Resumo PRO da semana ({{1}}): faturou {{2}}, gastou {{3}}, resultado {{4}}. {{5}} Mande os prints de ganhos e os cupons que eu cuido do resto! 🚗",
    render: (p) => `📊 *Resumo PRO da semana* (${p[0]})\n\n💵 Faturou: ${p[1]}\n💸 Gastou: ${p[2]}\n✅ Resultado: *${p[3]}*\n${p[4]}\n\nBora pra mais uma semana! 🚗 (mande os prints de ganhos e os cupons que eu cuido do resto)`,
  },
  nps_pesquisa: {
    category: "UTILITY",
    body: "Oi {{1}}! Aqui é da {{2}}. 🙂 De 0 a 10, o quanto você recomendaria a {{2}} a um amigo? Responda só com o número. Sua resposta ajuda demais! 🙏",
    render: (p) => `Oi ${p[0]}! Aqui é da ${p[1]}. 🙂\nDe 0 a 10, o quanto você recomendaria a *${p[1]}* a um amigo?\nResponda só com o número (0 a 10). Sua resposta ajuda demais! 🙏`,
  },
  // Versão com WhatsApp FLOW (formulário nativo: nota 0-10 + comentário) — preferida no provider meta.
  // Botão "Avaliar agora" → Flow nps_pesquisa_flow (id na WABA). Resposta chega como nfm_reply no webhook.
  nps_pesquisa_flow: {
    category: "UTILITY",
    body: "Oi {{1}}! Aqui é da {{2}}. 🙂 Sua opinião vale muito pra gente: toque no botão abaixo e avalie sua experiência de compra em segundos. Obrigado! 🙏",
    render: (p) => `Oi ${p[0]}! Aqui é da ${p[1]}. 🙂\nDe 0 a 10, o quanto você recomendaria a *${p[1]}* a um amigo?\nResponda só com o número (0 a 10). Sua resposta ajuda demais! 🙏`,
  },
  // BOAS-VINDAS ATUAL (dez/2026): sem "1 ano de cortesia" nem valores, a pedido do dono da loja. Apresenta o
  // WhatsApp como canal direto com a loja e o Co-pilot do carro. As duas abaixo ficam só como reserva
  // enquanto esta não estiver aprovada na Meta.
  boas_vindas_copilot: {
    category: "UTILITY",
    body: "Olá {{1}}! Obrigado por comprar seu {{2}} na {{3}}. Este WhatsApp é o seu canal direto com a loja e o Co-pilot do seu carro: ele acompanha troca de óleo, revisão e documentos e avisa você na hora certa. Sua conta já está ativa. Responda esta mensagem para começar. 🚗",
    example: ["Ana", "Polo 2024", "Cardoso Veículos"],
    render: (p) => `Olá ${p[0]}! Obrigado por comprar seu ${p[1]} na ${p[2]}! 🎉\n\nEste WhatsApp é o seu *canal direto com a loja* e o *Co-pilot* do seu carro: ele acompanha troca de óleo, revisão e documentos e avisa você na hora certa.\n\nSua conta já está ativa. Responda esta mensagem para começar. 🚗`,
  },
  boas_vindas_cortesia_pdf: {
    // igual à boas_vindas_cortesia, mas com HEADER DOCUMENT (kit de boas-vindas em PDF anexado).
    // Criada por scripts/create-kit-template.mjs (upload do PDF de exemplo via Graph). Enquanto não
    // estiver APPROVED, o envio falha e o dealer-api cai na boas_vindas_cortesia de texto.
    category: "MARKETING",
    body: "Olá {{1}}! 🎉 Obrigado por comprar seu {{2}} na {{3}}. Sua conta no TotexCar Co-pilot foi ativada com 1 ANO DE CORTESIA da loja. No guia em anexo você vê tudo o que seu novo assistente faz: gastos, consumo, revisões, multas e mais, direto neste WhatsApp. Responda esta mensagem para começar. 🚗",
    render: (p) => `Olá ${p[0]}! 🎉 Muito obrigado por comprar seu ${p[1]} na ${p[2]}!\n\nComo presente de boas-vindas, você ganhou *1 ANO GRÁTIS* do *TotexCar Co-pilot* — seu assistente do carro no WhatsApp. No guia em anexo você vê tudo o que ele faz. 🎁\n\nSua conta já está ativa. Responda esta mensagem para começar. 🚗`,
  },
  boas_vindas_cortesia: {
    // criada como UTILITY mas o Meta RECATEGORIZOU p/ MARKETING (linguagem de presente/1 ano grátis)
    category: "MARKETING",
    body: "Olá {{1}}! 🎉 Obrigado por comprar seu {{2}} na {{3}}. Sua conta no TotexCar Co-pilot foi ativada com 1 ANO DE CORTESIA da loja: gastos, consumo, revisões, multas e mais, direto neste WhatsApp. Responda esta mensagem para começar. 🚗",
    render: (p) => `Olá ${p[0]}! 🎉 Muito obrigado por comprar seu ${p[1]} na ${p[2]}!\n\nComo presente de boas-vindas, você ganhou *1 ANO GRÁTIS* do *TotexCar Co-pilot* — seu assistente do carro no WhatsApp (gastos, consumo, revisões, multas e mais). É cortesia da ${p[2]}, você não paga nada! 🎁\n\nSua conta já está ativa. Responda esta mensagem para começar. 🚗`,
  },
  transferencia_concluida: {
    category: "UTILITY",
    body: "✅ Boa notícia, {{1}}! A transferência de propriedade do seu {{2}} foi concluída pela {{3}}. Documentação em dia! Qualquer dúvida, é só responder por aqui. 🎉",
    render: (p) => `✅ Boa notícia ${p[0]}! A *transferência de propriedade* do seu ${p[1]} foi concluída pela ${p[2]}. Documentação em dia! 🎉 Qualquer coisa, é só chamar por aqui.`,
  },
  garantia_vencendo: {
    category: "UTILITY",
    body: "🛡️ A garantia do seu {{1}} (na {{2}}) vence {{3}} ({{4}}). Aproveite para fazer uma revisão ou checagem antes de vencer.",
    render: (p) => `🛡️ A garantia do seu ${p[0]} (na ${p[1]}) vence ${p[2]} (${p[3]}). Aproveite pra fazer uma revisão/checagem antes de vencer.`,
  },
  revisao_proxima: {
    category: "UTILITY",
    body: "🔧 A próxima revisão do seu {{1}} está chegando ({{2}}). Agende com a {{3}} para manter tudo em dia. 🚗",
    render: (p) => `🔧 Sua próxima revisão do ${p[0]} está chegando (${p[1]}). Agende com a ${p[2]} pra manter tudo em dia. 🚗`,
  },
  transferencia_pendente_loja: {
    category: "UTILITY",
    body: "📄 Pós-venda {{1}}: a transferência de propriedade do cliente {{2}} ({{3}}) está pendente há {{4}} dias. Vale acompanhar para não travar. 🙏",
    render: (p) => `📄 *Pós-venda — ${p[0]}*\nA transferência de propriedade do cliente ${p[1]} (${p[2]}) está *pendente* há ${p[3]} dias. Vale acompanhar pra não travar. 🙏`,
  },
  alerta_nps_loja: {
    category: "UTILITY",
    body: "⚠️ Alerta de pós-venda {{1}}: o cliente {{2}} avaliou a experiência com nota {{3}}. Contato: {{4}}. Vale um contato rápido para recuperar. 📞",
    render: (p) => `⚠️ *Alerta de pós-venda — ${p[0]}*\nCliente ${p[1]} deu nota *${p[2]}* no NPS.\nContato: ${p[3]}\nVale um contato rápido pra recuperar. 📞`,
  },
  chamado_suporte: {
    category: "UTILITY",
    body: "🆘 Novo chamado de suporte com urgência {{1}} aberto no TotexCar Co-pilot. Cliente: {{2}}, plano {{3}}. Assunto: {{4}}. Resumo do caso: {{5}}. Número do ticket para acompanhamento: {{6}}. Responda o cliente assim que possível.",
    render: (p) => `🆘 SUPORTE TCF — chamado ${p[0]}\n\n👤 ${p[1]}\n💼 Plano: ${p[2]}\n\n📌 ${p[3]}\n${p[4]}\n\nTicket: ${p[5]}`,
  },
  pedido_recompra_loja: {
    category: "UTILITY",
    body: "🚗 Pedido de recompra na {{1}}: {{2}} avaliou o {{3}} pela tabela FIPE e pediu recompra por {{4}}. Contato: {{5}}. Veja os detalhes no Painel do Lojista.",
    render: (p) => `🚗 *Pedido de recompra — ${p[0]}*\n${p[1]} avaliou o ${p[2]} pela FIPE e pediu recompra por ${p[3]}.\nContato: ${p[4]}\nVeja os detalhes no Painel do Lojista.`,
  },
  // ===================== MARKETING =====================
  convite_copilot_loja: {
    category: "MARKETING",
    body: "Olá {{1}}! 🎉 Obrigado por comprar {{2}} na {{3}}. Como nosso cliente, você tem acesso ao TotexCar Co-pilot, o assistente do seu carro no WhatsApp (gastos, consumo, revisões, multas e mais), com um bônus especial. Ative em {{4}} e comece a cuidar do seu carro hoje mesmo. 🚗",
    render: (p) => `Olá ${p[0]}! 🎉 Muito obrigado por comprar ${p[1]} na ${p[2]}!\n\nComo nosso cliente, você ganhou acesso ao *TotexCar Co-pilot* — seu assistente do carro no WhatsApp (gastos, consumo, revisões, multas e mais), com um bônus especial:\n${p[3]}\n\nQualquer dúvida é só chamar por aqui. Boa estrada! 🚗`,
  },
  radar_match: {
    category: "MARKETING",
    body: "🎯 Radar Totex: apareceu um carro que combina com o que você procura ({{1}}): {{2}} por {{3}}. Veja: {{4}} — Gostou? Responda que eu aviso a loja do seu interesse na hora. 😉",
    render: (p) => `🎯 *Radar Totex* — apareceu um carro que combina com o que você procura (${p[0]}):\n\n${p[1]} por ${p[2]}\n${p[3]}\n\nGostou? Responda que eu aviso a loja do seu interesse na hora. 😉`,
  },
  aniversario_compra: {
    category: "MARKETING",
    body: "🎉 Faz 1 ano que você comprou seu {{1}} na {{2}}! Obrigado pela confiança. Precisando de qualquer coisa com o carro, é só chamar. E se pensar em trocar, a gente te ajuda. 🚗",
    render: (p) => `🎉 Faz 1 ano que você comprou seu ${p[0]} na ${p[1]}! Obrigado pela confiança. Precisando de qualquer coisa com o carro, é só chamar. E se pensar em trocar, a gente te ajuda. 🚗`,
  },
  campanha_loja: {
    category: "MARKETING",
    body: "Olá {{1}}! Mensagem da {{2}}: {{3}} Para não receber novidades da loja, responda SAIR.",
    render: (p) => `Olá ${p[0]}! Mensagem da ${p[1]}:\n\n${p[2]}`,
  },
};

// Garante que um template SÓ TEXTO do registry exista na WABA (cria se faltar; mesma ideia do de imagem abaixo).
export async function garantirTemplateTexto(s: WaSettings, name: string): Promise<string> {
  const tpl = WA_TEMPLATES[name];
  const token = s.meta_wa_token || "", waba = s.meta_waba_id || "";
  if (!tpl || tpl.headerImage || waProvider(s) !== "meta" || !token || !waba) return "sem_meta";
  try {
    const auth = { Authorization: `Bearer ${token}` };
    const lr = await fetch(`${GRAPH}/${waba}/message_templates?name=${encodeURIComponent(name)}&fields=name,status&limit=5`, { headers: auth });
    const lj = await lr.json().catch(() => ({}));
    const atual = (lj?.data || []).find((t: any) => t.name === name);
    if (atual) return String(atual.status || "existe");
    const components: any[] = [{ type: "BODY", text: tpl.body, ...(tpl.example ? { example: { body_text: [tpl.example] } } : {}) }];
    if (tpl.buttons?.length) components.push({ type: "BUTTONS", buttons: tpl.buttons.map((t) => ({ type: "QUICK_REPLY", text: t })) });
    const cr = await fetch(`${GRAPH}/${waba}/message_templates`, {
      method: "POST", headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ name, language: "pt_BR", category: tpl.category, components }),
    });
    const cj = await cr.json().catch(() => ({}));
    if (!cr.ok) { console.error("garantirTemplateTexto:", JSON.stringify(cj?.error || cj).slice(0, 300)); return "erro_criar"; }
    return `criado_${cj.status || "PENDING"}`;
  } catch (e) { console.error("garantirTemplateTexto:", e); return "erro"; }
}

// Garante que um template com HEADER IMAGE do registry exista na WABA (cria se faltar). Barato: 1 GET por
// chamada; só cria quando não existe. Devolve o status atual (APPROVED/PENDING/REJECTED/criado/erro).
export async function garantirTemplateImagem(s: WaSettings, name: string, imageUrl: string): Promise<string> {
  const tpl = WA_TEMPLATES[name];
  const token = s.meta_wa_token || "", waba = s.meta_waba_id || "";
  if (!tpl?.headerImage || waProvider(s) !== "meta" || !token || !waba) return "sem_meta";
  try {
    const auth = { Authorization: `Bearer ${token}` };
    const lr = await fetch(`${GRAPH}/${waba}/message_templates?name=${encodeURIComponent(name)}&fields=name,status&limit=5`, { headers: auth });
    const lj = await lr.json().catch(() => ({}));
    const atual = (lj?.data || []).find((t: any) => t.name === name);
    if (atual) return String(atual.status || "existe");
    // header de exemplo: Resumable Upload API (o "app" é resolvido pelo token do system user)
    const img = await fetch(imageUrl);
    if (!img.ok) return `erro_imagem_${img.status}`;
    const bytes = new Uint8Array(await img.arrayBuffer());
    const mime = (img.headers.get("content-type") || "image/jpeg").split(";")[0];
    const st = await fetch(`${GRAPH}/app/uploads?file_length=${bytes.length}&file_type=${encodeURIComponent(mime)}&access_token=${encodeURIComponent(token)}`, { method: "POST" });
    const sj = await st.json().catch(() => ({}));
    if (!sj?.id) return "erro_upload_sessao";
    const up = await fetch(`${GRAPH}/${sj.id}`, { method: "POST", headers: { Authorization: `OAuth ${token}`, file_offset: "0", "Content-Type": "application/octet-stream" }, body: bytes });
    const uj = await up.json().catch(() => ({}));
    if (!uj?.h) return "erro_upload";
    const components: any[] = [
      { type: "HEADER", format: "IMAGE", example: { header_handle: [uj.h] } },
      { type: "BODY", text: tpl.body, ...(tpl.example ? { example: { body_text: [tpl.example] } } : {}) },
    ];
    if (tpl.buttons?.length) components.push({ type: "BUTTONS", buttons: tpl.buttons.map((t) => ({ type: "QUICK_REPLY", text: t })) });
    const cr = await fetch(`${GRAPH}/${waba}/message_templates`, {
      method: "POST", headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ name, language: "pt_BR", category: tpl.category, components }),
    });
    const cj = await cr.json().catch(() => ({}));
    if (!cr.ok) { console.error("garantirTemplateImagem:", JSON.stringify(cj?.error || cj).slice(0, 300)); return "erro_criar"; }
    return `criado_${cj.status || "PENDING"}`;
  } catch (e) { console.error("garantirTemplateImagem:", e); return "erro"; }
}
