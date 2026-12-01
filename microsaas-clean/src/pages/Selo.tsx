import { useEffect, useState } from "react";
import { Award, Fuel, Gauge, TrendingUp, ShieldCheck, Loader2, Banknote, Flame, HelpCircle, ChevronDown } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { MgShell } from "@/components/mg/MgShell";
import { supabase } from "@/integrations/supabase/client";
import { HeroiCliente } from "@/components/cliente/HeroiCliente";
import { PecaMontada, Vazio } from "@/components/cliente/Pecas";
import { lapLinhaDoTempo } from "@/lapidacao/pecas";

// Selo Totex — "seu histórico vale dinheiro". Exclusivo de clientes de loja parceira aderida.
type Statement = {
  ok: boolean; elegivel: boolean; loja: string | null;
  score: number; tier: string; meses_ativos: number; delta_mes: number;
  faixa_garantida: { min_pct: number; max_pct: number | null } | null;
  proximo_selo: { tier: string; faltam_pontos: number; faltam_meses: number; fipe_min_pct: number } | null;
  programa?: { teto_pct: number; troca12m_pct: number; niveis: { tier: string; pontos: number; meses: number; fipe_min_pct: number; fipe_max_pct?: number }[] };
  troca12m_ate: string | null;
  ultimos_eventos: { o_que: string; pontos: number; data: string }[];
};

// cor de cada nível (uma cor cheia das cores de categoria da direção; sem degradê fora do bloco principal)
const TIER_META: Record<string, { label: string; cor: string }> = {
  ouro: { label: "Ouro", cor: "var(--cor-cat-1)" },
  prata: { label: "Prata", cor: "var(--cor-texto-3)" },
  bronze: { label: "Bronze", cor: "var(--cor-cat-3)" },
  none: { label: "Em construção", cor: "var(--brand)" },
};

function Faq({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <details className="faq">
      <summary style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer", fontSize: 14, fontWeight: 600, padding: "12px 0", listStyle: "none" }}>
        {q} <ChevronDown size={16} strokeWidth={1.75} style={{ color: "var(--faint)", flex: "none" }} />
      </summary>
      <div style={{ fontSize: 13, color: "var(--muted)", paddingBottom: 12, display: "flex", flexDirection: "column", gap: 4, lineHeight: "20px" }}>{children}</div>
    </details>
  );
}

export default function Selo() {
  const [st, setSt] = useState<Statement | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    (async () => {
      try { const { data } = await supabase.functions.invoke("care-score", { body: {} }); setSt(data || null); }
      catch { setSt(null); }
      setLoading(false);
    })();
  }, []);

  if (loading) return <MgShell title="Selo Totex" back="/"><div style={{ display: "grid", placeItems: "center", padding: "60px 0" }}><Loader2 className="h-8 w-8 animate-spin" style={{ color: "var(--brand)" }} /></div></MgShell>;

  if (!st?.elegivel) {
    return (
      <MgShell title="Selo Totex" back="/">
        <div className="card">
          <Vazio icone={Award} titulo="Selo Totex" texto={<>O Selo Totex é um <b style={{ color: "var(--ink)", fontWeight: 600 }}>benefício exclusivo</b> para quem comprou o carro em uma loja parceira do ecossistema Totexmotors. Seus registros continuam valorizando o histórico do seu carro normalmente.</>} />
        </div>
      </MgShell>
    );
  }

  const tier = TIER_META[st.tier] || TIER_META.none;
  const pct = Math.min(100, Math.round((st.score / 850) * 100));

  return (
    <MgShell title="Selo Totex" back="/">
      <style>{`.mg .faq{border-top:1px solid var(--line)}.mg .faq summary::-webkit-details-marker{display:none}.mg .faq[open] summary svg{transform:rotate(180deg)}`}</style>
      <div className="stack">
        {/* bloco principal: o Score de Cuidado, onde ele está entre os níveis e os últimos pontos no tempo */}
        <HeroiCliente
          id="heroi-selo"
          textura="aneis"
          rotulo="Score de Cuidado"
          numero={st.score}
          linha={<>Selo <strong>{tier.label}</strong> · {st.meses_ativos} {st.meses_ativos === 1 ? "mês ativo" : "meses ativos"}{st.delta_mes ? ` · ${st.delta_mes > 0 ? "+" : ""}${st.delta_mes} este mês` : ""}</>}
          faixa={
            <>
              <div className="selo-trilho" role="img" aria-label="Score de Cuidado entre os níveis: Bronze 300, Prata 600, Ouro 850">
                <div className="selo-trilho-barra"><span style={{ width: `${pct}%` }} /></div>
                <div className="selo-trilho-niveis"><span style={{ left: `${(300 / 850) * 100}%` }}>Bronze 300</span><span style={{ left: `${(600 / 850) * 100}%` }}>Prata 600</span><span className="fim">Ouro 850</span></div>
              </div>
              {st.ultimos_eventos?.length > 0 && (
                <PecaMontada
                  desenhar={lapLinhaDoTempo}
                  dados={{ itens: st.ultimos_eventos.map((e) => ({ nome: `${e.o_que} (${e.pontos > 0 ? "+" : ""}${e.pontos})`, data: e.data })), rotulo: "Últimos pontos" }}
                  chave={st.ultimos_eventos.map((e) => `${e.data}:${e.pontos}`).join("|")}
                />
              )}
            </>
          }
        />

        <p style={{ fontSize: 12, color: "var(--muted)", margin: 0, lineHeight: "16px" }}>
          Seu histórico vale dinheiro: cada cupom, foto de hodômetro e revisão aumenta a garantia de recompra do seu carro na <b style={{ color: "var(--ink)", fontWeight: 600 }}>{st.loja}</b>, que pode chegar a <b style={{ color: "var(--brand)", fontWeight: 600 }}>até {st.programa?.teto_pct ?? 90}% da FIPE</b>.
        </p>

        {/* garantia do selo atual (ou o que falta para o próximo) e a avaliação */}
        <section className="card pad">
          {st.faixa_garantida ? (
            <div style={{ display: "flex", gap: 12 }}>
              <span className="alert-ico" style={{ background: "var(--brand-soft)", color: "var(--brand)" }}><Banknote size={20} strokeWidth={1.75} /></span>
              <div><div style={{ fontWeight: 600, fontSize: 14, lineHeight: "20px" }}>Garantia mínima de {st.faixa_garantida.min_pct}% da FIPE na recompra{st.faixa_garantida.max_pct ? ` (até ${st.faixa_garantida.max_pct}%)` : ""}</div>
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>Válida na {st.loja}, confirmada na vistoria.{st.troca12m_ate ? ` Bônus: trocando até ${new Date(st.troca12m_ate + "T12:00:00").toLocaleDateString("pt-BR")}, garante o teto de 90%.` : ""}</div></div>
            </div>
          ) : st.proximo_selo ? (
            <div style={{ display: "flex", gap: 12 }}>
              <span className="alert-ico"><TrendingUp size={20} strokeWidth={1.75} /></span>
              <div><div style={{ fontWeight: 600, fontSize: 14, lineHeight: "20px" }}>Faltam {st.proximo_selo.faltam_pontos} pontos {st.proximo_selo.faltam_meses > 0 ? `e ${st.proximo_selo.faltam_meses} meses ` : ""}para o Selo {TIER_META[st.proximo_selo.tier]?.label}</div>
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>Ele garante o mínimo de {st.proximo_selo.fipe_min_pct}% da FIPE na troca.</div></div>
            </div>
          ) : null}
          <button className="btn-primary" style={{ marginTop: 16 }} onClick={() => navigate("/recompra")}><Banknote size={16} strokeWidth={1.75} /> Avaliar meu carro agora</button>
        </section>

        {/* níveis */}
        <section className="card pad">
          <h2 className="cartao-dado-titulo">Os 3 níveis do Selo</h2>
          <div className="stack" style={{ gap: 8 }}>
            {(st.programa?.niveis || []).map((n) => {
              const atual = n.tier === st.tier; const m = TIER_META[n.tier];
              return (
                <div key={n.tier} style={{ display: "flex", justifyContent: "space-between", gap: 12, borderRadius: 12, border: `1px solid ${atual ? "var(--brand)" : "var(--line)"}`, background: atual ? "var(--brand-soft)" : "transparent", padding: 12 }}>
                  <div style={{ display: "flex", gap: 12, minWidth: 0, alignItems: "center" }}>
                    <span style={{ width: 32, height: 32, borderRadius: "50%", background: m?.cor, display: "grid", placeItems: "center", color: "#fff", flex: "none" }}><Award size={16} strokeWidth={1.75} /></span>
                    <div><div style={{ fontWeight: 600, fontSize: 14, display: "flex", alignItems: "center", gap: 8 }}>Selo {m?.label}{atual && <span className="tag new">seu nível</span>}</div><div style={{ fontSize: 12, color: "var(--muted)" }}>{n.pontos} pontos + {n.meses} meses ativos</div></div>
                  </div>
                  <div style={{ textAlign: "right", flex: "none" }}><div style={{ fontWeight: 600, color: "var(--brand)", fontSize: 13 }}>mín. {n.fipe_min_pct}%{n.fipe_max_pct ? ` a ${n.fipe_max_pct}%` : ""}</div><div style={{ fontSize: 12, color: "var(--muted)" }}>da FIPE na troca</div></div>
                </div>
              );
            })}
            <p style={{ fontSize: 12, color: "var(--muted)", paddingTop: 4 }}>O selo Ouro tem o <b>Bônus Troca em 12 meses</b>: trocando em até 1 ano, a garantia vai ao teto de <b>{st.programa?.troca12m_pct ?? 90}% da FIPE</b>.</p>
          </div>
        </section>

        {/* como pontuar */}
        <section className="card pad">
          <h2 className="cartao-dado-titulo">Como ganhar pontos</h2>
          <div className="stack" style={{ gap: 12, fontSize: 13 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}><Fuel size={16} style={{ color: "var(--brand)" }} /> Abastecimento com cupom + hodômetro <span className="tag ok">+10</span></div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}><Gauge size={16} style={{ color: "var(--brand)" }} /> Hodômetro atualizado no mês <span className="tag ok">+10</span></div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}><Flame size={16} style={{ color: "var(--brand)" }} /> 3 meses seguidos registrando <span className="tag ok">+50</span></div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}><ShieldCheck size={16} style={{ color: "var(--brand)" }} /> Tudo pelo WhatsApp: basta a foto do cupom</div>
          </div>
        </section>

        {/* extrato */}
        <section className="card pad">
          <h2 className="cartao-dado-titulo">Últimos pontos</h2>
          {st.ultimos_eventos?.length ? (
            <div className="stack" style={{ gap: 8 }}>
              {st.ultimos_eventos.map((e, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, borderBottom: i < st.ultimos_eventos.length - 1 ? "1px solid var(--line)" : "none", paddingBottom: 8 }}>
                  <span>{e.o_que}</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 8, flex: "none" }}><span style={{ fontSize: 12, color: "var(--muted)" }}>{new Date(e.data + "T12:00:00").toLocaleDateString("pt-BR")}</span><span className={`tag ${e.pontos >= 0 ? "ok" : "due"}`}>{e.pontos > 0 ? `+${e.pontos}` : e.pontos}</span></span>
                </div>
              ))}
            </div>
          ) : (
            <p style={{ fontSize: 13, color: "var(--muted)" }}>Nenhum ponto ainda. Registre o próximo abastecimento no WhatsApp, com a foto do cupom e do hodômetro.</p>
          )}
        </section>

        {/* regras */}
        <section className="card pad">
          <h2 className="cartao-dado-titulo" style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}><HelpCircle size={16} strokeWidth={1.75} style={{ color: "var(--brand)" }} /> Como funciona e as regras</h2>
          <Faq q="Como os pontos funcionam">
            <p>• Abastecimento com <b>foto do cupom + hodômetro</b> vale +10 (só um, +5). Limite de 40 pts/mês.</p>
            <p>• Conta <b>1 abastecimento a cada 48h</b> (motorista de app: 24h).</p>
            <p>• <b>Hodômetro atualizado</b> vale +10, 1x por mês.</p>
            <p>• <b>Constância paga</b>: 3 meses seguidos com 4+ registros = +50.</p>
            <p>• Cupom com mais de <b>7 dias</b> vale metade (registre no dia).</p>
          </Faq>
          <Faq q="O Selo é um compromisso vivo">
            <p>• Cada selo exige <b>meses de histórico ativo</b>: Bronze 3, Prata 6, Ouro 12.</p>
            <p>• <b>90 dias sem registrar</b> (45 p/ motorista de app) faz o score decair até o piso do selo atual.</p>
            <p>• Registro é pelo WhatsApp: foto do cupom e do hodômetro.</p>
          </Faq>
          <Faq q="A garantia na recompra">
            <p>• O selo garante o <b>MÍNIMO da faixa</b> (Bronze 82% · Prata 85% · Ouro 87%) na loja parceira, até <b>90% da FIPE</b>.</p>
            <p>• Condicionada à <b>vistoria presencial</b>. Divergência material (km adulterado, dano estrutural, leilão) anula.</p>
            <p>• A <b>oferta final é sempre da loja</b>. O programa define o piso.</p>
          </Faq>
          <Faq q="Quem participa">
            <p>• <b>Exclusivo de clientes que compraram numa loja parceira</b> aderida ao Selo.</p>
            <p>• Seus registros são seus: mesmo fora do programa, o histórico segue valendo na revenda.</p>
          </Faq>
        </section>

        <p className="foot-note">A garantia do Selo é o mínimo da faixa, confirmada na vistoria presencial. A oferta final é sempre da loja. Teto do programa: 90% da FIPE.</p>
      </div>
    </MgShell>
  );
}
