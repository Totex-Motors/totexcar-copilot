import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin, MessageCircle, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentUser } from "@/hooks/useAuth";
import { HeroiCliente, Reais } from "@/components/cliente/HeroiCliente";
import { CartaoDado } from "@/components/cliente/Pecas";

// CAMPANHA DO COMBUSTÍVEL NO APP DO CLIENTE: o saldo do benefício no mesmo desenho da tela "Custo do carro"
// (número grande, números de apoio, lista). Só aparece para quem está na campanha; só leitura.
type Nota = { valor: number; aceito: number; litros: number | null; posto: string | null; data: string; status: string };
type Posto = { nome: string; endereco: string | null; cidade: string | null; telefone: string | null };
export type CombustivelDoCliente = {
  loja?: string; regras?: string | null; notas?: Nota[]; postos?: Posto[];
  beneficio: { codigo: string; carro: string | null; placa: string | null; inicio: string; fim: string; teto: number; usado: number; pendente: number; restante: number; dias: number; ativa: boolean; notas: number } | null;
};
const WA = "5511963786699";
const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v || 0);
const dataBR = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const ROTULO: Record<string, string> = { aprovada: "Aprovada", pendente: "Em análise", recusada: "Recusada" };

export const useCombustivelGratis = (userId?: string | null) =>
  useQuery({
    queryKey: ["combustivel-gratis", userId],
    enabled: !!userId, retry: false, staleTime: 60_000,
    queryFn: async (): Promise<CombustivelDoCliente | null> => {
      const { data, error } = await supabase.functions.invoke("dealer-api", { body: { action: "cliente_combustivel" } });
      if (error || !data?.ok) return null;
      return data as CombustivelDoCliente;
    },
  });

export function CombustivelGratis() {
  const { userId } = useCurrentUser();
  const { data } = useCombustivelGratis(userId);
  const [regras, setRegras] = useState(false);
  const b = data?.beneficio;
  if (!data || !b) return null;
  const notas = data.notas || [], postos = data.postos || [];
  return (
    <>
      <HeroiCliente
        id="heroi-combustivel"
        textura="ondas"
        rotulo={b.ativa ? "Combustível grátis · ainda pode abastecer" : "Combustível grátis · benefício encerrado"}
        numero={<Reais valor={b.restante} />}
        linha={b.ativa
          ? <>vale até <strong>{dataBR(b.fim)}</strong> ({b.dias} {b.dias === 1 ? "dia" : "dias"}){b.placa ? <> · placa {b.placa}</> : null}</>
          : <>o prazo foi até {dataBR(b.fim)}</>}
        numeros={[
          { rotulo: "Já usado", valor: brl(b.usado) },
          { rotulo: "Limite", valor: brl(b.teto) },
          { rotulo: "Notas", valor: b.notas },
        ]}
      />

      <CartaoDado titulo="Suas notas" contexto={b.pendente > 0 ? `${brl(b.pendente)} em análise pela loja` : `Código ${b.codigo}`}>
        {!notas.length ? <p className="s" style={{ color: "var(--muted)" }}>Nenhuma nota ainda. Abasteça num posto parceiro e mande a foto da nota no WhatsApp.</p> : (
          <div>
            {notas.map((n, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "9px 0", borderTop: i ? "1px solid var(--line, rgba(0,0,0,.08))" : "none", fontSize: 14 }}>
                <span style={{ minWidth: 0 }}>{dataBR(n.data)}{n.posto ? ` · ${n.posto}` : ""}{n.litros ? ` · ${n.litros.toLocaleString("pt-BR")} L` : ""}<br /><span style={{ fontSize: 12, color: n.status === "recusada" ? "var(--cor-perigo, #b91c1c)" : "var(--muted)" }}>{ROTULO[n.status] || n.status}</span></span>
                <strong style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{brl(n.status === "aprovada" ? n.aceito : n.valor)}</strong>
              </div>
            ))}
          </div>
        )}
      </CartaoDado>

      {postos.length > 0 && (
        <CartaoDado titulo="Postos parceiros" contexto="O benefício vale só nestes postos">
          {postos.map((p, i) => (
            <a key={i} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([p.nome, p.endereco, p.cidade].filter(Boolean).join(", "))}`} target="_blank" rel="noreferrer" style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "9px 0", borderTop: i ? "1px solid var(--line, rgba(0,0,0,.08))" : "none", fontSize: 14, color: "inherit", textDecoration: "none" }}>
              <MapPin size={18} strokeWidth={1.75} style={{ flexShrink: 0, marginTop: 2 }} />
              <span style={{ flex: 1, minWidth: 0 }}><strong>{p.nome}</strong><br /><span style={{ fontSize: 12, color: "var(--muted)" }}>{[p.endereco, p.cidade, p.telefone].filter(Boolean).join(" · ") || "Toque para ver no mapa"}</span></span>
              <ChevronRight size={16} strokeWidth={1.75} style={{ color: "var(--faint)", marginTop: 2 }} />
            </a>
          ))}
        </CartaoDado>
      )}

      {b.ativa && (
        <a className="copilot" href={`https://wa.me/${WA}?text=${encodeURIComponent("Vou mandar a nota do abastecimento da campanha ⛽")}`} target="_blank" rel="noreferrer">
          <span className="av"><MessageCircle size={20} strokeWidth={1.75} /></span>
          <div><div className="t">Mandar a nota do posto</div><div className="s">Envie a foto da nota no WhatsApp. O saldo é atualizado aqui.</div></div>
          <span className="go"><ChevronRight size={16} strokeWidth={1.75} /></span>
        </a>
      )}

      {data.regras && (
        <div className="card pad">
          <button type="button" onClick={() => setRegras((v) => !v)} style={{ background: "none", border: 0, padding: 0, font: "inherit", fontWeight: 600, color: "inherit", cursor: "pointer", width: "100%", textAlign: "left", display: "flex", justifyContent: "space-between" }} aria-expanded={regras}>Regras da campanha <ChevronRight size={16} strokeWidth={1.75} style={{ transform: regras ? "rotate(90deg)" : "none" }} /></button>
          {regras && <p style={{ whiteSpace: "pre-wrap", fontSize: 13, color: "var(--muted)", marginTop: 10 }}>{data.regras.replace(/[*_]/g, "")}</p>}
        </div>
      )}
    </>
  );
}
