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


// ---- lugares-3d.js
/* lugares-3d.js · a sala (turma, mesa, carro, consultório) vista de cima, em 3D,
   com os lugares de verdade do próximo compromisso (precisa do lap-base.js; estilo em lugares-3d.css).
   Cada lugar ocupado mostra as iniciais de quem vem; o livre fica tracejado.
   Só use quando o sistema TEM capacidade e a lista de quem vem; sem isso, use a pilha-3d.
   A peça desenha o que o texto ao lado não diz (quem vem e quantos lugares sobram).

   Uso (o HTML volta pronto para dentro de .lap-objeto.lap-objeto--chao):
   objeto.innerHTML = lapLugares({
     capacidade: 8,                                  // do cadastro da sala/turma
     ocupados: ['Nome Inteiro', 'Outro Nome'],       // quem confirmou (na ordem do sistema)
     colunas: 4,                                     // como os lugares ficam na sala
     rotulo: 'Sala 2',                               // o nome que o sistema usa
   });
*/

function lapLugares({ capacidade = 0, ocupados = [], colunas = 4, rotulo = '' } = {}) {
  const n = Math.max(capacidade, ocupados.length);
  if (!n) return '';
  const cols = Math.max(1, Math.min(colunas, n)), linhas = Math.ceil(n / cols);
  let lugares = '';
  for (let i = 0; i < n; i++) {
    const quem = ocupados[i];
    lugares += quem
      ? `<span class="lap-lugar lap-lugar--ocupado" style="--i:${i}" title="${lapEsc(quem)}"><span class="lap-lugar-lado"></span><span class="lap-lugar-lado lap-lugar-lado--2"></span><span class="lap-lugar-topo">${lapEsc(lapIniciais(quem))}</span></span>`
      : `<span class="lap-lugar lap-lugar--livre" style="--i:${i}"></span>`;
  }
  return `<div class="lap-sala" style="--lap-cols:${cols};--lap-linhas:${linhas}">
  <span class="lap-espessura"></span>
  ${rotulo ? `<span class="lap-sala-rotulo">${lapEsc(rotulo)}</span>` : ''}
  <div class="lap-sala-lugares">${lugares}</div>
</div>`;
}


/* RECURSOS: as salas, cadeiras ou profissionais do dia vistos de cima, com o próximo de cada um.
   Use quando a agenda tem recursos (consultório, cadeira, quadra, box, profissional) e NÃO tem capacidade
   com lista de confirmados. É o objeto do negócio, não um cartão genérico: mostra o que o texto ao lado
   não diz (quem é o próximo em CADA recurso), e acende o da próxima do dia.

   objeto.innerHTML = lapRecursos({
     recursos: [{ nome: 'Ana', quem: 'Nome do próximo cliente', aceso: true },   // nome curto no piso
                { nome: 'Bruno', quem: 'Outro cliente' },
                { nome: 'Carla', quem: null }],                                  // sem próximo: tracejado
     rotulo: '3 cadeiras',                                                       // as palavras do sistema
     colunas: 3,
   }); */
function lapRecursos({ recursos = [], rotulo = '', colunas = null } = {}) {
  const n = recursos.length;
  if (!n) return '';
  const cols = Math.max(1, Math.min(colunas ?? n, n)), linhas = Math.ceil(n / cols);
  const itens = recursos.map((r, i) => {
    const nome = `<span class="lap-lugar-nome">${lapEsc(r.nome)}</span>`;
    return r.quem
      ? `<span class="lap-lugar lap-lugar--ocupado${r.aceso ? ' lap-lugar--aceso' : ''}" style="--i:${i}" title="${lapEsc(`${r.nome} · ${r.quem}`)}"><span class="lap-lugar-lado"></span><span class="lap-lugar-lado lap-lugar-lado--2"></span><span class="lap-lugar-topo">${lapEsc(lapIniciais(r.quem))}</span>${nome}</span>`
      : `<span class="lap-lugar lap-lugar--livre" style="--i:${i}" title="${lapEsc(r.nome)}">${nome}</span>`;
  }).join('');
  return `<div class="lap-sala lap-sala--recursos" style="--lap-cols:${cols};--lap-linhas:${linhas}">
  <span class="lap-espessura"></span>
  ${rotulo ? `<span class="lap-sala-rotulo">${lapEsc(rotulo)}</span>` : ''}
  <div class="lap-sala-lugares">${itens}</div>
</div>`;
}


// ---- linha-do-dia.js
/* linha-do-dia.js · a agenda do dia DENTRO do herói, desenhada com os dados reais
   (precisa do lap-base.js; estilo em linha-do-dia.css).
   Uma faixa por sala, pessoa ou recurso; um bloco por compromisso, no horário e na
   duração do dado. A COR é da categoria (modalidade, serviço) e fica só no filete do
   bloco; o ESTADO é a forma: vidro = a fazer, branco cheio = próximo (o único),
   só contorno = concluído, ponto = atrasado. O traço de agora só existe com relógio.

   Regra de coerência (a mesma de assinatura-dados.md §4.1):
   - próximo = o primeiro não concluído que começa a partir de agora;
   - atrasado = não concluído que já terminou;
   - sem relógio (agora: null): próximo = o id que o sistema já chama de próximo
     (opção proxima) ou o primeiro não concluído. Relógio é dado derivado novo:
     só com o sim do aluno. O "Próximo" do texto do herói usa ESTA função também.

   Uso:
   const dia = lapMontar(document.querySelector('#linha-do-dia'), lapLinhaDoDia, {
     inicio: '07:00', fim: '21:00',              // expediente que o sistema já tem
     agora: null,                                // '14:10' ou new Date() só com o sim do aluno
     proxima: null,                              // sem relógio: o id que o sistema chama de próximo
     faixas: [{ id: 'sala-1', nome: 'Sala 1', curto: 'S1' }],   // curto: o nome no celular (sem ele: o primeiro nome)
     eventos: [{ id: 7, faixa: 'sala-1', inicio: '14:30', duracao: 55, titulo: 'Nome da aula',
                 curto: 'Abrev.', cor: 'var(--cor-cat-1)', feito: false }],  // curto: opcional
     rotulos: { afazer: 'Marcada', proxima: 'Próxima', feito: 'Dada', atrasada: 'Atrasada' },
     // opcionais: nomeLargura (px da coluna dos nomes; padrão: mede o maior nome),
     // faixasNoCompacto: 'proxima' (padrão: no celular só a faixa da próxima) | 'todas', horasNoCompacto: 4
   });
   // quando o sistema redesenha a lista: dia.atualizar({ eventos: novaLista });
*/

const LAP_ESTADOS = { afazer: 'A fazer', proxima: 'Próximo', feito: 'Concluído', atrasada: 'Atrasado' };

function lapEstadosDoDia(eventos, { agora = null, proxima = null } = {}) {
  const ag = agora == null ? null : agora instanceof Date ? agora.getHours() * 60 + agora.getMinutes() : lapMin(agora);
  const lista = (eventos || [])
    .map((e) => ({ ...e, ini: lapMin(e.inicio), fim: lapMin(e.inicio) + (e.duracao ?? 30) }))
    .sort((a, b) => a.ini - b.ini);
  const prox = ag != null ? lista.find((e) => !e.feito && e.ini >= ag)
    : proxima != null ? lista.find((e) => e.id === proxima) : lista.find((e) => !e.feito);
  lista.forEach((e) => {
    e.estado = e.feito ? 'feito' : e === prox ? 'proxima' : ag != null && e.fim <= ag ? 'atrasada' : 'afazer';
  });
  return { lista, proxima: prox ?? null, agora: ag };
}

function lapLinhaDoDia(L, d, el) {
  const rot = { ...LAP_ESTADOS, ...(d.rotulos || {}) };
  const { lista, proxima, agora } = lapEstadosDoDia(d.eventos, d);
  const abre = lapMin(d.inicio), fecha = lapMin(d.fim);
  let ini = abre, fim = fecha, nota = d.titulo ?? '';
  const compacto = L < (d.compactoAte ?? 560);
  let faixas = d.faixas || [];

  // celular: só a faixa da PRÓXIMA (padrão; faixasNoCompacto: 'todas' mostra todas) e uma janela de horas
  // em volta de agora (ou da próxima). A nota diz o que ficou fora. Assim o herói cabe em 280 px.
  let foraFaixas = 0;
  if (compacto && (d.faixasNoCompacto ?? 'proxima') === 'proxima' && faixas.length > 1) {
    const alvo = faixas.find((f) => f.id === proxima?.faixa) ?? faixas[0];
    foraFaixas = faixas.length - 1;
    faixas = [alvo];
  }
  const janela = (d.horasNoCompacto ?? 4) * 60;
  if (compacto && fecha - abre > janela) {
    const centro = agora ?? proxima?.ini ?? abre;
    let a = Math.max(abre, Math.floor(centro / 60) * 60 - 60);
    const b = Math.min(fecha, a + janela);
    a = Math.max(abre, b - janela);
    const daqui = lista.filter((e) => faixas.some((f) => f.id === e.faixa));
    const antes = daqui.filter((e) => e.fim <= a).length, depois = daqui.filter((e) => e.ini >= b).length;
    nota = `${lapHora(a)} às ${lapHora(b)}${antes ? ` · ${antes} antes` : ''}${depois ? ` · ${depois} depois` : ''}`;
    ini = a; fim = b;
  }
  if (agora != null && agora < abre) nota = `Antes do expediente · abre às ${lapHora(abre)}`;
  if (agora != null && agora >= fecha) nota = `Expediente encerrado às ${lapHora(fecha)}`;

  // o nome de cada faixa: inteiro no computador, o curto (ou o primeiro nome) no celular.
  // A coluna dos nomes mede o MAIOR nome na fonte real (ou nomeLargura, se o sistema mandar).
  const nomeDe = (f) => (compacto ? (f.curto || lapPrimeiroNome(f.nome)) : f.nome);
  const fonteMono = lapFonteDe(el, 400, 12, true), fonteBloco = lapFonteDe(el, 500, 12);
  const nomeL = d.nomeLargura ?? Math.min(Math.round(L * .3),
    Math.ceil(Math.max(24, ...faixas.map((f) => lapLarguraTexto(nomeDe(f), fonteMono)))) + 4);
  const vao = 12, trilhoL = Math.max(1, L - nomeL - vao);

  const span = fim - ini, pct = (m) => lapR1(((m - ini) / span) * 100);
  const px = (min) => (min / span) * trilhoL;
  const hAgora = agora != null && agora >= ini && agora <= fim ? agora : null;

  // horas do eixo: de 1 em 1 h (ou de 2 em 2 quando não cabem); some a que encosta no "agora"
  const passo = px(60) < 40 ? 120 : 60;
  let horas = '';
  for (let m = Math.ceil(ini / 60) * 60; m <= fim; m += passo) {
    if (hAgora != null && Math.abs(px(m - hAgora)) < 34) continue;
    const borda = m === ini ? ' class="lap-ini"' : m === fim ? ' class="lap-fim"' : '';
    horas += `<span${borda} style="left:${pct(m)}%">${lapHora(m)}</span>`;
  }

  // o texto do bloco: o nome inteiro se couber; senão o curto (iniciais); senão só o filete (o nome vai na dica).
  // Mede na fonte real: respiro de 12 px à esquerda (filete) + 8 à direita + 4 de folga.
  const larguraDe = (t) => lapLarguraTexto(t, fonteBloco);
  const desenhados = new Set();
  let linhas = '';
  faixas.forEach((f, iF) => {
    let blocos = '';
    lista.filter((e) => e.faixa === f.id && e.fim > ini && e.ini < fim).forEach((e, i) => {
      const a = Math.max(e.ini, ini), b = Math.min(e.fim, fim), larg = px(b - a);
      desenhados.add(e.estado);
      let texto = '', sigla = false;
      if (e.titulo && larguraDe(e.titulo) + 24 <= larg) texto = e.titulo;
      else if (e.curto && larguraDe(e.curto) + 24 <= larg) texto = e.curto;
      else if (e.curto && larguraDe(e.curto) + 16 <= larg) { texto = e.curto; sigla = true; }
      const horaTxt = lapHora(e.ini);
      const hora = texto && !sigla && larguraDe(texto) + 24 + lapLarguraTexto(horaTxt, fonteMono) + 8 <= larg;
      const dica = `${e.titulo} · ${lapHora(e.ini)} às ${lapHora(e.fim)} · ${f.nome} · ${rot[e.estado]}`;
      blocos += `<span class="lap-bloco lap-bloco--${e.estado}${texto ? '' : ' lap-bloco--curto'}${sigla ? ' lap-bloco--sigla' : ''}" style="left:${pct(a)}%;width:${pct(b) - pct(a)}%;--cor-cat:${e.cor || 'var(--lap-h-texto-2)'};--i:${iF * 4 + i}" title="${lapEsc(dica)}">`
        + `${texto ? `<b>${lapEsc(texto)}</b>` : ''}${hora ? `<span class="lap-bloco-hora">${horaTxt}</span>` : ''}</span>`;
    });
    linhas += `<span class="lap-dia-nome" style="grid-row:${iF + 2}" title="${lapEsc(f.nome)}">${lapEsc(nomeDe(f))}</span>`
      + `<div class="lap-dia-trilho" style="grid-row:${iF + 2};--lap-hora:${lapR1((60 / span) * 100)}%;--lap-hora-0:${lapR1(((Math.ceil(ini / 60) * 60 - ini) / span) * 100)}%">${blocos}</div>`;
  });

  // a legenda mostra só os estados desenhados, na mesma forma dos blocos (no celular, sem legenda:
  // o bloco branco é a próxima, que o texto do herói já diz)
  const legenda = compacto ? '' : ['proxima', 'afazer', 'feito', 'atrasada'].filter((k) => desenhados.has(k))
    .map((k) => `<span><span class="lap-dia-chave lap-dia-chave--${k}"></span>${lapEsc(rot[k])}</span>`).join('');

  const agoraHtml = hAgora != null
    ? `<span class="lap-dia-agora" style="left:${pct(hAgora)}%"><em>${lapHora(hAgora)}</em></span>` : '';
  const n = faixas.length;
  const resumo = `${lista.length} na agenda, de ${lapHora(abre)} às ${lapHora(fecha)}${proxima ? `; ${rot.proxima.toLowerCase()}: ${proxima.titulo} às ${lapHora(proxima.ini)}` : ''}`;

  return `<div class="lap-dia${compacto ? ' lap-dia--compacto' : ''}" role="img" aria-label="${lapEsc(resumo)}" style="--lap-n:${n};--lap-dia-nome:${nomeL}px">
  <div class="lap-dia-topo"><span class="lap-dia-nota">${lapEsc(nota)}</span>${legenda ? `<span class="lap-dia-legenda">${legenda}</span>` : ''}</div>
  <div class="lap-dia-corpo">
    <div class="lap-dia-horas">${horas}</div>
    ${linhas}
    <div class="lap-dia-camada">${agoraHtml}</div>
  </div>
</div>`;
}


// ---- linha-do-tempo.js
/* linha-do-tempo.js · a LISTA no tempo, dentro do herói (vai em .lap-heroi-faixa; estilo em linha-do-tempo.css;
   precisa do lap-base.js). Um ponto por item na data que a lista JÁ TEM (última visita, último pedido,
   cadastro, vencimento), num eixo de meses; itens do mesmo período se empilham. Os que pedem ação
   (destaque: retorno pendente, atrasado) ganham o tom claro do alerta. É a assinatura do herói de lista
   compacto: mostra de relance o que a tabela só mostra linha a linha (quem sumiu há meses).
   Não calcula nada novo: só posiciona a data de cada item.

   lapMontar(el, lapLinhaDoTempo, {
     itens: listaDoSistema.map((c) => ({ nome: c.nome, data: c.ultimaVisita, destaque: c.status === 'retorno' })),
     rotulo: 'Última visita',                  // o nome da coluna no sistema
     rotuloDestaque: 'Retorno pendente',       // a palavra do selo no sistema
   });
   // quando a lista muda: atualizar({ itens: novos }) */

const LAP_MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function lapLinhaDoTempo(L, d, el) {
  const itens = (d.itens || []).filter((i) => i.data).map((i) => ({ ...i, t: lapDia(i.data) })).sort((a, b) => a.t - b.t);
  if (!itens.length) return '';
  const p0 = new Date(itens[0].t), p1 = new Date(itens[itens.length - 1].t);
  const ini = Date.UTC(p0.getUTCFullYear(), p0.getUTCMonth(), 1);
  const fim = Date.UTC(p1.getUTCFullYear(), p1.getUTCMonth() + 1, 1);
  const pct = (t) => lapR1(((t - ini) / (fim - ini)) * 100);

  // meses do eixo: o primeiro e cada virada de ano levam o ano ("dez/2025", "jan/2026"); os outros, só o mês.
  // Um rótulo só aparece se não encosta no anterior (8 px de folga, largura medida na fonte real); o tique fica.
  const meses = [];
  for (let a = p0.getUTCFullYear(), m = p0.getUTCMonth(); Date.UTC(a, m, 1) <= fim; m++) {
    if (m > 11) { m = 0; a++; }
    meses.push({ t: Date.UTC(a, m, 1), a, m });
  }
  const fonte = lapFonteDe(el, 400, 12, true);
  let fimAnterior = -Infinity, eixo = '';
  meses.forEach((mm, i) => {
    const x = (pct(mm.t) / 100) * L;
    const texto = i === 0 || mm.m === 0 ? `${LAP_MESES[mm.m]}/${mm.a}` : LAP_MESES[mm.m];
    const w = lapLarguraTexto(texto, fonte);
    const esq = i === 0 ? x : x - w / 2;
    const mostra = i < meses.length - 1 && esq >= fimAnterior + 8 && esq + w <= L;
    if (mostra) fimAnterior = esq + w;
    const borda = i === 0 ? ' lap-ini' : i === meses.length - 1 ? ' lap-fim' : '';
    eixo += `<span class="lap-tempo-tique${borda}" style="left:${pct(mm.t)}%">${mostra ? `<span>${texto}</span>` : ''}</span>`;
  });

  // pontos: empilhados quando caem no mesmo lugar (10 px), o destaque por cima
  const passo = 10, pilhas = new Map();
  let maior = 0;
  const pontos = itens.map((it) => {
    const chave = Math.round(((pct(it.t) / 100) * L) / passo);
    const nivel = pilhas.get(chave) ?? 0;
    pilhas.set(chave, nivel + 1);
    maior = Math.max(maior, nivel + 1);
    const dia = new Date(it.t);
    const dica = `${it.nome} · ${String(dia.getUTCDate()).padStart(2, '0')}/${String(dia.getUTCMonth() + 1).padStart(2, '0')}/${dia.getUTCFullYear()}${it.destaque && d.rotuloDestaque ? ` · ${d.rotuloDestaque}` : ''}`;
    return `<span class="lap-tempo-ponto${it.destaque ? ' lap-tempo-ponto--destaque' : ''}" style="left:${pct(it.t)}%;--nivel:${nivel};--i:${nivel}" title="${lapEsc(dica)}"></span>`;
  }).join('');

  const destaques = itens.filter((i) => i.destaque).length;
  const legenda = d.rotuloDestaque && destaques
    ? `<span class="lap-tempo-legenda"><span class="lap-tempo-chave"></span>${lapEsc(d.rotuloDestaque)}</span>` : '';
  const resumo = `${itens.length} itens por ${(d.rotulo || 'data').toLowerCase()}, de ${eixoTexto(itens[0].t)} a ${eixoTexto(itens[itens.length - 1].t)}${destaques ? `; ${destaques} ${d.rotuloDestaque || 'em destaque'}` : ''}`;
  function eixoTexto(t) { const x = new Date(t); return `${LAP_MESES[x.getUTCMonth()]}/${x.getUTCFullYear()}`; }

  return `<div class="lap-tempo" role="img" aria-label="${lapEsc(resumo)}" style="--lap-pilha:${maior}">
  <div class="lap-tempo-topo"><span>${lapEsc(d.rotulo || '')}</span>${legenda}</div>
  <div class="lap-tempo-pontos">${pontos}</div>
  <div class="lap-tempo-eixo">${eixo}</div>
</div>`;
}


// ---- mapa-conversa.js
/* mapa-conversa.js · a conversa desenhada com os DADOS REAIS, dentro do herói em faixa
   (precisa do lap-base.js; estilo em mapa-conversa.css).
   Uma marca por mensagem, na hora em que foi enviada. Em cima o cliente; embaixo quem
   responde pela empresa. Quem falou é forma E tom (não depende só de cor):
     cliente = círculo vazado · IA = quadrado · pessoa da equipe = círculo cheio com brilho.
   Mensagens no mesmo minuto se empilham. A espera longa do cliente vira um trecho
   destacado no eixo com o tempo escrito ("esperou 14 min").

   Regras de dado (as mesmas de assinatura-dados.md §4.2):
   - esperaLonga é conta com duas horas reais (dado derivado): só com o sim do aluno.
     Sem o sim, esperaLonga: null (só as marcas).
   - a espera ainda aberta depende do relógio (agora): só com o sim do aluno.
   - a hora do eixo sai no formato que a conversa já escreve (horaComo).

   Uso:
   lapMontar(document.querySelector('#mapa'), lapMapaConversa, {
     mensagens: [{ hora: '09:02', de: 'cliente' }, { hora: '09:03', de: 'ia' }, ...],  // de: cliente | ia | equipe
     esperaLonga: null,              // minutos (ex.: 10) só com o sim do aluno
     agora: null,                    // '09:40' só com o sim do aluno
     horaComo: (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`,
     autores: { cliente: 'Cliente', ia: 'IA', equipe: 'Equipe' },   // as palavras do sistema
   });
*/

const LAP_AUTORES = { cliente: 'Cliente', ia: 'IA', equipe: 'Equipe' };

function lapEsperas(msgs, limite, agora) {
  if (limite == null) return [];
  const r = [];
  let aberta = null;
  msgs.forEach((m) => {
    if (m.de === 'cliente') { if (aberta == null) aberta = m.min; }
    else if (aberta != null) { if (m.min - aberta >= limite) r.push({ de: aberta, ate: m.min, min: m.min - aberta }); aberta = null; }
  });
  if (aberta != null && agora != null && agora - aberta >= limite) r.push({ de: aberta, ate: agora, min: agora - aberta, aberta: true });
  return r;
}

function lapMapaConversa(L, d) {
  const autores = { ...LAP_AUTORES, ...(d.autores || {}) };
  const como = d.horaComo || ((m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`);
  const msgs = (d.mensagens || []).map((m) => ({ ...m, min: lapMin(m.hora) })).sort((a, b) => a.min - b.min);
  if (!msgs.length) return '';
  const agora = d.agora == null ? null : lapMin(d.agora);
  const ini = msgs[0].min, fim = Math.max(msgs[msgs.length - 1].min, agora ?? 0, ini + 10);
  const compacto = L < 420, H = compacto ? 100 : 116, esq = compacto ? 56 : 104, dir = 6; // à esquerda, os nomes das duas linhas
  const yC = 26, yE = compacto ? 62 : 70, yEixo = H - 22;
  const x = (m) => esq + ((m - ini) / (fim - ini)) * (L - esq - dir);
  const esperas = lapEsperas(msgs, d.esperaLonga, agora).sort((a, b) => (b.aberta - a.aberta) || (b.min - a.min));
  const duracao = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${String(Math.round(m % 60)).padStart(2, '0')}` : `${Math.round(m)} min`);

  let s = `<svg viewBox="0 0 ${L} ${H}" width="${L}" height="${H}" class="lap-mapa" role="img" aria-label="${lapEsc(
    `${msgs.length} mensagens de ${como(ini)} a ${como(msgs[msgs.length - 1].min)}${esperas[0] ? `; maior espera do cliente: ${duracao(esperas[0].min)}` : ''}`)}">`;
  // trilhos das duas linhas e o eixo
  s += `<line class="lap-mapa-trilho" x1="${esq}" x2="${L - dir}" y1="${yC}" y2="${yC}"/><line class="lap-mapa-trilho" x1="${esq}" x2="${L - dir}" y1="${yE}" y2="${yE}"/>`;
  s += `<line class="lap-mapa-eixo" x1="${esq}" x2="${L - dir}" y1="${yEixo}" y2="${yEixo}"/>`;
  // esperas longas: trecho no eixo + faixa clara entre as linhas; rótulo só na maior (a aberta primeiro)
  let rotulado = null;
  esperas.forEach((e, i) => {
    const a = x(e.de), b = x(e.ate);
    s += `<g class="lap-mapa-espera${e.aberta ? ' lap-mapa-espera--aberta' : ''}"><title>${lapEsc(`${e.aberta ? 'esperando há' : 'esperou'} ${duracao(e.min)}`)}</title>
      <rect x="${lapR1(a)}" y="${yC}" width="${lapR1(Math.max(2, b - a))}" height="${yE - yC}" class="lap-mapa-espera-faixa"/>
      <line x1="${lapR1(a)}" x2="${lapR1(b)}" y1="${yEixo}" y2="${yEixo}" class="lap-mapa-espera-traco"/></g>`;
    const meio = (a + b) / 2;
    if (i === 0 || (rotulado != null && Math.abs(meio - rotulado) > 140 && i < 2)) {
      rotulado = rotulado ?? meio;
      const tx = Math.min(L - dir - 60, Math.max(esq + 60, meio));
      s += `<text x="${lapR1(tx)}" y="${yEixo - 7}" text-anchor="middle" class="lap-mapa-espera-rot">${lapEsc(`${e.aberta ? 'esperando há' : 'esperou'} ${duracao(e.min)}`)}</text>`;
    }
  });
  // marcas: empilha no mesmo minuto (cliente para cima, empresa para baixo)
  const pilha = {};
  msgs.forEach((m) => {
    const lado = m.de === 'cliente' ? 'c' : 'e';
    const k = `${lado}${Math.round(m.min)}`; pilha[k] = (pilha[k] || 0) + 1;
    const off = (pilha[k] - 1) * 11 * (lado === 'c' ? -1 : 1);
    const cx = lapR1(x(m.min)), cy = (lado === 'c' ? yC : yE) + off;
    const dica = `<title>${lapEsc(`${autores[m.de] || m.de} · ${m.hora}`)}</title>`;
    if (m.de === 'cliente') s += `<circle cx="${cx}" cy="${cy}" r="4.5" class="lap-mapa-cliente">${dica}</circle>`;
    else if (m.de === 'ia') s += `<rect x="${lapR1(cx - 4)}" y="${cy - 4}" width="8" height="8" rx="1.5" class="lap-mapa-ia">${dica}</rect>`;
    else s += `<circle cx="${cx}" cy="${cy}" r="8" class="lap-mapa-equipe-luz"/><circle cx="${cx}" cy="${cy}" r="4.5" class="lap-mapa-equipe">${dica}</circle>`;
  });
  // horas do eixo: no compacto só a primeira e a última
  const passo = [5, 10, 15, 30, 60, 120].find((p) => ((fim - ini) / p) * 64 <= L - esq - dir) ?? 240;
  const marcas = compacto ? [ini, fim] : (() => { const r = [ini]; for (let m = Math.ceil(ini / passo) * passo; m < fim; m += passo) if (x(m) - x(r[r.length - 1]) >= 52 && x(fim) - x(m) >= 52) r.push(m); r.push(fim); return r; })();
  marcas.forEach((m, i) => s += `<text x="${lapR1(x(m))}" y="${H - 4}" text-anchor="${i === 0 ? 'start' : i === marcas.length - 1 ? 'end' : 'middle'}" class="lap-mapa-hora">${lapEsc(como(m))}</text>`);
  // nomes das linhas
  const quemResponde = [...new Set(msgs.filter((m) => m.de !== 'cliente').map((m) => autores[m.de]))];
  s += `<text x="0" y="${yC + 4}" class="lap-mapa-lado">${lapEsc(lapCorta(autores.cliente, compacto ? 7 : 14))}</text>`;
  s += `<text x="0" y="${yE + 4}" class="lap-mapa-lado">${lapEsc(compacto ? 'Empresa' : lapCorta(quemResponde.join(' e ') || autores.equipe, 14))}</text>`;
  return s + '</svg>';
}


// ---- previa-viva.js
/* previa-viva.js · a prévia do que o formulário está criando, montando-se numa placa 3D
   dentro do herói lateral (estilo em previa-viva.css; a placa usa pilha-3d.css e cena-3d.css).
   Só LÊ os campos: não escreve neles, não valida, não envia. Campo vazio vira uma linha falsa.

   Marcação da placa: cada pedaço que mostra um campo tem data-lap-previa="<nome>".
   lapPreviaViva(document.querySelector('#form-aula'), document.querySelector('#previa'), {
     campos: { titulo: '#campo-titulo', hora: '#campo-hora', sala: '#campo-sala' },   // seletores que o form JÁ tem
     formatar: { hora: (v) => v.replace(':', 'h') },                                    // opcional
     cor: { campo: '#campo-modalidade', mapa: { reformer: 'var(--cor-cat-1)' } },        // opcional: a cor da categoria escolhida
   }); */
function lapPreviaViva(form, alvo, { campos = {}, formatar = {}, cor = null } = {}) {
  if (!form || !alvo) return;
  let pendente = 0;
  const pintar = () => {
    pendente = 0;
    Object.entries(campos).forEach(([nome, seletor]) => {
      const campo = form.querySelector(seletor);
      const bruto = campo ? (campo.tagName === 'SELECT' ? (campo.value ? campo.options[campo.selectedIndex].text : '') : campo.value) : '';
      const texto = String(bruto ?? '').trim();
      alvo.querySelectorAll(`[data-lap-previa="${nome}"]`).forEach((el) => {
        el.textContent = texto ? (formatar[nome] ? formatar[nome](texto) : texto) : '';
        el.classList.toggle('lap-previa-vazio', !texto);
      });
    });
    if (cor) {
      const v = form.querySelector(cor.campo)?.value;
      alvo.style.setProperty('--cor-cat', (v && cor.mapa?.[v]) || 'var(--lap-h-texto-2)');
    }
  };
  // redesenha no próximo quadro, uma vez só: digitar não fica mais lento
  const pedir = () => { if (!pendente) pendente = requestAnimationFrame(pintar); };
  ['input', 'change'].forEach((t) => form.addEventListener(t, pedir));
  form.addEventListener('reset', () => setTimeout(pedir));
  pintar();
}


// ---- graficos.js
/* graficos.js · os gráficos da direção B, em SVG/HTML puro (precisa do lap-base.js; estilo em graficos.css
   e na seção 8 do direcao.css). Todos RECEBEM os dados; nenhum inventa ponto, eixo ou série.

   lapLinhaBrilho  linha da série principal com brilho, área que some, espelho e o maior ponto marcado
   lapColunas      colunas por categoria: tampa colorida com brilho, corpo que some, valor em cima
   lapMiniGrafico  mini-gráfico do cartão de número (só com a série real daquele número)
   lapAnel         anel de progresso (feito de total), para capa de curso, meta, ocupação */

/* ---------- Linha com brilho ----------
   lapMontar(el, lapLinhaBrilho, {
     rotulos: ['seg', 'ter', ...],          // o eixo de baixo (dias, meses)
     valores: [42, 51, ...],                // valores REAIS → eixo com números redondos
     // ou proporcoes: [.4, .7, ...]        // só alturas, sem valor no sistema → sem números no eixo
     formato: (v) => `${v}`,                // como o valor aparece na dica e no eixo
     destaque: 'maior',                     // 'maior', um índice ou null
     rotuloDestaque: 'maior dia',
     espelho: 'auto',                       // reflexo embaixo dos rótulos: 'auto' = só no escuro
     altura: 220, descricao: 'Alunos por dia da semana',
   }); */
function lapLinhaBrilho(L, d, el) {
  const id = lapUid('lap-lb');
  const temValor = Array.isArray(d.valores) && d.valores.length > 1;
  const serie = temValor ? d.valores : d.proporcoes || [];
  const n = serie.length;
  if (n < 2) return '';
  const fmt = d.formato || ((v) => lapCurto(v));
  // espelho: 'auto' (padrão) = só no tema escuro; true = sempre; false = nunca
  const espelho = d.espelho === true || (d.espelho !== false && lapEscuro(el));
  const altura = (d.altura ?? 220) - (espelho ? 0 : 44);
  const topo = 30, esp = espelho ? 44 : 0, rot = 28;
  const esq = temValor ? 40 : 14, dir = 14;
  const base = altura - esp - rot, P = base - topo;
  const passos = temValor ? lapPassos(Math.max(...serie)) : null;
  const max = temValor ? passos[passos.length - 1] : Math.max(...serie) || 1;
  const x = (i) => esq + (L - esq - dir) * (i / (n - 1));
  const y = (v) => base - (v / max) * P;
  const pts = serie.map((v, i) => [x(i), y(v)]);
  const linha = lapCurva(pts);
  const area = `${linha}L${lapR1(x(n - 1))},${base}L${lapR1(x(0))},${base}Z`;
  const iD = d.destaque === null ? -1 : d.destaque === undefined || d.destaque === 'maior' ? serie.indexOf(Math.max(...serie)) : d.destaque;
  const banda = (L - esq - dir) / (n - 1);
  const [mx, my] = iD >= 0 ? pts[iD] : [L / 2, base];

  let s = `<svg viewBox="0 0 ${L} ${altura}" width="${L}" height="${altura}" role="img" aria-label="${lapEsc(d.descricao || '')}">
  <defs>
    <linearGradient id="${id}-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color: var(--lap-area-topo)"/><stop offset="1" style="stop-color: var(--lap-area-topo); stop-opacity: 0"/></linearGradient>
    <linearGradient id="${id}-traco" x1="0" y1="0" x2="${L}" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" style="stop-color: var(--lap-serie)"/><stop offset="${lapR1(mx / L)}" style="stop-color: var(--lap-serie-clara)"/><stop offset="1" style="stop-color: var(--lap-serie)"/></linearGradient>
    <filter id="${id}-brilho" x="-5%" y="-50%" width="110%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>`;
  if (espelho) {
    s += `<linearGradient id="${id}-some" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <mask id="${id}-mascara" maskUnits="userSpaceOnUse" x="0" y="${base + rot}" width="${L}" height="${esp}"><rect x="0" y="${base + rot}" width="${L}" height="${esp}" fill="url(#${id}-some)"/></mask>`;
  }
  s += '</defs>';

  // grade: só com valor real (sem valor, só a linha de base: nada de escala fingida)
  if (temValor) {
    passos.forEach((v) => {
      const yy = lapR1(y(v)) + .5;
      if (v) s += `<line class="lap-g-grade" x1="${esq}" x2="${L}" y1="${yy}" y2="${yy}"/>`;
      s += `<text x="${esq - 10}" y="${yy + 4}" text-anchor="end">${lapEsc(lapCurto(v))}</text>`;
    });
  }
  s += `<path d="${area}" fill="url(#${id}-area)"/>
  <path d="${linha}" fill="none" style="stroke: var(--lap-serie-halo)" stroke-width="7" stroke-linecap="round" filter="url(#${id}-brilho)" class="lap-g-halo"/>
  <path d="${linha}" fill="none" stroke="url(#${id}-traco)" stroke-width="2.5" stroke-linecap="round" class="lap-g-traco"/>
  <line class="lap-g-base" x1="${temValor ? esq : 0}" x2="${L}" y1="${base + .5}" y2="${base + .5}"/>`;

  if (espelho) {
    const y0 = base + rot, k = (esp - 4) / P;
    const linhaE = lapCurva(serie.map((v, i) => [x(i), y0 + (base - y(v)) * k]));
    s += `<g mask="url(#${id}-mascara)" class="lap-g-espelho"><path d="${linhaE}" fill="none" style="stroke: var(--lap-espelho)" stroke-opacity=".3" stroke-width="1.25"/><path d="${linhaE}" fill="none" style="stroke: var(--lap-espelho-halo)" stroke-width="5" filter="url(#${id}-brilho)"/></g>`;
  }
  if (iD >= 0) {
    s += `<line class="lap-g-guia-max" x1="${lapR1(mx)}" x2="${lapR1(mx)}" y1="${lapR1(my + 8)}" y2="${base}"/>
  <circle cx="${lapR1(mx)}" cy="${lapR1(my)}" r="11" class="lap-g-anel-max"/>
  <circle cx="${lapR1(mx)}" cy="${lapR1(my)}" r="4.5" class="lap-g-ponto-max"/>
  ${d.rotuloDestaque ? `<text x="${lapR1(Math.min(L - 40, Math.max(40, mx)))}" y="${lapR1(my - 18)}" text-anchor="middle" class="lap-g-destaque-rot">${lapEsc(d.rotuloDestaque)}</text>` : ''}`;
  }
  pts.forEach(([px, py], i) => {
    const ativa = i === iD;
    const x0 = Math.max(0, px - banda / 2), w = Math.min(L, px + banda / 2) - x0;
    const dica = `${d.rotulos?.[i] ?? ''}${temValor ? ` · ${fmt(serie[i])}` : ''}${ativa && d.rotuloDestaque ? ` · ${d.rotuloDestaque}` : ''}`;
    s += `<g class="lap-g-col"><title>${lapEsc(dica)}</title>
    <rect x="${lapR1(x0)}" y="0" width="${lapR1(w)}" height="${base + rot}" fill="transparent"/>
    ${ativa ? '' : `<line class="lap-g-guia" x1="${lapR1(px)}" x2="${lapR1(px)}" y1="${lapR1(py + 6)}" y2="${base}"/><circle class="lap-g-ponto" cx="${lapR1(px)}" cy="${lapR1(py)}" r="4"/>`}
    <text x="${lapR1(px)}" y="${base + 19}" text-anchor="middle"${ativa ? ' class="lap-g-ativo"' : ''}>${lapEsc(d.rotulos?.[i] ?? '')}</text></g>`;
  });
  return s + '</svg>';
}

/* ---------- Colunas por categoria ----------
   el.innerHTML = lapColunas([
     { nome: 'Categoria A', valor: 42, cor: 'var(--cor-cat-1)' },   // a MESMA cor do menu e da tabela
     ...
   ], { formato: (v) => `${v}%`, descricao: 'Ocupação por modalidade' });
   A altura é proporcional ao MAIOR valor da lista. Sem valor por categoria, não use.
   Volta dentro de .lap-colunas-caixa, que mede a própria largura: abaixo de 600 px as colunas viram barras
   deitadas (celular, coluna lateral). Poucos registros (valores de 1 a 3): ponha o cartão ao lado da lista
   (1/3 da largura), onde ele já sai em barras deitadas, e não sozinho num cartão largo e vazio. */
function lapColunas(itens, { formato = (v) => v.toLocaleString('pt-BR'), descricao = '' } = {}) {
  const max = Math.max(...itens.map((i) => i.valor), 0) || 1;
  const valorCh = Math.max(1, ...itens.map((i) => String(formato(i.valor)).length));   // espaço do maior valor nas barras deitadas
  const lis = itens.map((it, i) => `<li class="lap-coluna" style="--cor-cat:${it.cor};--p:${(it.valor / max).toFixed(3)};--i:${i}">`
    + `<span class="lap-coluna-trilho"><span class="lap-coluna-barra"></span><strong class="lap-coluna-valor">${lapEsc(formato(it.valor))}</strong></span>`
    + `<span class="lap-coluna-nome"><span class="lap-ponto" style="--cor-cat:${it.cor}"></span><span>${lapEsc(it.nome)}</span></span></li>`).join('');
  return `<div class="lap-colunas-caixa"><ul class="lap-colunas" style="--lap-n:${itens.length};--lap-valor-ch:${valorCh}" aria-label="${lapEsc(descricao)}">${lis}</ul></div>`;
}

/* ---------- Mini-gráfico do cartão de número ----------
   Só quando o sistema tem a série daquele número (ex.: as últimas 8 semanas).
   el.innerHTML = lapMiniGrafico([12, 14, 13, 18], { descricao: 'Novos alunos nas últimas 4 semanas' }); */
function lapMiniGrafico(valores, { largura = 120, altura = 40, cor = 'var(--lap-serie)', descricao = '' } = {}) {
  if (!valores || valores.length < 2) return '';
  const id = lapUid('lap-mg');
  const mn = Math.min(...valores), mx = Math.max(...valores), faixa = mx - mn || 1;
  const pad = 4, n = valores.length;
  const pts = valores.map((v, i) => [pad + (largura - pad * 2) * (i / (n - 1)), altura - pad - ((v - mn) / faixa) * (altura - pad * 2 - 6)]);
  const linha = lapCurva(pts);
  const [ux, uy] = pts[n - 1];
  return `<svg class="lap-mini" viewBox="0 0 ${largura} ${altura}" width="${largura}" height="${altura}" role="img" aria-label="${lapEsc(descricao)}" style="--lap-mini-cor:${cor}">
  <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color: var(--lap-mini-cor); stop-opacity: .22"/><stop offset="1" style="stop-color: var(--lap-mini-cor); stop-opacity: 0"/></linearGradient></defs>
  <path d="${linha}L${lapR1(ux)},${altura}L${lapR1(pts[0][0])},${altura}Z" fill="url(#${id})"/>
  <path d="${linha}" fill="none" class="lap-mini-traco"/>
  <circle cx="${lapR1(ux)}" cy="${lapR1(uy)}" r="6" class="lap-mini-halo"/><circle cx="${lapR1(ux)}" cy="${lapR1(uy)}" r="2.5" class="lap-mini-ponto"/>
</svg>`;
}

/* ---------- Anel de progresso ----------
   lapAnel(4, 12, { tam: 44, descricao: '4 de 12 aulas' }) → SVG. Cor: --lap-anel-cor (padrão: branco no herói, série fora). */
function lapAnel(feito, total, { tam = 44, traco = 4, descricao = '' } = {}) {
  const r = (tam - traco) / 2, c = 2 * Math.PI * r, p = total > 0 ? Math.min(1, feito / total) : 0;
  return `<svg class="lap-anel" viewBox="0 0 ${tam} ${tam}" width="${tam}" height="${tam}" role="img" aria-label="${lapEsc(descricao || `${feito} de ${total}`)}">
  <circle cx="${tam / 2}" cy="${tam / 2}" r="${lapR1(r)}" class="lap-anel-trilho" stroke-width="${traco}"/>
  <circle cx="${tam / 2}" cy="${tam / 2}" r="${lapR1(r)}" class="lap-anel-feito" stroke-width="${traco}" stroke-dasharray="${lapR1(c * p)} ${lapR1(c)}" transform="rotate(-90 ${tam / 2} ${tam / 2})"/>
</svg>`;
}


// ---- trilha.js
/* trilha.js · a trilha de um item (aulas de um curso, etapas de um projeto) como uma fila reta de marcas
   (precisa do lap-base.js; estilo em capa-3d.css). Desenha só o que o sistema tem: quantas por módulo,
   quantas feitas e qual é a atual.

   el.innerHTML = lapTrilha({
     modulos: [4, 5, 3],      // quantas aulas em cada módulo (do sistema); [12] se não há módulos
     feitas: 4,               // quantas já foram concluídas (na ordem)
     atual: 5,                // a aula atual (1, 2, 3...); null se não há
     descricao: '4 de 12 aulas concluídas',
   });
   Muitas aulas para a largura (menos de 10 px entre marcas): use uma marca por módulo. */
function lapTrilha({ modulos = [], feitas = 0, atual = null, descricao = '' } = {}) {
  let n = 0, s = '';
  modulos.forEach((qtd, iM) => {
    if (iM) s += '<span class="lap-modulo-vao"></span>';
    for (let i = 0; i < qtd; i++) {
      n += 1;
      s += `<i class="${n <= feitas ? 'lap-feita' : n === atual ? 'lap-atual' : ''}"></i>`;
    }
  });
  return `<span class="lap-trilha" role="img" aria-label="${lapEsc(descricao)}">${s}</span>`;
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




export { lapAnel, lapColunas, lapCorta, lapCurto, lapCurva, lapDegraus, lapDia, lapEsc, lapEscuro, lapEsperas, lapEstadosDoDia, lapFonteDe, lapHora, lapIniciais, lapLarguraTexto, lapLigarMovimento, lapLinhaBrilho, lapLinhaDoDia, lapLinhaDoTempo, lapLugares, lapMapaConversa, lapMin, lapMiniGrafico, lapMontar, lapPassos, lapPreviaViva, lapPrimeiroNome, lapR1, lapRecursos, lapTrilha, lapUid };
