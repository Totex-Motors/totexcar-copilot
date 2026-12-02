import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, FileText, Image as ImageIcon, Users, Check, AlertTriangle, QrCode } from "lucide-react";

// ROTEIRO DA ENTREGA (link do vendedor): a entrega feita junto com o cliente, etapa por etapa.
// Cada etapa mostra o que o vendedor faz e, ao lado, como fica no celular do cliente (as mensagens são
// as mesmas do checklist de entrega do Co-pilot, em supabase/functions/_shared/entrega.ts) e o que a loja recebe.

const ITENS = [
  "Carro liga normalmente (bateria ok)",
  "Painel sem luz de alerta acesa",
  "Pneus em bom estado, com estepe, macaco, chave de roda e triângulo",
  "Faróis, setas, luz de freio e de ré funcionando",
  "Ar-condicionado e limpador funcionando",
  "Lataria e interior conferidos",
  "Chaves e manual entregues",
];

type Fala = { de: "cliente" | "copiloto"; texto?: ReactNode; anexo?: { icone: "foto" | "pdf" | "qr"; texto: string }; botoes?: boolean };
type Etapa = { titulo: string; voce: ReactNode; celular: Fala[]; loja?: ReactNode; alerta?: boolean };

function etapas(carro: string, vendedor: string): Etapa[] {
  const quando = new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return [
    {
      titulo: "Escanear a etiqueta",
      voce: <>Cole a etiqueta no para-brisa. Peça para o cliente apontar a <b>câmera do celular</b> para o QR: o WhatsApp abre com a mensagem pronta e ele só toca em enviar.</>,
      celular: [{ de: "cliente", anexo: { icone: "qr", texto: "Mensagem pronta da etiqueta" } }],
    },
    {
      titulo: "Foto do painel",
      voce: <>Ligue o carro e deixe o painel à vista. O cliente tira a foto mostrando o <b>km</b>. O Co-pilot confere se há luz de alerta acesa.</>,
      celular: [
        { de: "copiloto", texto: <><b>Checklist de entrega</b> do seu {carro}. Antes de sair, vamos conferir juntos (1 minuto). <b>Ligue o carro e me mande uma foto do painel</b> mostrando o km. Confira se não tem nenhuma luz de alerta acesa (injeção, óleo, bateria, freio, airbag).</> },
        { de: "cliente", anexo: { icone: "foto", texto: "Foto do painel" } },
      ],
      loja: <>Se a foto mostrar luz de alerta, o grupo da loja é avisado na hora. Resolva antes de seguir.</>,
    },
    {
      titulo: "Conferir os itens juntos",
      voce: <>Mostre cada item ao cliente: ligue faróis e setas, mostre o estepe, o macaco e o triângulo, teste o ar e o limpador, entregue <b>chaves e manual</b>.</>,
      celular: [{
        de: "copiloto", botoes: true,
        texto: <><b>Checklist de entrega</b> · {carro}<br />Confira com o vendedor:<ul className="mt-1 space-y-0.5">{ITENS.map((i) => <li key={i} className="flex gap-1.5"><span aria-hidden="true">·</span>{i}</li>)}</ul></>,
      }],
    },
    {
      titulo: "Laudo do scanner",
      voce: <>Se o carro passou pelo scanner nos últimos 120 dias, o laudo em PDF chega junto. <b>Com falha apontada</b>, explique o que foi feito ou chame o gerente <b>antes</b> de o cliente confirmar.</>,
      celular: [
        { de: "copiloto", anexo: { icone: "pdf", texto: "Laudo do scanner.pdf" } },
        { de: "copiloto", texto: <>Laudo do scanner eletrônico do seu carro, feito em 20/11: sem falhas.</> },
      ],
      loja: <>Laudo com falha: a loja é avisada de que o cliente está vendo isso no checklist.</>,
    },
    {
      titulo: "Tudo certo: carro liberado",
      voce: <>O cliente toca em <b>Tudo certo</b>. Agora sim, <b>pode liberar o carro</b>. Em seguida o Co-pilot pede a avaliação da loja no Google: incentive o cliente a avaliar.</>,
      celular: [
        { de: "cliente", texto: <b>Tudo certo</b> },
        { de: "copiloto", texto: <><b>Entrega registrada</b><br />{carro}<br />{quando} · 20.950 km<br /><br />Você confirmou que o carro saiu em condições de uso. O registro e a foto do painel ficam guardados aqui no seu histórico. Boa viagem!</> },
      ],
      loja: <>O grupo da loja recebe "Entrega conferida pelo cliente", com data, hora, km e o seu nome.</>,
    },
    {
      titulo: "Primeiros passos: 1 minuto com o cliente",
      voce: <>Logo depois do "Tudo certo", o Co-pilot diz que em 1 minuto mostra o que faz pelo carro. <b>Fique ao lado</b> e peça para o cliente tocar em <b>Mostrar</b>. São 3 passos: o carro já cadastrado, um teste de abastecimento (pode ser por <b>áudio</b>) e o canal direto com a loja. Reforce: <b>"Esse número é o seu canal com a gente. Salva como Co-pilot."</b></>,
      celular: [
        { de: "copiloto", texto: <>O <b>Co-pilot</b> é um presente da loja pra você: o copiloto do seu carro, aqui no WhatsApp. Em 1 minuto eu te mostro o que eu faço por ele.</> },
        { de: "cliente", texto: <b>Mostrar</b> },
        { de: "copiloto", texto: <><b>1 de 3 · Seu carro já está comigo</b><br />{carro}<br />Km na entrega: 20.950 km<br />Próxima troca de óleo: aos 30.950 km</> },
      ],
      loja: <>É o que faz o cliente usar o Co-pilot depois. Sem lembrete: se ele não fizer agora, com você, não faz mais.</>,
    },
    {
      titulo: "Tem problema: resolver antes de sair",
      alerta: true,
      voce: <><b>Não libere o carro.</b> Veja o que o cliente encontrou e resolva com o gerente. Resolvido, o cliente toca em <b>Tudo certo</b> na mesma mensagem do checklist.</>,
      celular: [
        { de: "cliente", texto: <b>Tem problema</b> },
        { de: "copiloto", texto: <>Certo, vamos resolver antes de você sair. Me conta o que encontrou (pode mandar foto, vídeo ou áudio) e mostre ao {vendedor}. Já avisei a equipe da loja. Resolvido, é só tocar em <b>Tudo certo</b> na mensagem do checklist.</> },
      ],
      loja: <>O grupo da loja recebe "Problema apontado na entrega" na hora.</>,
    },
    {
      titulo: "Fim da entrega",
      voce: <>Em <b>Minhas últimas vendas</b>, a venda aparece como <b>Entrega confirmada</b>. Se aparecer "Falta escanear" ou "Checklist em andamento", a entrega ainda não terminou.</>,
      celular: [{ de: "copiloto", texto: <>Daqui pra frente, o Co-pilot acompanha o carro com o cliente: lembretes de troca de óleo, vencimentos e o canal direto com a loja.</> }],
    },
  ];
}

export function RoteiroEntrega({ carro, vendedor }: { carro?: string | null; vendedor?: string | null }) {
  const lista = etapas(carro || "carro", String(vendedor || "o vendedor").trim().split(/\s+/)[0]);
  const [i, setI] = useState(0);
  const e = lista[i];
  return (
    <section className="rounded-xl border border-teal-200 bg-white overflow-hidden" aria-label="Roteiro da entrega com o cliente">
      <div className="px-4 pt-4 pb-3 bg-teal-50 border-b border-teal-100">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono text-teal-800">Entrega com o cliente · etapa {i + 1} de {lista.length}</span>
          <div className="flex gap-1" aria-hidden="true">{lista.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-5 bg-teal-700" : k < i ? "w-1.5 bg-teal-500" : "w-1.5 bg-teal-200"}`} />)}</div>
        </div>
        <h3 className={`mt-1 text-base font-semibold ${e.alerta ? "text-amber-800" : "text-slate-900"}`}>{e.alerta && <AlertTriangle className="inline w-4 h-4 mr-1 -mt-0.5" />}{e.titulo}</h3>
      </div>

      <div className="p-4 space-y-3">
        <div>
          <div className="text-[11px] font-mono text-slate-500 mb-1">Você faz</div>
          <p className="text-sm leading-5 text-slate-800">{e.voce}</p>
        </div>

        {/* o que aparece no celular do cliente */}
        <div>
          <div className="text-[11px] font-mono text-slate-500 mb-1">No celular do cliente (exemplo)</div>
          <div className="rounded-2xl border-4 border-slate-800 bg-[#E7EFE9] p-2.5 space-y-2" role="img" aria-label="Como aparece no WhatsApp do cliente">
            {e.celular.map((f, k) => (
              <div key={`${i}-${k}`} className={`flex ${f.de === "cliente" ? "justify-end" : "justify-start"} animate-in fade-in slide-in-from-bottom-1 duration-300`} style={{ animationDelay: `${k * 250}ms`, animationFillMode: "both" }}>
                <div className={`max-w-[88%] rounded-xl px-3 py-2 text-[12.5px] leading-[17px] ${f.de === "cliente" ? "bg-[#D3F2DC] rounded-br-sm" : "bg-white rounded-bl-sm"} text-slate-900`}>
                  {f.anexo ? (
                    <span className="inline-flex items-center gap-1.5">
                      {f.anexo.icone === "pdf" ? <FileText className="w-4 h-4 text-red-600" /> : f.anexo.icone === "qr" ? <QrCode className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}{f.anexo.texto}
                    </span>
                  ) : f.texto}
                  {f.botoes && (
                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                      <span className="rounded-md border border-slate-200 py-1.5 text-center text-[12px] font-medium text-teal-800 inline-flex items-center justify-center gap-1"><Check className="w-3.5 h-3.5" /> Tudo certo</span>
                      <span className="rounded-md border border-slate-200 py-1.5 text-center text-[12px] font-medium text-amber-800 inline-flex items-center justify-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Tem problema</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {e.loja && (
          <p className="flex flex-nowrap gap-2 text-[12.5px] leading-[17px] text-slate-600"><Users className="w-4 h-4 shrink-0 mt-0.5 text-teal-700" /><span><b className="text-slate-800">A loja:</b> {e.loja}</span></p>
        )}

        <div className="flex flex-nowrap gap-2 pt-1">
          <button type="button" className="h-11 px-4 rounded-lg border border-slate-200 text-sm font-medium inline-flex items-center gap-1 disabled:opacity-40" disabled={i === 0} onClick={() => setI(i - 1)}><ChevronLeft className="w-4 h-4" /> Anterior</button>
          <button type="button" className="h-11 flex-1 rounded-lg bg-teal-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-40" disabled={i === lista.length - 1} onClick={() => setI(i + 1)}>{i === lista.length - 1 ? "Fim do roteiro" : <>Próxima etapa <ChevronRight className="w-4 h-4" /></>}</button>
        </div>
      </div>
    </section>
  );
}
