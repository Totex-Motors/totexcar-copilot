// INDICAÇÃO DEPOIS DA ENTREGA: no mesmo dia do "Tudo certo" do checklist, às 20h30 (ou às 10h do dia seguinte,
// se a entrega foi depois das 20h30), o cliente recebe o vídeo de indicação com o código e o link dele.
// Só sai com a janela de 24 h aberta (mensagem livre da API oficial); fora dela não envia nada.
// A indicação que chega pelo link fica ligada ao VENDEDOR que vendeu para o indicador.
import { loadWaSettings, waProvider, waUploadMedia, waSendMediaId } from "./wa.ts";
import { janelaAberta, variantesTel } from "./posvenda.ts";
import { ehTeste } from "./teste.ts";

// vídeo por loja (a peça é da marca da loja); loja sem vídeo não envia
const VIDEO: Record<string, string> = { "Cardoso Veículos": "https://copilot.totexmotors.com/videos/indicacao-cardoso.mp4" };
const MARKETPLACE = (Deno.env.get("MARKETPLACE_URL") || "https://totexmotors.com").replace(/\/+$/, "");
const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const brAgora = () => new Date(Date.now() - 3 * 3600_000); // relógio de Brasília em campos UTC
const brDe = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600_000);

// quando o vídeo deve sair para uma entrega confirmada em `iso` (instante real, em ms)
export function horaDoVideo(iso: string): number {
  const c = brDe(iso), antes = c.getUTCHours() * 60 + c.getUTCMinutes() < 20 * 60 + 30;
  const d = new Date(Date.UTC(c.getUTCFullYear(), c.getUTCMonth(), c.getUTCDate() + (antes ? 0 : 1), antes ? 20 : 10, antes ? 30 : 0));
  return d.getTime() + 3 * 3600_000;
}

// vendedor que vendeu para este cliente (a venda mais recente dele na loja)
export async function vendedorDoCliente(sb: any, loja: string | null, userId: string | null, phone: string | null): Promise<{ id: string; nome: string } | null> {
  try {
    let q = sb.from("postsale_journeys").select("vendedor_id, created_at").not("vendedor_id", "is", null).order("created_at", { ascending: false }).limit(1);
    if (loja) q = q.eq("dealership", loja);
    const vs = phone ? variantesTel(phone) : [];
    if (userId && vs.length) q = q.or(`user_id.eq.${userId},customer_phone.in.(${vs.join(",")})`);
    else if (userId) q = q.eq("user_id", userId);
    else if (vs.length) q = q.in("customer_phone", vs);
    else return null;
    const { data } = await q;
    const vid = data?.[0]?.vendedor_id;
    if (!vid) return null;
    const { data: v } = await sb.from("posvenda_equipe").select("id, nome, ativo").eq("id", vid).maybeSingle();
    return v && v.ativo !== false ? { id: v.id, nome: v.nome } : null;
  } catch { return null; }
}

export async function indicacaoVideoTick(sb: any): Promise<number> {
  const agora = Date.now();
  const { data: cs } = await sb.from("entrega_checklists").select("id, dealership, user_id, customer_phone, customer_name, confirmado_em")
    .eq("status", "ok").is("indicacao_video_em", null).gte("confirmado_em", new Date(agora - 36 * 3600_000).toISOString()).limit(50);
  const devidos = (cs || []).filter((c: any) => VIDEO[c.dealership] && c.customer_phone && c.confirmado_em && agora >= horaDoVideo(c.confirmado_em));
  if (!devidos.length) return 0;
  const fecha = (id: string, res: string) => sb.from("entrega_checklists").update({ indicacao_video_em: new Date().toISOString(), indicacao_video_res: res }).eq("id", id);
  const s = await loadWaSettings(sb);
  const { data: cfg } = await sb.from("app_settings").select("referral_bonus_total").eq("id", 1).maybeSingle();
  const metade = Math.round((Number(cfg?.referral_bonus_total) || 1000) / 2);
  const midia: Record<string, string | null> = {};
  let n = 0;
  for (const c of devidos) {
    try {
      if (ehTeste(c.customer_name)) { await fecha(c.id, "teste"); continue; }
      if (waProvider(s) !== "meta") { await fecha(c.id, "sem_api_oficial"); continue; }
      if (!(await janelaAberta(sb, c.customer_phone))) { await fecha(c.id, "janela_fechada"); continue; }
      let codigo: string | null = null;
      if (c.user_id) { const { data: u } = await sb.from("users").select("referral_code").eq("id", c.user_id).maybeSingle(); codigo = u?.referral_code || null; }
      if (!codigo) { await fecha(c.id, "sem_codigo"); continue; }
      if (!(c.dealership in midia)) {
        const r = await fetch(VIDEO[c.dealership]);
        midia[c.dealership] = r.ok ? await waUploadMedia(s, new Uint8Array(await r.arrayBuffer()), "video/mp4", "indicacao.mp4") : null;
      }
      const id = midia[c.dealership];
      if (!id) { await fecha(c.id, "video_indisponivel"); continue; }
      const nome = String(c.customer_name || "").trim().split(/\s+/)[0];
      const link = `${MARKETPLACE}/loja/${slug(c.dealership)}?ref=${encodeURIComponent(codigo)}`;
      const legenda = `🎁 ${nome ? `${nome}, parabéns` : "Parabéns"} pelo carro novo!\n\nIndique a ${c.dealership} e ganhe *até R$ ${metade.toLocaleString("pt-BR")}* a cada pessoa que comprar. Quem você indica também ganha um prêmio na compra.\n\nSeu código: *${String(codigo).toUpperCase()}*\nSeu link, para mandar a quem quer trocar de carro:\n${link}\n\nNo aplicativo, em *Indique e Ganhe*, você escolhe como dividir o prêmio com o seu amigo.`;
      const ok = await waSendMediaId(s, c.customer_phone, "video", id, legenda);
      await fecha(c.id, ok ? "enviado" : "falhou");
      if (ok) n++;
    } catch (e) { console.error("indicacaoVideo:", e); await fecha(c.id, "erro"); }
  }
  return n;
}
