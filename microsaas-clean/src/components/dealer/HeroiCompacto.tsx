import { useEffect, useRef, type ReactNode } from "react";
import { lapLigarMovimento, lapLinhaDoTempo, lapMontar } from "@/lapidacao/pecas";

// BLOCO PRINCIPAL COMPACTO de uma aba (direção "marca protagonista"): o número que a pessoa veio ver em tamanho
// de vitrine e até 4 números de apoio ao lado. Recebe só números que a aba já calculava; não cria dado.
// Faixa opcional (`tempo`): a LISTA NO TEMPO, um ponto por item na data que a lista da aba já tem
// (data do pedido, saída para a oficina, última resposta). Só posiciona datas; não conta nem soma nada.
// `dica`: complemento do rótulo entre parênteses; no bloco estreito (celular) fica só para o leitor de tela.
export type NumeroDeApoio = { rotulo: string; valor: ReactNode; dica?: string };
export type ItemNoTempo = { nome: string; data?: string | null; destaque?: boolean };
export type ListaNoTempo = { itens: ItemNoTempo[]; rotulo: string; rotuloDestaque?: string };

// A peça lê 'AAAA-MM-DD'. Data com hora vira o dia LOCAL (o mesmo dia que a lista escreve com toLocaleDateString).
const dia = (s?: string | null): string | null => {
  if (!s) return null;
  const t = String(s);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// Muitos itens no mesmo período: a pilha encolhe o passo (ajustes.css lê --lap-passo) e vira uma coluna
// cuja altura continua proporcional à quantidade; a faixa tem sempre a mesma altura (a de 4 pontos empilhados)
// e o bloco nunca passa da altura do herói compacto.
const PILHA_FOLGADA = 4;
const desenharTempo = (L: number, d: unknown, el: HTMLElement): string => {
  const html: string = lapLinhaDoTempo(L, d, el);
  const pilha = Number(/--lap-pilha:(\d+)/.exec(html)?.[1] || 1);
  const denso = pilha > PILHA_FOLGADA;
  el.style.setProperty("--lap-passo", denso ? `${(((PILHA_FOLGADA - 1) * 10) / (pilha - 1)).toFixed(2)}px` : "10px");
  el.classList.toggle("lap-tempo-denso", denso);
  return html;
};

export function HeroiCompacto({ id, rotulo, numero, linha, numeros = [], textura = "pontos", tempo }: {
  id: string; rotulo: string; numero: ReactNode; linha?: ReactNode; numeros?: NumeroDeApoio[]; textura?: "pontos" | "ondas" | "grade" | "aneis" | "trilha";
  tempo?: ListaNoTempo;
}) {
  const heroi = useRef<HTMLElement>(null);
  const faixa = useRef<HTMLDivElement>(null);
  const montada = useRef<{ el: HTMLElement; atualizar: (novos: object) => void } | null>(null);
  useEffect(() => { lapLigarMovimento(heroi.current); }, []);

  const itens = (tempo?.itens || []).map((i) => ({ nome: i.nome, data: dia(i.data), destaque: !!i.destaque })).filter((i) => i.data);
  const chave = `${tempo?.rotulo || ""}|${tempo?.rotuloDestaque || ""}|${itens.map((i) => `${i.data}${i.destaque ? "!" : ""}${i.nome}`).join("|")}`;
  useEffect(() => {
    const el = faixa.current;
    if (!el || !itens.length) { montada.current = null; return; }
    const dados = { itens, rotulo: tempo?.rotulo, rotuloDestaque: tempo?.rotuloDestaque };
    if (montada.current?.el === el) montada.current.atualizar(dados);
    else montada.current = { el, ...lapMontar(el, desenharTempo, dados) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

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
              {numeros.map((n) => <div key={n.rotulo}><dt>{n.rotulo}{n.dica ? <span className="lap-dica-larga"> ({n.dica})</span> : null}</dt><dd><span className="lap-numero-medio">{n.valor}</span></dd></div>)}
            </dl>
          )}
        </div>
      </div>
      {/* a arte é só desenho: cada data está escrita na lista da aba, logo abaixo */}
      {itens.length > 0 && <div className="lap-heroi-faixa" aria-hidden="true"><div ref={faixa} /></div>}
    </section>
  );
}
