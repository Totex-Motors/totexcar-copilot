// Peças da direção "marca protagonista" (receitas da skill, juntas num módulo). Só desenham: não mexem em dado nem em função.
/* eslint-disable */
// ---- lap-base.js
/* lap-base.js · funções pequenas que as receitas da direção B usam.
   Cole uma vez, antes das outras receitas. Os nomes começam com "lap" para não
   bater com funções que o sistema já tem (esc, uid e formatar são nomes comuns).
   Nenhuma delas lê ou muda dado do sistema: só desenham o que recebem. */

let lapContador = 0;
const lapUid = (prefixo) => `${prefixo}-${++lapContador}`;             // id único (degradê, filtro, máscara)
const lapR1 = (v) => Math.round(v * 10) / 10;                          // coordenada com uma casa
const lapEsc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lapCorta = (t, max) => { t = String(t ?? ''); return t.length > max ? `${t.slice(0, Math.max(1, max - 1)).trimEnd()}…` : t; };

/* hora: '14:30' → 870 minutos; 870 → '14h30'; 540 → '9h' (formato brasileiro da interface) */
const lapMin = (hhmm) => { const [h, m] = String(hhmm).slice(0, 5).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const lapHora = (min) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`; };

/* o primeiro nome de verdade: 'Dra. Ana Paula Souza' → 'Ana' (pula título com ponto: Dr., Dra., Sr.) */
const lapPrimeiroNome = (nome) => String(nome ?? '').split(/\s+/).find((w) => w && !w.endsWith('.')) ?? String(nome ?? '');

/* data ISO 'AAAA-MM-DD' → dia em milissegundos (meio-dia UTC: fuso nenhum muda o dia) */
const lapDia = (iso) => { const [a, m, d] = String(iso).slice(0, 10).split('-').map(Number); return Date.UTC(a, (m || 1) - 1, d || 1, 12); };

/* largura REAL de um texto na fonte da tela (canvas): para saber se um nome cabe num bloco.
   fonte: a mesma do CSS, ex. '500 12px Geist'; sem canvas, uma estimativa folgada. */
let lapCanvas = null;
function lapLarguraTexto(texto, fonte) {
  const t = String(texto ?? '');
  try {
    lapCanvas = lapCanvas || document.createElement('canvas').getContext('2d');
    lapCanvas.font = fonte;
    return lapCanvas.measureText(t).width;
  } catch (e) { return t.length * 7.4; }
}
/* a fonte do tokens.css (--fonte ou --fonte-mono) com peso e tamanho, para o lapLarguraTexto */
const lapFonteDe = (el, peso, tam, mono = false) => {
  const fam = el ? getComputedStyle(el).getPropertyValue(mono ? '--fonte-mono' : '--fonte').trim() : '';
  return `${peso} ${tam}px ${fam || (mono ? 'monospace' : 'system-ui')}`;
};

/* iniciais para avatar e lugar: 'Ana Paula Souza' → 'AS' (ignora "de", "da", "Dr.") */
const lapIniciais = (nome) => {
  const p = String(nome ?? '').split(/\s+/).filter((w) => w.length > 2 && !w.endsWith('.'));
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
};

/* desenha na largura real do contêiner e redesenha quando ela muda.
   Contêiner escondido (aba fechada): guarda os dados e desenha quando aparecer.
   Devolve atualizar(novosDados) para quando o sistema redesenha a tela.
   Atualizar com a aba escondida (ex.: o formulário cria um item e só depois volta para a agenda) também vale:
   a largura guardada é zerada, e o desenho sai quando o contêiner aparece. */
function lapMontar(el, desenhar, dados) {
  let ultima = 0;
  const pintar = (forcar) => {
    const L = Math.round(el.clientWidth);
    if (!L || (L === ultima && !forcar)) return;
    ultima = L;
    el.innerHTML = desenhar(L, dados, el);
  };
  pintar();
  new ResizeObserver(() => pintar()).observe(el);
  return { atualizar(novos) { dados = { ...dados, ...novos }; ultima = 0; pintar(true); } };
}

/* o tema do lugar onde o desenho fica (para peças que só existem num tema, como o espelho do gráfico) */
const lapEscuro = (el) => !!el && getComputedStyle(el).colorScheme.includes('dark');

/* curva suave que não passa do ponto (monótona): não cria pico nem vale que o dado não tem */
function lapCurva(p) {
  const n = p.length;
  if (n < 2) return n ? `M${lapR1(p[0][0])},${lapR1(p[0][1])}` : '';
  const dx = [], m = [];
  for (let i = 0; i < n - 1; i++) { dx[i] = p[i + 1][0] - p[i][0]; m[i] = (p[i + 1][1] - p[i][1]) / dx[i]; }
  const t = [m[0]];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  t[n - 1] = m[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (!m[i]) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const r = 3 / Math.sqrt(s); t[i] = r * a * m[i]; t[i + 1] = r * b * m[i]; }
  }
  let d = `M${lapR1(p[0][0])},${lapR1(p[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${lapR1(p[i][0] + h)},${lapR1(p[i][1] + t[i] * h)} ${lapR1(p[i + 1][0] - h)},${lapR1(p[i + 1][1] - t[i + 1] * h)} ${lapR1(p[i + 1][0])},${lapR1(p[i + 1][1])}`;
  }
  return d;
}

/* passos "redondos" para o eixo: 0 · 20 · 40 · 60 (nunca 0 · 17 · 34) */
function lapPassos(max, alvo = 4) {
  if (!(max > 0)) return [0];
  const bruto = max / alvo, mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= bruto) ?? 10 * mag;
  const fim = Math.ceil(max / passo) * passo;
  const r = [];
  for (let v = 0; v <= fim + passo / 2; v += passo) r.push(+v.toFixed(6));
  return r;
}

/* número curto do eixo em português: 1200 → '1,2 mil'; 48000 → '48 mil' */
const lapCurto = (v) => (Math.abs(v) >= 1000
  ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: Math.abs(v) >= 10000 ? 0 : 1 })} mil`
  : v.toLocaleString('pt-BR'));

// ---- degraus-3d.js
/* degraus-3d.js · a coluna que importa de uma lista (total pago, pedidos, sessões), desenhada como
   blocos 3D de pé num piso, um por item, altura proporcional ao MAIOR valor da própria lista
   (precisa do lap-base.js; estilo em degraus-3d.css; vai dentro de .lap-objeto.lap-objeto--chao).
   Use os N primeiros (até 6) que a lista do sistema já ordena; o maior ganha o topo branco.
   Mostra o que a tabela não mostra de relance: a distância entre os primeiros.

   objeto.innerHTML = lapDegraus({
     itens: [{ nome: 'Nome Inteiro', valor: 3420 }, ...],   // do sistema, já na ordem dele
     formato: (v) => `R$ ${lapCurto(v)}`,                    // como o valor aparece no topo
     alturaMax: 150,                                         // px do bloco mais alto
   }); */
function lapDegraus({ itens = [], formato = (v) => lapCurto(v), alturaMax = 150 } = {}) {
  const lista = itens.slice(0, 6);
  if (!lista.length) return '';
  const max = Math.max(...lista.map((i) => i.valor), 0) || 1;
  const blocos = lista.map((it, i) => {
    const h = Math.max(10, Math.round((it.valor / max) * alturaMax));
    const topo = it.valor === max ? ' lap-degrau--topo' : '';
    return `<span class="lap-degrau${topo}" style="--h:${h}px;--i:${i}" title="${lapEsc(`${it.nome} · ${formato(it.valor)}`)}">
      <span class="lap-degrau-face lap-degrau-frente"></span><span class="lap-degrau-face lap-degrau-tras"></span>
      <span class="lap-degrau-face lap-degrau-esq"></span><span class="lap-degrau-face lap-degrau-dir"></span>
      <span class="lap-degrau-face lap-degrau-cima"><b>${lapEsc(formato(it.valor))}</b></span>
      <span class="lap-degrau-nome">${lapEsc(lapIniciais(it.nome) || lapCorta(it.nome, 4))}</span>
    </span>`;
  }).join('');
  return `<div class="lap-piso" style="--lap-n:${lista.length}"><span class="lap-espessura"></span><div class="lap-degraus">${blocos}</div></div>`;
}

// ---- movimento.js
/* movimento.js · a luz que segue o mouse e a inclinação 3D da cena do herói.
   Marcação: o herói com data-lap-heroi; o que inclina com data-lap-cena (pode haver mais de um).
   Peça 3D FORA de um herói (a prévia num palco neutro, um vazio grande): marque o palco com data-lap-palco.
   Limites no CSS: --lap-inclina-y (lados, padrão 6deg) e --lap-inclina-x (cima/baixo, 4deg).
   Só reage a mouse (no toque nada se mexe); com "reduzir movimento" ligado, nada se mexe.
   Fora da tela, as animações longas param (classe lap-parado) para não gastar bateria.
   Não toca em dado nem em função: só escreve variáveis de estilo.
   Herói desenhado depois (por JS): chame lapLigarMovimento(elemento) quando ele existir. */

function lapLigarMovimento(heroi) {
  if (!heroi || heroi.dataset.lapLigado) return;
  heroi.dataset.lapLigado = '1';
  const calmo = window.matchMedia('(prefers-reduced-motion: reduce)');
  const grau = (nome, padrao) => parseFloat(getComputedStyle(heroi).getPropertyValue(nome)) || padrao;
  let quadro = 0;

  heroi.addEventListener('pointermove', (e) => {
    if (calmo.matches || e.pointerType !== 'mouse' || quadro) return;
    quadro = requestAnimationFrame(() => {
      quadro = 0;
      const r = heroi.getBoundingClientRect();
      const x = Math.min(.5, Math.max(-.5, (e.clientX - r.left) / r.width - .5));
      const y = Math.min(.5, Math.max(-.5, (e.clientY - r.top) / r.height - .5));
      const maxY = grau('--lap-inclina-y', 6), maxX = grau('--lap-inclina-x', 4);
      heroi.querySelectorAll('[data-lap-cena]').forEach((cena) => {
        cena.style.setProperty('--ty', `${(x * 2 * maxY).toFixed(2)}deg`);
        cena.style.setProperty('--tx', `${(-y * 2 * maxX).toFixed(2)}deg`);
      });
      heroi.style.setProperty('--mx', `${((x + .5) * 100).toFixed(1)}%`);
      heroi.style.setProperty('--my', `${((y + .5) * 100).toFixed(1)}%`);
    });
  });
  heroi.addEventListener('pointerleave', () => {
    heroi.querySelectorAll('[data-lap-cena]').forEach((cena) => { cena.style.removeProperty('--tx'); cena.style.removeProperty('--ty'); });
    heroi.style.removeProperty('--mx'); heroi.style.removeProperty('--my');
  });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([en]) => heroi.classList.toggle('lap-parado', !en.isIntersecting)).observe(heroi);
  }
}


export { lapDegraus, lapCurto, lapIniciais, lapLigarMovimento };
