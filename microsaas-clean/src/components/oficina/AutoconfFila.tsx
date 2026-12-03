import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { callDealer, usePosvendaAcao } from "@/hooks/useDealer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { Copy, Check, AlertTriangle, ClipboardList, Loader2 } from "lucide-react";

// LANÇAR NO AUTOCONF: os serviços que os parceiros registraram e ainda não têm OS no ERP. Cada um traz a
// ficha pronta (campos do formulário do Autoconf, na ordem da tela) para copiar; depois de lançar, o número
// da OS do Autoconf volta para cá e o serviço sai da fila.
type Item = { id: string; numero: number; carro: string | null; placa: string | null; parceiro: string; concluida_em: string | null; total: string; sem_valor: boolean; sem_fornecedor: boolean; texto: string; autoconf_os: string | null; autoconf_por: string | null };
type Fila = { pendentes: Item[]; lancadas: Item[]; sem_fornecedor: string[] };
const dataBR = (s?: string | null) => (s ? new Date(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "");

export function AutoconfFila({ dealership, somenteLeitura }: { dealership?: string; somenteLeitura?: boolean }) {
  const qc = useQueryClient();
  const acao = usePosvendaAcao();
  const extra = dealership ? { dealership } : {};
  const { data, isLoading } = useQuery({ queryKey: ["autoconf-fila", dealership || null], queryFn: async () => (await callDealer("autoconf_fila", extra)) as Fila, refetchInterval: 120_000 });
  const [num, setNum] = useState<Record<string, string>>({});
  const [aberto, setAberto] = useState<string | null>(null);
  const copiar = async (t: string, msg: string) => { try { await navigator.clipboard.writeText(t); toast({ title: msg }); } catch { prompt("Copie:", t); } };
  const pend = data?.pendentes || [];
  const prontos = pend.filter((x) => !x.sem_valor);
  const marcar = (id: string, autoconf_os: string) => acao.mutate({ action: "autoconf_marcar", id, autoconf_os, ...extra }, {
    onSuccess: () => { toast({ title: autoconf_os ? "Marcado como lançado" : "Voltou para a fila" }); qc.invalidateQueries({ queryKey: ["autoconf-fila"] }); },
    onError: () => toast({ title: "Não deu certo", variant: "destructive" }),
  });
  return (
    <div className="pt-2 border-t space-y-2" data-guia="autoconf">
      <div className="flex flex-nowrap items-center gap-2">
        <div className="text-sm font-medium flex-1 flex items-center gap-1.5"><ClipboardList className="w-4 h-4 text-primary" /> Lançar no Autoconf ({pend.length})</div>
        {prontos.length > 1 && <Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => copiar(prontos.map((x) => x.texto).join("\n\n----------\n\n"), `${prontos.length} fichas copiadas`)}><Copy className="w-3.5 h-3.5" /> Copiar todas</Button>}
      </div>
      <p className="text-xs text-muted-foreground">Serviços registrados pelos parceiros que ainda não têm ordem de serviço no Autoconf. Copie a ficha, crie a OS lá e informe aqui o número.</p>
      {!!data?.sem_fornecedor?.length && <div className="rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs p-2 flex flex-nowrap gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /><span><b>Sem fornecedor do Autoconf ligado:</b> {data.sem_fornecedor.join(", ")}. Cadastre o fornecedor no Autoconf e informe o nome dele no cadastro do parceiro.</span></div>}
      {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : !pend.length ? <p className="text-sm text-muted-foreground">Nada pendente: todos os serviços com valor já foram lançados.</p> : pend.map((x) => (
        <div key={x.id} data-busca-item className="rounded-lg border p-2 text-sm space-y-1.5">
          <div className="flex flex-nowrap items-start gap-2">
            <div className="flex-1 min-w-0">
              <div className="font-medium truncate">#{x.numero} · {x.carro || "Carro"}{x.placa ? ` · ${x.placa}` : ""}</div>
              <div className="text-xs text-muted-foreground">{x.parceiro} · pronto em {dataBR(x.concluida_em)} · <b className="text-foreground tabular-nums">R$ {x.total}</b></div>
            </div>
            <Button size="sm" variant="outline" className="h-8 gap-1 shrink-0" disabled={x.sem_valor} onClick={() => copiar(x.texto, "Ficha copiada")}><Copy className="w-3.5 h-3.5" /> Copiar ficha</Button>
          </div>
          {x.sem_valor && <div className="text-xs text-red-700">Sem valor registrado: informe o valor do serviço antes de lançar.</div>}
          {x.sem_fornecedor && !x.sem_valor && <div className="text-xs text-amber-800">O parceiro ainda não tem fornecedor ligado no Autoconf.</div>}
          <button type="button" className="text-xs text-primary underline underline-offset-2" onClick={() => setAberto(aberto === x.id ? null : x.id)}>{aberto === x.id ? "Esconder a ficha" : "Ver a ficha"}</button>
          {aberto === x.id && <pre className="text-[11.5px] leading-4 whitespace-pre-wrap rounded bg-slate-50 border p-2 font-sans">{x.texto}</pre>}
          {!somenteLeitura && (
            <div className="flex flex-nowrap gap-2">
              <Input className="h-9" inputMode="numeric" placeholder="Nº da OS no Autoconf" value={num[x.id] || ""} onChange={(e) => setNum({ ...num, [x.id]: e.target.value })} />
              <Button size="sm" className="h-9 gap-1 shrink-0" disabled={!(num[x.id] || "").trim() || acao.isPending} onClick={() => marcar(x.id, num[x.id].trim())}><Check className="w-3.5 h-3.5" /> Lançado</Button>
            </div>
          )}
        </div>
      ))}
      {!!data?.lancadas?.length && (
        <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">Já lançados ({data.lancadas.length})</summary>
          <div className="mt-1.5 space-y-1">{data.lancadas.map((x) => (
            <div key={x.id} className="flex flex-nowrap items-center gap-2"><span className="flex-1 min-w-0 truncate">#{x.numero} · {x.carro}{x.placa ? ` · ${x.placa}` : ""} · R$ {x.total} · Autoconf OS {x.autoconf_os}{x.autoconf_por ? ` · ${x.autoconf_por}` : ""}</span>
              {!somenteLeitura && <button type="button" className="underline shrink-0" onClick={() => marcar(x.id, "")}>desfazer</button>}</div>
          ))}</div>
        </details>
      )}
    </div>
  );
}
