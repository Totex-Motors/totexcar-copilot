import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { Fuel, Loader2, Lock, Search, CheckCircle2, XCircle } from "lucide-react";
import { marcaPorNome } from "@/components/mg/marcaDaLoja";

// LINK DO POSTO PARCEIRO (/posto/<token>, sem login, no celular do frentista ou do caixa): digita a placa ou
// o código do cliente, vê se ele está na campanha e quanto ainda pode abastecer, e registra o abastecimento.
// O sistema não deixa registrar acima do saldo nem depois do prazo.
type Cliente = { id: string; codigo: string; cliente: string; carro: string | null; placa: string | null; fim: string; restante: number; ativa: boolean; dias: number };
type Info = { posto: { nome: string }; loja: string; hoje: number; total_mes: number; ultimos: { valor: number; em: string; cliente: string; placa: string | null }[] };
const reais = (n: number) => `R$ ${(Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
const dataBR = (d?: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");
const chamar = async (body: Record<string, unknown>) => {
  const { data, error } = await supabase.functions.invoke("dealer-api", { body });
  if (error) { let c: any = {}; try { c = await (error as any).context?.json?.(); } catch { /* */ } const e: any = new Error(c?.error || "erro"); e.maximo = c?.maximo; throw e; }
  if (data?.error) throw new Error(data.error);
  return data;
};

export default function PostoLink() {
  const { token = "" } = useParams();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["posto", token], queryFn: async () => (await chamar({ action: "posto_info", t: token })) as Info, retry: false, refetchInterval: 120_000 });
  const [busca, setBusca] = useState("");
  const [cli, setCli] = useState<Cliente | null>(null);
  const [naoAchou, setNaoAchou] = useState(false);
  const [valor, setValor] = useState("");
  const [litros, setLitros] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [feito, setFeito] = useState<{ valor: number; resta: number } | null>(null);
  if (isLoading) return <div className="min-h-screen grid place-items-center bg-slate-50"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div>;
  if (error || !data) return <div className="min-h-screen grid place-items-center p-6 bg-slate-50"><div className="text-center max-w-sm space-y-3"><Lock className="w-8 h-8 mx-auto text-muted-foreground" aria-hidden="true" /><h1 className="text-lg font-semibold">Este link não vale mais. Peça um novo à loja.</h1></div></div>;
  const marca = marcaPorNome(data.loja);
  const consultar = async () => {
    if (busca.trim().length < 4) return toast({ title: "Digite a placa ou o código do cliente", variant: "destructive" });
    setOcupado(true); setFeito(null); setNaoAchou(false);
    try { const r = await chamar({ action: "posto_consultar", t: token, busca }); setCli(r.cliente); setValor(""); setLitros(""); }
    catch { setCli(null); setNaoAchou(true); }
    setOcupado(false);
  };
  const registrar = async () => {
    const v = Number(valor.replace(/\./g, "").replace(",", "."));
    if (!(v > 0)) return toast({ title: "Informe o valor abastecido", variant: "destructive" });
    if (!cli) return;
    if (!confirm(`Registrar ${reais(v)} para ${cli.cliente}${cli.placa ? ` (placa ${cli.placa})` : ""}?`)) return;
    setOcupado(true);
    try {
      const r = await chamar({ action: "posto_registrar", t: token, busca: cli.placa || cli.codigo, valor: v, litros: Number(litros.replace(",", ".")) || null });
      setFeito({ valor: v, resta: r.cliente.restante }); setCli(null); setBusca(""); qc.invalidateQueries({ queryKey: ["posto", token] });
    } catch (e: any) {
      const c = String(e?.message || "");
      toast({ title: c === "acima_do_saldo" ? `Acima do saldo. O máximo é ${reais(e.maximo || 0)}` : c === "beneficio_encerrado" ? "O benefício deste cliente já terminou" : "Não deu para registrar. Tente de novo.", description: c === "acima_do_saldo" ? "Registre até esse valor; a diferença o cliente paga." : undefined, variant: "destructive" });
    }
    setOcupado(false);
  };
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900" data-theme="light">
      <div className="max-w-md mx-auto px-4 py-5 space-y-4">
        <header className="flex flex-nowrap items-center gap-3">{marca?.logo ? <img src={marca.logo} alt={data.loja} className="h-9 w-auto" /> : <b>{data.loja}</b>}<span className="text-xs text-slate-500 ml-auto text-right">{data.posto.nome}<br />posto parceiro</span></header>
        <section className="rounded-2xl bg-teal-800 text-white p-4 space-y-1 shadow-md">
          <h1 className="text-xl font-semibold flex flex-nowrap items-center gap-2"><Fuel className="w-6 h-6" /> Campanha combustível grátis</h1>
          <p className="text-sm opacity-90">Confira o cliente antes de abastecer. O que for registrado aqui é o que a {data.loja} paga ao posto.</p>
        </section>

        <section className="rounded-2xl bg-white border p-4 space-y-3 shadow-sm">
          <Label className="text-sm font-semibold">Placa do carro ou código do cliente</Label>
          <div className="flex flex-nowrap gap-2">
            <Input className="h-12 text-lg uppercase tracking-wider" value={busca} onChange={(e) => setBusca(e.target.value.toUpperCase())} onKeyDown={(e) => { if (e.key === "Enter") consultar(); }} placeholder="ABC1D23 ou COMB-0001" autoCapitalize="characters" />
            <Button className="h-12 px-4" disabled={ocupado} onClick={consultar} aria-label="Consultar">{ocupado && !cli ? <Loader2 className="w-5 h-5 animate-spin" /> : <Search className="w-5 h-5" />}</Button>
          </div>
          {naoAchou && <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-red-900 text-sm flex flex-nowrap gap-2"><XCircle className="w-5 h-5 shrink-0" /><span><b>Não está na campanha.</b> Confira a placa ou o código. Sem cadastro, o abastecimento é cobrado normalmente do cliente.</span></div>}
          {feito && <div className="rounded-lg bg-green-50 border border-green-200 p-3 text-green-900 text-sm flex flex-nowrap gap-2"><CheckCircle2 className="w-5 h-5 shrink-0" /><span><b>{reais(feito.valor)} registrado.</b> Saldo do cliente agora: {reais(feito.resta)}. Entregue a nota a ele.</span></div>}
          {cli && (
            <div className={`rounded-xl border-2 p-3 space-y-3 ${cli.ativa ? "border-green-500 bg-green-50" : "border-red-400 bg-red-50"}`}>
              <div className="flex flex-nowrap items-start gap-2">
                {cli.ativa ? <CheckCircle2 className="w-6 h-6 text-green-700 shrink-0" /> : <XCircle className="w-6 h-6 text-red-700 shrink-0" />}
                <div className="flex-1 min-w-0"><div className="font-semibold">{cli.cliente} · {cli.codigo}</div><div className="text-sm text-slate-700">{[cli.carro, cli.placa].filter(Boolean).join(" · ")}</div></div>
              </div>
              {cli.ativa ? (
                <>
                  <div className="rounded-lg bg-white border p-3 text-center"><div className="text-xs text-slate-500">Pode abastecer até</div><div className="text-3xl font-bold tabular-nums">{reais(cli.restante)}</div><div className="text-xs text-slate-500">vale até {dataBR(cli.fim)} ({cli.dias} {cli.dias === 1 ? "dia" : "dias"})</div></div>
                  <p className="text-xs text-slate-700">Confira se a placa do carro na bomba é <b>{cli.placa || "a do cadastro"}</b>. Só combustível entra na campanha.</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1"><Label className="text-xs font-semibold">Valor abastecido (R$)</Label><Input className="h-12 text-lg" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" /></div>
                    <div className="space-y-1"><Label className="text-xs">Litros (opcional)</Label><Input className="h-12 text-lg" inputMode="decimal" value={litros} onChange={(e) => setLitros(e.target.value)} placeholder="0,0" /></div>
                  </div>
                  <Button className="w-full h-12 text-base bg-green-600 hover:bg-green-700" disabled={ocupado} onClick={registrar}>{ocupado ? <Loader2 className="w-5 h-5 animate-spin" /> : "Registrar abastecimento"}</Button>
                </>
              ) : <p className="text-sm text-red-900"><b>Benefício encerrado</b> (acabou o saldo ou o prazo, que foi até {dataBR(cli.fim)}). O abastecimento é cobrado do cliente.</p>}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white border p-4 space-y-2 shadow-sm">
          <h2 className="font-semibold">Registrados neste posto</h2>
          <div className="text-sm text-slate-600">{data.hoje} hoje · {reais(data.total_mes)} nos últimos 45 dias</div>
          {!data.ultimos.length ? <p className="text-sm text-slate-500">Nenhum abastecimento registrado ainda.</p> : data.ultimos.map((u, i) => <div key={i} className="flex justify-between text-sm border-b last:border-0 py-1.5"><span>{new Date(u.em).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} · {u.cliente}{u.placa ? ` · ${u.placa}` : ""}</span><b className="tabular-nums">{reais(u.valor)}</b></div>)}
        </section>
      </div>
    </div>
  );
}
