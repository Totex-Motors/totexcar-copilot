// nome para o cumprimento: o primeiro nome; se começar com um tratamento (Dona, Seu, Dr...), leva o nome junto
export function nomeDeTratamento(nome?: string | null): string {
  const p = String(nome || "").trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "";
  return /^(dona|seu|sr\.?|sra\.?|dr\.?|dra\.?|senhor|senhora)$/i.test(p[0]) && p[1] ? `${p[0]} ${p[1]}` : p[0];
}
