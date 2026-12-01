import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, Search, MessageCircle, ChevronDown, Bell } from "lucide-react";

// Página PÚBLICA "Quanto vale o seu carro" — o QR do shopping cai aqui.
// Visual do app: fundo claro, cartão de consulta no verde da marca e resultado em cartão neutro. A pessoa digita a placa, vê o valor FIPE na hora
// (motor quanto-vale) e é convidada a continuar no WhatsApp (captura + ponte pra vender/trocar).
const WA = "5511963786699";
const MARCA = "#0A5350"; // verde-escuro da marca (texto e ações secundárias)

type Resultado = {
  ok: boolean; marca?: string; modelo?: string; modelo_placa?: string; ano?: number;
  valor?: string; ref?: string; error?: string;
  candidatos?: { nome: string; ano: number; valor: string }[];
};

export default function ValorCarro() {
  const [placa, setPlaca] = useState("");
  const [loading, setLoading] = useState(false);
  const [res, setRes] = useState<Resultado | null>(null);
  const [verMais, setVerMais] = useState(false);

  const onPlaca = (v: string) => setPlaca(v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 7));

  const consultar = async () => {
    if (placa.length < 7) return;
    setLoading(true); setRes(null); setVerMais(false);
    try {
      const { data, error } = await supabase.functions.invoke("quanto-vale", { body: { placa } });
      if (error) throw error;
      setRes(data as Resultado);
    } catch {
      setRes({ ok: false, error: "falha" });
    } finally {
      setLoading(false);
    }
  };

  const waLink = () => {
    const carro = res?.ok ? `${res.marca || ""} ${res.modelo || res.modelo_placa || ""}`.trim() : "";
    const txt = res?.ok && res.valor
      ? `Oi! Vi que meu ${carro} vale ${res.valor} na FIPE (placa ${placa}). Quero saber mais 🚗`
      : `Oi! Quero saber quanto vale meu carro, placa ${placa} 🚗`;
    return `https://wa.me/${WA}?text=${encodeURIComponent(txt)}`;
  };

  // opt-in do "Valor Vivo": leva pro WhatsApp já pedindo o acompanhamento mensal (a mensagem
  // dispara a consulta + a oferta do botão "🔔 Pode avisar" no Co-pilot — consentimento explícito).
  const waAcompanhar = () => {
    const carro = res?.ok ? `${res.marca || ""} ${res.modelo || res.modelo_placa || ""}`.trim() : "";
    const txt = `Quero acompanhar o valor do meu ${carro || "carro"} todo mês 🔔 (placa ${placa})`;
    return `https://wa.me/${WA}?text=${encodeURIComponent(txt)}`;
  };

  return (
    <div className="min-h-screen flex flex-col items-center px-4 py-8" style={{ colorScheme: "light", background: "#EEF2F0", color: "#13211E", fontFamily: '"Geist", system-ui, sans-serif' }}>
      <style>{`
        /* cartão de consulta: a marca como material (malha de luz + borda de luz em cima) */
        .tv-heroi { position: relative; border-radius: 20px; color: #fff; overflow: hidden;
          background: radial-gradient(120% 130% at 85% -10%, #12857F 0%, #0C6E6A 42%, #0A5350 100%);
          box-shadow: inset 0 1px 0 rgba(255,255,255,.18), 0 12px 30px rgba(10,83,80,.28); }
        .tv-cartao { background: #fff; border: 1px solid #E1E8E5; border-radius: 16px;
          box-shadow: 0 1px 2px rgba(19,33,30,.06), 0 8px 24px rgba(19,33,30,.06); }
        .tv-rotulo { font-family: "Geist Mono", ui-monospace, monospace; font-size: 12px; letter-spacing: .02em; }
      `}</style>
      <div className="w-full max-w-md flex flex-col items-center">
        {/* logo */}
        <img src="/totexmotors-logo.png" alt="TotexMotors" className="h-11 w-auto mb-6 object-contain" />

        {/* bloco principal: a consulta pela placa */}
        <div className="tv-heroi w-full">
          <div className="p-6">
            <div className="tv-rotulo" style={{ color: "rgba(255,255,255,.8)" }}>Avaliação grátis</div>
            <h1 className="text-3xl font-light leading-tight mt-2" style={{ letterSpacing: "-.02em" }}>Quanto vale o seu carro?</h1>
            <p className="text-sm mt-2" style={{ color: "rgba(255,255,255,.8)" }}>Descubra na tabela FIPE em segundos. Só a placa.</p>

            <input
              value={placa}
              onChange={(e) => onPlaca(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && consultar()}
              placeholder="ABC1D23"
              inputMode="text"
              autoCapitalize="characters"
              className="w-full mt-4 bg-white text-black rounded-xl px-4 py-3 text-xl font-semibold tracking-[0.3em] text-center placeholder:tracking-normal placeholder:font-normal placeholder:text-[#5D6E69] outline-none"
            />
            <button
              onClick={consultar}
              disabled={placa.length < 7 || loading}
              className="w-full mt-3 h-12 rounded-xl font-semibold text-base flex items-center justify-center gap-2 bg-white transition disabled:opacity-60"
              style={{ color: MARCA }}
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Search className="w-5 h-5" />}
              {loading ? "Consultando..." : "Ver quanto vale"}
            </button>
          </div>
        </div>

        {/* erro */}
        {res && !res.ok && (
          <div className="w-full mt-4 tv-cartao p-5 text-center">
            <p className="font-semibold">
              {res.error === "placa_nao_encontrada" ? "Não achei essa placa" : "Não consegui o valor agora"}
            </p>
            <p className="text-sm text-[#5D6E69] mt-1">
              {res.error === "placa_nao_encontrada" ? "Confira se digitou certo (ex.: ABC1D23) e tente de novo." : "Tente de novo daqui a pouco."}
            </p>
          </div>
        )}

        {/* resultado */}
        {res && res.ok && res.valor && (
          <div className="w-full mt-4 tv-cartao p-5">
            <div className="tv-rotulo text-[#5D6E69]">Seu carro na FIPE</div>
            <div className="font-bold text-lg leading-tight mt-1">
              {`${res.marca || ""} ${res.modelo || res.modelo_placa || ""}`.trim()}{res.ano ? ` ${res.ano}` : ""}
            </div>
            <div className="text-5xl font-light mt-2" style={{ letterSpacing: "-.02em" }}>{res.valor}</div>
            {res.ref && <div className="text-xs text-[#5D6E69] mt-1">Tabela FIPE · {res.ref}</div>}

            {res.candidatos && res.candidatos.length > 1 && (
              <div className="mt-3">
                <button onClick={() => setVerMais(!verMais)} className="text-sm font-medium flex items-center gap-1 min-h-[44px]" style={{ color: MARCA }}>
                  Não é essa versão? Ver outras <ChevronDown className={`w-4 h-4 transition ${verMais ? "rotate-180" : ""}`} />
                </button>
                {verMais && (
                  <div className="mt-2 divide-y divide-[#E1E8E5] rounded-xl border border-[#E1E8E5] overflow-hidden">
                    {res.candidatos.map((c, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                        <span className="text-[#5D6E69] truncate">{c.nome} {c.ano}</span>
                        <span className="font-semibold shrink-0">{c.valor}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <a href={waLink()} target="_blank" rel="noreferrer" className="block mt-4">
              <button
                className="w-full h-12 rounded-xl text-white font-semibold flex items-center justify-center gap-2"
                style={{ background: "#1FA855" }}
              >
                <MessageCircle className="w-5 h-5" /> Quero vender ou avaliar pra trocar
              </button>
            </a>
            {/* opt-in Valor Vivo: acompanhamento mensal grátis, no WhatsApp */}
            <a href={waAcompanhar()} target="_blank" rel="noreferrer" className="block mt-2">
              <button
                className="w-full h-12 rounded-xl font-semibold flex items-center justify-center gap-2"
                style={{ background: "#DCEDEB", color: MARCA }}
              >
                <Bell className="w-5 h-5" /> Me avise todo mês se o valor mudar
              </button>
            </a>
            <p className="text-[11px] text-[#5D6E69] text-center mt-2">
              Grátis, no WhatsApp: aviso quando o valor do seu carro subir ou cair e ajuda para vender pelo melhor preço.
            </p>
          </div>
        )}

        <p className="text-xs text-[#5D6E69] text-center mt-8 leading-relaxed">
          <span className="italic">O carro que você procura, ao alcance do seu dedo.</span><br />
          Valor de referência da Tabela FIPE. Avaliação final mediante vistoria.
        </p>
      </div>
    </div>
  );
}
