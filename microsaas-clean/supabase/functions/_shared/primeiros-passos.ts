// PRIMEIROS PASSOS DO CLIENTE — logo depois do "Tudo certo" do checklist de entrega (com o vendedor ao lado),
// o Co-pilot mostra em 3 passos curtos, um botão por passo, o que ele faz pelo carro:
//   1) o carro já está cadastrado (km da entrega e próxima troca de óleo), sem o cliente digitar nada;
//   2) um teste: mandar o valor de um abastecimento, escrito ou por mensagem de voz;
//   3) daqui pra frente: os avisos e, principalmente, o canal direto com a loja (vendedor e gerente).
// Regras do dono da loja: não pergunta se o cliente quer ver (só o botão "Mostrar"), não manda lembrete se
// ele parar no meio e não pergunta depois "como está o carro". O estado fica em whatsapp_events
// (kind = "primeiros_passos"), para o botão só valer para quem recebeu o convite.
import { estadoOleo } from "./oleo.ts";

export const BTN_PP_MOSTRAR = "▶️ Mostrar";
export const BTN_PP_PROXIMO = "Próximo ➡️";
export const BTN_PP_ULTIMO = "Último passo ➡️";

const dig = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const norm = (t: string) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
const kmBR = (n: number) => `${Math.round(n).toLocaleString("pt-BR")} km`;
const dataBR = (iso: string) => String(iso).slice(0, 10).split("-").reverse().join("/");
const VALIDADE_DIAS = 7;

type Passo = { texto: string; botoes: string[] };

// convite, enviado depois do registro da entrega: afirma (não pergunta) e tem um botão só
export function convitePrimeirosPassos(primeiro: string, loja: string): Passo {
  return {
    texto: `🎁 ${primeiro ? `${primeiro}, o` : "O"} *Co-pilot* é um presente da *${loja}* pra você: o copiloto do seu carro, aqui no WhatsApp.\n\nEm 1 minuto eu te mostro o que eu faço por ele. 👇`,
    botoes: [BTN_PP_MOSTRAR],
  };
}

// guarda o convite (dedup: 1 por checklist)
export async function abrirPrimeirosPassos(sb: any, c: any): Promise<boolean> {
  try {
    const phone = dig(c.customer_phone);
    if (!phone || !c.dealership) return false;
    const { data: ja } = await sb.from("whatsapp_events").select("id").eq("from_phone", phone).eq("kind", "primeiros_passos")
      .contains("parsed", { checklist_id: c.id }).limit(1);
    if (ja?.length) return false;
    const { error } = await sb.from("whatsapp_events").insert({
      from_phone: phone, user_id: c.user_id || null, kind: "primeiros_passos", status: "pending", raw: {},
      parsed: { passo: 0, checklist_id: c.id, dealership: c.dealership, car_desc: c.car_desc || null, placa: c.placa || null,
        km: c.km || null, account_id: c.account_id || null, vendedor_id: c.vendedor_id || null },
    });
    return !error;
  } catch { return false; }
}

async function pendente(sb: any, phone: string): Promise<any | null> {
  const desde = new Date(Date.now() - VALIDADE_DIAS * 86400000).toISOString();
  const { data } = await sb.from("whatsapp_events").select("id, user_id, parsed").eq("from_phone", dig(phone)).eq("kind", "primeiros_passos")
    .eq("status", "pending").gte("created_at", desde).order("created_at", { ascending: false }).limit(1);
  return data?.[0] || null;
}

// em que passo o cliente está (para o assistente saber, no passo 2, que ele está fazendo o teste)
export async function passoAtual(sb: any, phone: string): Promise<number | null> {
  try { const p = await pendente(sb, phone); return p ? Number(p.parsed?.passo) || 0 : null; } catch { return null; }
}

async function linhaOleo(sb: any, userId: string | null, accountId: string | null): Promise<{ linha: string; temData: boolean }> {
  try {
    if (!userId) throw new Error("sem_usuario");
    const { data: user } = await sb.from("users").select("*").eq("id", userId).maybeSingle();
    let q = sb.from("accounts").select("*").eq("user_id", userId).eq("is_active", true);
    if (accountId) q = q.eq("id", accountId);
    const { data: accs } = await q.limit(1);
    const e = await estadoOleo(sb, user, accs?.[0] || null);
    if (e.ativo && e.proximaKm) return { temData: true, linha: `🛢️ Próxima troca de óleo: aos *${kmBR(e.proximaKm)}*${e.proximaData ? ` (por volta de ${dataBR(e.proximaData)})` : ""}` };
  } catch { /* cai no texto sem data */ }
  return { temData: false, linha: "🛢️ Troca de óleo: eu acompanho pelo km e te aviso quando estiver chegando a hora" };
}

// Resposta a um botão dos primeiros passos. null = não é um botão daqui (ou não há convite pendente).
export async function responderPrimeirosPassos(sb: any, phone: string, text: string): Promise<Passo | null> {
  const t = norm(text);
  const alvo = t === norm(BTN_PP_MOSTRAR) ? 1 : t === norm(BTN_PP_PROXIMO) ? 2 : t === norm(BTN_PP_ULTIMO) ? 3 : 0;
  if (!alvo) return null;
  const p = await pendente(sb, phone);
  if (!p) return null;
  const d = p.parsed || {};
  const loja = String(d.dealership || "loja");
  const marcar = async (passo: number, fim = false) => {
    await sb.from("whatsapp_events").update({ status: fim ? "processed" : "pending", parsed: { ...d, passo } }).eq("id", p.id);
  };

  if (alvo === 1) {
    await marcar(1);
    const carro = `${d.car_desc || "Seu carro"}${d.placa ? ` · ${d.placa}` : ""}`;
    const linhas = [`*1 de 3 · Seu carro já está comigo* ✅`, ``, `🚗 ${carro}`];
    if (d.km) linhas.push(`🛣️ Km na entrega: *${kmBR(Number(d.km))}*`);
    const oleo = await linhaOleo(sb, p.user_id || null, d.account_id || null);
    linhas.push(oleo.linha, ``, oleo.temData ? `Você não precisa digitar nada: eu acompanho e te aviso na hora certa.` : `Você não precisa digitar nada: já está tudo cadastrado.`);
    return { texto: linhas.join("\n"), botoes: [BTN_PP_PROXIMO] };
  }
  if (alvo === 2) {
    await marcar(2);
    return {
      texto: [
        `*2 de 3 · Faça um teste agora* ⛽`, ``,
        `Me mande o valor de um abastecimento, do jeito que for mais fácil:`,
        `• escrevendo: _abasteci 150 reais_`,
        `• ou por *mensagem de voz* 🎤`, ``,
        `Eu anoto e vou montando o controle de gastos e o consumo do seu carro. Vale pra qualquer gasto: lavagem, pedágio, estacionamento.`, ``,
        `Depois, toque no botão abaixo.`,
      ].join("\n"),
      botoes: [BTN_PP_ULTIMO],
    };
  }
  await marcar(3, true);
  let vendedor = "";
  try {
    if (d.vendedor_id) vendedor = String((await sb.from("posvenda_equipe").select("nome").eq("id", d.vendedor_id).maybeSingle()).data?.nome || "").trim().split(/\s+/)[0];
  } catch { /* sem nome do vendedor */ }
  return {
    texto: [
      `*3 de 3 · Daqui pra frente* 🤝`, ``,
      `*Eu te aviso na hora certa:* troca de óleo, revisão, IPVA e licenciamento.`, ``,
      `*Este é o seu canal direto com a ${loja}.* Precisa falar com ${vendedor ? `o ${vendedor}, seu vendedor,` : "o seu vendedor"} ou com o gerente? Dúvida, garantia, documento? Escreva ou mande um áudio aqui: eu aciono a loja e você é atendido por este mesmo número.`, ``,
      `O Co-pilot é um presente da *${loja}* pra cuidar do seu carro com você. Só te chamo quando for importante pra ele. 😉`, ``,
      `Salve este número como *Co-pilot ${loja}*. Boa viagem! 🚗`,
    ].join("\n"),
    botoes: [],
  };
}
