import { useEffect, useRef, type ReactNode } from "react";
import { lapLigarMovimento } from "@/lapidacao/pecas";

// BLOCO PRINCIPAL COMPACTO de uma aba (direção "marca protagonista"): o número que a pessoa veio ver em tamanho
// de vitrine e até 4 números de apoio ao lado. Recebe só números que a aba já calculava; não cria dado.
export type NumeroDeApoio = { rotulo: string; valor: ReactNode };
export function HeroiCompacto({ id, rotulo, numero, linha, numeros = [], textura = "pontos" }: {
  id: string; rotulo: string; numero: ReactNode; linha?: ReactNode; numeros?: NumeroDeApoio[]; textura?: "pontos" | "ondas" | "grade" | "aneis" | "trilha";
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
            <dl className="lap-heroi-numeros">
              {numeros.map((n) => <div key={n.rotulo}><dt>{n.rotulo}</dt><dd><span className="lap-numero-medio">{n.valor}</span></dd></div>)}
            </dl>
          )}
        </div>
      </div>
    </section>
  );
}
