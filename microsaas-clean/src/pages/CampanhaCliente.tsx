import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Fuel, Loader2, Lock, MessageCircle, CheckCircle2, MapPin, Phone, Camera, CalendarClock, Gift } from "lucide-react";
import { marcaPorNome } from "@/components/mg/marcaDaLoja";
import { CenaPosto, Contador } from "@/components/dealer/CenaPosto";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";

// PÁGINA DA CAMPANHA "1 MÊS DE COMBUSTÍVEL GRÁTIS" para o cliente (/campanha/<link pessoal>, sem login).
// Antes da compra: o benefício, as vagas e o prazo de verdade, e o botão "Quero participar" (avisa o vendedor).
// Depois da compra: o benefício dele (código, saldo, prazo), como usar e os postos parceiros.
type Dados = {
  cliente: string; loja: string; modelo: string | null; vendedor: { nome: string | null; whatsapp: string | null };
  campanha: { nome: string; teto: number; dias: number; vagas: number; restam: number; prazo: string | null; aberta: boolean; premio_indicacao: number };
  indicacoes: { nome: string; status: string }[]; tem_pix: boolean;
  pediu: boolean; regras: string; postos: { nome: string; endereco: string | null; cidade: string | null; telefone: string | null }[];
  beneficio: { codigo: string; carro: string | null; placa: string | null; inicio: string; fim: string; teto: number; usado: number; restante: number; dias: number; ativa: boolean; pendente: number } | null;
};
const reais = (n: number) => `R$ ${(Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
const dataBR = (d?: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");
const chamar = async (body: Record<string, unknown>) => {
  const { data, error } = await supabase.functions.invoke("dealer-api", { body });
  if (error || data?.error) throw new Error(data?.error || "erro");
  return data;
};
const WA_COPILOT = "5511963786699"; // número do Co-pilot, para onde o cliente manda a foto da nota

export default function CampanhaCliente() {
  const { token = "" } = useParams();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["campanha-cliente", token], queryFn: async () => (await chamar({ action: "campanha_ver", k: token })) as Dados, retry: false });
  const [enviando, setEnviando] = useState(false);
  const [ind, setInd] = useState({ nome: "", telefone: "", pix: "" });
  const [indicando, setIndicando] = useState(false);
  const indicar = async () => {
    if (ind.nome.trim().length < 2) return toast({ title: "Informe o nome do seu amigo", variant: "destructive" });
    if (ind.telefone.replace(/\D/g, "").length < 10) return toast({ title: "Informe o WhatsApp com DDD", variant: "destructive" });
    setIndicando(true);
    try { await chamar({ action: "campanha_indicar", k: token, ...ind }); toast({ title: "Indicação enviada. O vendedor vai chamar seu amigo." }); setInd({ nome: "", telefone: "", pix: "" }); qc.invalidateQueries({ queryKey: ["campanha-cliente", token] }); }
    catch (e) { const c = String((e as any)?.message || ""); toast({ title: ({ ja_indicado: "Essa pessoa já foi indicada.", nao_pode_se_indicar: "Não vale indicar o próprio número.", telefone_invalido: "Telefone inválido.", informe_o_nome: "Informe o nome." } as Record<string, string>)[c] || "Não deu para enviar. Tente de novo.", variant: "destructive" }); }
    setIndicando(false);
  };
  if (isLoading) return <div className="min-h-screen grid place-items-center bg-slate-50"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div>;
  if (error || !data) return <div className="min-h-screen grid place-items-center p-6 bg-slate-50"><div className="text-center max-w-sm space-y-3"><Lock className="w-8 h-8 mx-auto text-muted-foreground" aria-hidden="true" /><h1 className="text-lg font-semibold">Este link não está mais disponível. Fale com o seu vendedor.</h1></div></div>;
  const c = data.campanha, b = data.beneficio, marca = marcaPorNome(data.loja);
  const vend = data.vendedor.nome ? data.vendedor.nome.split(" ")[0] : "o vendedor";
  const zapVend = data.vendedor.whatsapp ? `https://wa.me/${data.vendedor.whatsapp}?text=${encodeURIComponent(`Olá, ${vend}! Vi a campanha do combustível grátis e quero saber mais.`)}` : null;
  const quero = async () => {
    setEnviando(true);
    try { await chamar({ action: "campanha_interesse", k: token }); qc.invalidateQueries({ queryKey: ["campanha-cliente", token] }); } catch { /* o botão do WhatsApp abaixo continua valendo */ }
    setEnviando(false);
    if (zapVend) window.location.href = zapVend;
  };
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900" data-theme="light">
      <div className="max-w-md mx-auto px-4 py-5 space-y-4">
        <header className="flex flex-nowrap items-center gap-3">
          {marca?.logo ? <img src={marca.logo} alt={data.loja} className="h-9 w-auto" /> : <b>{data.loja}</b>}
          <span className="text-xs text-slate-500 ml-auto">Campanha exclusiva</span>
        </header>

        <CenaPosto logo={marca?.logo} loja={data.loja} />
        {/Cardoso/i.test(data.loja) && <a href="/marca/cardoso/feirao.jpg" target="_blank" rel="noreferrer"><img src="/marca/cardoso/feirao.jpg" alt="Mega Feirão da Virada da Cardoso Veículos, de 10 a 13 de dezembro: 10 benefícios e, para quem já é cliente, 1 mês de combustível grátis limitado a R$ 2.000" className="w-full rounded-2xl shadow-md" loading="lazy" width={1086} height={1448} /></a>}

        <section className="rounded-2xl bg-teal-800 text-white p-5 space-y-2 shadow-md">
          <div className="text-sm opacity-90">{data.cliente ? `${data.cliente}, esta é para você` : "Esta é para você"}</div>
          <h1 className="text-[26px] leading-8 font-semibold flex flex-nowrap items-start gap-2"><Fuel className="w-7 h-7 shrink-0 mt-0.5" /> 1 mês de combustível grátis</h1>
          <p className="text-[15px] leading-6">Na troca do seu carro com a {data.loja}: combustível por <b>{c.dias} dias</b> ou até <b>{reais(c.teto).replace(",00", "")}</b>, o que acontecer primeiro. É a primeira vez que a loja faz uma condição assim.</p>
        </section>

        {b ? (
          <section className="rounded-2xl bg-white border p-4 space-y-3 shadow-sm">
            <div className="flex flex-nowrap items-center gap-2 font-semibold"><Gift className="w-5 h-5 text-teal-700" /> Seu benefício</div>
            <div className="rounded-xl border-2 border-dashed border-teal-700 p-3 text-center"><div className="text-xs text-slate-500">Mostre este código no posto</div><div className="text-2xl font-bold tracking-widest">{b.codigo}</div>{(b.carro || b.placa) && <div className="text-xs text-slate-500">{[b.carro, b.placa].filter(Boolean).join(" · ")}</div>}</div>
            <div><div className="flex justify-between text-sm"><span>Usado {reais(b.usado)}</span><b>Disponível {reais(b.restante)}</b></div><div className="h-2.5 rounded bg-slate-100 mt-1 overflow-hidden"><div className="h-full bg-teal-700" style={{ width: `${Math.min(100, Math.round((b.usado / b.teto) * 100))}%` }} /></div></div>
            <div className="text-sm"><CalendarClock className="inline w-4 h-4 mr-1 align-text-bottom" />{b.ativa ? <>Vale até <b>{dataBR(b.fim)}</b> ({b.dias} {b.dias === 1 ? "dia" : "dias"})</> : <>Benefício encerrado em {dataBR(b.fim)}</>}{b.pendente > 0 ? ` · ${reais(b.pendente)} em conferência` : ""}</div>
            <Button className="w-full h-12 text-base bg-green-600 hover:bg-green-700" asChild><a href={`https://wa.me/${WA_COPILOT}?text=${encodeURIComponent("Segue a foto da nota do abastecimento da campanha.")}`} target="_blank" rel="noreferrer"><Camera className="w-5 h-5 mr-1" /> Mandar a foto da nota</a></Button>
          </section>
        ) : (
          <section className="rounded-2xl bg-white border p-4 space-y-3 shadow-sm">
            {c.aberta ? (
              <>
                {c.prazo && <Contador prazo={c.prazo} />}
                <div className="text-[15px] leading-6">São <b>{c.vagas} benefícios neste lote</b>{c.restam < c.vagas ? <> e <b>restam {c.restam}</b></> : null}{c.prazo ? <>, para quem fechar a compra até <b>{dataBR(c.prazo)}</b></> : null}. A vaga é confirmada na compra do carro.</div>
                {data.pediu ? <div className="rounded-lg bg-green-50 border border-green-200 p-3 text-green-900 text-sm flex flex-nowrap gap-2"><CheckCircle2 className="w-5 h-5 shrink-0" /><span><b>Pedido recebido.</b> {vend} vai te chamar no WhatsApp.</span></div> : null}
                <Button className="w-full h-12 text-base" disabled={enviando} onClick={quero}>{enviando ? <Loader2 className="w-5 h-5 animate-spin" /> : data.pediu ? `Falar com ${vend} agora` : "Quero participar"}</Button>
                {zapVend && !data.pediu && <a href={zapVend} target="_blank" rel="noreferrer" className="block text-center text-sm text-teal-800 underline underline-offset-2"><MessageCircle className="inline w-4 h-4 mr-1" />Tirar uma dúvida com {vend}</a>}
              </>
            ) : (
              <>
                <div className="text-[15px] leading-6">As vagas deste lote acabaram ou o prazo terminou. Fale com {vend} para saber se abre um novo lote.</div>
                {zapVend && <Button className="w-full h-12 text-base" asChild><a href={zapVend} target="_blank" rel="noreferrer"><MessageCircle className="w-5 h-5 mr-1" /> Falar com {vend}</a></Button>}
              </>
            )}
          </section>
        )}

        {b && (
          <section className="rounded-2xl bg-white border-2 border-amber-300 p-4 space-y-3 shadow-sm">
            <h2 className="font-semibold flex flex-nowrap items-center gap-2"><Gift className="w-5 h-5 text-amber-600" /> Indique e ganhe {reais(c.premio_indicacao).replace(",00", "")} no Pix</h2>
            <p className="text-[15px] leading-6">Indique um amigo ou parente. Se ele comprar um carro na {data.loja}, você recebe <b>{reais(c.premio_indicacao).replace(",00", "")} no Pix</b> depois da entrega do carro dele.</p>
            <Input placeholder="Nome do seu amigo" value={ind.nome} onChange={(e) => setInd({ ...ind, nome: e.target.value })} />
            <Input placeholder="WhatsApp dele, com DDD" inputMode="tel" value={ind.telefone} onChange={(e) => setInd({ ...ind, telefone: e.target.value })} />
            {!data.tem_pix && <Input placeholder="Sua chave Pix, para receber (pode informar depois)" value={ind.pix} onChange={(e) => setInd({ ...ind, pix: e.target.value })} />}
            <Button className="w-full h-12 text-base" disabled={indicando} onClick={indicar}>{indicando ? <Loader2 className="w-5 h-5 animate-spin" /> : "Indicar"}</Button>
            {data.indicacoes.length > 0 && <div className="text-sm space-y-1">{data.indicacoes.map((i, k) => <div key={k} className="flex justify-between rounded-lg bg-slate-50 border px-3 py-1.5"><span>{i.nome}</span><b>{({ nova: "recebida", em_contato: "em contato", comprou: "comprou: Pix a caminho", paga: "Pix pago", nao_comprou: "não comprou" } as Record<string, string>)[i.status]}</b></div>)}</div>}
          </section>
        )}

        <section className="rounded-2xl bg-white border p-4 space-y-2 shadow-sm">
          <h2 className="font-semibold">Como funciona</h2>
          <ol className="space-y-2 text-[15px] leading-6">
            {(b ? [] : [`Você troca o seu carro com a ${data.loja}${data.modelo ? ` (a gente avalia o seu ${data.modelo.charAt(0) + data.modelo.slice(1).toLowerCase()})` : ""}.`]).concat([
              "Recebe um código e a lista de postos parceiros.",
              "Abastece no posto parceiro mostrando o código: o posto cobra a loja, você não paga.",
              "Tira a foto da nota e manda no WhatsApp do Co-pilot. O saldo é atualizado na hora.",
            ]).map((t, i) => <li key={i} className="flex flex-nowrap gap-2"><span className="w-6 h-6 rounded-full bg-teal-800 text-white text-xs font-bold grid place-items-center shrink-0 mt-0.5">{i + 1}</span><span>{t}</span></li>)}
          </ol>
        </section>

        {data.postos.length > 0 && (
          <section className="rounded-2xl bg-white border p-4 space-y-2 shadow-sm">
            <h2 className="font-semibold">Postos parceiros</h2>
            {data.postos.map((p, i) => (
              <div key={i} className="rounded-lg border p-2.5 text-sm space-y-1">
                <b>{p.nome}</b>
                {(p.endereco || p.cidade) && <div className="text-slate-600"><MapPin className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />{[p.endereco, p.cidade].filter(Boolean).join(", ")}</div>}
                <div className="flex flex-wrap gap-3">
                  {p.endereco && <a className="text-teal-800 underline underline-offset-2" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.nome} ${p.endereco} ${p.cidade || ""}`)}`}>Abrir a rota</a>}
                  {p.telefone && <a className="text-teal-800 underline underline-offset-2" href={`tel:${p.telefone.replace(/[^\d+]/g, "")}`}><Phone className="inline w-3.5 h-3.5 mr-1" />{p.telefone}</a>}
                </div>
              </div>
            ))}
          </section>
        )}

        <details className="rounded-2xl bg-white border shadow-sm"><summary className="cursor-pointer p-4 font-semibold">Regras da campanha</summary><pre className="px-4 pb-4 text-[13.5px] leading-5 whitespace-pre-wrap font-sans text-slate-700">{data.regras.replace(/\*/g, "")}</pre></details>
        <p className="text-center text-xs text-slate-500 pb-4">{data.loja} · campanha por tempo e vagas limitados</p>
      </div>
    </div>
  );
}
