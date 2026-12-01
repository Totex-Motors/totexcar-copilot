import { Navigate, Link } from "react-router-dom";
import { MessageCircle, ChevronRight, Receipt } from "lucide-react";
import { MgShell } from "@/components/mg/MgShell";
import { useCurrentUser } from "@/hooks/useAuth";
import { useMonthlyTrend } from "@/hooks/useMonthlyTrend";
import { useCategoryStats } from "@/hooks/useAnalytics";
import { useMonthlyStats } from "@/hooks/useTransactions";
import { HeroiCliente, Reais } from "@/components/cliente/HeroiCliente";
import { CartaoDado, PecaMontada, PecaPronta, Vazio } from "@/components/cliente/Pecas";
import { lapColunas, lapLinhaBrilho } from "@/lapidacao/pecas";

const WA = "5511963786699";
const brl = (v?: number | null) => v == null ? "—" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Math.abs(v));
// categoria sem cor cadastrada: as cores de categoria da direção, na ordem
const PALETTE = ["var(--cor-cat-1)", "var(--cor-cat-2)", "var(--cor-cat-3)", "var(--cor-cat-4)", "var(--cor-cat-5)", "var(--cor-cat-6)", "var(--cor-cat-7)"];

// TELA ANÁLISES — visão do dinheiro do carro: gasto por mês (últimos 6) e pra onde vai (categorias).
// Tudo com dado real (useMonthlyTrend + useCategoryStats). Sem números inventados.
export default function Analytics() {
  const { userId, userData, loading } = useCurrentUser();
  const { data: trend = [], isLoading: loadingTrend } = useMonthlyTrend(userId);
  const { data: cats = [], isLoading: loadingCats } = useCategoryStats(userId);
  const { data: monthly } = useMonthlyStats(userId);
  // variação do gasto sobre o mês anterior (o cálculo já vinha pronto; 0 quando não há mês anterior)
  const mudanca = Math.round(Number(monthly?.changes?.expenses || 0));
  const variacao = mudanca ? `${Math.abs(mudanca)}% ${mudanca > 0 ? "acima" : "abaixo"} do mês passado` : null;

  if (loading) return <div className="min-h-screen grid place-items-center bg-[#EEF2F0]"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#0C6E6A]" /></div>;
  if (userData?.role === "dealer") return <Navigate to="/lojista" replace />;

  const hasData = trend.some((m) => m.expenses > 0) || cats.length > 0;
  const top = cats[0];
  const catColor = (i: number, c?: string) => c || PALETTE[i % PALETTE.length];

  return (
    <MgShell title="Análises" back="/">
      <div className="stack">
        {!hasData && !loadingTrend && !loadingCats ? (
          <div className="card">
            <Vazio icone={Receipt} titulo="Sem dados ainda" texto="Assim que você registrar alguns gastos, aparece aqui para onde vai o dinheiro do carro, mês a mês." />
          </div>
        ) : (
          <>
            {/* bloco principal: o gasto do mês e a categoria que mais pesa */}
            <HeroiCliente
              id="heroi-analises"
              textura="grade"
              rotulo="Gasto no mês"
              numero={monthly?.expenses == null ? "—" : <Reais valor={monthly.expenses} />}
              linha={top || variacao ? <>{top ? <>Categoria top: <strong>{top.category}</strong>, {top.percentage}% dos gastos</> : null}{top && variacao ? " · " : null}{variacao}</> : undefined}
            />

            {/* gasto por mês: a série dos últimos 6 meses, com o mês atual marcado */}
            {trend.length > 1 && (
              <CartaoDado titulo="Gasto por mês" contexto="Últimos 6 meses · o ponto marca este mês">
                <PecaMontada
                  className="lap-grafico"
                  desenhar={lapLinhaBrilho}
                  dados={{
                    rotulos: trend.map((m) => m.month), valores: trend.map((m) => m.expenses), formato: (v: number) => brl(v),
                    destaque: trend.length - 1, espelho: false, altura: 220,
                    descricao: `Gasto por mês nos últimos 6 meses: ${trend.map((m) => `${m.month} ${brl(m.expenses)}`).join("; ")}`,
                  }}
                  chave={trend.map((m) => `${m.month}:${m.expenses}`).join("|")}
                />
              </CartaoDado>
            )}

            {/* pra onde vai o dinheiro (categorias, mês atual): uma barra por categoria, na cor dela */}
            {cats.length > 0 && (
              <CartaoDado titulo="Pra onde vai o dinheiro" contexto="Gastos deste mês por categoria">
                <PecaPronta html={lapColunas(
                  cats.map((c: any, i: number) => ({ nome: c.category, valor: c.amount, cor: catColor(i, c.color) })),
                  { formato: (v: number) => `${brl(v)} · ${cats.find((c: any) => c.amount === v)?.percentage ?? 0}%`, descricao: "Gastos deste mês por categoria" },
                )} />
              </CartaoDado>
            )}
          </>
        )}

        <Link to="/transactions" className="card list-row">
          <span className="offer-ico"><Receipt size={20} strokeWidth={1.75} /></span>
          <div style={{ flex: 1 }}><div className="t">Ver todos os gastos</div><div className="s">Extrato completo</div></div>
          <ChevronRight size={16} strokeWidth={1.75} style={{ color: "var(--faint)" }} />
        </Link>

        {/* co-pilot */}
        <a className="copilot" href={`https://wa.me/${WA}?text=${encodeURIComponent("Quero entender melhor os gastos do meu carro 📊")}`} target="_blank" rel="noreferrer">
          <span className="av"><MessageCircle size={20} strokeWidth={1.75} /></span>
          <div>
            <div className="t">Pergunte ao Co-pilot</div>
            <div className="s">"Onde estou gastando demais?" · "Vale a pena trocar?" Pergunte no WhatsApp.</div>
          </div>
          <span className="go"><ChevronRight size={16} strokeWidth={1.75} /></span>
        </a>

        <p className="foot-note">Quanto mais você registra, mais preciso fica o retrato do custo do seu carro.</p>
      </div>
    </MgShell>
  );
}
