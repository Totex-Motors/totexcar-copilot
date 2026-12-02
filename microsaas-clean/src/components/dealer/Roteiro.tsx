import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, FileText, Image as ImageIcon, Users, Check, AlertTriangle, QrCode, Link2 } from "lucide-react";

// ROTEIRO EM ETAPAS (links da equipe): cada etapa mostra o que a pessoa faz, a tela de quem está do outro
// lado (cliente, oficina parceira, grupo da loja) com as mensagens reais do sistema, e o que a loja recebe.
// Usado no roteiro da entrega (vendedor), da oficina (manutenção) e do gerente de manutenção.

export type FalaRoteiro = {
  de: "eu" | "outro";        // eu = balão verde à direita (quem age); outro = balão branco (quem recebe/responde)
  texto?: ReactNode;
  anexo?: { icone: "foto" | "pdf" | "qr" | "link"; texto: string };
  botoes?: [string, string]; // dois botões de resposta (ex.: Tudo certo / Tem problema)
};
export type EtapaRoteiro = {
  titulo: string;
  voce: ReactNode;
  tela?: { rotulo: string; falas: FalaRoteiro[] };
  loja?: ReactNode;
  alerta?: boolean;
};

const ICONE = { foto: ImageIcon, pdf: FileText, qr: QrCode, link: Link2 };

export function Roteiro({ nome, etapas, inicio = 0 }: { nome: string; etapas: EtapaRoteiro[]; inicio?: number }) {
  const [i, setI] = useState(inicio);
  const e = etapas[i];
  return (
    <section className="rounded-xl border border-teal-200 bg-white overflow-hidden" aria-label={nome}>
      <div className="px-4 pt-4 pb-3 bg-teal-50 border-b border-teal-100">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono text-teal-800">{nome} · etapa {i + 1} de {etapas.length}</span>
          <div className="flex gap-1" aria-hidden="true">{etapas.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-5 bg-teal-700" : k < i ? "w-1.5 bg-teal-500" : "w-1.5 bg-teal-200"}`} />)}</div>
        </div>
        <h3 className={`mt-1 text-base font-semibold ${e.alerta ? "text-amber-800" : "text-slate-900"}`}>{e.alerta && <AlertTriangle className="inline w-4 h-4 mr-1 -mt-0.5" />}{e.titulo}</h3>
      </div>

      <div className="p-4 space-y-3">
        <div>
          <div className="text-[11px] font-mono text-slate-500 mb-1">Você faz</div>
          <div className="text-sm leading-5 text-slate-800">{e.voce}</div>
        </div>

        {e.tela && (
          <div>
            <div className="text-[11px] font-mono text-slate-500 mb-1">{e.tela.rotulo}</div>
            <div className="rounded-2xl border-4 border-slate-800 bg-[#E7EFE9] p-2.5 space-y-2" role="img" aria-label={e.tela.rotulo}>
              {e.tela.falas.map((f, k) => {
                const Ic = f.anexo ? ICONE[f.anexo.icone] : null;
                return (
                  <div key={`${i}-${k}`} className={`flex ${f.de === "eu" ? "justify-end" : "justify-start"} animate-in fade-in slide-in-from-bottom-1 duration-300`} style={{ animationDelay: `${k * 250}ms`, animationFillMode: "both" }}>
                    <div className={`max-w-[88%] rounded-xl px-3 py-2 text-[12.5px] leading-[17px] ${f.de === "eu" ? "bg-[#D3F2DC] rounded-br-sm" : "bg-white rounded-bl-sm"} text-slate-900`}>
                      {f.anexo && Ic ? <span className="inline-flex items-center gap-1.5"><Ic className={`w-4 h-4 ${f.anexo.icone === "pdf" ? "text-red-600" : ""}`} />{f.anexo.texto}</span> : f.texto}
                      {f.botoes && (
                        <div className="mt-2 grid grid-cols-2 gap-1.5">
                          <span className="rounded-md border border-slate-200 py-1.5 text-center text-[12px] font-medium text-teal-800 inline-flex items-center justify-center gap-1"><Check className="w-3.5 h-3.5" /> {f.botoes[0]}</span>
                          <span className="rounded-md border border-slate-200 py-1.5 text-center text-[12px] font-medium text-amber-800 inline-flex items-center justify-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> {f.botoes[1]}</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {e.loja && (
          <div className="flex flex-nowrap gap-2 text-[12.5px] leading-[17px] text-slate-600"><Users className="w-4 h-4 shrink-0 mt-0.5 text-teal-700" /><span><b className="text-slate-800">A loja:</b> {e.loja}</span></div>
        )}

        <div className="flex flex-nowrap gap-2 pt-1">
          <button type="button" className="h-11 px-4 rounded-lg border border-slate-200 text-sm font-medium inline-flex items-center gap-1 disabled:opacity-40" disabled={i === 0} onClick={() => setI(i - 1)}><ChevronLeft className="w-4 h-4" /> Anterior</button>
          <button type="button" className="h-11 flex-1 rounded-lg bg-teal-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-40" disabled={i === etapas.length - 1} onClick={() => setI(i + 1)}>{i === etapas.length - 1 ? "Fim do roteiro" : <>Próxima etapa <ChevronRight className="w-4 h-4" /></>}</button>
        </div>
      </div>
    </section>
  );
}

// Bloco recolhido no fim da tela ("Ver etapas"), como no link do vendedor
export function RoteiroRecolhido({ titulo, guia, children }: { titulo: string; guia: string; children: ReactNode }) {
  return (
    <details className="group rounded-xl bg-white shadow-md" data-guia={guia}>
      <summary className="list-none cursor-pointer p-4 flex items-center justify-between gap-2 min-h-[44px]">
        <span className="font-semibold">{titulo}</span>
        <span className="text-xs text-teal-700 font-medium group-open:hidden shrink-0">Ver etapas</span>
        <span className="text-xs text-teal-700 font-medium hidden group-open:inline shrink-0">Fechar</span>
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  );
}
