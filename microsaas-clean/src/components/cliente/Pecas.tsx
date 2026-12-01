import { useEffect, useRef, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { lapMontar } from "@/lapidacao/pecas";

// PEÇAS DESENHADAS (receitas da direção em src/lapidacao/pecas.js) usadas pelas telas do cliente.
// Todas recebem o dado que a tela já tem; nenhuma inventa ponto, eixo ou série.

// Peça que mede a própria largura (linha com brilho, lista no tempo): desenha ao montar e quando o dado muda.
// "chave" é um texto que muda quando o dado muda (os valores juntos), para redesenhar só então.
export function PecaMontada({ desenhar, dados, chave, className }: { desenhar: unknown; dados: Record<string, unknown>; chave: string; className?: string }) {
  const caixa = useRef<HTMLDivElement>(null);
  const peca = useRef<{ atualizar: (novos: Record<string, unknown>) => void } | null>(null);
  useEffect(() => {
    if (!caixa.current) return;
    if (!peca.current) peca.current = lapMontar(caixa.current, desenhar, dados);
    else peca.current.atualizar(dados);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  return <div ref={caixa} className={className} />;
}

// Peça que já volta pronta em texto (colunas por categoria, anel): o texto vem da receita, que escapa os nomes.
export function PecaPronta({ html, className }: { html: string; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

// Cartão neutro de um dado: título, uma linha de contexto em letra de máquina e a peça desenhada.
export function CartaoDado({ titulo, contexto, children }: { titulo: string; contexto?: string; children: ReactNode }) {
  return (
    <section className="card pad cartao-dado">
      <h2 className="cartao-dado-titulo">{titulo}</h2>
      {contexto ? <p className="cartao-dado-contexto">{contexto}</p> : null}
      {children}
    </section>
  );
}

// ESTADO VAZIO: a peça pequena com o ícone da função, a frase do que aconteceu e, quando a tela tem, a ação.
// "marca" = a peça na cor da marca; só nas telas (ou estados) sem bloco principal.
export function Vazio({ icone: Icone, titulo, texto, marca = true, children }: {
  icone: LucideIcon; titulo: string; texto?: ReactNode; marca?: boolean; children?: ReactNode;
}) {
  return (
    <div className="lap-vazio">
      <div className="lap-vazio-palco" aria-hidden="true"><span className={`lap-vazio-peca${marca ? " lap-vazio-peca--marca" : ""}`}><Icone strokeWidth={1.75} /></span></div>
      <p className="lap-vazio-titulo">{titulo}</p>
      {texto ? <p className="lap-vazio-texto">{texto}</p> : null}
      {children ? <div className="lap-vazio-acoes">{children}</div> : null}
    </div>
  );
}
