// TRILHO DE KM (peça do bloco principal da Manutenção): a próxima troca de cada lembrete marcada no hodômetro,
// com o km de agora. Só posiciona os números que a lista já mostra (a próxima de cada item e o hodômetro atual);
// os itens vencidos ou próximos ganham o tom de alerta, com a mesma regra dos selos da lista.
export type MarcaKm = { nome: string; km: number; destaque: boolean; situacao: string };

const kmFmt = (n: number) => `${Number(n || 0).toLocaleString("pt-BR")} km`;

export function TrilhoKm({ marcas, agora, rotulo, rotuloDestaque }: { marcas: MarcaKm[]; agora: number; rotulo: string; rotuloDestaque: string }) {
  if (!marcas.length) return null;
  const min = Math.min(agora, ...marcas.map((m) => m.km));
  const max = Math.max(agora, ...marcas.map((m) => m.km));
  const pct = (km: number) => (max > min ? ((km - min) / (max - min)) * 100 : 50);
  // marcas que caem no mesmo lugar (3% da largura) se empilham
  const pilhas = new Map<number, number>();
  let maior = 1;
  const pontos = [...marcas].sort((a, b) => a.km - b.km).map((m) => {
    const chave = Math.round(pct(m.km) / 3);
    const nivel = pilhas.get(chave) ?? 0;
    pilhas.set(chave, nivel + 1);
    maior = Math.max(maior, nivel + 1);
    return { ...m, nivel };
  });
  const temDestaque = marcas.some((m) => m.destaque);
  const pAgora = pct(agora);
  const descricao = `${rotulo}: ${pontos.map((m) => `${m.nome} em ${kmFmt(m.km)} (${m.situacao})`).join("; ")}`;
  return (
    <div className="trilho-km" role="img" aria-label={descricao} data-lap-peca style={{ ["--lap-pilha" as string]: maior }}>
      <div className="lap-tempo-topo">
        <span>{rotulo}</span>
        {temDestaque && <span className="lap-tempo-legenda"><span className="lap-tempo-chave" />{rotuloDestaque}</span>}
      </div>
      <div className="trilho-km-linha">
        <span className={`trilho-km-agora${pAgora > 78 ? " trilho-km-agora--fim" : ""}`} style={{ left: `${pAgora}%` }}><span>agora</span></span>
        {pontos.map((m) => (
          <span key={`${m.nome}-${m.km}`} className={`lap-tempo-ponto${m.destaque ? " lap-tempo-ponto--destaque" : ""}`} style={{ left: `${pct(m.km)}%`, ["--nivel" as string]: m.nivel, ["--i" as string]: m.nivel }} title={`${m.nome} · ${kmFmt(m.km)} · ${m.situacao}`} />
        ))}
      </div>
      <div className="trilho-km-eixo">
        <span>{min !== agora ? kmFmt(min) : ""}</span>
        <span>{max !== agora ? kmFmt(max) : ""}</span>
      </div>
    </div>
  );
}
