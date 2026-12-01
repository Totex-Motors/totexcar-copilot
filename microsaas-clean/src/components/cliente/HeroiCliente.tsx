import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { lapLigarMovimento } from "@/lapidacao/pecas";

// BLOCO PRINCIPAL DO APP DO CLIENTE (direção "marca protagonista", versão de celular): o número que a pessoa
// veio ver em tamanho de vitrine, uma linha de contexto, até 3 números de apoio e, embaixo, uma faixa com a
// peça desenhada. Só recebe números que a tela já mostrava; não calcula nem cria dado.
export type NumeroDeApoio = { rotulo: string; valor: ReactNode };
type Textura = "pontos" | "ondas" | "grade" | "aneis" | "trilha";

export function HeroiCliente({ id, rotulo, numero, linha, numeros = [], textura = "pontos", faixa }: {
  id: string; rotulo: string; numero: ReactNode; linha?: ReactNode; numeros?: NumeroDeApoio[]; textura?: Textura; faixa?: ReactNode;
}) {
  const heroi = useRef<HTMLElement>(null);
  useEffect(() => { lapLigarMovimento(heroi.current); }, []);
  return (
    <section ref={heroi} className={`lap-heroi lap-heroi--compacto lap-textura-${textura}`} data-lap-heroi aria-labelledby={id}>
      <div className="lap-heroi-luz" aria-hidden="true" />
      <div className="lap-heroi-grade">
        <div className="lap-heroi-texto lap-entrada">
          <h2 className="lap-heroi-rotulo" id={id}>{rotulo}</h2>
          <p className="lap-numero-gigante">{numero}</p>
          {linha ? <p className="lap-heroi-linha">{linha}</p> : null}
          {numeros.length > 0 && (
            <dl className="lap-heroi-numeros" style={{ "--lap-colunas": numeros.length } as CSSProperties}>
              {numeros.map((n) => <div key={n.rotulo}><dt>{n.rotulo}</dt><dd><span className="lap-numero-medio">{n.valor}</span></dd></div>)}
            </dl>
          )}
        </div>
      </div>
      {faixa ? <div className="lap-heroi-faixa">{faixa}</div> : null}
    </section>
  );
}

// Valor em reais no formato do número gigante: "R$" pequeno em cima e os centavos apagados.
// "centavosFortes" = os centavos na mesma tinta (valor pequeno, em que os centavos são o número: R$ 0,78).
export function Reais({ valor, centavosFortes = false }: { valor: number; centavosFortes?: boolean }) {
  const [inteiro, centavos] = Math.abs(valor || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(",");
  return <><span className="lap-unidade">R$</span>{inteiro}{centavosFortes ? `,${centavos}` : <span className="lap-decimais">,{centavos}</span>}</>;
}

// Número com a unidade pequena depois ("51.465 km").
export function ComUnidade({ valor, unidade }: { valor: ReactNode; unidade: string }) {
  return <>{valor}<span className="lap-unidade">{unidade}</span></>;
}
