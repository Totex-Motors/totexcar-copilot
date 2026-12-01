import { useState } from "react";
import { Navigate, Link } from "react-router-dom";
import { Search, Trash2, MessageCircle, ChevronRight, Receipt, LineChart, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { MgShell } from "@/components/mg/MgShell";
import { useCurrentUser } from "@/hooks/useAuth";
import { HeroiCliente, Reais } from "@/components/cliente/HeroiCliente";
import { PecaMontada, Vazio } from "@/components/cliente/Pecas";
import { lapLinhaDoTempo } from "@/lapidacao/pecas";
import { useTransactions, useDeleteTransaction, useMonthlyStats, type Transaction } from "@/hooks/useTransactions";

const WA = "5511963786699";
const brl = (v?: number | null) => v == null ? "—" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Math.abs(v));
const fmtDate = (d?: string | null) => { if (!d) return ""; const [y, m, day] = String(d).split("T")[0].split("-"); return day && m && y ? `${day}/${m}/${y}` : String(d); };

// TELA GASTOS DO CARRO — extrato dos lançamentos (combustível, peças, revisão, seguro, IPVA, multas...)
// Registro entra pelo Co-pilot no WhatsApp (foto do cupom + km). Aqui é consulta + apagar.
export default function Transactions() {
  const { userId, userData, loading } = useCurrentUser();
  const { data: transactions, isLoading } = useTransactions(userId);
  const { data: monthly } = useMonthlyStats(userId);
  const del = useDeleteTransaction();
  const [q, setQ] = useState("");

  if (loading) return <div className="min-h-screen grid place-items-center bg-[#EEF2F0]"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#0C6E6A]" /></div>;
  if (userData?.role === "dealer") return <Navigate to="/lojista" replace />;

  const list = (transactions || []).filter((t: any) => t.description?.toLowerCase().includes(q.toLowerCase()));

  const handleDelete = (t: Transaction) => {
    if (window.confirm(`Apagar "${t.description || "este gasto"}"?`)) del.mutate(t.id);
  };

  // os lançamentos mais recentes do extrato, cada um na data dele (a lista já vem do mais novo para o mais antigo)
  const recentes = (transactions || []).slice(0, 24).filter((t: any) => t.transaction_date);
  const temGastos = (transactions?.length ?? 0) > 0;

  return (
    <MgShell title="Gastos do carro" back="/">
      <div className="stack">
        {/* bloco principal: o gasto do mês e os lançamentos recentes no tempo */}
        {temGastos && (
          <HeroiCliente
            id="heroi-gastos"
            rotulo="Gasto no mês"
            numero={monthly?.expenses == null ? "—" : <Reais valor={monthly.expenses} />}
            linha={<><strong>{transactions?.length ?? 0}</strong> {transactions?.length === 1 ? "lançamento" : "lançamentos"} no extrato</>}
            faixa={recentes.length > 0 ? (
              <PecaMontada
                desenhar={lapLinhaDoTempo}
                dados={{ itens: recentes.map((t: any) => ({ nome: t.description || "Sem descrição", data: String(t.transaction_date).split("T")[0] })), rotulo: "Data do lançamento" }}
                chave={recentes.map((t: any) => `${t.id}:${t.transaction_date}`).join("|")}
              />
            ) : undefined}
          />
        )}

        <Link to="/gastos-voz" className="card list-row"><span className="offer-ico"><Receipt size={20} strokeWidth={1.75} /></span><div style={{ flex: 1 }}><div className="t">Registrar gasto por voz</div><div className="s">Fale o total pago e o km, confira e confirme.</div></div><ChevronRight size={16} strokeWidth={1.75} style={{ color: "var(--faint)" }} /></Link>

        {/* busca */}
        <div style={{ position: "relative" }}>
          <Search size={16} strokeWidth={1.75} style={{ position: "absolute", left: 16, top: "50%", transform: "translateY(-50%)", color: "var(--faint)" }} />
          <input className="field" style={{ paddingLeft: 40 }} placeholder="Buscar gasto..." value={q} onChange={(e) => setQ(e.target.value)} />
        </div>

        {/* extrato */}
        {isLoading ? (
          <div className="card pad" style={{ textAlign: "center", color: "var(--muted)" }}>Carregando...</div>
        ) : list.length === 0 ? (
          <div className="card">
            <Vazio icone={q ? Search : Receipt} marca={!temGastos} titulo={q ? "Nada encontrado" : "Nenhum gasto ainda"} texto="Mande a foto do cupom e o km no WhatsApp para o gasto ser lançado." />
          </div>
        ) : (
          <section className="card">
            {list.map((t: any) => {
              const inc = t.type === "income";
              const cor = t.categories?.color || "var(--brand)";
              return (
                <div key={t.id} className="list-row">
                  <span className="offer-ico" style={{ background: inc ? "var(--good-soft)" : "var(--gain-soft)", color: inc ? "var(--good)" : "var(--warn)" }}>
                    {inc ? <ArrowUpRight size={20} strokeWidth={1.75} /> : <ArrowDownLeft size={20} strokeWidth={1.75} />}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="t" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.description || "Sem descrição"}</div>
                    <div className="s" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      {t.categories?.name && <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: 999, background: cor, flex: "none" }} /> {t.categories.name}</span>}
                      <span>· {fmtDate(t.transaction_date)}</span>
                    </div>
                  </div>
                  <div style={{ textAlign: "right", flex: "none" }}>
                    <div className="mono" style={{ fontWeight: 600, fontSize: 14, color: inc ? "var(--good)" : "var(--ink)" }}>{inc ? "+" : "-"}{brl(t.amount)}</div>
                    <button className="apagar-linha" onClick={() => handleDelete(t)} aria-label="Apagar">
                      <Trash2 size={16} strokeWidth={1.75} /> apagar
                    </button>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        <Link to="/analytics" className="card list-row">
          <span className="offer-ico"><LineChart size={20} strokeWidth={1.75} /></span>
          <div style={{ flex: 1 }}><div className="t">Ver análises</div><div className="s">Pra onde vai o dinheiro, por mês</div></div>
          <ChevronRight size={16} strokeWidth={1.75} style={{ color: "var(--faint)" }} />
        </Link>

        {/* co-pilot */}
        <a className="copilot" href={`https://wa.me/${WA}?text=${encodeURIComponent("Quero registrar um gasto do carro 🧾")}`} target="_blank" rel="noreferrer">
          <span className="av"><MessageCircle size={20} strokeWidth={1.75} /></span>
          <div>
            <div className="t">Registrar gasto no WhatsApp</div>
            <div className="s">Mande a foto do cupom e o km. O gasto é lançado e categorizado na hora.</div>
          </div>
          <span className="go"><ChevronRight size={16} strokeWidth={1.75} /></span>
        </a>

        <p className="foot-note">Combustível, peças, revisão, seguro, IPVA e multas em um só lugar.</p>
      </div>
    </MgShell>
  );
}
