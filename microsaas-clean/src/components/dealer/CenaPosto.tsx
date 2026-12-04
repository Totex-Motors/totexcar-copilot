import { useEffect, useState } from "react";

// CENA DA CAMPANHA: o mascote do Co-pilot abastecendo o carro num posto com a marca da loja na testeira.
// Desenho em SVG com animação em CSS (mangueira com o combustível correndo, bomba contando, mascote e carro
// com um balanço leve). Sem vídeo nem imagem pesada: abre na hora no celular e respeita "reduzir movimento".
export function CenaPosto({ logo, loja }: { logo?: string | null; loja: string }) {
  return (
    <div className="cena-posto" role="img" aria-label={`Mascote do Co-pilot abastecendo um carro no posto da ${loja}`}>
      <style>{`
        .cena-posto{position:relative;border-radius:16px;overflow:hidden;background:linear-gradient(180deg,#0d3b3f 0%,#115e59 62%,#0f4f4b 100%)}
        .cena-posto svg{display:block;width:100%;height:auto}
        .cp-mascote{position:absolute;right:23%;bottom:9%;height:58%;width:auto;transform-origin:50% 100%;animation:cp-balanco 2.6s ease-in-out infinite;filter:drop-shadow(0 4px 6px rgba(0,0,0,.35))}
        .cp-logo{position:absolute;left:50%;top:7.5%;transform:translateX(-50%);height:13%;width:auto;max-width:46%;object-fit:contain}
        .cp-fluxo{stroke-dasharray:7 9;animation:cp-corre 0.9s linear infinite}
        .cp-carro{animation:cp-carro 2.6s ease-in-out infinite;transform-origin:50% 100%}
        .cp-nivel{animation:cp-enche 4s ease-in-out infinite;transform-origin:0 50%}
        .cp-gota{animation:cp-gota 1.4s ease-in infinite}
        .cp-luz{animation:cp-pisca 1.8s ease-in-out infinite}
        @keyframes cp-corre{to{stroke-dashoffset:-32}}
        @keyframes cp-balanco{0%,100%{transform:rotate(-1.2deg)}50%{transform:rotate(1.2deg) translateY(-1.5%)}}
        @keyframes cp-carro{0%,100%{transform:translateY(0)}50%{transform:translateY(-1px)}}
        @keyframes cp-enche{0%{transform:scaleX(.12)}80%,100%{transform:scaleX(1)}}
        @keyframes cp-gota{0%{opacity:0;transform:translateY(-3px)}30%{opacity:1}100%{opacity:0;transform:translateY(7px)}}
        @keyframes cp-pisca{0%,100%{opacity:.55}50%{opacity:1}}
        @media (prefers-reduced-motion: reduce){.cp-mascote,.cp-fluxo,.cp-carro,.cp-nivel,.cp-gota,.cp-luz{animation:none}}
      `}</style>
      <svg viewBox="0 0 360 210" aria-hidden="true">
        {/* chão e faixa */}
        <rect x="0" y="176" width="360" height="34" fill="#0b2f2d" />
        <rect x="0" y="176" width="360" height="3" fill="#134e4a" />
        {[20, 80, 140, 200, 260, 320].map((x) => <rect key={x} x={x} y="194" width="26" height="3" rx="1.5" fill="#f5d06b" opacity=".55" />)}
        {/* cobertura do posto, com a testeira branca onde vai a marca da loja */}
        <rect x="34" y="12" width="292" height="40" rx="8" fill="#f8fafc" />
        <rect x="34" y="46" width="292" height="8" rx="3" fill="#14b8a6" />
        <rect x="52" y="54" width="9" height="122" fill="#cbd5e1" /><rect x="299" y="54" width="9" height="122" fill="#cbd5e1" />
        {[70, 130, 190, 250].map((x) => <circle key={x} className="cp-luz" cx={x + 20} cy="58" r="4" fill="#fef9c3" style={{ animationDelay: `${x / 300}s` }} />)}
        {/* bomba */}
        <g>
          <rect x="262" y="96" width="34" height="80" rx="5" fill="#f1f5f9" />
          <rect x="262" y="96" width="34" height="14" rx="5" fill="#14b8a6" />
          <rect x="267" y="116" width="24" height="15" rx="2" fill="#0f172a" />
          <rect x="269" y="121" width="20" height="5" rx="1" fill="#134e4a" /><rect className="cp-nivel" x="269" y="121" width="20" height="5" rx="1" fill="#5eead4" />
          <rect x="267" y="137" width="24" height="4" rx="2" fill="#cbd5e1" /><rect x="267" y="145" width="16" height="4" rx="2" fill="#cbd5e1" />
          <rect x="258" y="172" width="42" height="6" rx="2" fill="#94a3b8" />
        </g>
        {/* carro */}
        <g className="cp-carro">
          <ellipse cx="118" cy="178" rx="92" ry="5" fill="#000" opacity=".25" />
          <path d="M34 160c0-10 6-16 16-18l22-4c10-18 24-28 48-28h26c22 0 36 8 50 26l14 3c10 2 16 8 16 18v9c0 4-3 7-7 7H41c-4 0-7-3-7-7z" fill="#f8fafc" />
          <path d="M82 137c8-13 19-20 38-20h8v20zM136 117h10c16 0 27 6 37 20h-47z" fill="#99e0d9" opacity=".9" />
          <rect x="128" y="117" width="6" height="20" fill="#e2e8f0" />
          <rect x="34" y="158" width="192" height="5" fill="#e2e8f0" />
          <circle cx="78" cy="172" r="15" fill="#0f172a" /><circle cx="78" cy="172" r="7" fill="#94a3b8" />
          <circle cx="182" cy="172" r="15" fill="#0f172a" /><circle cx="182" cy="172" r="7" fill="#94a3b8" />
          <rect x="216" y="150" width="9" height="6" rx="2" fill="#fca5a5" /><rect x="36" y="150" width="8" height="6" rx="2" fill="#fde68a" />
          <circle cx="204" cy="146" r="4.5" fill="#0f766e" />
        </g>
        {/* mangueira da bomba até a tampa do tanque, com o combustível correndo */}
        <path d="M264 132c-18 4-22 26-34 26s-16-12-26-12" fill="none" stroke="#0f172a" strokeWidth="5" strokeLinecap="round" />
        <path className="cp-fluxo" d="M264 132c-18 4-22 26-34 26s-16-12-26-12" fill="none" stroke="#5eead4" strokeWidth="2" strokeLinecap="round" />
        <circle className="cp-gota" cx="204" cy="154" r="2" fill="#5eead4" />
      </svg>
      {logo && <img className="cp-logo" src={logo} alt="" />}
      <img className="cp-mascote" src="/copiloto/corpo.webp" alt="" />
    </div>
  );
}

// CONTADOR do prazo final (até 23h59 do dia, horário de Brasília)
export function Contador({ prazo }: { prazo: string }) {
  const fim = new Date(`${prazo}T23:59:59-03:00`).getTime();
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setAgora(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  const falta = Math.max(0, fim - agora), s = Math.floor(falta / 1000);
  const partes: [number, string][] = [[Math.floor(s / 86400), "dias"], [Math.floor((s % 86400) / 3600), "horas"], [Math.floor((s % 3600) / 60), "min"], [s % 60, "seg"]];
  if (!falta) return <div className="rounded-xl bg-slate-100 text-slate-700 text-center text-sm font-medium p-3">O prazo desta campanha terminou.</div>;
  return (
    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3" role="timer" aria-label={`Faltam ${partes[0][0]} dias, ${partes[1][0]} horas e ${partes[2][0]} minutos`}>
      <div className="text-center text-[13px] font-semibold text-amber-900 mb-2">Termina em {prazo.split("-").reverse().join("/")}. Faltam:</div>
      <div className="grid grid-cols-4 gap-2">
        {partes.map(([n, l]) => <div key={l} className="rounded-lg bg-white border border-amber-200 py-2 text-center"><div className="text-2xl font-bold tabular-nums leading-7 text-slate-900">{String(n).padStart(2, "0")}</div><div className="text-[11px] text-slate-500">{l}</div></div>)}
      </div>
    </div>
  );
}
