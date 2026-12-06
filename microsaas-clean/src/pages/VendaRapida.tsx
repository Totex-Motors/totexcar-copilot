import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, CheckCircle2, Search, Car, Tag, ChevronLeft, Lock, Check, X, AlertTriangle, Wrench, Landmark, Wallet } from "lucide-react";
import { maskCpf, cpfValido } from "@/lib/cpf";
import { textoOsCarro } from "@/components/oficina/comum";
import { CopilotoVendedor, abrirCopilotoNoAssunto } from "@/components/cliente/Copiloto";
import { TOPICOS_VENDEDOR } from "@/components/cliente/copiloto-vendedor";
import { SolicitacoesVendedor } from "@/components/oficina/Solicitacoes";
import { ProspeccaoVendedor } from "@/components/dealer/Prospeccao";
import { DivulgarHoje, type DadosDivulgar, type CarroDivulgar } from "@/components/dealer/Divulgar";
import { AlertaFinanciamento, CamposFotosFin, DialogFotosFin, FOTOS_FIN, NOME_FOTO_FIN, fotosFinVazias, fotosFinProntas, type FotosFin } from "@/components/dealer/FotosFinanciamento";
import { RoteiroEntrega } from "@/components/dealer/RoteiroEntrega";
import { EquipeShell } from "@/components/link/EquipeShell";

// LINK DO VENDEDOR: /venda/{token}. Tela única, pensada pro celular, SÓ com o cadastro da venda — sem login
// e sem o resto do painel. O token é pessoal (gerado no painel, aba Atendimento → Equipe) e já identifica
// o vendedor e a loja: a venda sai no nome dele, o cliente recebe as boas-vindas e a etiqueta é vinculada.

type Carro = { id: string; desc: string; versao: string | null; cor: string | null; placa?: string | null; preco: number | null; km: number | null; capa: string | null; preparacao?: { data: string; km: number } | null; os?: { numero: number; status: string; oficina: string } | null };
type Venda = { id: string; cliente: string; carro: string | null; data: string; etiqueta: string | null; ativou: boolean; entrega?: string | null; financiado?: boolean; fin_faltam?: string[]; falta?: string[]; teste?: boolean };
type Indicacao = { id: string; nome: string | null; telefone: string | null; carro: string | null; vendeu: boolean; em: string; quem: string };
type Info = { divulgar?: DadosDivulgar; indicacoes?: Indicacao[]; loja: string; vendedor: { nome: string }; carros: Carro[]; vendidos?: (Carro & { vendido?: boolean; saiu_em?: string })[]; aviso: string | null; vendas: Venda[]; mes?: { registradas: number; completas: number }; fin_prontos?: string[] };

// situação da entrega de cada venda (checklist feito com o cliente)
type Situacao = "ok" | "problema" | "andamento" | "falta";
const situacao = (v: Venda): Situacao => v.entrega === "ok" ? "ok" : v.entrega === "problema" ? "problema" : v.entrega ? "andamento" : v.ativou ? "andamento" : "falta";
const SITUACAO: Record<Situacao, { txt: string; cls: string }> = {
  ok: { txt: "Entrega confirmada", cls: "bg-green-100 text-green-800" },
  problema: { txt: "Problema na entrega", cls: "bg-red-100 text-red-800" },
  andamento: { txt: "Checklist em andamento", cls: "bg-sky-100 text-sky-800" },
  falta: { txt: "Falta escanear", cls: "bg-amber-100 text-amber-800" },
};
const dataBR = (s?: string | null) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "");
const kmBR = (n?: number | null) => (n ? `${Number(n).toLocaleString("pt-BR")} km` : "");
const ERROS: Record<string, string> = {
  telefone_invalido: "Confira o WhatsApp do cliente (com DDD).",
  cpf_invalido: "Confira o CPF do cliente: o número não é válido.",
  link_invalido: "Este link não vale mais. Peça um novo ao gerente.",
};
const ERRO_ETIQUETA: Record<string, string> = {
  etiqueta_nao_encontrada: "não existe uma etiqueta com esse número",
  etiqueta_de_outra_loja: "a etiqueta é de outra loja",
  telefone_invalido: "telefone inválido",
};

async function chamar(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("dealer-api", { body });
  if (error) {
    let msg = String(error.message || error);
    try { const ctx = await (error as any).context?.json?.(); if (ctx?.error) msg = ctx.error; } catch { /* */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export default function VendaRapida() {
  const { token } = useParams();
  const [info, setInfo] = useState<Info | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carro, setCarro] = useState<Carro | null>(null);
  const [fora, setFora] = useState(false);
  const [busca, setBusca] = useState("");
  // aba do carro: "estoque" = o que está no sistema agora; "vendidos" = já saiu do estoque (venda lançada na Autoconf)
  const [abaCarro, setAbaCarro] = useState<"estoque" | "vendidos">("estoque");
  const [f, setF] = useState({ nome: "", whats: "", cpf: "", carro: "", placa: "", etiqueta: "", km: "" });
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);
  const [ok, setOk] = useState<any>(null);
  // FINANCIAMENTO: a venda financiada leva as 4 fotos do banco (o carro não sai da loja sem elas)
  const [financiado, setFinanciado] = useState<null | boolean>(null);
  const [fotosFin, setFotosFin] = useState<FotosFin>(fotosFinVazias());
  const [finDlg, setFinDlg] = useState<{ id: string; titulo: string; faltam: string[] } | null>(null);

  const carregar = async () => {
    try { setInfo(await chamar({ action: "venda_info", t: token })); }
    catch (e: any) { setErro(ERROS[e?.message] || "Não foi possível abrir agora. Confira a internet e tente de novo."); }
  };
  useEffect(() => { carregar(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const qPlaca = q.replace(/[^a-z0-9]/g, "");
    return ((abaCarro === "vendidos" ? info?.vendidos : info?.carros) || []).filter((c) => !q || `${c.desc} ${c.versao || ""} ${c.cor || ""}`.toLowerCase().includes(q)
      || (!!qPlaca && (c.placa || "").toLowerCase().includes(qPlaca))).slice(0, 40);
  }, [info, busca, abaCarro]);

  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const novo = () => { setAbaCarro("estoque"); setOk(null); setCarro(null); setFora(false); setBusca(""); setF({ nome: "", whats: "", cpf: "", carro: "", placa: "", etiqueta: "", km: "" }); setFinanciado(null); setFotosFin(fotosFinVazias()); carregar(); window.scrollTo(0, 0); };

  const registrar = async () => {
    setFalha(null);
    if (!carro && !(fora && f.carro.trim())) { setFalha("Escolha o carro do estoque (ou marque que está fora do estoque e escreva o modelo)."); return; }
    if (!f.nome.trim()) { setFalha("Informe o nome do cliente."); return; }
    if (f.whats.replace(/\D/g, "").length < 10) { setFalha(ERROS.telefone_invalido); return; }
    if (!cpfValido(f.cpf)) { setFalha(ERROS.cpf_invalido); return; }
    if (financiado === null) { setFalha("Responda se a venda tem financiamento (item 4)."); return; }
    setEnviando(true);
    try {
      const r = await chamar({
        action: "venda_registrar", t: token,
        customer_name: f.nome.trim(), customer_phone: f.whats, customer_cpf: f.cpf.replace(/\D/g, ""),
        car_desc: fora ? f.carro.trim() : [carro!.desc, carro!.cor].filter(Boolean).join(" "),
        vehicle_id: carro?.id || undefined,
        placa: f.placa.trim() || undefined,
        tag_label: f.etiqueta.trim() || undefined,
        km_entrega: Number(f.km) > 0 ? Number(f.km) : undefined,
        financiado: financiado === true, fin_fotos_prontas: financiado ? fotosFinProntas(fotosFin) : 0,
      });
      // fotos do banco: uma por vez, para não pesar o envio; o que falhar fica pendente na lista de vendas
      let finFaltam: string[] = [];
      if (financiado) {
        finFaltam = FOTOS_FIN.map(([k]) => k);
        for (const [k] of FOTOS_FIN) {
          if (!fotosFin[k]) continue;
          try { finFaltam = (await chamar({ action: "venda_fin_foto", t: token, id: r.id, tipo: k, foto: fotosFin[k] })).faltam || finFaltam; } catch { /* fica pendente */ }
        }
      }
      setOk({ ...r, finFaltam, cliente: f.nome.trim().split(" ")[0], carro: fora ? f.carro.trim() : carro!.desc, semPrep: !fora && !carro?.preparacao, etiquetaDigitada: f.etiqueta.trim() });
      window.scrollTo(0, 0);
    } catch (e: any) {
      setFalha(ERROS[e?.message] || `Não foi possível registrar: ${e?.message || "erro"}. Tente de novo.`);
    } finally { setEnviando(false); }
  };

  if (erro) return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
      <div className="text-center max-w-sm space-y-3"><Lock className="w-8 h-8 mx-auto text-muted-foreground" aria-hidden="true" /><h1 className="text-lg font-semibold">{erro}</h1></div>
    </div>
  );
  if (!info) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div>;

  return (
    <EquipeShell loja={info.loja} titulo="Nova venda" nome={info.vendedor.nome} linha="vendedor">
      <div className="space-y-4 pb-32">
        {ok ? (
          <Card className="border-0 shadow-md">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-center gap-2 text-green-700 font-bold text-lg"><CheckCircle2 className="w-6 h-6" /> Venda registrada</div>
              <p className="text-sm"><b>{ok.cliente}</b> · {ok.carro}</p>
              <ul className="text-sm space-y-1.5">
                <li>{ok.welcome_sent ? <><Check className="inline w-3.5 h-3.5 mr-1 align-text-bottom text-green-600" />O cliente recebeu a mensagem de boas-vindas no WhatsApp.</> : <><AlertTriangle className="inline w-3.5 h-3.5 mr-1 align-text-bottom text-amber-600" />A mensagem de boas-vindas não saiu. Avise o gerente.</>}</li>
                {ok.tag ? <li><Check className="inline w-3.5 h-3.5 mr-1 align-text-bottom text-green-600" />Etiqueta <b>{ok.tag.label}</b> vinculada a este cliente.</li>
                  : ok.tag_error ? <li className="text-red-700"><X className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Etiqueta {ok.etiquetaDigitada} não vinculada: {ERRO_ETIQUETA[ok.tag_error] || ok.tag_error}. Confira o número.</li>
                  : <li className="text-amber-700"><AlertTriangle className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Sem etiqueta informada. Vincule no painel antes da entrega.</li>}
                <li className="text-teal-900"><Wallet className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Para esta venda valer na folha, falta concluir a entrega com o cliente: ele escaneia a etiqueta e confirma o checklist.</li>
                {ok.financiado && (ok.finFaltam?.length
                  ? <li className="text-red-700 font-medium"><AlertTriangle className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Financiamento: faltam {ok.finFaltam.length} fotos do banco ({ok.finFaltam.map((k: string) => NOME_FOTO_FIN[k]?.toLowerCase()).join(", ")}). O carro NÃO pode sair da loja. <button type="button" className="underline" onClick={() => setFinDlg({ id: ok.id, titulo: ok.carro, faltam: ok.finFaltam })}>Tirar agora</button></li>
                  : <li><Check className="inline w-3.5 h-3.5 mr-1 align-text-bottom text-green-600" />Financiamento: as 4 fotos do banco foram enviadas. O carro pode sair da loja.</li>)}
                {ok.revisado ? <li><Wrench className="inline w-3.5 h-3.5 mr-1 align-text-bottom text-green-600" />Troca de óleo da preparação ligada ao Co-pilot do cliente.</li>
                  : ok.semPrep ? <li className="text-amber-700"><AlertTriangle className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Este carro está sem troca de óleo registrada. Avise o gerente de manutenção antes da entrega.</li> : null}
              </ul>
              <div data-guia="entrega-proximo">
                <p className="text-sm font-semibold text-teal-800 mb-2">Agora, a entrega com o cliente: siga o roteiro abaixo.</p>
                <RoteiroEntrega carro={ok.carro} vendedor={info.vendedor.nome} />
              </div>
              <Button variant="outline" className="w-full h-11 gap-2" data-guia="entrega-ok" onClick={() => { const t = TOPICOS_VENDEDOR.find((x) => x.id === "entrega"); if (t) abrirCopilotoNoAssunto(t); }}>
                <img src="/copiloto/busto.webp" alt="" aria-hidden="true" className="w-7 h-7 rounded-full object-cover" /> Como fazer a entrega com o cliente
              </Button>
              <Button className="w-full h-11" onClick={novo}>Registrar outra venda</Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {/* FOLHA DE PAGAMENTO: regra da diretoria, sempre à vista */}
            <div className="rounded-lg border-2 border-teal-700 bg-teal-50 p-3 text-teal-950" role="note" data-guia="folha">
              <div className="flex flex-nowrap gap-2.5">
                <Wallet className="w-5 h-5 shrink-0 mt-0.5 text-teal-800" />
                <div className="text-[13.5px] leading-5">
                  <b>Sua venda só entra na folha de pagamento se estiver registrada aqui, com o processo completo.</b> A diretoria considera apenas as vendas deste sistema: venda registrada, etiqueta, cliente ativou e checklist de entrega (e as fotos do banco, se for financiada). Pulou etapa, a venda não é validada.
                </div>
              </div>
              {info.mes && <div className="mt-2 text-[13px] leading-5 border-t border-teal-200 pt-2">Neste mês: <b>{info.mes.registradas}</b> {info.mes.registradas === 1 ? "venda registrada" : "vendas registradas"} · <b>{info.mes.completas}</b> com o processo completo{info.mes.registradas > info.mes.completas ? <span className="text-red-700 font-medium"> · {info.mes.registradas - info.mes.completas} ainda não {info.mes.registradas - info.mes.completas === 1 ? "vale" : "valem"}</span> : null}</div>}
            </div>
            <AlertaFinanciamento />
            {/* 1. CARRO */}
            <Card className="border-0 shadow-md" data-guia="carro">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center gap-2 font-semibold"><Car className="w-4 h-4 text-primary" /> 1. Carro vendido</div>
                {carro ? (
                  <div className="flex items-center gap-3">
                    {carro.capa ? <img src={carro.capa} alt="" className="w-20 h-14 rounded-md object-cover shrink-0" /> : <div className="w-20 h-14 rounded-md bg-muted shrink-0" />}
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium">{carro.desc}</div>
                      <div className="text-xs text-muted-foreground">{[carro.versao, carro.cor].filter(Boolean).join(" · ")}{carro.placa && <b className="ml-1.5 tracking-wider text-foreground">{carro.placa}</b>}</div>
                      {carro.preparacao ? <div className="text-xs text-green-700 font-medium"><Wrench className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Revisado em {dataBR(carro.preparacao.data)} · {kmBR(carro.preparacao.km)}</div>
                        : carro.os ? <div className="text-xs text-sky-700 font-medium">{textoOsCarro(carro.os)}. A revisão é antes da entrega: combine com o Lucas.</div>
                        : <div className="text-xs text-amber-700 font-medium"><AlertTriangle className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Sem revisão registrada. A revisão é antes da venda: avise o Lucas.</div>}
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => { setCarro(null); set("placa", ""); }}><ChevronLeft className="w-4 h-4" /> Trocar</Button>
                  </div>
                ) : fora ? (
                  <div className="space-y-1"><Label className="text-xs">Modelo e ano</Label><Input value={f.carro} onChange={(e) => set("carro", e.target.value)} placeholder="Ex.: Onix 2020 prata" /></div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-1.5" data-guia="abas-carro">
                      <button type="button" onClick={() => setAbaCarro("estoque")} className={`h-10 rounded-md border text-sm font-medium ${abaCarro === "estoque" ? "border-teal-700 bg-teal-50 text-teal-900" : "bg-white"}`}>No estoque ({info.carros.length})</button>
                      <button type="button" onClick={() => setAbaCarro("vendidos")} className={`h-10 rounded-md border text-sm font-medium ${abaCarro === "vendidos" ? "border-teal-700 bg-teal-50 text-teal-900" : "bg-white"}`}>Vendidos ({(info.vendidos || []).length})</button>
                    </div>
                    {abaCarro === "vendidos" && <p className="text-[12.5px] leading-4 text-muted-foreground">Carros que já saíram do estoque (venda lançada na Autoconf) e ainda não têm a venda registrada aqui. O mais recente aparece primeiro.</p>}
                    <div className="relative" data-guia="busca"><Search className="w-4 h-4 absolute left-2.5 top-3 text-muted-foreground" /><Input className="pl-8 h-10" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Busque: modelo, ano, cor ou placa" /></div>
                    <div className="max-h-72 overflow-y-auto divide-y rounded-md border bg-white">
                      {lista.map((c) => (
                        <button key={c.id} type="button" onClick={() => { setCarro(c); if (c.placa) set("placa", c.placa); }} className="w-full flex items-center gap-2.5 p-2 text-left active:bg-muted">
                          {c.capa ? <img src={c.capa} alt="" loading="lazy" className="w-16 h-11 rounded object-cover shrink-0" /> : <div className="w-16 h-11 rounded bg-muted shrink-0" />}
                          <span className="min-w-0">
                            <span className="block text-sm truncate">{c.desc}</span>
                            <span className="block text-[11.5px] text-muted-foreground truncate">{[c.versao, c.cor].filter(Boolean).join(" · ")}{c.placa && <b className="ml-1.5 tracking-wider text-foreground">{c.placa}</b>}</span>
                            {(c as any).vendido && <span className="block text-[11px] font-medium text-teal-800">Saiu do estoque{(c as any).saiu_em ? ` em ${dataBR((c as any).saiu_em)}` : ""}</span>}
                            <span className={`block text-[11px] font-medium ${c.preparacao ? "text-green-700" : c.os ? "text-sky-700" : "text-amber-700"}`}>{c.preparacao ? <><Wrench className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Revisado</> : c.os ? textoOsCarro(c.os) : <><AlertTriangle className="inline w-3.5 h-3.5 mr-1 align-text-bottom" />Sem revisão registrada</>}</span>
                          </span>
                        </button>
                      ))}
                      {!lista.length && <div className="p-3 text-sm text-muted-foreground">{abaCarro === "vendidos"
                        ? (busca ? "Nenhum carro vendido com essa busca." : "Nenhum carro saiu do estoque ainda. Se o carro que você vendeu não aparece, marque \"O carro não está no estoque\" e escreva o modelo e a placa.")
                        : info.carros.length ? "Nenhum carro com essa busca. Se já foi vendido, veja a aba Vendidos." : "Estoque indisponível agora."}</div>}
                    </div>
                  </>
                )}
                <label className="flex items-center gap-2 text-[13px] text-muted-foreground" data-guia="fora">
                  <input type="checkbox" className="w-4 h-4" checked={fora} onChange={(e) => { setFora(e.target.checked); if (e.target.checked) setCarro(null); }} />
                  O carro não está no estoque
                </label>
              </CardContent>
            </Card>

            {/* 2. CLIENTE */}
            <Card className="border-0 shadow-md" data-guia="cliente">
              <CardContent className="p-4 space-y-3">
                <div className="font-semibold">2. Cliente</div>
                <div className="space-y-1"><Label className="text-xs">Nome</Label><Input className="h-10" value={f.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Nome completo" autoComplete="off" /></div>
                <div className="space-y-1"><Label className="text-xs">WhatsApp com DDD</Label><Input className="h-10" type="tel" inputMode="tel" value={f.whats} onChange={(e) => set("whats", e.target.value)} placeholder="11 98765-4321" /></div>
                <div className="space-y-1">
                  <Label className="text-xs">CPF do cliente (obrigatório)</Label>
                  <Input className={`h-10 ${f.cpf.replace(/\D/g, "").length === 11 && !cpfValido(f.cpf) ? "border-red-400" : ""}`} inputMode="numeric" value={f.cpf} onChange={(e) => set("cpf", maskCpf(e.target.value))} placeholder="000.000.000-00" autoComplete="off" />
                  {f.cpf.replace(/\D/g, "").length === 11 && !cpfValido(f.cpf) && <div className="text-xs text-red-700">CPF inválido. Confira os números com o cliente.</div>}
                </div>
              </CardContent>
            </Card>

            {/* 3. ENTREGA */}
            <Card className="border-0 shadow-md" data-guia="entrega">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center gap-2 font-semibold"><Tag className="w-4 h-4 text-primary" /> 3. Entrega</div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1" data-guia="etiqueta"><Label className="text-xs">Etiqueta nº</Label><Input className="h-10" value={f.etiqueta} onChange={(e) => set("etiqueta", e.target.value.toUpperCase())} placeholder="CV-0016" /></div>
                  <div className="space-y-1"><Label className="text-xs">Placa</Label><Input className="h-10" value={f.placa} onChange={(e) => set("placa", e.target.value.toUpperCase())} placeholder="ABC1D23" maxLength={8} /></div>
                  <div className="space-y-1 col-span-2"><Label className="text-xs">Km na entrega</Label><Input className="h-10" type="number" inputMode="numeric" value={f.km} onChange={(e) => set("km", e.target.value)} placeholder="48200" /></div>
                </div>
              </CardContent>
            </Card>

            {/* 4. FINANCIAMENTO */}
            <Card className="border-0 shadow-md" data-guia="financiamento-venda">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center gap-2 font-semibold"><Landmark className="w-4 h-4 text-primary" /> 4. Financiamento</div>
                <div className="text-sm">Esta venda tem financiamento?</div>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setFinanciado(true)} className={`h-11 rounded-md border text-sm font-medium ${financiado === true ? "border-teal-700 bg-teal-50 text-teal-900" : "bg-white"}`}>Sim, é financiado</button>
                  <button type="button" onClick={() => setFinanciado(false)} className={`h-11 rounded-md border text-sm font-medium ${financiado === false ? "border-teal-700 bg-teal-50 text-teal-900" : "bg-white"}`}>Não</button>
                </div>
                {financiado && (
                  <>
                    <p className="text-[13px] leading-5 text-amber-900 bg-amber-50 rounded-md px-3 py-2"><b>As 4 fotos do banco são obrigatórias antes de o carro sair da loja.</b> Você pode tirar agora ou na hora de pedir a saída do carro, em "Pedir serviço ou laudo": lá o pedido só é enviado com as fotos. Se já tirou num pedido, elas entram aqui sozinhas.</p>
                    <CamposFotosFin fotos={fotosFin} setFotos={setFotosFin} />
                  </>
                )}
              </CardContent>
            </Card>

            {falha && <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-800">{falha}</div>}
            <Button className="w-full h-12 text-base" data-guia="registrar" disabled={enviando} onClick={registrar}>{enviando ? <Loader2 className="w-5 h-5 animate-spin" /> : "Registrar venda"}</Button>
            <p className="text-xs text-center text-muted-foreground">O cliente recebe a mensagem de boas-vindas do Co-pilot na hora.</p>
          </>
        )}

        {!!info.vendas.length && (
          <Card className="border-0 shadow-md" data-guia="ultimas">
            <CardContent className="p-4">
              <div className="font-semibold">Minhas últimas vendas</div>
              <p className="text-xs text-muted-foreground mb-2">Só vale para a folha a venda com <b>processo completo</b>. As que ainda não valem mostram o que falta.</p>
              <div className="divide-y">
                {info.vendas.map((v) => (
                  <div key={v.id} data-busca-item className="py-2 text-sm">
                    <div className="flex flex-nowrap items-center gap-2">
                      <div className="flex-1 min-w-0"><div className="truncate"><b>{v.cliente}</b>{v.carro ? ` · ${v.carro}` : ""}</div><div className="text-xs text-muted-foreground">{dataBR(v.data)}{v.etiqueta ? ` · ${v.etiqueta}` : ""}</div></div>
                      <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${SITUACAO[situacao(v)].cls}`}>{SITUACAO[situacao(v)].txt}</span>
                    </div>
                    {v.teste ? <div className="mt-1 text-[12px] leading-4 text-sky-800"><b>Venda de teste.</b> Não conta na folha e some sozinha depois que o processo é concluído; a etiqueta volta a ficar livre.</div> : v.falta && (v.falta.length
                      ? <div className="mt-1 text-[12px] leading-4 text-red-700"><b>Ainda não vale para a folha.</b> Falta: {v.falta.join("; ")}.</div>
                      : <div className="mt-1 text-[12px] leading-4 text-green-800 font-medium">Processo completo · vale para a folha</div>)}
                    {v.financiado && !!v.fin_faltam?.length && (
                      <button type="button" onClick={() => setFinDlg({ id: v.id, titulo: v.carro || v.cliente, faltam: v.fin_faltam || [] })} className="mt-1.5 w-full text-left rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-[12.5px] leading-4 text-amber-900">
                        <b>Financiado: faltam {v.fin_faltam.length} fotos do banco.</b> O carro não pode sair da loja. Toque para tirar as fotos.
                      </button>
                    )}
                    {v.financiado && !v.fin_faltam?.length && <div className="mt-1 text-[11.5px] text-green-800">Financiado · fotos do banco completas</div>}
                    {!v.financiado && <button type="button" className="mt-1 text-[11.5px] text-primary underline" onClick={async () => { if (!confirm("Marcar esta venda como financiada? Ela vai pedir as 4 fotos do banco.")) return; try { const r = await chamar({ action: "venda_fin_marcar", t: token, id: v.id }); setFinDlg({ id: v.id, titulo: v.carro || v.cliente, faltam: r.faltam || [] }); } catch { /* */ } }}>Esta venda é financiada</button>}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
        {!ok && <DivulgarHoje carros={info.carros as unknown as CarroDivulgar[]} dados={info.divulgar || null} vendedor={info.vendedor.nome} loja={info.loja} buscarFotos={async (id) => ((await chamar({ action: "venda_fotos", t: token, car_id: id }))?.fotos || []) as string[]} />}
        {!ok && (info.indicacoes || []).length > 0 && (
          <section className="rounded-xl bg-white shadow-md p-4 space-y-2" data-guia="indicacoes-vendedor">
            <h2 className="font-semibold text-base">🤝 Indicações dos seus clientes</h2>
            <p className="text-xs text-muted-foreground">Pessoas que chegaram pelo link de um cliente seu. Chame logo: quem indicou já falou bem de você.</p>
            {(info.indicacoes || []).map((i) => (
              <div key={i.id} className="rounded-lg border p-2.5 flex flex-wrap items-center gap-2">
                <div className="flex-1 min-w-[150px] text-sm"><b>{i.nome || "Contato"}</b>{i.vendeu ? <span className="ml-2 text-[11px] font-medium px-2 py-0.5 rounded-full bg-green-600 text-white">Comprou</span> : null}<div className="text-xs text-muted-foreground">Indicado por {i.quem} · {new Date(i.em).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}{i.carro ? ` · olhou ${i.carro}` : ""}</div></div>
                {i.telefone && !i.vendeu && <a className="h-9 px-3 rounded-md bg-green-600 hover:bg-green-700 text-white text-sm font-medium inline-flex items-center" target="_blank" rel="noreferrer" href={`https://wa.me/${i.telefone.replace(/\D/g, "")}?text=${encodeURIComponent(`Olá${i.nome ? `, ${i.nome}` : ""}! Aqui é ${info.vendedor.nome.split(" ")[0]}, da ${info.loja}. Vi que você chegou pela indicação de ${i.quem}. Posso te ajudar a escolher o carro?`)}`}>Chamar no WhatsApp</a>}
              </div>
            ))}
          </section>
        )}
        {!ok && <ProspeccaoVendedor token={String(token)} vendedor={info.vendedor.nome} loja={info.loja} campanha={(info as any).campanha || null} />}
        {!ok && (
          <SolicitacoesVendedor token={String(token)} carros={[...info.carros, ...(info.vendidos || []).map((c) => ({ ...c, desc: `${c.desc} (vendido)` }))] as any} finProntos={info.fin_prontos} />
        )}
        {!ok && (
          <details className="group rounded-xl bg-white shadow-md" data-guia="roteiro">
            <summary className="list-none cursor-pointer p-4 flex items-center justify-between gap-2 min-h-[44px]">
              <span className="font-semibold">Roteiro da entrega com o cliente</span>
              <span className="text-xs text-teal-700 font-medium group-open:hidden">Ver etapas</span>
              <span className="text-xs text-teal-700 font-medium hidden group-open:inline">Fechar</span>
            </summary>
            <div className="px-4 pb-4"><RoteiroEntrega carro={carro?.desc || (fora ? f.carro : null)} vendedor={info.vendedor.nome} /></div>
          </details>
        )}
      </div>
      <DialogFotosFin aberto={!!finDlg} titulo={finDlg?.titulo || "carro"} faltam={finDlg?.faltam || []}
        enviar={async (tipo, foto) => { const r = await chamar({ action: "venda_fin_foto", t: token, id: finDlg!.id, tipo, foto }); if (ok?.id === finDlg!.id) setOk((o: any) => ({ ...o, finFaltam: r.faltam || [] })); return (r.faltam || []) as string[]; }}
        onClose={(mudou) => { setFinDlg(null); if (mudou) carregar(); }} />
      <CopilotoVendedor vendedor={info.vendedor.nome} />
    </EquipeShell>
  );
}
