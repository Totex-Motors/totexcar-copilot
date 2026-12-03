import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// Assinatura da loja no app do cliente ("by <loja>"). Só lojas ativas entram aqui; as demais
// (em espera) mostram só a marca Totex. A loja vem de users.dealership do próprio cliente.
export type MarcaDaLoja = { nome: string; logo: string };

const LOJAS: { chave: string; marca: MarcaDaLoja }[] = [
  { chave: "cardoso", marca: { nome: "Cardoso Veículos", logo: "/etiqueta/cardoso-veiculos.png" } },
];

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function marcaPorNome(loja?: string | null): MarcaDaLoja | null {
  if (!loja) return null;
  const n = normalizar(loja);
  return LOJAS.find((l) => n.includes(l.chave))?.marca ?? null;
}

// ÍCONE "TOTEX BY <LOJA>" no app instalado do cliente: guarda a loja para o index.html já carregar o manifesto
// dela no próximo acesso, e troca na hora o manifesto e o ícone do atalho (só fora dos links da equipe).
function aplicarMarcaNoAtalho(marca: MarcaDaLoja | null) {
  try {
    const chave = marca ? LOJAS.find((l) => l.marca === marca)?.chave || "" : "";
    if (chave) localStorage.setItem("totex_loja", chave); else localStorage.removeItem("totex_loja");
    if (/^\/(venda|oficina|gerencia|parceiro)\//.test(window.location.pathname)) return;
    const l = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const ic = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (l) l.setAttribute("href", chave ? `/manifest-${chave}.webmanifest` : "/manifest.webmanifest");
    if (ic) ic.setAttribute("href", chave ? `/marca/${chave}/apple-touch-icon.png` : "/apple-touch-icon.png");
  } catch { /* sem armazenamento local: segue com a marca padrão */ }
}

export function useMarcaDaLoja(): MarcaDaLoja | null {
  const { data } = useQuery({
    queryKey: ["marca-da-loja"],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth?.user?.id;
      if (!uid) return null;
      const { data: u } = await (supabase as any).from("users").select("dealership").eq("id", uid).maybeSingle();
      const marca = marcaPorNome(u?.dealership);
      aplicarMarcaNoAtalho(marca);
      return marca;
    },
  });
  return data ?? null;
}
