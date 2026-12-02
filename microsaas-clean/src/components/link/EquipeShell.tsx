import { useEffect, type ReactNode } from "react";
import { PANEL_CSS } from "@/components/mg/MgPanelShell";
import { marcaPorNome } from "@/components/mg/marcaDaLoja";
import { MenuEquipe } from "./MenuEquipe";
import { nomeDeTratamento } from "@/lib/nomeDeTratamento";

// MOLDURA DOS LINKS DA EQUIPE (vendedor, oficina, gerência): o mesmo visual do Painel do Lojista
// (paleta e letra da direção, cartões e botões lapidados), sem a faixa azul antiga. No topo, a marca
// (Totex "by" a loja, quando a loja tem assinatura), a função da pessoa como título e o nome dela.
export const FUNCAO: Record<string, string> = {
  vendedor: "Nova venda",
  gerente_manutencao: "Gerente de manutenção",
  apoio_manutencao: "Apoio de manutenção",
  gerente_geral: "Gerência",
  diretoria: "Diretoria",
};

// ATALHO NA TELA INICIAL: nos links da equipe o manifesto vem do servidor no endereço do próprio link
// (vercel.json → manifest-equipe.webmanifest), para o atalho instalado abrir o link da pessoa e não o app do
// cliente. O index.html já troca na carga; aqui cobre quem chega por navegação interna. O título do atalho
// no iPhone acompanha a função.
function useAtalhoDoLink(titulo: string) {
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const caminho = window.location.pathname.replace(/\/$/, "");
    if (link && /^\/(venda|oficina|gerencia|parceiro)\/[^/]+$/.test(caminho)) link.setAttribute("href", `${caminho}?manifesto=1`);
    const meta = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
    const antes = meta?.content;
    if (meta) meta.content = "Co-pilot Loja";
    return () => { if (link) link.setAttribute("href", "/manifest.webmanifest"); if (meta && antes) meta.content = antes; };
  }, [titulo]);
}

export function EquipeShell({ loja, titulo, nome, linha, rotulo, children }: { loja?: string | null; titulo: string; nome?: string | null; linha?: ReactNode; rotulo?: string; children: ReactNode }) {
  useAtalhoDoLink(titulo);
  const marca = marcaPorNome(loja);
  const primeiro = nomeDeTratamento(nome);
  return (
    <div className="mgpanel lap-equipe" data-theme="light">
      <style>{PANEL_CSS}</style>
      <header className="eq-topo">
        <div className="eq-topo-in">
          <div className="eq-marca" aria-label={marca ? `TotexMotors by ${marca.nome}` : "TotexMotors"}>
            <img className="eq-logo" src="/totexmotors-logo.png" alt="TotexMotors" />
            {marca && <><span className="eq-sep" aria-hidden="true" /><span className="eq-by" aria-hidden="true">by</span><img className="eq-loja" src={marca.logo} alt={marca.nome} /></>}
          </div>
          <MenuEquipe />
        </div>
      </header>
      <div className="eq-cabeca">
        <span className="eq-rotulo">{rotulo || (loja ? `${loja} · link pessoal` : "Link pessoal")}</span>
        <h1 className="eq-titulo">{titulo}</h1>
        {(primeiro || linha) && <p className="eq-linha">{primeiro ? <>Olá, <b>{primeiro}</b></> : null}{primeiro && linha ? " · " : null}{linha}</p>}
      </div>
      <main className="eq-main lap-painel">{children}</main>
    </div>
  );
}
