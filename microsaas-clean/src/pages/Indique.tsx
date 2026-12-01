import { useMemo, useState, useEffect } from "react";
import { Navigate } from "react-router-dom";
import { Gift, Share2, Copy, Store, Car, KeyRound, Save, ExternalLink, Droplet, MessageCircle, ChevronDown } from "lucide-react";
import { MgShell } from "@/components/mg/MgShell";
import { useCurrentUser } from "@/hooks/useAuth";
import { toast } from "@/hooks/use-toast";
import { HeroiCliente, Reais } from "@/components/cliente/HeroiCliente";
import { PecaMontada } from "@/components/cliente/Pecas";
import { lapLinhaDoTempo } from "@/lapidacao/pecas";
import {
  useMarketplaceFeed, useReferralEvents, useUpdatePixKey, useUpdatePresente, presenteDoAmigo,
  carReferralLink, storeReferralLink, type MarketplaceCar,
} from "@/hooks/useReferral";

const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v || 0);
const brl0 = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v || 0);

function shareToFriend(link: string, msg: string) {
  try { navigator.clipboard?.writeText(link); } catch { /* */ }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${msg} ${link}`)}`, "_blank", "noopener");
}
// Link de compartilhamento do carro: usa a página /oferta (prévia rica com a FOTO do carro
// pro robô do WhatsApp) que redireciona a pessoa pro Co-pilot. Compartilhar o wa.me direto
// fazia o preview cair na foto de perfil (logo TotexMotors) — nunca a foto do carro.
// O ?i=<code> repassa o indicador pro Co-pilot creditar a indicação.
function copilotShareLink(carId: string, code?: string | null): string {
  const base = `${window.location.origin}/oferta?c=${encodeURIComponent(carId)}`;
  return code ? `${base}&i=${encodeURIComponent(code)}` : base;
}
async function shareSmart(text: string, url: string) {
  try { if (typeof navigator !== "undefined" && (navigator as any).share) { await (navigator as any).share({ text, url }); return; } } catch { return; }
  try { await navigator.clipboard?.writeText(`${text} ${url}`); } catch { /* */ }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, "_blank", "noopener");
}

// TELA INDIQUE E GANHE — comissão por venda + brinde pro amigo. Padrão Minha Garagem.
export default function Indique() {
  const { userData, userId, loading } = useCurrentUser();
  const { data: feed, isLoading: loadingFeed } = useMarketplaceFeed(!!userId);
  const { data: events } = useReferralEvents(userId);
  const updatePix = useUpdatePixKey();
  const updatePresente = useUpdatePresente();

  const [pix, setPix] = useState("");
  useEffect(() => { if (userData?.pix_key != null) setPix(userData.pix_key); }, [userData?.pix_key]);

  const code = (feed?.referral_code || userData?.referral_code) as string | undefined;
  const storeName = feed?.dealership?.name || userData?.dealership || "Totexmotors";
  // bônus por venda indicada: o indicador escolhe quanto vira presente para o amigo
  const bonus = Number(feed?.bonus_total) || 1000;
  const [presente, setPresente] = useState<number | null>(null);
  useEffect(() => {
    const p = feed?.presente ?? (userData as any)?.indicacao_presente;
    if (p != null && presente == null) setPresente(Math.min(Math.max(Number(p) || 0, 0), bonus));
  }, [feed?.presente, (userData as any)?.indicacao_presente, bonus, presente]);
  const presenteAtual = presente ?? Math.min(500, bonus);
  const bonusTroca = Number(feed?.bonus_troca ?? 2000) || 0;
  const offer = presenteDoAmigo(presenteAtual, bonusTroca);
  const escolherPresente = (v: number) => {
    if (!userId || v === presenteAtual) return;
    const antes = presenteAtual;
    setPresente(v);
    updatePresente.mutate({ userId, presente: v }, {
      onSuccess: () => toast({ title: "Divisão salva", description: v > 0 ? `Seu amigo ganha ${brl0(v)} de presente.` : "O bônus inteiro fica com você." }),
      onError: () => { setPresente(antes); toast({ title: "Não foi possível salvar", variant: "destructive" }); },
    });
  };
  const cars = feed?.cars || [];

  const stats = useMemo(() => {
    const list = events || [];
    const sales = list.filter((e) => e.type === "sale");
    const aReceber = sales.filter((e) => e.status === "pending").reduce((s, e) => s + Number(e.value || 0), 0);
    const pago = sales.filter((e) => e.status === "paid").reduce((s, e) => s + Number(e.value || 0), 0);
    const oleos = sales.filter((e) => !e.oleo_indicador_at).length;   // trocas de óleo grátis ainda não usadas
    return { vendas: sales.length, aReceber, pago, oleos };
  }, [events]);

  const copy = async (link: string) => {
    try { await navigator.clipboard.writeText(link); toast({ title: "Link copiado" }); }
    catch { toast({ title: "Não foi possível copiar", variant: "destructive" }); }
  };

  const shareStore = () => {
    const link = storeReferralLink(feed?.dealership?.url, code);
    if (!link) { toast({ title: "Loja indisponível no marketplace", variant: "destructive" }); return; }
    shareToFriend(link, `Conheça os carros da ${storeName}! Pela minha indicação você ganha ${offer}.${code ? ` Na loja, fale meu código ${code}.` : ""} Veja o estoque:`);
  };

  if (loading) return <div className="min-h-screen grid place-items-center bg-[#EEF2F0]"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#0C6E6A]" /></div>;
  if (userData?.role === "dealer") return <Navigate to="/lojista" replace />;

  return (
    <MgShell title="Indique e Ganhe" back="/">
      <div className="stack">
        {/* bloco principal (quando já há indicações): o que há a receber, os números e cada indicação no tempo.
            Sem indicações ainda, só o código, num cartão neutro (não há número para a vitrine). */}
        {events && events.length > 0 ? (
          <HeroiCliente
            id="heroi-indique"
            textura="ondas"
            rotulo="A receber"
            numero={<Reais valor={stats.aReceber} />}
            numeros={[
              { rotulo: "Vendas", valor: stats.vendas },
              { rotulo: "Recebido", valor: brl(stats.pago) },
              { rotulo: "Seu código", valor: code || "—" },
            ]}
            faixa={
              <PecaMontada
                desenhar={lapLinhaDoTempo}
                dados={{
                  itens: events.slice(0, 24).map((e) => ({ nome: `${e.car_title || e.dealership || "Indicação"} (${e.type === "sale" ? "Venda" : e.type === "lead" ? "Lead" : "Clique"})`, data: String(e.created_at).split("T")[0], destaque: e.type === "sale" && e.status !== "paid" })),
                  rotulo: "Data da indicação", rotuloDestaque: "a receber",   // as 24 mais recentes (a lista já vem da mais nova para a mais antiga)
                }}
                chave={events.map((e) => `${e.id}:${e.status}`).join("|")}
              />
            }
          />
        ) : (
          <div className="card pad">
            <div className="eyebrow">Seu código</div>
            <div className="mono" style={{ fontSize: 20, lineHeight: "24px", fontWeight: 600, marginTop: 4 }}>{code || "—"}</div>
          </div>
        )}

        {/* bônus da indicação: o indicador decide quanto vira presente para o amigo */}
        <section className="card pad ind-bonus" aria-labelledby="ind-bonus-titulo">
          <h2 id="ind-bonus-titulo" className="cartao-dado-titulo" style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 0 }}><Gift size={20} strokeWidth={1.75} style={{ color: "var(--brand)", flex: "none" }} /> Cada venda indicada vale {brl0(bonus)}</h2>
          <p style={{ fontSize: 13, color: "var(--muted)", margin: "8px 0 12px", lineHeight: "18px" }}>Você decide quanto vira presente para o amigo na compra. O resto cai no seu PIX quando a {storeName} confirma a venda.</p>
          <div className="ind-opcoes" role="radiogroup" aria-label="Como dividir o bônus">
            {[
              { v: 0, t: "Tudo para mim", s: `${brl0(bonus)} no seu PIX` },
              { v: Math.round(bonus / 2), t: "Metade de presente", s: `${brl0(bonus - Math.round(bonus / 2))} para você e ${brl0(Math.round(bonus / 2))} para o amigo` },
              { v: bonus, t: "Tudo de presente", s: `${brl0(bonus)} de presente para o amigo` },
            ].map((o) => (
              <button key={o.v} type="button" role="radio" aria-checked={presenteAtual === o.v} className={`ind-opcao${presenteAtual === o.v ? " on" : ""}`} onClick={() => escolherPresente(o.v)} disabled={updatePresente.isPending}>
                <span className="ind-radio" aria-hidden="true" />
                <span><b>{o.t}</b><small>{o.s}</small></span>
              </button>
            ))}
          </div>
          {/* a divisão desenhada: a parte de quem indica e a do amigo, na proporção */}
          <div className="ind-divisao" aria-hidden="true">
            <div className="ind-barra">
              {bonus - presenteAtual > 0 && <span className="voce" style={{ flex: bonus - presenteAtual }} />}
              {presenteAtual > 0 && <span className="amigo" style={{ flex: presenteAtual }} />}
            </div>
            <div className="ind-legenda"><span><i className="voce" />Você <b>{brl0(bonus - presenteAtual)}</b></span><span><i className="amigo" />Amigo <b>{brl0(presenteAtual)}</b></span></div>
          </div>
          {bonusTroca > 0 && (
            <div className="ind-troca">
              <Car size={20} strokeWidth={1.75} />
              <p><b>E o amigo ainda ganha {brl0(bonusTroca)} de bônus no carro da troca.</b> Exclusivo da indicação: na loja, ele apresenta o seu nome ou o código <span className="mono">{code || "—"}</span>.</p>
            </div>
          )}
          <p className="ind-oleo"><Droplet size={16} strokeWidth={1.75} /> Venda confirmada: a primeira troca de óleo é grátis para você e para o amigo.</p>
          <details className="ind-regras">
            <summary>Regras da indicação <ChevronDown size={16} strokeWidth={1.75} /></summary>
            <ul>
              <li>Vale para indicações feitas a partir de 01/12/2026. Não é retroativo.</li>
              <li>O amigo precisa chegar pelo seu link ou com o seu código.</li>
              <li>A divisão que estiver escolhida quando o amigo chega vale para aquela indicação.</li>
              <li>O presente do amigo é abatido no fechamento da compra.</li>
              {bonusTroca > 0 && <li>O bônus de {brl0(bonusTroca)} no carro da troca vale quando o amigo dá um carro na troca e apresenta na loja o seu nome ou o seu código.</li>}
              <li>A sua parte cai no seu PIX depois que a loja confirma a venda.</li>
              <li>A troca de óleo grátis vale uma vez por venda indicada, para você e para o amigo, na loja.</li>
            </ul>
          </details>
        </section>

        {stats.oleos > 0 && (
          <a className="card pad ind-oleo-card" href={`https://wa.me/5511963786699?text=${encodeURIComponent("Oi! Quero agendar a troca de óleo grátis da minha indicação.")}`} target="_blank" rel="noreferrer">
            <span className="offer-ico"><Droplet size={20} strokeWidth={1.75} /></span>
            <span style={{ flex: 1, minWidth: 0 }}><b>{stats.oleos === 1 ? "Você tem 1 troca de óleo grátis" : `Você tem ${stats.oleos} trocas de óleo grátis`}</b><small>Agende pelo WhatsApp do Copiloto</small></span>
            <MessageCircle size={20} strokeWidth={1.75} style={{ color: "var(--brand)", flex: "none" }} />
          </a>
        )}

        {/* indicar o Co-pilot */}
        <section className="card pad">
          <h2 className="cartao-dado-titulo" style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 0 }}><Gift size={20} strokeWidth={1.75} style={{ color: "var(--brand)", flex: "none" }} /> Indique o Co-pilot e ganhe +30 dias</h2>
          <p style={{ fontSize: 12, color: "var(--muted)", margin: "8px 0 12px", lineHeight: "16px" }}>
            Amigo se cadastra pelo seu link e registra o carro → depois de 7 dias de uso, <b style={{ color: "var(--ink)", fontWeight: 600 }}>você ganha 30 dias grátis no seu plano</b> (até 12x/ano).
          </p>
          <button className="btn-primary" disabled={!code} onClick={() => {
            const link = `${window.location.origin}/auth?tab=register&ref=${encodeURIComponent(code || "")}`;
            shareToFriend(link, "Estou usando o TotexCar Co-pilot pra cuidar do meu carro pelo WhatsApp (gastos, revisao, multas, FIPE). Cadastre-se pelo meu link:");
          }}><Share2 size={16} strokeWidth={1.75} /> Indicar pelo WhatsApp</button>
        </section>

        {/* recebimento (PIX) + indicar a loja */}
        <section className="card pad">
          <h2 className="cartao-dado-titulo" style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}><KeyRound size={20} strokeWidth={1.75} style={{ color: "var(--brand)", flex: "none" }} /> Recebimento</h2>
          <label className="lbl">Sua chave PIX (para receber as comissões)</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input className="field" value={pix} onChange={(e) => setPix(e.target.value)} placeholder="CPF, e-mail, telefone ou aleatória" />
            <button className="sbtn so-icone" aria-label="Salvar chave PIX" style={{ flex: "none", minWidth: 46, minHeight: 46 }} disabled={updatePix.isPending || !userId} onClick={() => userId && updatePix.mutate({ userId, pixKey: pix.trim() }, {
              onSuccess: () => toast({ title: "Chave PIX salva" }),
              onError: (e: any) => toast({ title: "Erro", description: String(e?.message || e), variant: "destructive" }),
            })}><Save size={16} strokeWidth={1.75} /></button>
          </div>
          <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 8 }}>A loja usa essa chave pra te pagar a comissão das vendas confirmadas.</p>
          {feed?.dealership?.url && (
            <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--line)" }}>
              <label className="lbl" style={{ display: "flex", alignItems: "center", gap: 8 }}><Store size={16} strokeWidth={1.75} /> Indicar a {storeName}</label>
              <button className="btn-primary" onClick={shareStore}><Share2 size={16} strokeWidth={1.75} /> Compartilhar a loja</button>
              <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 8 }}>Link da loja no marketplace com o seu código.</p>
            </div>
          )}
        </section>

        {/* histórico */}
        <div>
          <div className="eyebrow" style={{ margin: "4px 0 8px" }}>Minhas indicações ({events?.length || 0})</div>
          {events && events.length ? (
            <section className="card" style={{ maxHeight: 340, overflow: "auto" }}>
              {events.map((e) => (
                <div key={e.id} className="list-row">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="t">{e.car_title || e.dealership || "Indicação"}</div>
                    <div className="s">{e.type === "sale" ? "Venda" : e.type === "lead" ? "Lead" : "Clique"} · {new Date(e.created_at).toLocaleDateString("pt-BR")}</div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "none" }}>
                    {e.type === "sale" && <span style={{ fontWeight: 600, fontSize: 14 }}>{brl(e.value)}</span>}
                    {e.type === "sale" && (e.status === "paid" ? <span className="tag mut">pago</span> : <span className="tag due">a receber</span>)}
                  </div>
                </div>
              ))}
            </section>
          ) : (
            <div className="card pad" style={{ textAlign: "center", fontSize: 13, color: "var(--muted)" }}>Você ainda não tem indicações. Compartilhe um carro abaixo para começar.</div>
          )}
        </div>

        {/* feed de carros */}
        <div>
          <div className="eyebrow" style={{ margin: "4px 0 8px", display: "flex", alignItems: "center", gap: 8 }}><Car size={16} strokeWidth={1.75} /> Carros da {storeName} pra indicar ({cars.length})</div>
          {loadingFeed ? (
            <div className="card pad" style={{ textAlign: "center", color: "var(--muted)" }}>Carregando o estoque...</div>
          ) : cars.length ? (
            <div className="stack">{cars.map((c) => <RefCarCard key={c.id} car={c} code={code} storeName={storeName} offer={offer} onCopy={copy} />)}</div>
          ) : (
            <div className="card pad" style={{ textAlign: "center", fontSize: 13, color: "var(--muted)" }}>
              {feed?.reason === "owner_without_dealership" ? "Sua conta ainda não está vinculada a uma loja."
                : feed?.reason === "dealership_not_found" ? `Não encontramos a loja "${storeName}" no marketplace.`
                : "Sua loja não tem carros ativos no momento."}
            </div>
          )}
        </div>

        <p className="foot-note">Compartilhe em grupos, no status ou com um amigo. A comissão cai no seu PIX quando a venda é confirmada.</p>
      </div>
    </MgShell>
  );
}

function RefCarCard({ car, code, storeName, offer, onCopy }: { car: MarketplaceCar; code?: string; storeName: string; offer: string; onCopy: (link: string) => void }) {
  const mkLink = carReferralLink(car.url, code);
  const coLink = copilotShareLink(car.id, code);
  const preco = car.price != null ? brl(Number(car.price)) : "Consulte";
  const post = `Olha esse ${car.title} (${preco}) na ${storeName}! Pela minha indicação você ganha ${offer}.${code ? ` Na loja, fale meu código ${code}.` : ""} Chama aqui que já te mostro tudo:`;
  return (
    <div className="card" style={{ overflow: "hidden", display: "flex" }}>
      <a href={mkLink} target="_blank" rel="noreferrer" style={{ width: 120, background: "var(--card-2)", flex: "none", display: "block" }}>
        {car.photo_url
          ? <img src={car.photo_url} alt={car.title} style={{ width: "100%", height: "100%", objectFit: "cover" }} loading="lazy" />
          : <div style={{ width: "100%", height: "100%", display: "grid", placeItems: "center" }}><Car size={20} strokeWidth={1.75} style={{ color: "var(--faint)" }} /></div>}
      </a>
      <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 4, flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{car.title}</div>
        <div className="mono" style={{ fontSize: 16, fontWeight: 600, color: "var(--brand)" }}>{preco}</div>
        <div style={{ fontSize: 12, color: "var(--muted)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{[car.km != null ? `${Number(car.km).toLocaleString("pt-BR")} km` : null, car.color, car.fuel].filter(Boolean).join(" · ")}</div>
        <div style={{ display: "flex", gap: 8, marginTop: "auto", paddingTop: 8 }}>
          <button className="sbtn brand" style={{ flex: 1, justifyContent: "center" }} onClick={() => shareSmart(post, coLink)}><Share2 size={16} strokeWidth={1.75} /> Indicar</button>
          <button className="sbtn so-icone" onClick={() => onCopy(`${post} ${coLink}`)} aria-label="Copiar post"><Copy size={16} strokeWidth={1.75} /></button>
          <a href={mkLink} target="_blank" rel="noreferrer"><button className="sbtn so-icone" aria-label="Ver ficha"><ExternalLink size={16} strokeWidth={1.75} /></button></a>
        </div>
      </div>
    </div>
  );
}
