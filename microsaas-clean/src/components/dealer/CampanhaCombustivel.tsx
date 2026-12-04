import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { callDealer, usePosvendaAcao } from "@/hooks/useDealer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { Fuel, Loader2, Copy, Check, X, Plus, MapPin } from "lucide-react";

// CAMPANHA "1 MÊS DE COMBUSTÍVEL GRÁTIS": vagas do lote e prazo, quem está participando e quanto já usou,
// notas que ficaram para conferir, postos parceiros e as regras. Quem mexe: o dono e o gerente geral.
type Nota = { id: string; valor: number; aceito: number; litros: number | null; posto: string | null; data: string | null; status: string; motivo: string | null; foto: string | null; em: string };
type Part = { id: string; codigo: string; nome: string; telefone: string; carro: string | null; placa: string | null; lote: number; inicio: string; fim: string; teto: number; status: string; usado: number; pendente: number; restante: number; dias: number; ativa: boolean; notas: Nota[] };
type Posto = { id: string; nome: string; cnpj: string | null; endereco: string | null; cidade: string | null; telefone: string | null };
type Dados = { campanha: { nome: string; teto: number; dias: number; vagas_lote: number; lote: number; prazo: string | null; ativa: boolean } | null; vagas: { usadas: number; restam: number; aberta: boolean; motivo: string | null }; participantes: Part[]; postos: Posto[]; custo: number; exposicao: number; regras: string; pode_mexer: boolean };
const reais = (n: number) => `R$ ${(Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
const dataBR = (d?: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");
const ERROS: Record<string, string> = { ja_participa: "Esse telefone já participa da campanha.", lote_esgotado: "O lote de vagas acabou. Abra um novo lote para incluir.", prazo_encerrado: "O prazo da campanha terminou. Mude o prazo para incluir.", campanha_desligada: "A campanha está desligada.", telefone_invalido: "Telefone inválido.", so_gerente_geral: "Só o dono ou o gerente geral mexe na campanha.", informe_o_nome: "Informe o nome." };

export function CampanhaCombustivel({ dealership, somenteLeitura }: { dealership?: string; somenteLeitura?: boolean }) {
  const qc = useQueryClient();
  const acao = usePosvendaAcao();
  const extra = dealership ? { dealership } : {};
  const { data, isLoading } = useQuery({ queryKey: ["comb-resumo", dealership || null], queryFn: async () => (await callDealer("comb_resumo", extra)) as Dados, refetchInterval: 120_000 });
  const [inc, setInc] = useState<{ nome: string; telefone: string; carro: string; placa: string } | null>(null);
  const [posto, setPosto] = useState<{ nome: string; cnpj: string; endereco: string; cidade: string; telefone: string } | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const rodar = (p: { action: string } & Record<string, unknown>, ok: string, depois?: () => void) => acao.mutate({ ...p, ...extra }, {
    onSuccess: () => { toast({ title: ok }); depois?.(); qc.invalidateQueries({ queryKey: ["comb-resumo"] }); },
    onError: (e) => { const c = String((e as any)?.message || ""); toast({ title: ERROS[c] || c || "Não deu certo", variant: "destructive" }); },
  });
  const c = data?.campanha;
  if (!isLoading && !c) return null;
  const mexe = !somenteLeitura && !!data?.pode_mexer;
  const pend = (data?.participantes || []).flatMap((p) => p.notas.filter((n) => n.status === "pendente").map((n) => ({ ...n, p })));
  const copiar = async (t: string) => { try { await navigator.clipboard.writeText(t); toast({ title: "Regras copiadas" }); } catch { prompt("Copie:", t); } };
  return (
    <Card className="border-0 shadow-md" data-guia="combustivel">
      <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Fuel className="w-4 h-4 text-primary" /> Campanha: {c?.nome || "combustível grátis"}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {isLoading || !data || !c ? <Loader2 className="w-5 h-5 animate-spin" /> : (
          <>
            <p className="text-xs text-muted-foreground">Para o cliente da prospecção que comprar de novo: combustível nos postos parceiros por {c.dias} dias a partir da entrega ou até {reais(c.teto)}, o que acontecer primeiro. O cliente manda a foto de cada nota no WhatsApp do Co-pilot e o saldo é atualizado sozinho.</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center">
              {[[`Vagas do lote ${c.lote}`, `${data.vagas.usadas} de ${c.vagas_lote}`], ["Restam", String(data.vagas.restam)], ["Já gasto", reais(data.custo)], ["Ainda a usar", reais(data.exposicao)]].map(([l, v]) => (
                <div key={l} className="rounded-lg border bg-white py-1.5 px-1"><div className="text-base font-semibold tabular-nums leading-6">{v}</div><div className="text-[10.5px] leading-3 text-muted-foreground">{l}</div></div>
              ))}
            </div>
            <div className={`rounded-lg p-2 text-xs ${data.vagas.aberta ? "bg-green-50 text-green-900 border border-green-200" : "bg-amber-50 text-amber-900 border border-amber-200"}`}>
              {data.vagas.aberta ? <>Campanha <b>aberta</b>: restam {data.vagas.restam} vagas{c.prazo ? <> e vale até <b>{dataBR(c.prazo)}</b></> : <> e <b>sem data final definida</b> (defina o prazo abaixo)</>}.</> : <>Campanha <b>fechada para novos clientes</b>: {data.vagas.motivo}. Quem já entrou continua usando o benefício.</>}
            </div>
            {mexe && (
              <div className="rounded-lg border p-2.5 space-y-2">
                <div className="text-xs font-semibold">Vagas e prazo</div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1"><Label className="text-xs">Vale para quem fechar até</Label><Input type="date" defaultValue={c.prazo || ""} onBlur={(e) => { if ((e.target.value || null) !== c.prazo) rodar({ action: "comb_config", prazo: e.target.value || null }, "Prazo salvo"); }} /></div>
                  <div className="space-y-1"><Label className="text-xs">Vagas por lote</Label><Input inputMode="numeric" defaultValue={String(c.vagas_lote)} onBlur={(e) => { const n = Number(e.target.value); if (n > 0 && n !== c.vagas_lote) rodar({ action: "comb_config", vagas_lote: n }, "Vagas salvas"); }} /></div>
                </div>
                <div className="flex flex-nowrap items-center gap-2"><Switch checked={c.ativa} onCheckedChange={(v) => rodar({ action: "comb_config", ativa: v }, v ? "Campanha ligada" : "Campanha desligada")} /><span className="text-sm flex-1">Aceitando novos clientes</span>
                  <Button size="sm" variant="outline" className="h-9" onClick={() => { if (confirm(`Abrir o lote ${c.lote + 1} com ${c.vagas_lote} vagas novas? O lote atual fica fechado.`)) rodar({ action: "comb_config", novo_lote: true }, `Lote ${c.lote + 1} aberto`); }}>Abrir novo lote</Button></div>
                <p className="text-[11.5px] text-muted-foreground">As vagas são reais: acabou o lote, a venda seguinte não entra sozinha. Para dar o benefício a mais gente, abra um novo lote.</p>
              </div>
            )}
            {pend.length > 0 && (
              <div className="rounded-lg border-2 border-amber-300 bg-amber-50 p-2.5 space-y-2">
                <div className="text-sm font-semibold text-amber-900">{pend.length} {pend.length === 1 ? "nota para conferir" : "notas para conferir"}</div>
                {pend.map((n) => (
                  <div key={n.id} className="rounded-lg border bg-white p-2 text-sm flex flex-nowrap gap-2">
                    {n.foto ? <a href={n.foto} target="_blank" rel="noreferrer" className="shrink-0"><img src={n.foto} alt="Nota" loading="lazy" className="w-16 h-16 rounded object-cover border" /></a> : <div className="w-16 h-16 rounded border grid place-items-center text-muted-foreground shrink-0"><Fuel className="w-5 h-5" /></div>}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div><b>{n.p.nome.split(" ")[0]}</b> · {n.p.codigo} · <b className="tabular-nums">{reais(n.valor)}</b></div>
                      <div className="text-xs text-muted-foreground">{[n.posto, dataBR(n.data), n.litros ? `${n.litros} L` : null].filter(Boolean).join(" · ")}</div>
                      <div className="text-xs text-amber-900">{n.motivo}</div>
                      {mexe && <div className="flex gap-2"><Button size="sm" className="h-8 bg-green-600 hover:bg-green-700" onClick={() => rodar({ action: "comb_nota_decidir", id: n.id, aprovar: true }, "Nota aprovada")}><Check className="w-4 h-4 mr-1" /> Aprovar</Button><Button size="sm" variant="outline" className="h-8" onClick={() => rodar({ action: "comb_nota_decidir", id: n.id, aprovar: false }, "Nota recusada")}><X className="w-4 h-4 mr-1" /> Recusar</Button></div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-1.5">
              <div className="flex flex-nowrap items-center gap-2"><div className="text-xs font-semibold flex-1">Participantes ({data.participantes.filter((p) => p.status !== "cancelada").length})</div>{mexe && <Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => setInc({ nome: "", telefone: "", carro: "", placa: "" })}><Plus className="w-3.5 h-3.5" /> Incluir cliente</Button>}</div>
              {inc && (
                <div className="rounded-lg border p-2 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <Input placeholder="Nome do cliente" value={inc.nome} onChange={(e) => setInc({ ...inc, nome: e.target.value })} /><Input placeholder="WhatsApp com DDD" inputMode="tel" value={inc.telefone} onChange={(e) => setInc({ ...inc, telefone: e.target.value })} />
                    <Input placeholder="Carro comprado" value={inc.carro} onChange={(e) => setInc({ ...inc, carro: e.target.value })} /><Input placeholder="Placa" value={inc.placa} onChange={(e) => setInc({ ...inc, placa: e.target.value.toUpperCase() })} />
                  </div>
                  <div className="flex gap-2"><Button size="sm" className="h-9" disabled={acao.isPending} onClick={() => rodar({ action: "comb_incluir", ...inc }, "Cliente incluído", () => setInc(null))}>Incluir a partir de hoje</Button><Button size="sm" variant="ghost" className="h-9" onClick={() => setInc(null)}>Cancelar</Button></div>
                </div>
              )}
              {!data.participantes.length ? <p className="text-sm text-muted-foreground">Ninguém entrou ainda. Quando um cliente da prospecção comprar, ele entra sozinho na venda registrada.</p> : data.participantes.map((p) => (
                <div key={p.id} data-busca-item className={`rounded-lg border bg-white p-2.5 text-sm ${p.status === "cancelada" ? "opacity-50" : ""}`}>
                  <div className="flex flex-nowrap items-start gap-2">
                    <div className="flex-1 min-w-0"><div className="font-semibold truncate">{p.nome} <span className="font-normal text-muted-foreground">· {p.codigo}</span></div><div className="text-xs text-muted-foreground">{[p.carro, p.placa].filter(Boolean).join(" · ")} · {dataBR(p.inicio)} a {dataBR(p.fim)}</div></div>
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${p.status === "cancelada" ? "bg-slate-100 text-slate-600" : p.ativa ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-600"}`}>{p.status === "cancelada" ? "Cancelada" : p.ativa ? `${p.dias} dias` : "Encerrada"}</span>
                  </div>
                  <div className="h-2 rounded bg-slate-100 mt-1.5 overflow-hidden"><div className="h-full bg-primary" style={{ width: `${Math.min(100, Math.round((p.usado / p.teto) * 100))}%` }} /></div>
                  <div className="text-xs mt-1">Usou <b className="tabular-nums">{reais(p.usado)}</b> de {reais(p.teto)} · restam <b className="tabular-nums">{reais(p.restante)}</b> · {p.notas.length} nota{p.notas.length === 1 ? "" : "s"}</div>
                  {p.notas.length > 0 && <button type="button" className="text-xs text-primary underline underline-offset-2 mt-1" onClick={() => setAberto(aberto === p.id ? null : p.id)}>{aberto === p.id ? "Esconder as notas" : "Ver as notas"}</button>}
                  {aberto === p.id && <div className="flex flex-wrap gap-2 mt-1.5">{p.notas.map((n) => (
                    <div key={n.id} className="w-[76px] text-center">{n.foto ? <a href={n.foto} target="_blank" rel="noreferrer"><img src={n.foto} alt="Nota" loading="lazy" className="w-[76px] h-[76px] rounded object-cover border" /></a> : <div className="w-[76px] h-[76px] rounded border grid place-items-center text-muted-foreground"><Fuel className="w-5 h-5" /></div>}
                      <div className="text-[11px] font-semibold tabular-nums">{reais(n.valor)}</div><div className={`text-[10.5px] ${n.status === "aprovada" ? "text-green-700" : n.status === "pendente" ? "text-amber-700" : "text-red-700"}`}>{n.status}</div></div>
                  ))}</div>}
                  {mexe && p.status === "ativa" && <button type="button" className="block text-[11.5px] text-red-700 underline mt-1" onClick={() => { if (confirm(`Cancelar o benefício de ${p.nome}?`)) rodar({ action: "comb_cancelar", id: p.id }, "Benefício cancelado"); }}>cancelar o benefício</button>}
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-nowrap items-center gap-2"><div className="text-xs font-semibold flex-1">Postos parceiros ({data.postos.length})</div>{mexe && <Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => setPosto({ nome: "", cnpj: "", endereco: "", cidade: "", telefone: "" })}><Plus className="w-3.5 h-3.5" /> Posto</Button>}</div>
              {!data.postos.length && <p className="text-xs text-amber-800">Nenhum posto cadastrado ainda. Sem a lista, toda nota fica para conferir. Cadastre cada posto com o CNPJ que sai na nota.</p>}
              {posto && (
                <div className="rounded-lg border p-2 space-y-2">
                  <div className="grid grid-cols-2 gap-2"><Input placeholder="Nome do posto" value={posto.nome} onChange={(e) => setPosto({ ...posto, nome: e.target.value })} /><Input placeholder="CNPJ (o da nota)" inputMode="numeric" value={posto.cnpj} onChange={(e) => setPosto({ ...posto, cnpj: e.target.value })} />
                    <Input placeholder="Endereço" value={posto.endereco} onChange={(e) => setPosto({ ...posto, endereco: e.target.value })} /><Input placeholder="Cidade" value={posto.cidade} onChange={(e) => setPosto({ ...posto, cidade: e.target.value })} />
                    <Input placeholder="Telefone" inputMode="tel" value={posto.telefone} onChange={(e) => setPosto({ ...posto, telefone: e.target.value })} /></div>
                  <div className="flex gap-2"><Button size="sm" className="h-9" disabled={acao.isPending} onClick={() => rodar({ action: "comb_posto_salvar", ...posto }, "Posto salvo", () => setPosto(null))}>Salvar posto</Button><Button size="sm" variant="ghost" className="h-9" onClick={() => setPosto(null)}>Cancelar</Button></div>
                </div>
              )}
              {data.postos.map((p) => <div key={p.id} className="rounded-lg border bg-white p-2 text-xs"><b className="text-sm">{p.nome}</b>{p.cnpj ? ` · CNPJ ${p.cnpj}` : " · sem CNPJ"}<div className="text-muted-foreground"><MapPin className="inline w-3 h-3 mr-1" />{[p.endereco, p.cidade, p.telefone].filter(Boolean).join(" · ") || "sem endereço"}</div></div>)}
            </div>
            <details className="rounded-lg border bg-white"><summary className="cursor-pointer p-2.5 text-sm font-medium">Regras da campanha</summary>
              <div className="px-2.5 pb-2.5 space-y-2"><pre className="text-xs whitespace-pre-wrap font-sans">{data.regras}</pre><Button size="sm" variant="outline" className="h-8 gap-1" onClick={() => copiar(data.regras)}><Copy className="w-3.5 h-3.5" /> Copiar as regras</Button></div>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
}
