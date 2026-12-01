import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, Sun, Moon, User, ChevronLeft, Home as HomeIcon, Car, IdCard, Wrench } from "lucide-react";
import { useMarcaDaLoja } from "./marcaDaLoja";
import { Copiloto } from "@/components/cliente/Copiloto";

// Moldura do "app de carro" (Minha Garagem) — barra superior + abas inferiores + tema claro/escuro.
// Toda tela da versão grátis vive dentro dela, pra ficar tudo consistente (padrão do protótipo).
export type MgTab = "inicio" | "veiculo" | "cnh" | "servicos" | null;

const TABS: { key: MgTab; to: string; label: string; icon: typeof HomeIcon }[] = [
  { key: "inicio", to: "/", label: "Início", icon: HomeIcon },
  { key: "veiculo", to: "/veiculo", label: "Veículo", icon: Car },
  { key: "cnh", to: "/cnh", label: "CNH", icon: IdCard },
  { key: "servicos", to: "/servicos", label: "Serviços", icon: Wrench },
];

export function MgShell({ children, tab = null, title, back }: {
  children: ReactNode;
  tab?: MgTab;
  title?: string;   // quando setado, a barra vira "voltar + título" (telas internas)
  back?: string;    // rota do voltar (default: history back)
}) {
  const nav = useNavigate();
  const marcaLoja = useMarcaDaLoja();
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try { return (localStorage.getItem("mg_theme") as "light" | "dark") || "light"; } catch { return "light"; }
  });
  useEffect(() => { try { localStorage.setItem("mg_theme", theme); } catch { /* */ } }, [theme]);
  const toggle = () => setTheme(theme === "dark" ? "light" : "dark");

  return (
    <div className="mg" data-theme={theme}>
      <style>{MG_CSS}</style>
      <div className="phone">
        <header className="bar">
          {title ? (
            <button className="icon-btn" aria-label="Voltar" onClick={() => (back ? nav(back) : nav(-1))}><ChevronLeft size={19} /></button>
          ) : (
            marcaLoja ? (
              <div className="brand-co" aria-label={`TotexMotors by ${marcaLoja.nome}`}>
                <img className="brand-logo" src="/totexmotors-logo.png" alt="TotexMotors" />
                <span className="brand-sep" aria-hidden="true" />
                <span className="brand-by" aria-hidden="true">by</span>
                <img className="brand-loja" src={marcaLoja.logo} alt={marcaLoja.nome} />
              </div>
            ) : (
              <img className="brand-logo" src="/totexmotors-logo.png" alt="TotexMotors" />
            )
          )}
          {title && <div className="bar-title">{title}</div>}
          <div className="bar-actions">
            {!title && <button className="icon-btn" aria-label="Avisos" onClick={() => nav("/multas")}><span className="dot" /><Bell size={19} /></button>}
            <button className="icon-btn" aria-label="Alternar tema" onClick={toggle}>{theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}</button>
            {!title && <button className="icon-btn" aria-label="Perfil" onClick={() => nav("/settings")}><User size={19} /></button>}
          </div>
        </header>
        {children}
      </div>

      <nav className="tabs" aria-label="Navegação">
        {TABS.map((t) => {
          const Ic = t.icon;
          return (
            <Link key={t.label} to={t.to} className={`tab ${tab === t.key ? "on" : ""}`}>
              <Ic size={21} />{t.label}
            </Link>
          );
        })}
      </nav>
      <Copiloto />
    </div>
  );
}

export const MG_CSS = `
.mg{--ground:#EEF2F0;--card:#FFFFFF;--card-2:#F5F8F6;--ink:#13211E;--muted:#5D6E69;--faint:#8A9994;--line:#E1E8E5;--brand:#0C6E6A;--brand-deep:#0A5350;--brand-soft:#DCEDEB;--gain:#C9781E;--gain-soft:#F6E7D3;--good:#1F8A54;--good-soft:#DDEFE4;--warn:#B8621A;--alert:#C0392B;--alert-soft:#F7E0DC;--wa:#1FA855;--shadow:0 1px 2px rgba(19,33,30,.06),0 8px 24px rgba(19,33,30,.06);--radius:18px;color-scheme:light;background:var(--ground);color:var(--ink);min-height:100vh;font-family:"IBM Plex Sans",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.mg[data-theme="dark"]{--ground:#0C1211;--card:#14201D;--card-2:#101A18;--ink:#EAF1EE;--muted:#9FB0AB;--faint:#75857F;--line:#223029;--brand:#38A69F;--brand-deep:#2C8580;--brand-soft:#16302D;--gain:#E0954A;--gain-soft:#33261A;--good:#45B67E;--good-soft:#16281F;--warn:#E0954A;--alert:#E06455;--alert-soft:#2E1B18;--wa:#35C36C;--shadow:0 1px 2px rgba(0,0,0,.3),0 10px 26px rgba(0,0,0,.35);color-scheme:dark}
.mg *{box-sizing:border-box}
.mg a{text-decoration:none;color:inherit}
.mg .phone{max-width:460px;margin:0 auto;padding:0 16px 100px;min-height:100vh}
.mg .mono{font-variant-numeric:tabular-nums}
.mg .bar{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:10px;padding:12px 16px 10px;margin:0 -16px 6px;background:color-mix(in srgb,var(--ground) 90%,transparent);backdrop-filter:blur(8px)}
.mg .brand-logo{height:40px;width:auto;display:block}
.mg .bar-title{font-weight:800;font-size:18px;letter-spacing:-.01em}
.mg .bar-actions{display:flex;align-items:center;gap:10px;margin-left:auto}
.mg .icon-btn{width:38px;height:38px;border-radius:12px;background:var(--card);border:1px solid var(--line);display:grid;place-items:center;color:var(--ink);position:relative;box-shadow:var(--shadow);cursor:pointer;flex:none}
.mg .dot{position:absolute;top:8px;right:9px;width:8px;height:8px;border-radius:50%;background:var(--gain);box-shadow:0 0 0 2px var(--card)}
.mg .stack{display:flex;flex-direction:column;gap:14px}
.mg .eyebrow{font-size:11px;font-weight:600;letter-spacing:.09em;text-transform:uppercase;color:var(--faint)}
.mg .hero{border-radius:22px;padding:20px;color:#fff;position:relative;overflow:hidden;background:radial-gradient(120% 130% at 85% -10%,#12857F 0%,var(--brand) 42%,var(--brand-deep) 100%);box-shadow:0 12px 30px rgba(10,83,80,.32)}
.mg .hero .eyebrow{color:rgba(255,255,255,.72)}
.mg .hero .val{font-weight:800;font-size:40px;letter-spacing:-.03em;line-height:1;margin:6px 0 8px}
.mg .trend{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:600;background:rgba(255,255,255,.16);padding:4px 9px;border-radius:999px}
.mg .hero-foot{display:flex;align-items:center;justify-content:space-between;margin-top:16px;gap:10px}
.mg .hero-cta{font-size:13px;font-weight:700;color:var(--brand-deep);background:#fff;padding:9px 14px;border-radius:11px;display:inline-flex;align-items:center;gap:6px}
.mg .updated{font-size:11px;color:rgba(255,255,255,.72)}
.mg .card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow)}
.mg .pad{padding:15px}
.mg .alert-card{display:flex;align-items:center;gap:13px;padding:14px 15px;border-left:4px solid var(--gain)}
.mg .alert-ico{width:42px;height:42px;border-radius:12px;background:var(--gain-soft);color:var(--warn);display:grid;place-items:center;flex:none}
.mg .alert-card .t{font-weight:700;font-size:14.5px}
.mg .alert-card .s{font-size:12.5px;color:var(--muted);margin-top:1px}
.mg .chip-pay{margin-left:auto;flex:none;font-size:12.5px;font-weight:700;color:#fff;background:var(--gain);padding:9px 13px;border-radius:11px}
.mg .veh-head{display:flex;align-items:center;gap:12px}
.mg .veh-ico{width:46px;height:46px;border-radius:13px;background:var(--brand-soft);color:var(--brand);display:grid;place-items:center;flex:none}
.mg .plate{display:inline-block;font-weight:600;font-size:11px;letter-spacing:.06em;color:var(--muted);border:1px solid var(--line);border-radius:6px;padding:1px 6px;margin-bottom:3px}
.mg .veh-model{font-weight:700;font-size:15px}
.mg .swap{margin-left:auto;font-size:12px;font-weight:700;color:var(--brand);display:inline-flex;align-items:center;gap:5px}
.mg .status-row{display:flex;gap:9px;margin-top:13px}
.mg .car-stage{position:relative;height:150px;margin:12px -4px 2px;border-radius:16px;overflow:hidden;background:radial-gradient(90% 85% at 50% 100%,var(--brand-soft) 0%,transparent 70%)}
.mg .car-stage img.cut{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);max-width:92%;max-height:132px;object-fit:contain;filter:drop-shadow(0 10px 12px rgba(19,33,30,.18))}
.mg .car-stage::after{content:"";position:absolute;left:18%;right:18%;bottom:8px;height:10px;border-radius:50%;background:rgba(19,33,30,.12);filter:blur(6px)}
.mg .car-stage.nocut::after,.mg .car-stage.empty::after{display:none}
.mg .car-stage img.full{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.mg .car-stage.empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;color:var(--muted);background:var(--card-2,#F6F9F8);border:1.5px dashed var(--line)}
.mg .car-stage.empty b{font-size:13.5px;color:var(--ink)}
.mg .car-cam{position:absolute;right:8px;bottom:8px;z-index:2;width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,.88);color:var(--brand);display:grid;place-items:center;box-shadow:0 2px 8px rgba(19,33,30,.12);border:0;cursor:pointer}
.mg[data-theme="dark"] .car-cam{background:rgba(20,32,29,.85)}
.mg .car-add{font-size:13px;font-weight:700;color:var(--brand);background:var(--brand-soft);border:0;border-radius:10px;padding:7px 12px;display:inline-flex;align-items:center;gap:6px;cursor:pointer}
.mg .car-meta{font-size:12.5px;color:var(--muted);margin-top:2px}
.mg .doc-card{position:relative;border-radius:20px;overflow:hidden;color:#fff;padding:16px 16px 14px;background:linear-gradient(135deg,#0E7C77 0%,#0A5350 60%,#083F3D 100%);box-shadow:0 12px 30px rgba(10,83,80,.28)}
.mg .doc-card::before{content:"";position:absolute;right:-60px;top:-60px;width:200px;height:200px;border-radius:50%;background:rgba(255,255,255,.06)}
.mg .doc-card::after{content:"";position:absolute;left:-40px;bottom:-80px;width:220px;height:220px;border-radius:50%;background:rgba(255,255,255,.04)}
.mg .doc-card .dh{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;position:relative;z-index:1}
.mg .doc-card .dl{font-size:10px;font-weight:700;letter-spacing:.12em;opacity:.7;text-transform:uppercase}
.mg .doc-card .dn{font-size:17px;font-weight:800;margin-top:3px}
.mg .doc-card .dcat{min-width:54px;height:54px;border-radius:14px;background:rgba(255,255,255,.14);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 6px;flex:none}
.mg .doc-card .dcat b{font-size:22px;line-height:1}.mg .doc-card .dcat small{font-size:9px;opacity:.75;font-weight:700;letter-spacing:.08em;margin-top:2px}
.mg .doc-card .dg{display:grid;grid-template-columns:1fr 1fr;gap:10px 14px;margin-top:14px;position:relative;z-index:1}
.mg .doc-card .dg b{display:block;font-size:14px;font-weight:700;margin-top:2px}
.mg .doc-card .dp{display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,.16);border-radius:999px;padding:4px 10px;font-size:12px;font-weight:700;margin-top:12px;position:relative;z-index:1}
.mg .doc-card .dp i{width:8px;height:8px;border-radius:50%;display:inline-block}
.mg .doc-card .blur{filter:blur(5px);user-select:none;pointer-events:none}
.mg .doc-card .lock{position:absolute;left:0;right:0;bottom:0;top:96px;z-index:3;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;text-align:center;background:linear-gradient(180deg,rgba(8,63,61,.55) 0%,rgba(8,63,61,.96) 40%)}
.mg .doc-card .lock .lt{font-size:14.5px;font-weight:800}.mg .doc-card .lock .ls{font-size:12px;opacity:.85;margin:3px 0 10px}
.mg .doc-card .lock button{background:#fff;color:var(--brand-deep);font-weight:800;font-size:14px;border-radius:12px;padding:10px 16px;border:0;cursor:pointer}
.mg .doc-card .lock button.alt{background:none;color:#fff;font-size:12.5px;font-weight:700;text-decoration:underline;padding:8px 4px 0}
.mg .status{flex:1;border-radius:12px;padding:10px 11px;display:flex;align-items:center;gap:9px}
.mg .status.ok{background:var(--good-soft)}
.mg .status.warn{background:var(--gain-soft)}
.mg .status .lab{font-size:11px;color:var(--muted);line-height:1.15}
.mg .status .big{font-weight:700;font-size:13px;margin-top:1px}
.mg .sd{width:9px;height:9px;border-radius:50%;flex:none}
.mg .grid{display:grid;grid-template-columns:1fr 1fr;gap:11px}
.mg .tile{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px;box-shadow:var(--shadow);display:flex;flex-direction:column;gap:10px;min-height:112px}
.mg .tile-ico{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex:none}
.mg .tile .name{font-weight:700;font-size:14px}
.mg .tile .meta{font-size:12px;color:var(--muted);margin-top:1px}
.mg .tag{align-self:flex-start;font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:2px 7px;border-radius:6px}
.mg .tag.ok{background:var(--good-soft);color:var(--good)}
.mg .tag.due{background:var(--gain-soft);color:var(--warn)}
.mg .tag.new{background:var(--brand-soft);color:var(--brand)}
.mg .ic-brand{background:var(--brand-soft);color:var(--brand)}
.mg .ic-gain{background:var(--gain-soft);color:var(--warn)}
.mg .ic-good{background:var(--good-soft);color:var(--good)}
.mg .copilot{border-radius:20px;padding:17px;display:flex;align-items:center;gap:14px;background:linear-gradient(120deg,#0E2A22,#123c30);color:#EAF7EF;border:1px solid #1c4636}
.mg .copilot .av{width:46px;height:46px;border-radius:14px;background:var(--wa);color:#062e17;display:grid;place-items:center;flex:none;box-shadow:0 6px 16px rgba(31,168,85,.4)}
.mg .copilot .t{font-weight:800;font-size:15px}
.mg .copilot .s{font-size:12.5px;color:#A9CBBB;margin-top:2px;line-height:1.3}
.mg .copilot .go{margin-left:auto;flex:none;width:40px;height:40px;border-radius:12px;background:var(--wa);color:#062e17;display:grid;place-items:center}
.mg .offer{display:flex;align-items:center;gap:12px;padding:13px 14px}
.mg .offer+.offer{border-top:1px solid var(--line)}
.mg .offer-ico{width:40px;height:40px;border-radius:11px;background:var(--card-2);color:var(--brand);display:grid;place-items:center;flex:none}
.mg .offer .t{font-weight:600;font-size:14px}
.mg .offer .s{font-size:12px;color:var(--muted);margin-top:1px}
.mg .offer .cta{margin-left:auto;font-size:12px;font-weight:700;color:var(--brand);border:1px solid var(--line);border-radius:10px;padding:7px 12px;flex:none}
.mg .list-row{display:flex;align-items:center;gap:12px;padding:14px 15px}
.mg .list-row+.list-row{border-top:1px solid var(--line)}
.mg .list-row .t{font-weight:700;font-size:14px}
.mg .list-row .s{font-size:12px;color:var(--muted);margin-top:1px}
.mg .sec-title{font-size:13px;font-weight:800;letter-spacing:.02em;margin:6px 2px 2px}
.mg .foot-note{text-align:center;font-size:11px;color:var(--faint);padding:6px 20px 0;line-height:1.5}
.mg .btn-primary{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:48px;border-radius:14px;background:var(--brand);color:#fff;font-weight:700;font-size:15px;border:none;cursor:pointer;box-shadow:0 6px 16px rgba(10,83,80,.25)}
.mg .tabs{position:fixed;left:0;right:0;bottom:0;z-index:30;display:grid;grid-template-columns:repeat(4,1fr);background:color-mix(in srgb,var(--card) 92%,transparent);backdrop-filter:blur(10px);border-top:1px solid var(--line);padding:8px 8px calc(8px + env(safe-area-inset-bottom,0px));max-width:460px;margin:0 auto}
.mg .tab{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:10.5px;font-weight:600;color:var(--faint)}
.mg .tab.on{color:var(--brand)}
.mg .field{width:100%;height:46px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);padding:0 14px;font-size:14px;font-family:inherit;outline:none}
.mg .field:focus{border-color:var(--brand)}
.mg .catgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.mg .cat{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 8px;display:flex;flex-direction:column;align-items:center;gap:7px;text-align:center;cursor:pointer;box-shadow:var(--shadow)}
.mg .cat.on{border-color:var(--brand);background:var(--brand-soft)}
.mg .cat .ci{width:38px;height:38px;border-radius:11px;background:var(--brand-soft);color:var(--brand);display:grid;place-items:center}
.mg .cat.on .ci{background:var(--brand);color:#fff}
.mg .cat.em .ci{background:var(--gain-soft);color:var(--warn)}
.mg .cat .cl{font-size:11.5px;font-weight:700;line-height:1.15}
.mg .cat.em{border-color:var(--gain-soft)}
.mg .cat.em .ci{width:42px;height:42px;border-radius:12px;background:#E9852F;color:#fff}
.mg .svc-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.mg .svc{position:relative;height:112px;border-radius:16px;overflow:hidden;box-shadow:var(--shadow);border:0;padding:0;cursor:pointer;text-align:left;background:linear-gradient(135deg,var(--brand) 0%,var(--brand-deep) 100%)}
.mg .svc img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.mg .svc::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(10,83,80,0) 35%,rgba(8,40,38,.82) 100%)}
.mg .svc .sl{position:absolute;left:11px;right:10px;bottom:9px;z-index:2;color:#fff;font-size:14px;font-weight:800;line-height:1.15;text-shadow:0 1px 3px rgba(0,0,0,.35)}
.mg .svc .si{position:absolute;top:12px;left:12px;z-index:2;width:34px;height:34px;border-radius:10px;background:rgba(255,255,255,.16);color:#fff;display:grid;place-items:center}
.mg .svc.on{outline:3px solid var(--brand);outline-offset:2px}
.mg .svc-hero{position:relative;height:150px;border-radius:18px;overflow:hidden;margin-bottom:12px;background:linear-gradient(135deg,var(--brand) 0%,var(--brand-deep) 100%)}
.mg .svc-hero img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.mg .svc-hero::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,40,38,.05) 20%,rgba(8,40,38,.85) 100%)}
.mg .svc-hero .ht{position:absolute;left:14px;right:14px;bottom:12px;z-index:2;color:#fff}
.mg .svc-hero .ht small{font-size:11px;font-weight:800;letter-spacing:.1em;opacity:.85;text-transform:uppercase}
.mg .svc-hero .ht h2{font-size:21px;font-weight:800;margin-top:2px;line-height:1.15}
.mg .svc-hero .ht p{font-size:12.5px;opacity:.9;margin-top:2px}
.mg .sbtn{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;border-radius:10px;padding:8px 12px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer}
.mg .sbtn.wa{background:var(--wa);color:#fff;border-color:transparent}
.mg .sbtn.brand{background:var(--brand);color:#fff;border-color:transparent}
.mg .prov-name{font-weight:700;font-size:15px}
.mg .prov-sig{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--muted);margin-top:6px}
.mg .badge-p{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.03em;padding:2px 7px;border-radius:6px;background:var(--brand-soft);color:var(--brand)}
.mg .tag.mut{background:var(--card-2);color:var(--muted)}
.mg .tag.blue{background:rgba(47,128,237,.14);color:#2f80ed}
.mg .overlay{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center}
.mg .sheet2{background:var(--card);width:100%;max-width:460px;max-height:84vh;border-radius:20px 20px 0 0;padding:18px 18px calc(18px + env(safe-area-inset-bottom,0px));overflow:auto;box-shadow:var(--shadow)}
.mg .sheet2 pre{white-space:pre-wrap;font-family:inherit;font-size:13px;line-height:1.55;color:var(--ink);margin:0}
.mg .kpi{display:flex;gap:10px}
.mg .kpi .box{flex:1;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px;box-shadow:var(--shadow)}
.mg .kpi .box .l{font-size:11px;color:var(--muted)}
.mg .kpi .box .v{font-size:19px;font-weight:800;margin-top:2px}
.mg .lbl{font-size:12px;font-weight:600;color:var(--muted);margin:0 0 6px 2px;display:block}
.mg .formgrid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.mg select.field{cursor:pointer}
.mg .field::placeholder{color:var(--faint)}
`;
