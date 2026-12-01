import { useEffect, useRef } from "react";
import { lapLigarMovimento } from "@/lapidacao/pecas";

// BLOCO PRINCIPAL DA ABA CAMPANHAS (direção "marca protagonista", herói de formulário): à direita do formulário,
// a PRÉVIA da mensagem que o compositor já calcula (o mesmo texto da "Pré-visualização"), montando-se numa placa
// enquanto a pessoa escreve. Só mostra: não muda a mensagem, o público nem o envio. Some no celular (previa-viva.css),
// onde a pré-visualização continua dentro do formulário.
export function HeroiPreviaCampanha({ texto, para, detalhe, aoCortar }: {
  texto: string;                         // a mensagem já personalizada (vazia = linhas falsas)
  para?: string | null;                  // nome do cliente usado na pré-visualização
  detalhe?: string | null;               // o carro dele (o dado que entra nas variáveis)
  aoCortar?: (cortada: boolean) => void; // avisa quando a mensagem não coube inteira na placa
}) {
  const heroi = useRef<HTMLElement>(null);
  const corpo = useRef<HTMLParagraphElement>(null);
  useEffect(() => { lapLigarMovimento(heroi.current); }, []);
  useEffect(() => {
    const el = corpo.current;
    aoCortar?.(!!el && !!texto && el.scrollHeight > el.clientHeight + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto]);

  return (
    <section ref={heroi} className="lap-heroi lap-heroi--previa lap-textura-ondas" data-lap-heroi aria-label="Prévia da mensagem">
      <div className="lap-heroi-luz" aria-hidden="true" />
      <p className="lap-previa-topo lap-heroi-rotulo">Prévia no WhatsApp</p>
      <div className="lap-heroi-arte" aria-hidden="true">
        {/* o palco acompanha a rolagem: a prévia continua à vista quando a pessoa chega no campo da mensagem */}
        <div className="lap-previa-palco">
          <div className="lap-cena" data-lap-cena>
            <span className="lap-sombra-chao" style={{ ["--lap-sombra-x" as string]: "50%", ["--lap-sombra-y" as string]: "92%", ["--lap-sombra-l" as string]: "280px" }} />
            <div className="lap-objeto lap-objeto--previa lap-objeto--mensagem">
              <div className="lap-placa lap-placa--marca" style={{ ["--lap-pos" as string]: "translate3d(24px, -24px, -50px) rotateZ(6deg)" }} />
              <div className="lap-placa lap-placa--frente lap-placa--previa">
                <span className="lap-espessura" />
                <div className="lap-previa-linha"><span className={`lap-previa-titulo${para ? "" : " lap-previa-vazio"}`}>{para || ""}</span></div>
                {texto
                  ? <p className="lap-previa-mensagem" ref={corpo}>{texto}</p>
                  : <p className="lap-previa-mensagem lap-previa-mensagem--vazia"><span className="lap-previa-vazio" /><span className="lap-previa-vazio" /><span className="lap-previa-vazio" /></p>}
                <div className="lap-previa-linha">{detalhe ? <span className="lap-previa-meta">{detalhe}</span> : null}</div>
                <span className="lap-reflexo" />
              </div>
            </div>
          </div>
        </div>
      </div>
      <p className="lap-previa-nota">A mensagem se monta enquanto você escreve.</p>
    </section>
  );
}
