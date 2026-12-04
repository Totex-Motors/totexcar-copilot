import { Navigate, Link } from "react-router-dom";
import { Route as RouteIcon, MessageCircle, ChevronRight, TrendingDown } from "lucide-react";
import { MgShell } from "@/components/mg/MgShell";
import { useCurrentUser } from "@/hooks/useAuth";
import { useCusto } from "@/hooks/useCusto";
import { HeroiCliente, Reais } from "@/components/cliente/HeroiCliente";
import { CartaoDado, PecaPronta, Vazio } from "@/components/cliente/Pecas";
import { lapColunas } from "@/lapidacao/pecas";
import { CombustivelGratis } from "@/components/cliente/CombustivelGratis";

const WA = "5511963786699";
const brl = (v?: number | null) => v == null ? "—" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
// cor de cada grupo de gasto: as cores de categoria da direção (as mesmas famílias das categorias do extrato)
const COR: Record<string, string> = {
  "Combustível": "var(--cor-cat-1)", "Manutenção": "var(--cor-cat-4)", "Fixos (imposto/seguro)": "var(--cor-cat-5)",
  "Financiamento": "var(--cor-cat-6)", "Outros": "var(--cor-texto-3)",
};

// TELA CUSTO DO CARRO — custo real por km (CPK), custo mensal e pra onde vai o dinheiro (useCusto).
export default function Custo() {
  const { userId, userData, loading } = useCurrentUser();
  const { data: custo, isLoading } = useCusto(userId);
  if (loading) return <div className="min-h-screen grid place-items-center bg-[#EEF2F0]"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#0C6E6A]" /></div>;
  if (userData?.role === "dealer") return <Navigate to="/lojista" replace />;

  return (
    <MgShell title="Custo do carro" back="/">
      <div className="stack">
        <CombustivelGratis />
        {isLoading ? (
          <div className="card pad" style={{ textAlign: "center", color: "var(--muted)" }}>Calculando...</div>
        ) : !custo ? (
          <div className="card">
            <Vazio icone={TrendingDown} titulo="Ainda sem custo calculado" texto="Registre alguns gastos com o km do hodômetro para ver quanto seu carro custa por mês e por km. Mande o cupom e o km no WhatsApp." />
          </div>
        ) : (
          <>
            {/* bloco principal: custo por km (ou o mensal, enquanto não há km) e os números do período */}
            <HeroiCliente
              id="heroi-custo"
              textura="trilha"
              rotulo={custo.custo_por_km != null ? "Custo por km" : "Custo mensal"}
              numero={custo.custo_por_km != null ? <Reais valor={custo.custo_por_km} centavosFortes /> : <Reais valor={custo.custo_mensal} />}
              linha={custo.custo_por_km != null
                ? <><strong>{custo.km_rodados.toLocaleString("pt-BR")} km</strong> em ~{custo.meses} {custo.meses > 1 ? "meses" : "mês"}</>
                : <>em ~{custo.meses} {custo.meses > 1 ? "meses" : "mês"}</>}
              numeros={[
                ...(custo.custo_por_km != null ? [{ rotulo: "Custo mensal", valor: brl(custo.custo_mensal) }] : []),
                { rotulo: "Total gasto", valor: brl(custo.total) },
                { rotulo: "Lançamentos", valor: custo.lancamentos },
              ]}
            />

            {/* pra onde vai o dinheiro: uma barra por grupo, com o valor e a parte de cada um */}
            <CartaoDado titulo="Pra onde vai o dinheiro" contexto="Total do período por grupo de gasto">
              <PecaPronta html={lapColunas(
                custo.buckets.map((b) => ({ nome: b.label, valor: b.valor, cor: COR[b.label] || "var(--cor-texto-3)" })),
                { formato: (v: number) => `${brl(v)} · ${custo.buckets.find((b) => b.valor === v)?.pct ?? 0}%`, descricao: "Gasto por grupo no período" },
              )} />
            </CartaoDado>

            <Link to="/transactions" className="card list-row">
              <span className="offer-ico"><RouteIcon size={20} strokeWidth={1.75} /></span>
              <div style={{ flex: 1 }}><div className="t">Ver todos os gastos</div><div className="s">Extrato completo</div></div>
              <ChevronRight size={16} strokeWidth={1.75} style={{ color: "var(--faint)" }} />
            </Link>
          </>
        )}

        {/* co-pilot */}
        <a className="copilot" href={`https://wa.me/${WA}?text=${encodeURIComponent("Quero registrar um gasto do carro 🧾")}`} target="_blank" rel="noreferrer">
          <span className="av"><MessageCircle size={20} strokeWidth={1.75} /></span>
          <div>
            <div className="t">Registre gastos no WhatsApp</div>
            <div className="s">Mande a foto do cupom e o km. O gasto é lançado e o custo recalculado na hora.</div>
          </div>
          <span className="go"><ChevronRight size={16} strokeWidth={1.75} /></span>
        </a>

        <p className="foot-note">O custo por km fica mais preciso quanto mais você registra (com o hodômetro).</p>
      </div>
    </MgShell>
  );
}
