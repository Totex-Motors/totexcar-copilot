import { useEffect, useRef } from "react";
import { lapDegraus, lapCurto, lapLigarMovimento } from "@/lapidacao/pecas";
import type { DealerClient } from "@/hooks/useDealer";

// BLOCO PRINCIPAL DA ABA CLIENTES (direção "marca protagonista"): o total de clientes em tamanho de vitrine,
// os recortes que o painel já calculava (ativos, em teste, vencendo) e, à direita, os primeiros clientes da
// lista desenhados em degraus pelo total de gastos registrados. Só mostra dados que a lista já tem.
const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v || 0);

export function HeroiClientes({ clients, kpis, loja }: { clients: DealerClient[]; kpis: { total: number; active: number; trial: number; urgent: number }; loja?: string | null }) {
  const heroi = useRef<HTMLElement>(null);
  const degraus = useRef<HTMLDivElement>(null);
  const primeiros = clients.slice(0, 6).filter((c) => (c.total_expenses || 0) > 0);
  const maior = primeiros.reduce<DealerClient | null>((m, c) => (!m || c.total_expenses > m.total_expenses ? c : m), null);
  const chave = primeiros.map((c) => `${c.id}:${c.total_expenses}`).join("|");
  useEffect(() => {
    if (degraus.current) {
      degraus.current.innerHTML = primeiros.length
        ? lapDegraus({ itens: primeiros.map((c) => ({ nome: c.name || c.email || "Cliente", valor: c.total_expenses })), formato: (v) => lapCurto(v), alturaMax: 72 })
        : "";
    }
    lapLigarMovimento(heroi.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  return (
    <section ref={heroi} className="lap-heroi lap-textura-pontos" data-lap-heroi aria-labelledby="heroi-clientes-rotulo">
      <div className="lap-heroi-luz" aria-hidden="true" />
      <div className="lap-heroi-grade">
        <div className="lap-heroi-texto lap-entrada">
          <h2 className="lap-heroi-rotulo" id="heroi-clientes-rotulo">Clientes no Co-pilot</h2>
          <p className="lap-numero-gigante">{kpis.total}</p>
          {loja ? <p className="lap-heroi-linha">da <strong>{loja}</strong></p> : null}
          <dl className="lap-heroi-numeros">
            <div><dt>Assinantes ativos</dt><dd><span className="lap-numero-medio">{kpis.active}</span></dd></div>
            <div><dt>Em teste ou grátis</dt><dd><span className="lap-numero-medio">{kpis.trial}</span></dd></div>
            <div><dt>Vencendo em 30 dias</dt><dd><span className="lap-numero-medio">{kpis.urgent}</span></dd></div>
          </dl>
        </div>
        {primeiros.length > 0 && (
          <div className="lap-heroi-arte" aria-hidden="true">
            <div className="lap-cena" data-lap-cena>
              <div className="lap-objeto lap-objeto--chao" ref={degraus} style={{ ["--lap-y" as string]: "48%" }} />
              {maior && (
                <div className="lap-ficha lap-vidro"><span className="lap-ficha-texto"><span className="lap-ficha-status">mais gastos registrados</span><span className="lap-ficha-quem">{maior.name || "Cliente"} · {brl(maior.total_expenses)}</span></span></div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
