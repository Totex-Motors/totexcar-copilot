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

export function useMarcaDaLoja(): MarcaDaLoja | null {
  const { data } = useQuery({
    queryKey: ["marca-da-loja"],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth?.user?.id;
      if (!uid) return null;
      const { data: u } = await (supabase as any).from("users").select("dealership").eq("id", uid).maybeSingle();
      return marcaPorNome(u?.dealership);
    },
  });
  return data ?? null;
}
