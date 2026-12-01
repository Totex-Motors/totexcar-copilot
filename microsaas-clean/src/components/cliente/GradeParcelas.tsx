import type { ReactNode } from "react";

// GRADE DE PARCELAS (peça do bloco principal do Financiamento): uma casa por parcela, na ordem;
// as pagas cheias, a próxima com contorno, as que faltam apagadas. Só desenha os dois números que o
// financiamento já tem (parcelas pagas e total de parcelas).
export function GradeParcelas({ total, pagas, esquerda, direita, dataDe }: { total: number; pagas: number; esquerda: ReactNode; direita?: ReactNode; dataDe?: (i: number) => string }) {
  const n = Math.max(0, Math.floor(total));
  if (!n) return null;
  const colunas = Math.max(12, Math.ceil(n / 5));   // até 5 fileiras: a peça não estica o bloco
  return (
    <div className="grade-parcelas" role="img" aria-label={`${Math.min(pagas, n)} de ${n} parcelas pagas`} data-lap-peca>
      <div className="lap-tempo-topo"><span>{esquerda}</span>{direita ? <span className="lap-tempo-legenda"><span className="grade-parcelas-chave" />{direita}</span> : null}</div>
      <div className="grade-parcelas-casas" style={{ ["--colunas" as string]: colunas }}>
        {Array.from({ length: n }, (_, i) => <span key={i} title={dataDe ? `Parcela ${i + 1} · ${dataDe(i)}` : undefined} className={i < pagas ? "paga" : i === pagas ? "proxima" : undefined} />)}
      </div>
      {dataDe ? <div className="lap-tempo-topo grade-parcelas-datas"><span>1ª {dataDe(0)}</span><span>última {dataDe(n - 1)}</span></div> : null}
    </div>
  );
}
