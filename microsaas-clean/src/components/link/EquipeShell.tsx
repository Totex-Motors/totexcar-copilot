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

// ATALHO NA TELA INICIAL: o manifesto do site abre sempre a página inicial (o app do cliente). Nos links da
// equipe, trocamos por um manifesto próprio que abre ESTE link, com o nome da função, para o atalho salvo
// na tela inicial do celular voltar direto para a tela da pessoa.
function useAtalhoDoLink(titulo: string) {
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) return;
    const antes = link.href;
    const o = window.location.origin;
    const aqui = o + window.location.pathname;
    const manifesto = {
      id: aqui, name: `Co-pilot · ${titulo}`, short_name: titulo.length > 12 ? "Co-pilot" : titulo,
      start_url: aqui, scope: o + "/", display: "standalone", orientation: "portrait",
      background_color: "#F4F7F6", theme_color: "#0F6E66",
      icons: [
        { src: `${o}/icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
        { src: `${o}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
        { src: `${o}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    };
    link.href = `data:application/manifest+json;charset=utf-8,${encodeURIComponent(JSON.stringify(manifesto))}`;
    return () => { link.href = antes; };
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
