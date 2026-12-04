import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Menu, Search, X, ChevronRight, BookOpen, MessageCircle, ChevronUp, ChevronDown } from "lucide-react";
import { abrirCopiloto } from "@/components/cliente/Copiloto";

// MENU DO TOPO DOS LINKS DA EQUIPE: atalhos para cada parte da página (roteiros primeiro), o Copiloto e
// a busca por placa ou carro. As partes são os blocos marcados com data-guia que existem na tela aberta.
const ROTEIROS: Record<string, string> = {
  "entrega-proximo": "Roteiro da entrega com o cliente",
  roteiro: "Roteiro da entrega com o cliente",
  "roteiro-oficina": "Roteiro da oficina",
  "roteiro-gerente": "Roteiro do gerente",
  "roteiro-parceiro": "Roteiro da oficina parceira",
  "roteiro-gerencia": "Roteiro do gerente geral",
  "roteiro-diretoria": "Como acompanhar a loja (passo a passo)",
};
const PARTES: Record<string, string> = {
  carro: "1. Carro vendido", cliente: "2. Cliente", entrega: "3. Entrega", ultimas: "Minhas últimas vendas",
  financiamento: "Financiamento: fotos do banco", "financiamento-venda": "4. Financiamento",
  conversas: "Conversas (clientes, equipe e grupo)", combustivel: "Campanha: combustível grátis", prospeccao: "Prospecção: clientes para chamar", "prospeccao-gerencia": "Prospecção da base de clientes", motoristas: "Demandas dos motoristas", solicitacoes: "Solicitações internas", "sol-aprovar": "Pedidos para aprovar", "solicitacoes-vendedor": "Pedir serviço ou laudo", scanner: "Scanner do carro", os: "Ordens de serviço", estoque: "Carros do estoque", historico: "Histórico de preparações",
  "trocas-clientes": "Trocas de óleo dos clientes",
  "tabela-precos": "Minha tabela de preços", autoconf: "Lançar no Autoconf", chegando: "Chegando", "na-oficina": "Na oficina", feitas: "Serviços feitos",
  "loja-hoje": "Como está a loja hoje", "numeros-mes": "Os números do período", "detalhes-diretoria": "Ver tudo em detalhes",
  operacao: "A operação agora", "equipe-vendas": "Vendedores", "equipe-manutencao": "Manutenção", "equipe-oficinas": "Oficinas parceiras",
  placar: "Placar por vendedor", "vendas-gerencia": "Vendas", atendimentos: "Atendimentos em andamento",
  "entregas-checklist": "Checklists de entrega", oportunidades: "Oportunidades",
};

type Item = { guia: string; rotulo: string };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");

function itensDaTela(): { roteiros: Item[]; partes: Item[] } {
  const vistos = new Set<string>();
  const roteiros: Item[] = [], partes: Item[] = [];
  document.querySelectorAll<HTMLElement>("[data-guia]").forEach((el) => {
    const g = el.dataset.guia || "";
    if (vistos.has(g) || el.closest("[data-menu-fora]")) return; // partes de dentro do "ver em detalhes" não entram no menu
    if (ROTEIROS[g] && !roteiros.some((r) => r.rotulo === ROTEIROS[g])) { vistos.add(g); roteiros.push({ guia: g, rotulo: ROTEIROS[g] }); }
    else if (PARTES[g]) { vistos.add(g); partes.push({ guia: g, rotulo: PARTES[g] }); }
  });
  return { roteiros, partes };
}

function irPara(guia: string) {
  const el = document.querySelector<HTMLElement>(`[data-guia="${guia}"]`);
  if (!el) return;
  if (el.tagName === "DETAILS") (el as HTMLDetailsElement).open = true;
  // bloco dentro de uma parte recolhida: abre as partes de fora antes de rolar
  for (let d = el.parentElement?.closest("details"); d; d = d.parentElement?.closest("details") || null) (d as HTMLDetailsElement).open = true;
  const y = el.getBoundingClientRect().top + window.scrollY - 76;
  window.scrollTo({ top: y, behavior: "smooth" });
  destacar(el);
}

const timers = new WeakMap<HTMLElement, number>();
function destacar(el: HTMLElement) {
  window.clearTimeout(timers.get(el));
  el.classList.remove("eq-achado");
  void el.offsetWidth;
  el.classList.add("eq-achado");
  timers.set(el, window.setTimeout(() => el.classList.remove("eq-achado"), 2600));
}

// procura o texto (placa, modelo, nome) nos blocos visíveis e devolve as LINHAS encontradas (o item da lista
// ou o cartão do carro), na ordem da tela. Parte do menor elemento que contém o texto todo (placa e modelo
// podem estar em elementos vizinhos) e sobe só até a linha da lista, nunca até o bloco inteiro.
function buscar(q: string): HTMLElement[] {
  const alvo = norm(q);
  if (alvo.length < 2) return [];
  const raiz = (document.querySelector(".eq-main") as HTMLElement) || document.body;
  const achados: HTMLElement[] = [];
  const walker = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  let n: Node | null;
  // 1º: textos que contêm a busca inteira; se nenhum, sobe até o menor bloco que contém (texto quebrado em partes)
  const textos: Node[] = [];
  while ((n = walker.nextNode())) {
    const p = n.parentElement;
    if (!p || !p.offsetParent || p.closest(".cop-raiz, details:not([open])")) continue;
    textos.push(n);
  }
  const diretos = textos.filter((t) => norm(t.textContent || "").includes(alvo));
  for (const t of diretos.length ? diretos : textos) {
    let a = t.parentElement;
    while (a && a !== raiz && !norm(a.textContent || "").includes(alvo)) a = a.parentElement;
    if (!a || a === raiz) continue;
    const linha = (a.closest("[data-busca-item], .divide-y > *, li") as HTMLElement | null) || a;
    if (!raiz.contains(linha) || linha.querySelector(".divide-y, [data-busca-item]")) continue;
    if (achados.some((x) => x === linha || linha.contains(x))) continue;
    // fica com o menor: tira os blocos maiores que contêm este
    for (let k = achados.length - 1; k >= 0; k--) if (achados[k].contains(linha)) achados.splice(k, 1);
    achados.push(linha);
  }
  return achados;
}

export function MenuEquipe() {
  const [aberto, setAberto] = useState<false | "menu" | "busca">(false);
  const [itens, setItens] = useState<{ roteiros: Item[]; partes: Item[] }>({ roteiros: [], partes: [] });
  const [q, setQ] = useState("");
  const [achados, setAchados] = useState<HTMLElement[] | null>(null);
  const [i, setI] = useState(0);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!aberto) return;
    setItens(itensDaTela());
    if (aberto === "busca") setTimeout(() => campo.current?.focus(), 50);
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [aberto]);

  const mostrar = (lista: HTMLElement[], k: number) => {
    const el = lista[k];
    if (!el) return;
    setAberto(false);
    const y = el.getBoundingClientRect().top + window.scrollY - 120;
    window.scrollTo({ top: y, behavior: "smooth" });
    destacar(el);
  };
  const procurar = () => { const r = buscar(q); setAchados(r); setI(0); if (r.length) mostrar(r, 0); };
  const andar = (d: number) => { if (!achados?.length) return; const k = (i + d + achados.length) % achados.length; setI(k); mostrar(achados, k); };

  return (
    <>
      <div className="eq-acoes">
        {achados && achados.length > 1 && !aberto && (
          <div className="eq-navega" role="group" aria-label="Resultados da busca">
            <button type="button" onClick={() => andar(-1)} aria-label="Resultado anterior"><ChevronUp size={18} /></button>
            <span>{i + 1}/{achados.length}</span>
            <button type="button" onClick={() => andar(1)} aria-label="Próximo resultado"><ChevronDown size={18} /></button>
          </div>
        )}
        <button type="button" className="eq-botao" onClick={() => setAberto("busca")} aria-label="Buscar placa ou carro"><Search size={20} strokeWidth={1.75} /></button>
        <button type="button" className="eq-botao" onClick={() => setAberto("menu")} aria-label="Abrir menu"><Menu size={20} strokeWidth={1.75} /></button>
      </div>

      {aberto && createPortal(
        <div className="eq-menu-fundo" onClick={() => setAberto(false)}>
          <nav className="eq-menu" aria-label="Menu da página" onClick={(e) => e.stopPropagation()}>
            <div className="eq-menu-topo">
              <span className="eq-menu-titulo">{aberto === "busca" ? "Buscar" : "Menu"}</span>
              <button type="button" className="eq-botao" onClick={() => setAberto(false)} aria-label="Fechar"><X size={20} strokeWidth={1.75} /></button>
            </div>

            <form className="eq-busca" onSubmit={(e) => { e.preventDefault(); procurar(); }}>
              <Search size={18} strokeWidth={1.75} aria-hidden="true" />
              <input ref={campo} value={q} onChange={(e) => { setQ(e.target.value); setAchados(null); }} placeholder="Placa, carro ou cliente (ex.: ABC1D23)" aria-label="Buscar placa, carro ou cliente" autoCapitalize="characters" />
              <button type="submit" disabled={norm(q).length < 2}>Buscar</button>
            </form>
            {achados && !achados.length && <p className="eq-busca-nada">Nada encontrado com "{q}" nesta tela.</p>}

            {itens.roteiros.length > 0 && (
              <div className="eq-menu-grupo">
                <span className="eq-menu-rotulo">Roteiros</span>
                {itens.roteiros.map((r) => (
                  <button key={r.guia} type="button" className="eq-menu-item eq-menu-item--forte" onClick={() => { setAberto(false); setTimeout(() => irPara(r.guia), 60); }}>
                    <BookOpen size={18} strokeWidth={1.75} /> <span>{r.rotulo}</span> <ChevronRight size={16} />
                  </button>
                ))}
              </div>
            )}
            {itens.partes.length > 0 && (
              <div className="eq-menu-grupo">
                <span className="eq-menu-rotulo">Ir para</span>
                {itens.partes.map((r) => (
                  <button key={r.guia} type="button" className="eq-menu-item" onClick={() => { setAberto(false); setTimeout(() => irPara(r.guia), 60); }}>
                    <span>{r.rotulo}</span> <ChevronRight size={16} />
                  </button>
                ))}
              </div>
            )}
            {document.querySelector(".cop-raiz") && (
              <div className="eq-menu-grupo">
                <button type="button" className="eq-menu-item" onClick={() => { setAberto(false); abrirCopiloto(); }}>
                  <MessageCircle size={18} strokeWidth={1.75} /> <span>Ajuda do Copiloto</span> <ChevronRight size={16} />
                </button>
              </div>
            )}
          </nav>
        </div>,
        (document.querySelector(".lap-equipe") as HTMLElement) || document.body,
      )}
    </>
  );
}
