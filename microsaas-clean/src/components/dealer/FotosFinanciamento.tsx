import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { Camera, Loader2, CheckCircle2, AlertTriangle, Landmark } from "lucide-react";
import { FotoInput } from "@/components/oficina/comum";

// FINANCIAMENTO: venda financiada precisa das 4 fotos que o banco exige (placa, dianteira, traseira e painel)
// ANTES de o carro sair da loja (oficina, lavagem, entrega). Sem elas o banco não paga a proposta.
// Usado no link do vendedor (na venda e depois), no link da oficina (quem leva o carro) e na gerência (escritório).

export const FOTOS_FIN: [string, string, string][] = [
  ["placa", "Placa", "A placa de perto, legível."],
  ["dianteira", "Dianteira do carro", "O carro inteiro, de frente."],
  ["traseira", "Traseira do carro", "O carro inteiro, de trás."],
  ["painel", "Painel (por dentro)", "Carro ligado, com o km aparecendo."],
];
export const NOME_FOTO_FIN = Object.fromEntries(FOTOS_FIN.map(([k, t]) => [k, t]));
export type FotosFin = Record<string, string | null>;
export const fotosFinVazias = (): FotosFin => ({ placa: null, dianteira: null, traseira: null, painel: null });
export const fotosFinProntas = (f: FotosFin) => FOTOS_FIN.filter(([k]) => f[k]).length;

const ERROS: Record<string, string> = {
  foto_invalida: "Não foi possível guardar essa foto. Tire de novo, por favor.",
  venda_nao_encontrada: "Venda não encontrada.",
};
const erro = (e: unknown) => { const c = String((e as any)?.message || e || ""); return ERROS[c] || c || "Erro"; };

// aviso fixo: a regra em uma frase
export function AlertaFinanciamento({ compacto }: { compacto?: boolean }) {
  return (
    <div className="rounded-lg border-2 border-amber-300 bg-amber-50 p-3 flex flex-nowrap gap-2.5 text-amber-900" role="note">
      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
      <div className="text-[13.5px] leading-5">
        <b>Carro em financiamento?</b> Antes de pedir qualquer saída do carro (oficina, lavagem, laudo ou entrega), tire as 4 fotos do banco: placa, dianteira, traseira e painel. <b>O pedido só é enviado com as fotos.</b>
        {!compacto && <> Sem as fotos, <b>o banco não paga a proposta</b>.</>}
      </div>
    </div>
  );
}

// os 4 campos de foto, dentro do cadastro da venda
export function CamposFotosFin({ fotos, setFotos }: { fotos: FotosFin; setFotos: (f: FotosFin) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {FOTOS_FIN.map(([k, t, dica]) => (
        <div key={k}>
          <FotoInput label={t} valor={fotos[k]} onChange={(v) => setFotos({ ...fotos, [k]: v })} obrigatoria />
          <div className="text-[11.5px] text-muted-foreground mt-0.5">{dica}</div>
        </div>
      ))}
    </div>
  );
}

// completar as fotos de uma venda já registrada: cada foto escolhida é enviada na hora
export function DialogFotosFin({ aberto, titulo, faltam, enviar, onClose }: {
  aberto: boolean; titulo: string; faltam: string[]; enviar: (tipo: string, foto: string) => Promise<string[]>; onClose: (mudou: boolean) => void;
}) {
  const [resta, setResta] = useState<string[] | null>(null);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [mudou, setMudou] = useState(false);
  const pendentes = resta ?? faltam;
  const fechar = () => { onClose(mudou); setResta(null); setMudou(false); };
  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && fechar()}>
      <DialogContent className="max-w-md max-h-[92dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Fotos do banco · {titulo}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          {pendentes.length ? <AlertaFinanciamento compacto /> : (
            <div className="rounded-lg bg-green-50 border border-green-200 p-3 text-green-900 flex flex-nowrap gap-2 text-sm"><CheckCircle2 className="w-5 h-5 shrink-0" /><span><b>Fotos completas.</b> O carro já pode sair da loja.</span></div>
          )}
          {FOTOS_FIN.map(([k, t, dica]) => pendentes.includes(k) ? (
            <div key={k} className="relative">
              <FotoInput label={t} valor={null} obrigatoria onChange={async (v) => {
                if (!v) return;
                setEnviando(k);
                try { setResta(await enviar(k, v)); setMudou(true); toast({ title: `Foto enviada: ${t.toLowerCase()}` }); }
                catch (e) { toast({ title: erro(e), variant: "destructive" }); }
                finally { setEnviando(null); }
              }} />
              <div className="text-[11.5px] text-muted-foreground mt-0.5">{dica}</div>
              {enviando === k && <div className="absolute inset-0 bg-white/70 grid place-items-center rounded-lg"><Loader2 className="w-5 h-5 animate-spin" /></div>}
            </div>
          ) : (
            <div key={k} className="rounded-lg border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-800 flex flex-nowrap items-center gap-2"><CheckCircle2 className="w-4 h-4 shrink-0" /> {t}: enviada</div>
          ))}
          <Button className="w-full h-11" variant={pendentes.length ? "outline" : "default"} onClick={fechar}>{pendentes.length ? "Continuar depois" : "Fechar"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---- bloco "Financiamento" dos links da equipe (oficina e gerência) ----
type VendaFin = { id: string; cliente: string; carro: string | null; placa: string | null; data: string; vendedor: string | null; completo: boolean; faltam: string[]; fotos: Record<string, string | null> };
const dataBR = (s?: string | null) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "");

export function FinanciamentoEquipe({ token, soPendentes }: { token: string; soPendentes?: boolean }) {
  const qc = useQueryClient();
  const chamar = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke("dealer-api", { body: { ...body, t: token } });
    if (error) { let c = ""; try { c = String((await (error as any).context?.json?.())?.error || ""); } catch { /* */ } throw new Error(c || "erro"); }
    if (data?.error) throw new Error(data.error);
    return data;
  };
  const { data, isLoading } = useQuery({ queryKey: ["fin-lista", token], queryFn: async () => (await chamar({ action: "fin_lista" })) as { vendas: VendaFin[]; pode_enviar: boolean }, refetchInterval: 60_000 });
  const [aberta, setAberta] = useState<VendaFin | null>(null);
  const todas = data?.vendas || [];
  const pend = todas.filter((v) => !v.completo);
  const lista = soPendentes ? pend : todas;
  // no link da oficina o bloco só aparece quando há carro financiado sem fotos
  if (soPendentes && !isLoading && !pend.length) return null;

  return (
    <Card className={`border-0 shadow-md ${pend.length ? "ring-2 ring-amber-300" : ""}`} data-guia="financiamento">
      <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Landmark className="w-4 h-4 text-primary" /> Financiamento: fotos do banco</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {pend.length > 0 ? <AlertaFinanciamento /> : <p className="text-xs text-muted-foreground">Carro de venda financiada só sai da loja depois das 4 fotos que o banco exige. As fotos ficam guardadas aqui para o escritório.</p>}
        {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : !lista.length ? (
          <p className="text-sm text-muted-foreground">Nenhuma venda financiada registrada nos últimos 4 meses.</p>
        ) : (
          <div className="divide-y rounded-lg border bg-white">
            {lista.map((v) => (
              <div key={v.id} data-busca-item className="p-3 space-y-1.5 text-sm">
                <div className="flex flex-nowrap items-center gap-1.5">
                  <b className="flex-1 min-w-0 truncate">{v.carro || "Carro"}{v.placa ? ` · ${v.placa}` : ""}</b>
                  <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${v.completo ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-900"}`}>{v.completo ? "Fotos completas" : `Faltam ${v.faltam.length}`}</span>
                </div>
                <div className="text-xs text-muted-foreground">{v.cliente} · venda de {dataBR(v.data)}{v.vendedor ? ` · ${v.vendedor}` : ""}</div>
                {!v.completo && <div className="text-xs text-amber-900"><b>Não pode sair da loja.</b> Falta: {v.faltam.map((k) => NOME_FOTO_FIN[k]?.toLowerCase()).join(", ")}.</div>}
                <div className="flex flex-nowrap gap-1.5">
                  {FOTOS_FIN.map(([k, t]) => v.fotos[k] ? (
                    <a key={k} href={v.fotos[k]!} target="_blank" rel="noreferrer" className="block w-14" aria-label={`Abrir foto: ${t}`}>
                      <img src={v.fotos[k]!} alt={t} loading="lazy" className="w-14 h-14 rounded object-cover border" />
                      <span className="block text-[10px] leading-3 text-center text-muted-foreground mt-0.5 truncate">{t.split(" ")[0]}</span>
                    </a>
                  ) : (
                    <div key={k} className="w-14">
                      <div className="w-14 h-14 rounded border-2 border-dashed border-amber-300 grid place-items-center text-amber-700"><Camera className="w-4 h-4" /></div>
                      <span className="block text-[10px] leading-3 text-center text-amber-800 mt-0.5 truncate">{t.split(" ")[0]}</span>
                    </div>
                  ))}
                </div>
                {!v.completo && data?.pode_enviar && <Button size="sm" className="h-9" onClick={() => setAberta(v)}><Camera className="w-4 h-4 mr-1" /> Tirar as fotos que faltam</Button>}
              </div>
            ))}
          </div>
        )}
      </CardContent>
      <DialogFotosFin aberto={!!aberta} titulo={aberta?.carro || "carro"} faltam={aberta?.faltam || []}
        enviar={async (tipo, foto) => (await chamar({ action: "fin_foto", id: aberta!.id, tipo, foto })).faltam as string[]}
        onClose={(mudou) => { setAberta(null); if (mudou) { qc.invalidateQueries({ queryKey: ["fin-lista"] }); qc.invalidateQueries({ queryKey: ["gerencia-equipe"] }); } }} />
    </Card>
  );
}
