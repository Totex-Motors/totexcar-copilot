import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import fs from "fs";

// EQUIPE.HTML: cópia do index.html do build com a prévia de link e os ícones "Totex by Cardoso". O servidor
// entrega esta página nos links da equipe e dos parceiros (vercel.json), então o WhatsApp mostra a prévia
// com as duas marcas; o aplicativo carregado é o mesmo.
function paginaDaEquipe() {
  let saida = "dist";
  return {
    name: "pagina-da-equipe",
    apply: "build" as const,
    configResolved(c: { build: { outDir: string } }) { saida = c.build.outDir; },
    closeBundle() {
      const origem = path.resolve(saida, "index.html");
      if (!fs.existsSync(origem)) return;
      const img = "https://copilot.totexmotors.com/marca/cardoso/og.png";
      const html = fs.readFileSync(origem, "utf8")
        .replace(/<title>[^<]*<\/title>/, "<title>TotexCar Co-pilot · Cardoso Veículos</title>")
        .replace(/(<meta name="description" content=")[^"]*/, "$1Link pessoal da equipe e dos parceiros da Cardoso Veículos no TotexCar Co-pilot.")
        .replace(/(<meta property="og:title" content=")[^"]*/, "$1TotexCar Co-pilot · Cardoso Veículos")
        .replace(/(<meta property="og:description" content=")[^"]*/, "$1Seu link pessoal da Cardoso Veículos no Co-pilot.")
        .replace(/(<meta property="og:image" content=")[^"]*"/, `$1${img}" />\n    <meta property="og:image:width" content="1200" />\n    <meta property="og:image:height" content="630"`)
        .replace(/(<meta name="twitter:image" content=")[^"]*/, `$1${img}`)
        .replace(/(<link rel="apple-touch-icon" sizes="180x180" href=")[^"]*/, "$1/marca/cardoso/apple-touch-icon.png")
        .replace(/(<link rel="icon" type="image\/png" sizes="512x512" href=")[^"]*/, "$1/marca/cardoso/icon-512.png")
        .replace(/(<meta name="apple-mobile-web-app-title" content=")[^"]*/, "$1Co-pilot Loja")
        .replace(/(<meta name="theme-color" content=")[^"]*/, "$1#060A12");
      fs.writeFileSync(path.resolve(saida, "equipe.html"), html);
      // CAMPANHA.HTML: a página pessoal da campanha (/campanha/<código>) com a arte do feirão na prévia do link
      const arte = "https://copilot.totexmotors.com/marca/cardoso/feirao.jpg";
      const camp = fs.readFileSync(origem, "utf8")
        .replace(/<title>[^<]*<\/title>/, "<title>Mega Feirão da Virada · Cardoso Veículos</title>")
        .replace(/(<meta name="description" content=")[^"]*/, "$1Você já é cliente Cardoso? Tem um benefício extra para você: 1 mês de combustível grátis.")
        .replace(/(<meta property="og:title" content=")[^"]*/, "$1Mega Feirão da Virada · Cardoso Veículos")
        .replace(/(<meta property="og:description" content=")[^"]*/, "$1Você já é cliente Cardoso? Tem um benefício extra para você: 1 mês de combustível grátis. Veja as regras e o prazo.")
        .replace(/(<meta property="og:image" content=")[^"]*"/, `$1${arte}" />\n    <meta property="og:image:width" content="1086" />\n    <meta property="og:image:height" content="1448"`)
        .replace(/(<meta name="twitter:image" content=")[^"]*/, `$1${arte}`);
      fs.writeFileSync(path.resolve(saida, "campanha.html"), camp);
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    paginaDaEquipe(),
    mode === 'development' &&
    componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
