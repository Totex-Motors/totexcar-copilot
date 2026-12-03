import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { X, Send, MapPin, Play, MessageCircle, Image as ImageIcon, ChevronRight, ChevronUp, ChevronDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { TOPICOS, WHATS_COPILOTO, acharTopico, type Topico, type PassoTela } from "./copiloto-topicos";
import { TOPICOS_VENDEDOR, acharTopicoVendedor } from "./copiloto-vendedor";
import { TOPICOS_OFICINA, TOPICOS_OFICINA_GERENTE, acharTopicoEm } from "./copiloto-oficina";
import { topicosParceiro, acharTopicoParceiro } from "./copiloto-parceiro";
import { TOPICOS_GERENCIA } from "./copiloto-gerencia";
import { TOPICOS_DIRETORIA } from "./copiloto-diretoria";
import { nomeDeTratamento } from "@/lib/nomeDeTratamento";
import "./copiloto.css";

// COPILOTO: miniatura do personagem e o chat de ajuda do app do cliente.
// Escolheu um assunto: ele explica em passos e, logo em seguida, leva pela tela destacando cada ponto
// (passo a passo com "Próximo"). Assuntos que acontecem no WhatsApp mostram o exemplo animado sozinhos.
// Perguntas livres vão para o atendimento automático da página Suporte (support-agent).
//
// O estado (conversa, chat aberto, passo a passo) fica fora do componente: cada tela monta a sua moldura,
// então trocar de tela no meio do passo a passo não pode apagar nada.

type Msg =
  | { id: number; de: "copiloto" | "voce"; tipo: "texto"; texto: string }
  | { id: number; de: "copiloto"; tipo: "topico"; topico: Topico; auto: boolean }
  | { id: number; de: "copiloto"; tipo: "exemplo"; topico: Topico };

type Tour = { titulo: string; passos: PassoTela[]; i: number };
type Estado = { chave: string; aberto: boolean; msgs: Msg[]; tour: Tour | null; historico: { role: "user" | "assistant"; content: string }[] };

// "chave" separa as conversas: o app do cliente e o link do vendedor não misturam histórico
let estado: Estado = { chave: "", aberto: false, msgs: [], tour: null, historico: [] };
const ouvintes = new Set<() => void>();
function mudar(f: (e: Estado) => Estado) { estado = f(estado); ouvintes.forEach((l) => l()); }
function useEstado(): Estado {
  return useSyncExternalStore((cb) => { ouvintes.add(cb); return () => { ouvintes.delete(cb); }; }, () => estado);
}
let seq = 1;
// Omit distribuído por cada tipo de mensagem (Omit direto na união perde os campos de cada uma)
type SemId<T> = T extends unknown ? Omit<T, "id"> : never;
const nova = (m: SemId<Msg>): Msg => ({ ...m, id: seq++ }) as Msg;
const falar = (...ms: SemId<Msg>[]) => mudar((e) => ({ ...e, msgs: [...e.msgs, ...ms.map(nova)] }));

const linkWhats = (texto: string) => `https://wa.me/${WHATS_COPILOTO}?text=${encodeURIComponent(texto)}`;

function usePrimeiroNome(): string | null {
  const { data } = useQuery({
    queryKey: ["copiloto-nome"],
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth?.user?.id;
      if (!uid) return null;
      const { data: u } = await (supabase as any).from("users").select("name").eq("id", uid).maybeSingle();
      const nome = String(u?.name || "").trim().split(/\s+/)[0];
      return nome ? nome.charAt(0).toUpperCase() + nome.slice(1).toLowerCase() : null;
    },
  });
  return data ?? null;
}

// responde um assunto: passos na hora; com passo a passo na tela, ele começa sozinho;
// sem passo a passo (coisas do WhatsApp), o exemplo animado entra logo abaixo
function responder(t: Topico, perguntou: string) {
  mudar((e) => ({
    ...e,
    msgs: [
      ...e.msgs.map((m) => (m.tipo === "topico" && m.auto ? { ...m, auto: false } : m)),
      nova({ de: "voce", tipo: "texto", texto: perguntou }),
      nova({ de: "copiloto", tipo: "topico", topico: t, auto: !!t.tour?.length && !t.autoExemplo }),
      ...((!t.tour?.length || t.autoExemplo) && t.exemplo ? [nova({ de: "copiloto", tipo: "exemplo", topico: t })] : []),
    ],
  }));
}

// abre o chat do Copiloto (ex.: pelo menu do topo dos links da equipe)
export function abrirCopiloto() {
  mudar((e) => ({ ...e, aberto: true, tour: null }));
}

// abre o chat já num assunto (ex.: botão "Como fazer a entrega" depois de registrar a venda)
export function abrirCopilotoNoAssunto(t: Topico) {
  mudar((e) => ({ ...e, aberto: true, tour: null }));
  responder(t, t.titulo);
}

function iniciarTour(t: Topico) {
  if (!t.tour?.length) return;
  mudar((e) => ({
    ...e, aberto: false, tour: { titulo: t.titulo, passos: t.tour!, i: 0 },
    msgs: e.msgs.map((m) => (m.tipo === "topico" && m.auto ? { ...m, auto: false } : m)),
  }));
}
function cancelarAuto() {
  mudar((e) => ({ ...e, msgs: e.msgs.map((m) => (m.tipo === "topico" && m.auto ? { ...m, auto: false } : m)) }));
}
function avancarTour() {
  mudar((e) => {
    if (!e.tour) return e;
    if (e.tour.i + 1 < e.tour.passos.length) return { ...e, tour: { ...e.tour, i: e.tour.i + 1 } };
    return {
      ...e, tour: null, aberto: true,
      msgs: [...e.msgs, nova({ de: "copiloto", tipo: "texto", texto: `Pronto, esse é o caminho de ${e.tour.titulo.toLowerCase()}. Quer ver outro assunto?` })],
    };
  });
}
const sairTour = () => mudar((e) => ({ ...e, tour: null }));

type Config = {
  chave: string;
  topicos: Topico[];
  achar: (texto: string) => Topico | null;
  saudacao: string;
  livre: boolean;          // pergunta livre vai para o atendimento automático (só com login)
  semResposta?: string;    // sem atendimento automático: o que dizer quando nenhum assunto bate
  rotulo?: string;         // linha pequena acima do título do chat
  todosAtalhos?: boolean;  // atalhos todos à vista (quebrando linha) em vez de deslizar
  perguntar?: (texto: string, historico: { role: string; content: string }[]) => Promise<string>; // pergunta livre respondida por IA própria (gerência/diretoria)
  campo?: string;          // texto de exemplo do campo de pergunta
};

// app do cliente (dentro da moldura MgShell)
export function Copiloto() {
  const nome = usePrimeiroNome();
  return (
    <CopilotoBase cfg={{
      chave: "cliente", topicos: TOPICOS, achar: acharTopico, livre: true,
      saudacao: `Oi${nome ? `, ${nome}` : ""}! Sou o Copiloto. Escolha um assunto ou escreva sua dúvida: eu explico e te mostro na tela, passo a passo.`,
    }} />
  );
}

// link do vendedor (/venda/<token>): sem login, só os assuntos da venda
export function CopilotoVendedor({ vendedor }: { vendedor?: string | null }) {
  const primeiro = String(vendedor || "").trim().split(/\s+/)[0];
  return (
    <div className="mg cop-raiz cop-raiz--vendedor" data-theme="light">
      <CopilotoBase cfg={{
        chave: "vendedor", topicos: TOPICOS_VENDEDOR, achar: acharTopicoVendedor, livre: false, todosAtalhos: true,
        rotulo: "Ajuda da venda",
        saudacao: `Oi${primeiro ? `, ${primeiro}` : ""}! Sou o Copiloto. Te mostro como registrar a venda do começo ao fim. Toque em "Registrar uma venda" ou escolha outro assunto.`,
        semResposta: "Não achei esse assunto. Escolha um dos atalhos abaixo ou fale com o seu gerente.",
      }} />
    </div>
  );
}

// link da oficina (/oficina/<token>): rotina da oficina para o apoio de manutenção; o gerente de
// manutenção vê a mesma rotina e mais a parte de gerência (pós-venda, carro vendido sem revisão, equipe)
export function CopilotoOficina({ nome, papel }: { nome?: string | null; papel?: string | null }) {
  const gerente = papel === "gerente_manutencao";
  const topicos = gerente ? [...TOPICOS_OFICINA, ...TOPICOS_OFICINA_GERENTE] : TOPICOS_OFICINA;
  const primeiro = String(nome || "").trim().split(/\s+/)[0];
  return (
    <div className="mg cop-raiz cop-raiz--vendedor" data-theme="light">
      <CopilotoBase cfg={{
        chave: gerente ? "oficina-gerente" : "oficina", topicos, achar: acharTopicoEm(topicos), livre: false, todosAtalhos: true,
        rotulo: gerente ? "Ajuda da oficina · gerente" : "Ajuda da oficina",
        saudacao: `Oi${primeiro ? `, ${primeiro}` : ""}! Sou o Copiloto. Te mostro o passo a passo da oficina${gerente ? ", do scanner até a volta do carro, e a parte de gerente: pós-venda, carro vendido sem revisão e a cobrança da equipe" : ", do scanner até a volta do carro"}. Comece por "Como funciona a oficina".`,
        semResposta: "Não achei esse assunto. Escolha um dos atalhos abaixo ou fale com o gerente de manutenção.",
      }} />
    </div>
  );
}

// link da oficina parceira (/parceiro/<token>): receber o carro, registrar o serviço, pedir extra
export function CopilotoParceiro({ responsavel, categoria }: { responsavel?: string | null; categoria?: string | null }) {
  const primeiro = String(responsavel || "").trim().split(/\s+/)[0];
  const topicos = topicosParceiro(categoria);
  return (
    <div className="mg cop-raiz cop-raiz--vendedor" data-theme="light">
      <CopilotoBase cfg={{
        chave: "parceiro", topicos, achar: (t: string) => acharTopicoParceiro(t, topicos), livre: false, todosAtalhos: true,
        rotulo: categoria && categoria !== "mecanica" ? "Ajuda do parceiro" : "Ajuda da oficina parceira",
        saudacao: `Oi${primeiro ? `, ${primeiro}` : ""}! Sou o Copiloto. Te mostro como receber o carro da loja, registrar o serviço e pedir aprovação de um extra. Comece por "Como funciona".`,
        semResposta: "Não achei esse assunto. Escolha um dos atalhos abaixo ou fale com a loja pelo WhatsApp.",
      }} />
    </div>
  );
}

// link da gerência (/gerencia/<token>): a operação inteira e o que cobrar de cada pessoa
export function CopilotoGerencia({ nome }: { nome?: string | null }) {
  const primeiro = String(nome || "").trim().split(/\s+/)[0];
  return (
    <div className="mg cop-raiz cop-raiz--vendedor" data-theme="light">
      <CopilotoBase cfg={{
        chave: "gerencia", topicos: TOPICOS_GERENCIA, achar: acharTopicoEm(TOPICOS_GERENCIA), livre: false, todosAtalhos: true,
        rotulo: "Ajuda da gerência",
        saudacao: `Oi${primeiro ? `, ${primeiro}` : ""}! Sou o Copiloto. Te mostro como acompanhar a loja inteira por esta tela e o que cobrar de cada pessoa da equipe. Comece por "Como usar esta tela".`,
        semResposta: "Não achei esse assunto. Escolha um dos atalhos abaixo.",
      }} />
    </div>
  );
}

// link da DIRETORIA (dona da loja, pouca intimidade com celular): poucos assuntos, em linguagem simples, e
// qualquer pergunta escrita é respondida na hora pela IA, com os dados da loja (dealer-api: gerencia_pergunta)
export function CopilotoDiretoria({ nome, token }: { nome?: string | null; token: string }) {
  const primeiro = nomeDeTratamento(nome);
  return (
    <div className="mg cop-raiz cop-raiz--vendedor cop-raiz--grande" data-theme="light">
      <CopilotoBase cfg={{
        chave: "diretoria", topicos: TOPICOS_DIRETORIA, achar: () => null, livre: false, todosAtalhos: true,
        rotulo: "Ajuda da diretoria", campo: "Escreva sua pergunta aqui",
        saudacao: `Olá${primeiro ? `, ${primeiro}` : ""}! Eu sou o Copiloto e estou aqui para ajudar a senhora. Pode tocar em um dos assuntos abaixo, ou escrever qualquer pergunta sobre a loja, do seu jeito. Por exemplo: "Como está a loja hoje?" ou "Quantos carros vendemos este mês?".`,
        perguntar: async (texto, historico) => {
          const { data, error } = await supabase.functions.invoke("dealer-api", { body: { action: "gerencia_pergunta", pergunta: texto, historico, t: token } });
          if (error || data?.error) throw new Error("falha");
          return String(data?.resposta || "");
        },
      }} />
    </div>
  );
}

function CopilotoBase({ cfg }: { cfg: Config }) {
  const nav = useNavigate();
  const loc = useLocation();
  const st = useEstado();
  // outra área (cliente x vendedor): começa uma conversa nova
  useEffect(() => {
    if (estado.chave !== cfg.chave) mudar(() => ({ chave: cfg.chave, aberto: false, msgs: [], tour: null, historico: [] }));
  }, [cfg.chave]);
  const [convite, setConvite] = useState(false);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  // depois que a conversa começa, os assuntos recolhem num botão para a resposta ter espaço
  const [verAssuntos, setVerAssuntos] = useState(false);
  const [destaque, setDestaque] = useState<DOMRect | null>(null);
  const fimRef = useRef<HTMLDivElement>(null);

  // convite "Precisa de ajuda?" uma vez por dia, só na tela inicial
  useEffect(() => {
    if (loc.pathname !== "/") return;
    let hoje = "";
    try { hoje = new Date().toISOString().slice(0, 10); if (localStorage.getItem("copiloto_convite") === hoje) return; } catch { return; }
    const t1 = setTimeout(() => setConvite(true), 2500);
    const t2 = setTimeout(() => { setConvite(false); try { localStorage.setItem("copiloto_convite", hoje); } catch { /* */ } }, 9500);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [loc.pathname]);

  // primeira fala ao abrir
  useEffect(() => {
    if (!st.aberto || st.msgs.length) return;
    falar({ de: "copiloto", tipo: "texto", texto: cfg.saudacao });
  }, [st.aberto, st.msgs.length, cfg.saudacao]);

  useEffect(() => { if (st.aberto) fimRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [st.msgs, pensando, st.aberto]);

  useEffect(() => {
    if (!st.aberto) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") mudar((x) => ({ ...x, aberto: false })); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [st.aberto]);

  // PASSO A PASSO: vai para a tela do passo, acha o elemento e destaca
  const passo = st.tour ? st.tour.passos[st.tour.i] : null;
  useEffect(() => {
    setDestaque(null);
    if (!passo) return;
    if (passo.rota !== "." && loc.pathname !== passo.rota) { nav(passo.rota); return; }
    let vivo = true, tentativas = 0;
    let alvo: HTMLElement | null = null;
    const medir = () => { if (vivo && alvo) setDestaque(alvo.getBoundingClientRect()); };
    const procurar = () => {
      if (!vivo) return;
      alvo = document.querySelector(passo.seletor) as HTMLElement | null;
      if (!alvo) { if (tentativas++ < 25) setTimeout(procurar, 150); else avancarTour(); return; }
      alvo.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(medir, 500);
    };
    const t = setTimeout(procurar, 250);
    window.addEventListener("scroll", medir, { passive: true });
    window.addEventListener("resize", medir);
    return () => { vivo = false; clearTimeout(t); window.removeEventListener("scroll", medir); window.removeEventListener("resize", medir); };
  }, [passo, loc.pathname, nav]);

  const abrir = () => {
    setConvite(false);
    try { localStorage.setItem("copiloto_convite", new Date().toISOString().slice(0, 10)); } catch { /* */ }
    mudar((e) => ({ ...e, aberto: true, tour: null }));
  };
  const fechar = () => { cancelarAuto(); mudar((e) => ({ ...e, aberto: false })); };

  const enviar = async (bruto?: string) => {
    const t = (bruto ?? texto).trim();
    if (!t || pensando) return;
    setTexto("");
    const topico = cfg.achar(t);
    if (topico) { responder(topico, t); return; }
    cancelarAuto();
    if (cfg.perguntar) {
      falar({ de: "voce", tipo: "texto", texto: t });
      const antes = estado.historico;
      mudar((e) => ({ ...e, historico: [...e.historico, { role: "user", content: t }] }));
      setPensando(true);
      try {
        const resp = (await cfg.perguntar(t, antes)).trim() || "Pode me perguntar de outro jeito?";
        mudar((e) => ({ ...e, historico: [...e.historico, { role: "assistant", content: resp }] }));
        falar({ de: "copiloto", tipo: "texto", texto: resp });
      } catch {
        falar({ de: "copiloto", tipo: "texto", texto: "Não consegui responder agora. Tente de novo daqui a pouco." });
      } finally { setPensando(false); }
      return;
    }
    if (!cfg.livre) {
      falar({ de: "voce", tipo: "texto", texto: t }, { de: "copiloto", tipo: "texto", texto: cfg.semResposta || "Não achei esse assunto. Escolha um dos atalhos abaixo." });
      return;
    }
    falar({ de: "voce", tipo: "texto", texto: t });
    mudar((e) => ({ ...e, historico: [...e.historico, { role: "user", content: t }] }));
    setPensando(true);
    try {
      const { data, error } = await supabase.functions.invoke("support-agent", { body: { messages: estado.historico } });
      if (error || data?.error) throw new Error("falha");
      const resp = String(data?.reply || "").trim() || "Pode me contar de outro jeito?";
      mudar((e) => ({ ...e, historico: [...e.historico, { role: "assistant", content: resp }] }));
      falar({ de: "copiloto", tipo: "texto", texto: resp });
    } catch {
      falar({ de: "copiloto", tipo: "texto", texto: "Não consegui responder agora. Tente de novo em instantes ou fale comigo no WhatsApp." });
    } finally {
      setPensando(false);
    }
  };

  return (
    <>
      {!st.aberto && !st.tour && (
        <button type="button" className={`cop-flutua${convite ? " cop-flutua--convite" : ""}`} onClick={abrir} aria-label="Abrir o Copiloto, ajuda do app">
          <img className="cop-mini" src="/copiloto/corpo.webp" alt="" aria-hidden="true" />
          <span className="cop-balaozinho" aria-hidden="true">
            {convite ? (
              <><span>Precisa de ajuda?</span><b>Fale com o Copiloto <ChevronRight size={16} strokeWidth={1.75} /></b></>
            ) : (
              <b><MessageCircle size={16} strokeWidth={1.75} /> Copiloto</b>
            )}
          </span>
        </button>
      )}

      {st.aberto && (
        <div className="cop-fundo" onClick={fechar}>
          <section className="cop-chat" role="dialog" aria-modal="true" aria-labelledby="cop-titulo" onClick={(e) => e.stopPropagation()}>
            <header className="cop-topo">
              <img className="cop-corpo" src="/copiloto/corpo.webp" alt="" aria-hidden="true" />
              <div className="cop-topo-txt">
                <span className="cop-rotulo">{cfg.rotulo || "Ajuda do app"}</span>
                <h2 id="cop-titulo">Copiloto Totex</h2>
              </div>
              <button type="button" className="cop-fechar" onClick={fechar} aria-label="Fechar"><X size={20} strokeWidth={1.75} /></button>
            </header>

            <div className="cop-msgs" aria-live="polite">
              {st.msgs.map((m) => <Fala key={m.id} m={m} />)}
              {pensando && (
                <div className="cop-linha cop-linha--copiloto">
                  <img className="cop-av cop-av--pensando" src="/copiloto/busto.webp" alt="" aria-hidden="true" />
                  <div className="cop-balao cop-digitando" aria-label="Copiloto escrevendo"><i /><i /><i /></div>
                </div>
              )}
              <div ref={fimRef} />
            </div>

            {(() => {
              const todos = cfg.todosAtalhos || cfg.topicos.length <= 6;
              const conversando = st.msgs.some((m) => m.de === "voce");
              const recolher = todos && conversando && cfg.topicos.length > 3;
              if (recolher && !verAssuntos) return (
                <div className="cop-assuntos-barra">
                  <button type="button" className="cop-ver-assuntos" onClick={() => setVerAssuntos(true)} aria-expanded="false">
                    <ChevronUp size={16} strokeWidth={2} aria-hidden="true" /> Outros assuntos ({cfg.topicos.length})
                  </button>
                </div>
              );
              return (
                <div className={`cop-atalhos${todos ? " cop-atalhos--todos" : " cop-atalhos--duas"}${recolher ? " cop-atalhos--aberto" : ""}`} role="list" aria-label="Assuntos">
                  {recolher && <button type="button" className="cop-fechar-assuntos" onClick={() => setVerAssuntos(false)} aria-expanded="true"><ChevronDown size={16} strokeWidth={2} aria-hidden="true" /> Esconder assuntos</button>}
                  {cfg.topicos.map((t) => (
                    <button key={t.id} type="button" role="listitem" className="cop-atalho" onClick={() => { setVerAssuntos(false); responder(t, t.titulo); }}>{t.titulo}</button>
                  ))}
                </div>
              );
            })()}

            <form className="cop-entrada" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
              <input className="cop-campo" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={cfg.campo || "Escreva sua dúvida"} aria-label="Sua dúvida" maxLength={500} />
              <button type="submit" className="cop-enviar" disabled={!texto.trim() || pensando} aria-label="Enviar"><Send size={20} strokeWidth={1.75} /></button>
            </form>
          </section>
        </div>
      )}

      {st.tour && passo && (
        <Holofote rect={destaque} dica={passo.dica} n={st.tour.i + 1} total={st.tour.passos.length} />
      )}
    </>
  );
}

function Fala({ m }: { m: Msg }) {
  if (m.tipo === "texto") {
    return (
      <div className={`cop-linha cop-linha--${m.de}`}>
        {m.de === "copiloto" && <img className="cop-av" src="/copiloto/busto.webp" alt="" aria-hidden="true" />}
        <div className="cop-balao">{m.texto}</div>
      </div>
    );
  }
  const t = m.topico;
  if (m.tipo === "exemplo") {
    return (
      <div className="cop-linha cop-linha--copiloto">
        <img className="cop-av" src="/copiloto/busto.webp" alt="" aria-hidden="true" />
        <div className="cop-exemplo" aria-label={`Exemplo de conversa: ${t.titulo}`}>
          <span className="cop-exemplo-rotulo">Exemplo no WhatsApp</span>
          {(t.exemplo || []).map((f, i) => (
            <div key={i} className={`cop-ex cop-ex--${f.de}`} style={{ animationDelay: `${0.6 + i * 0.9}s` }}>
              {f.anexo ? <span className="cop-ex-anexo"><ImageIcon size={16} strokeWidth={1.75} /> {f.anexo}</span> : f.texto}
            </div>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="cop-linha cop-linha--copiloto">
      <img className="cop-av" src="/copiloto/busto.webp" alt="" aria-hidden="true" />
      <div className="cop-balao cop-topico">
        <p>{t.resumo}</p>
        <ol className="cop-passos">
          {t.passos.map((p, i) => <li key={i} style={{ animationDelay: `${0.15 + i * 0.22}s` }}><span>{i + 1}</span>{p}</li>)}
        </ol>
        {m.auto && t.tour?.length ? <ContagemTour t={t} atraso={0.15 + t.passos.length * 0.22} /> : null}
        <div className="cop-acoes">
          {t.tour?.length ? <button type="button" className="cop-acao cop-acao--forte" onClick={() => iniciarTour(t)}><MapPin size={16} strokeWidth={1.75} /> {m.auto ? "Mostrar agora" : "Me mostra de novo"}</button> : null}
          {t.exemplo && <button type="button" className="cop-acao" onClick={() => falar({ de: "copiloto", tipo: "exemplo", topico: t })}><Play size={16} strokeWidth={1.75} /> Ver exemplo</button>}
          {t.whats && <a className="cop-acao" href={linkWhats(t.whats)} target="_blank" rel="noreferrer"><MessageCircle size={16} strokeWidth={1.75} /> Fazer pelo WhatsApp</a>}
        </div>
      </div>
    </div>
  );
}

// "Te mostro na tela em 3, 2, 1": começa o passo a passo sozinho depois que os passos aparecem
function ContagemTour({ t, atraso }: { t: Topico; atraso: number }) {
  const [n, setN] = useState(3);
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    const ini = setTimeout(() => setVisivel(true), atraso * 1000 + 400);
    return () => clearTimeout(ini);
  }, [atraso]);
  useEffect(() => {
    if (!visivel) return;
    if (n <= 0) { iniciarTour(t); return; }
    const k = setTimeout(() => setN((x) => x - 1), 1000);
    return () => clearTimeout(k);
  }, [visivel, n, t]);
  if (!visivel) return null;
  return (
    <div className="cop-contagem" role="status">
      <span className="cop-contagem-barra" aria-hidden="true"><i style={{ animationDuration: "3s" }} /></span>
      <span>Te mostro na tela em {Math.max(n, 1)}…</span>
      <button type="button" className="cop-contagem-ficar" onClick={cancelarAuto}>Ficar no chat</button>
    </div>
  );
}

// Escurece a tela e recorta um anel pulsante no ponto do passo, com a dica e "Próximo"
function Holofote({ rect, dica, n, total }: { rect: DOMRect | null; dica: string; n: number; total: number }) {
  const m = 8;
  const caixa = rect ? { top: rect.top - m, left: rect.left - m, width: rect.width + m * 2, height: rect.height + m * 2 } : null;
  const embaixo = !caixa || caixa.top + caixa.height / 2 < window.innerHeight / 2;
  const posDica = !caixa ? { top: window.innerHeight / 2 - 60 }
    : embaixo ? { top: Math.min(caixa.top + caixa.height + 12, window.innerHeight - 180) } : { bottom: Math.min(window.innerHeight - caixa.top + 12, window.innerHeight - 180) };
  return (
    <div className="cop-holofote" role="dialog" aria-label={`Passo ${n} de ${total}: ${dica}`}>
      {caixa ? <div className="cop-recorte" key={`${n}`} style={caixa} /> : <div className="cop-escuro" />}
      <div className="cop-dica" key={`d${n}`} style={posDica}>
        <img src="/copiloto/busto.webp" alt="" aria-hidden="true" />
        <div className="cop-dica-txt">
          <span className="cop-dica-passo">Passo {n} de {total}</span>
          <p>{dica}</p>
          <div className="cop-dica-acoes">
            <button type="button" className="cop-acao" onClick={sairTour}>Sair</button>
            <button type="button" className="cop-acao cop-acao--forte" onClick={avancarTour}>{n < total ? "Próximo" : "Concluir"} <ChevronRight size={16} strokeWidth={1.75} /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
