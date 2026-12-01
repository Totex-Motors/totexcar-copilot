import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { X, Send, MapPin, Play, MessageCircle, Image as ImageIcon, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { TOPICOS, WHATS_COPILOTO, acharTopico, type Topico } from "./copiloto-topicos";
import "./copiloto.css";

// COPILOTO: botão flutuante com o personagem e o chat de ajuda do app do cliente.
// Assuntos comuns respondem na hora (com "me mostra no app", que leva até a tela e destaca onde tocar);
// perguntas livres vão para o mesmo atendimento automático da página Suporte (support-agent).

type Msg =
  | { id: number; de: "copiloto" | "voce"; tipo: "texto"; texto: string }
  | { id: number; de: "copiloto"; tipo: "topico"; topico: Topico }
  | { id: number; de: "copiloto"; tipo: "exemplo"; topico: Topico };

type Destaque = { rect: DOMRect; dica: string } | null;

const linkWhats = (texto: string) => `https://wa.me/${WHATS_COPILOTO}?text=${encodeURIComponent(texto)}`;
let seq = 1;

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

export function Copiloto() {
  const nav = useNavigate();
  const loc = useLocation();
  const nome = usePrimeiroNome();
  const [aberto, setAberto] = useState(false);
  const [convite, setConvite] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [destaque, setDestaque] = useState<Destaque>(null);
  const historico = useRef<{ role: "user" | "assistant"; content: string }[]>([]);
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
    if (!aberto || msgs.length) return;
    setMsgs([{ id: seq++, de: "copiloto", tipo: "texto", texto: `Oi${nome ? `, ${nome}` : ""}! Sou o Copiloto. Me diz o que você quer fazer que eu te mostro onde fica.` }]);
  }, [aberto, msgs.length, nome]);

  useEffect(() => { fimRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [msgs, pensando]);

  // fecha o chat com Esc
  useEffect(() => {
    if (!aberto) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [aberto]);

  const abrir = () => {
    setConvite(false);
    try { localStorage.setItem("copiloto_convite", new Date().toISOString().slice(0, 10)); } catch { /* */ }
    setAberto(true);
  };

  const escolher = (t: Topico) => {
    setMsgs((m) => [...m, { id: seq++, de: "voce", tipo: "texto", texto: t.titulo }, { id: seq++, de: "copiloto", tipo: "topico", topico: t }]);
  };

  const verExemplo = (t: Topico) => setMsgs((m) => [...m, { id: seq++, de: "copiloto", tipo: "exemplo", topico: t }]);

  // leva até a tela e destaca o elemento
  const mostrar = (t: Topico) => {
    if (!t.alvo) return;
    const { rota, seletor, dica } = t.alvo;
    setAberto(false);
    if (loc.pathname !== rota) nav(rota);
    let tentativas = 0;
    const procurar = () => {
      const el = document.querySelector(seletor) as HTMLElement | null;
      if (!el) { if (tentativas++ < 20) setTimeout(procurar, 150); return; }
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => setDestaque({ rect: el.getBoundingClientRect(), dica }), 450);
    };
    setTimeout(procurar, 250);
  };

  const enviar = async (bruto?: string) => {
    const t = (bruto ?? texto).trim();
    if (!t || pensando) return;
    setTexto("");
    const topico = acharTopico(t);
    if (topico) {
      setMsgs((m) => [...m, { id: seq++, de: "voce", tipo: "texto", texto: t }, { id: seq++, de: "copiloto", tipo: "topico", topico }]);
      return;
    }
    setMsgs((m) => [...m, { id: seq++, de: "voce", tipo: "texto", texto: t }]);
    historico.current = [...historico.current, { role: "user", content: t }];
    setPensando(true);
    try {
      const { data, error } = await supabase.functions.invoke("support-agent", { body: { messages: historico.current } });
      if (error || data?.error) throw new Error("falha");
      const resp = String(data?.reply || "").trim() || "Pode me contar de outro jeito?";
      historico.current = [...historico.current, { role: "assistant", content: resp }];
      setMsgs((m) => [...m, { id: seq++, de: "copiloto", tipo: "texto", texto: resp }]);
    } catch {
      setMsgs((m) => [...m, { id: seq++, de: "copiloto", tipo: "texto", texto: "Não consegui responder agora. Tente de novo em instantes ou fale comigo no WhatsApp." }]);
    } finally {
      setPensando(false);
    }
  };

  return (
    <>
      {/* botão flutuante */}
      {!aberto && (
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

      {/* chat */}
      {aberto && (
        <div className="cop-fundo" onClick={() => setAberto(false)}>
          <section className="cop-chat" role="dialog" aria-modal="true" aria-labelledby="cop-titulo" onClick={(e) => e.stopPropagation()}>
            <header className="cop-topo">
              <img className="cop-corpo" src="/copiloto/corpo.webp" alt="" aria-hidden="true" />
              <div className="cop-topo-txt">
                <span className="cop-rotulo">Ajuda do app</span>
                <h2 id="cop-titulo">Copiloto Totex</h2>
              </div>
              <button type="button" className="cop-fechar" onClick={() => setAberto(false)} aria-label="Fechar"><X size={20} strokeWidth={1.75} /></button>
            </header>

            <div className="cop-msgs" aria-live="polite">
              {msgs.map((m) => (
                <Fala key={m.id} m={m} onMostrar={mostrar} onExemplo={verExemplo} />
              ))}
              {pensando && (
                <div className="cop-linha cop-linha--copiloto">
                  <img className="cop-av cop-av--pensando" src="/copiloto/busto.webp" alt="" aria-hidden="true" />
                  <div className="cop-balao cop-digitando" aria-label="Copiloto escrevendo"><i /><i /><i /></div>
                </div>
              )}
              <div ref={fimRef} />
            </div>

            <div className="cop-atalhos" role="list" aria-label="Assuntos">
              {TOPICOS.map((t) => (
                <button key={t.id} type="button" role="listitem" className="cop-atalho" onClick={() => escolher(t)}>{t.titulo}</button>
              ))}
            </div>

            <form className="cop-entrada" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
              <input className="cop-campo" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreva sua dúvida" aria-label="Sua dúvida" maxLength={500} />
              <button type="submit" className="cop-enviar" disabled={!texto.trim() || pensando} aria-label="Enviar"><Send size={20} strokeWidth={1.75} /></button>
            </form>
          </section>
        </div>
      )}

      {destaque && <Holofote destaque={destaque} onFechar={() => setDestaque(null)} />}
    </>
  );
}

function Fala({ m, onMostrar, onExemplo }: { m: Msg; onMostrar: (t: Topico) => void; onExemplo: (t: Topico) => void }) {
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
            <div key={i} className={`cop-ex cop-ex--${f.de}`} style={{ animationDelay: `${0.25 + i * 0.9}s` }}>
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
        <div className="cop-acoes">
          {t.alvo && <button type="button" className="cop-acao cop-acao--forte" onClick={() => onMostrar(t)}><MapPin size={16} strokeWidth={1.75} /> Me mostra no app</button>}
          {t.exemplo && <button type="button" className="cop-acao" onClick={() => onExemplo(t)}><Play size={16} strokeWidth={1.75} /> Ver exemplo</button>}
          {t.whats && <a className="cop-acao" href={linkWhats(t.whats)} target="_blank" rel="noreferrer"><MessageCircle size={16} strokeWidth={1.75} /> Fazer pelo WhatsApp</a>}
        </div>
      </div>
    </div>
  );
}

// Escurece a tela e recorta um anel pulsante em volta do elemento, com a dica do Copiloto.
function Holofote({ destaque, onFechar }: { destaque: NonNullable<Destaque>; onFechar: () => void }) {
  const [rect, setRect] = useState(destaque.rect);
  useEffect(() => { setRect(destaque.rect); }, [destaque]);
  useEffect(() => {
    const fechar = () => onFechar();
    window.addEventListener("scroll", fechar, { passive: true, once: true });
    const t = setTimeout(onFechar, 9000);
    return () => { window.removeEventListener("scroll", fechar); clearTimeout(t); };
  }, [onFechar]);
  const m = 8;
  const embaixo = rect.top < window.innerHeight / 2;
  const caixa = { top: rect.top - m, left: rect.left - m, width: rect.width + m * 2, height: rect.height + m * 2 };
  return (
    <div className="cop-holofote" onClick={onFechar} role="dialog" aria-label={destaque.dica}>
      <div className="cop-recorte" style={caixa} />
      <div className="cop-dica" style={embaixo ? { top: caixa.top + caixa.height + 12 } : { bottom: window.innerHeight - caixa.top + 12 }}>
        <img src="/copiloto/busto.webp" alt="" aria-hidden="true" />
        <p>{destaque.dica}</p>
        <button type="button" className="cop-acao cop-acao--forte" onClick={onFechar}>Entendi</button>
      </div>
    </div>
  );
}
