/* Statistiche pallavolo - interfaccia */
const FOND = [
  ['battuta', 'Battuta'], ['ricezione', 'Ricezione'], ['difesa', 'Difesa'], ['attacco', 'Attacco'],
  ['alzate', 'Alzate'], ['muro', 'Muro'], ['copertura', 'Copertura'], ['altro', 'Altro'],
];
const FLAB = Object.fromEntries(FOND);
const PFOND = [['battuta', 'Battuta'], ['attacco', 'Attacco'], ['muro', 'Muro'], ['altro', 'Altro']];
const ND = ['nd', 'Non dettagliati'];
const PLAB = Object.fromEntries([...PFOND, ND]);
const CATEGORIE = ['U17', 'U15'];
const TIPI = ['campionato', 'amichevole', 'torneo', 'coppa'];
const STOP = new Set(['volley', 'pallavolo', 'polisportiva', 'asd', 'ssd', 'net', 'team', 'sport', 'pol.', 'a.s.d.', 'vs']);

let DB = null;
let dirty = false;
const app = document.getElementById('app');
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sgn = v => (v > 0 ? '+' : '') + v;
const r1 = v => Math.round(v * 10) / 10;
const cls = v => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } },
};

/* ---------- dati ---------- */
let VER = { db: null, gestione: null };
async function load() {
  const r = await fetch('/api/db');
  const j = await r.json();
  if (!r.ok) throw new Error(j.errore || 'Errore di lettura');
  VER.db = r.headers.get('X-Versione');
  DB = j;
}
async function save() {
  const r = await fetch('/api/db', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Versione-Base': VER.db || '' }, body: JSON.stringify(DB) });
  const j = await r.json();
  if (r.status === 409) { dirty = false; alert(j.errore); await load(); fillSeasons(); render(); return false; }
  if (!r.ok) { toast(j.errore || 'Salvataggio non riuscito', true); await load(); return false; }
  VER.db = r.headers.get('X-Versione');
  DB = j;
  aggiornaRiepilogo();
  return true;
}
/* tornando sulla finestra: se l'altro computer ha cambiato i dati (cartella sincronizzata), li ricarica */
async function controllaAggiornamenti() {
  if (dirty || !DB) return;
  try {
    const v = await (await fetch('/api/versione')).json();
    let cambiato = false;
    if (v.db && VER.db && v.db !== VER.db) { await load(); fillSeasons(); cambiato = true; }
    if (typeof GDB !== 'undefined' && GDB && v.gestione && VER.gestione && v.gestione !== VER.gestione) { await gload(true); cambiato = true; }
    if (cambiato) { toast('Dati aggiornati: sono stati modificati da un altro computer'); render(); }
  } catch { }
}
window.addEventListener('focus', controllaAggiornamenti);
document.addEventListener('visibilitychange', () => { if (!document.hidden) controllaAggiornamenti(); });
function toast(msg, err) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.className = ''), msg === '✓ Salvato' ? 1200 : 2600);
}
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const slug = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const atleta = id => DB.atlete.find(a => a.id === id) || { id, nome: id, attiva: false };
const errTot = s => Object.values(s.errori || {}).reduce((a, b) => a + b, 0);
const pt = s => typeof s.punti === 'number' ? s.punti : Object.values(s.punti || {}).reduce((a, b) => a + b, 0);
const pDet = s => typeof s.punti === 'number' ? (s.punti ? { nd: s.punti } : {}) : (s.punti || {});
const pmOf = s => pt(s) - errTot(s);
const catOf = a => a.categoria || 'U17';
const isU17 = a => catOf(a) === 'U17';
const ordCat = (a, b) => CATEGORIE.indexOf(catOf(a)) - CATEGORIE.indexOf(catOf(b)) || a.nome.localeCompare(b.nome);
const teamTot = p => {
  const st = Object.values(p.statistiche || {});
  const punti = st.reduce((a, s) => a + pt(s), 0), errori = st.reduce((a, s) => a + errTot(s), 0);
  return { punti, errori, pm: punti - errori };
};
const vinta = p => p.set_noi > p.set_loro;
const giocata = p => p.set_noi + p.set_loro > 0;
function nomeBreve(p) {
  if (p.nome_breve) return p.nome_breve;
  const w = (p.avversario || '').split(/\s+/).filter(x => x && !STOP.has(x.toLowerCase()));
  return w[0] || p.avversario;
}
const etichetta = p => nomeBreve(p) + (p.tipo === 'amichevole' ? '*' : '');
function stagioneCorrente() {
  const d = new Date(), y = d.getFullYear(), s = d.getMonth() >= 7 ? y : y - 1;
  return `${s}/${String(s + 1).slice(2)}`;
}
function stagioni() {
  const set = new Set(DB.partite.map(p => p.stagione).filter(Boolean));
  (DB.allenamenti || []).forEach(t => set.add(stagioneDi(t.data)));
  set.add(stagioneCorrente());
  return [...set].sort().reverse();
}
let SEASON = store.get('stagione', null);
const conDati = p => giocata(p) || Object.keys(p.statistiche || {}).length > 0;
const partiteGiocate = (season, am = true) => partiteDi(season, am).filter(conDati);
function partiteDi(season, conAmichevoli = true) {
  return DB.partite
    .map((p, i) => [p, i])
    .filter(([p]) => p.stagione === season && (conAmichevoli || p.tipo !== 'amichevole'))
    .sort((a, b) => (a[0].data || '').localeCompare(b[0].data || '') || a[1] - b[1])
    .map(([p]) => p);
}

function aggrega(partite) {
  const A = {};
  partite.forEach((p, gi) => {
    for (const [id, s] of Object.entries(p.statistiche || {})) {
      const a = A[id] ||= { id, gare: 0, punti: 0, errori: 0, err: {}, errGare: {}, pf: {}, perGara: [] };
      a.gare++; a.punti += pt(s); a.errori += errTot(s);
      for (const [f, n] of Object.entries(pDet(s))) a.pf[f] = (a.pf[f] || 0) + n;
      for (const [f, n] of Object.entries(s.errori || {})) { a.err[f] = (a.err[f] || 0) + n; a.errGare[f] = (a.errGare[f] || 0) + 1; }
      a.perGara[gi] = s;
    }
  });
  for (const a of Object.values(A)) { a.pm = a.punti - a.errori; a.media = a.pm / a.gare; }
  return A;
}
/* Fondamentale con più errori; a parità vince quello sbagliato in più partite. Restituisce [priorità, poi] */
function priorita(a) {
  const list = Object.keys(a.err).filter(f => f !== 'altro' && a.err[f] > 0)
    .map(f => [f, a.err[f], a.errGare[f]]).sort((x, y) => y[1] - x[1] || y[2] - x[2]);
  if (!list.length) return [[], []];
  const same = (x, y) => x[1] === y[1] && x[2] === y[2];
  const first = list.filter(x => same(x, list[0]));
  const rest = list.filter(x => !same(x, list[0]));
  const second = rest.length ? rest.filter(x => same(x, rest[0])) : [];
  return [first.map(x => x[0]), second.map(x => x[0])];
}
const elenco = fs => {
  const l = fs.map((f, i) => i ? FLAB[f].toLowerCase() : FLAB[f]);
  return l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l.at(-1) : (l[0] || '—');
};

/* ---------- routing ---------- */
const routes = [
  [/^#\/partite$/, viewPartite],
  [/^#\/partita\/nuova$/, () => viewEditor(null)],
  [/^#\/partita\/([^/]+)\/modifica$/, viewEditor],
  [/^#\/partita\/([^/]+)$/, viewTabellino],
  [/^#\/stagione$/, viewStagione],
  [/^#\/atlete$/, viewAtlete],
  [/^#\/atleta\/([^/]+)$/, viewAtleta],
  [/^#\/report$/, viewReport],
  [/^#\/allenamenti$/, viewAllenamenti],
  [/^#\/allenamento\/nuovo$/, () => viewAllenamentoEditor(null)],
  [/^#\/allenamento\/([^/]+)$/, viewAllenamentoEditor],
  [/^#\/importa$/, viewImporta],
  [/^#\/importa\/allenamenti$/, viewImportaAllenamenti],
  [/^#\/modelli$/, viewModelli],
  [/^#\/convoca\/nuova$/, () => viewConvoca(null)],
  [/^#\/convoca\/([^/]+)$/, viewConvoca],
  [/^#\/foglio\/([^/]+)$/, viewFoglio],
  [/^#\/scheda\/([^/]+)$/, viewScheda],
  [/^#\/schede$/, viewSchede],
];
let lastHash = location.hash;
let RESTA_QUI = null;  /* posizione da mantenere dopo un salvataggio */
function render() {
  document.getElementById('page-style')?.remove();
  const h = location.hash || '#/partite';
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) {
      const g = h.startsWith('#/g');
      document.body.dataset.area = g ? 'g' : 's';
      $$('.aree a').forEach(a => a.classList.toggle('on', a.dataset.area === (g ? 'g' : 's')));
      if (g) $$('.nav-g a').forEach(a => { const k = a.dataset.gnav; a.classList.toggle('on', k ? h.startsWith('#/g/' + k) : (h === '#/g' || h === '#/g/')); });
      $$('.nav-s a').forEach(a => a.classList.toggle('on', h.startsWith('#/' + a.dataset.nav) || (a.dataset.nav === 'partite' && h.startsWith('#/partita')) || (a.dataset.nav === 'atlete' && h.startsWith('#/atleta')) || (a.dataset.nav === 'allenamenti' && h.startsWith('#/allenamento')) || (a.dataset.nav === 'importa' && h.startsWith('#/modelli')) || (a.dataset.nav === 'partite' && (h.startsWith('#/convoca') || h.startsWith('#/foglio'))) || (a.dataset.nav === 'atlete' && h.startsWith('#/scheda/')) || (a.dataset.nav === 'report' && h.startsWith('#/schede'))));
      const y = RESTA_QUI; RESTA_QUI = null;
      const r = fn(m[1]);
      if (y === null) window.scrollTo(0, 0);
      else Promise.resolve(r).then(() => window.scrollTo(0, y));
      return;
    }
  }
  location.hash = '#/partite';
}
window.addEventListener('hashchange', () => {
  if (dirty && !confirm('Ci sono modifiche non salvate. Uscire senza salvare?')) {
    history.replaceState(null, '', lastHash); return;
  }
  dirty = false; lastHash = location.hash; render();
});
window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

function fillSeasons() {
  const sel = $('#stagione'), list = stagioni();
  if (!SEASON || !list.includes(SEASON)) SEASON = list.find(s => DB.partite.some(p => p.stagione === s)) || list[0];
  sel.innerHTML = list.map(s => `<option ${s === SEASON ? 'selected' : ''}>${esc(s)}</option>`).join('');
  sel.onchange = () => { SEASON = sel.value; store.set('stagione', SEASON); render(); };
  document.title = (DB.squadra || 'Statistiche') + ' · Statistiche';
}

/* ---------- componenti ---------- */

const kpi = (l, v, c = '', s = '') => `<div class="kpi"><div class="l">${l}</div><div><div class="v ${c}">${v}</div>${s ? `<div class="s" title="${s}">${s}</div>` : ''}</div></div>`;
const risultato = p => giocata(p) ? `<span class="pill ${vinta(p) ? 'win' : 'loss'}">${vinta(p) ? 'Vinta' : 'Persa'} ${p.set_noi}-${p.set_loro}</span>` : '<span class="pill tag">Da giocare</span>';
const legenda = items => `<div class="legend">${items.map(([c, l, t]) => `<span><i class="${t || ''}" style="${t === 'hatch' ? '' : 'background:' + c}"></i>${l}</span>`).join('')}</div>`;
function sortable(table, rows, cols, rowHtml, initial) {
  let key = initial?.[0], dir = initial?.[1] ?? -1;
  const draw = () => {
    const r = [...rows];
    if (key) r.sort((a, b) => { const x = cols[key](a), y = cols[key](b); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir; });
    table.tBodies[0].innerHTML = r.map(rowHtml).join('');
    $$('th.sort', table).forEach(th => th.dataset.arrow = th.dataset.k === key ? (dir > 0 ? ' ▲' : ' ▼') : '');
    $$('th.sort', table).forEach(th => th.textContent = th.dataset.t + (th.dataset.arrow || ''));
  };
  $$('th.sort', table).forEach(th => {
    th.dataset.t = th.textContent;
    th.onclick = () => { if (key === th.dataset.k) dir = -dir; else { key = th.dataset.k; dir = th.dataset.k === 'nome' ? 1 : -1; } draw(); };
  });
  draw();
}

/* ---------- Partite ---------- */
function viewPartite() {
  const ps = partiteDi(SEASON);
  const v = ps.filter(p => giocata(p) && vinta(p)).length, l = ps.filter(p => giocata(p) && !vinta(p)).length, dg = ps.filter(p => !conDati(p)).length;
  app.innerHTML = `
  <div class="head"><div class="grow"><h1>Partite</h1><div class="muted">Stagione ${esc(SEASON)} · ${ps.length} partite · ${v} vinte, ${l} perse${dg ? ` · ${dg} da giocare` : ''}</div></div>
    <a class="btn" href="#/convoca/nuova">+ Convoca partita</a><button class="primary" onclick="location.hash='#/partita/nuova'">+ Inserisci partita</button></div>
  ${avvisoCertificati()}
  <div class="card">${ps.length ? `<div class="tablewrap"><table>
    <thead><tr><th>#</th><th>Data</th><th class="name">Avversario</th><th>Dove</th><th>Tipo</th><th>Risultato</th><th>Punti</th><th>Errori punto</th><th>+/- squadra</th><th>Convocate</th><th>In campo</th><th></th></tr></thead>
    <tbody>${ps.map((p, i) => { const t = teamTot(p); return `<tr class="click" onclick="location.hash='#/partita/${p.id}'">
      <td class="muted">${p.giornata ? esc(p.giornata) + 'ª' : i + 1}</td><td>${p.data ? new Date(p.data).toLocaleDateString('it-IT') : '<span class="muted">—</span>'}</td>
      <td class="name">${esc(p.avversario)}</td><td>${p.casa ? 'Casa' : 'Trasferta'}</td><td><span class="pill tag">${esc(p.tipo)}</span></td>
      <td>${risultato(p)}</td>${conDati(p) ? `<td>${t.punti}</td><td>${t.errori}</td><td class="${cls(t.pm)}">${sgn(t.pm)}</td>` : '<td colspan="3" class="muted">—</td>'}
      <td>${p.convocate?.length || '<span class="muted">—</span>'}</td><td>${Object.keys(p.statistiche || {}).length || ''}</td>
      <td>${conDati(p) ? `<button class="small" onclick="event.stopPropagation();location.hash='#/partita/${p.id}/modifica'">Modifica</button>`
        : `<button class="small" onclick="event.stopPropagation();location.hash='#/foglio/${p.id}'">Foglio</button> <button class="small" onclick="event.stopPropagation();location.hash='#/partita/${p.id}/modifica'">Inserisci dati</button>`}</td></tr>`; }).join('')}</tbody></table></div>`
      : `<div class="empty">Nessuna partita in questa stagione.<br><br><button class="primary" onclick="location.hash='#/partita/nuova'">Inserisci la prima partita</button></div>`}</div>`;
}

/* ---------- Inserimento / modifica partita ---------- */
const MAX_SET = 5;
const statVuota = () => ({ punti: {}, errori: {} });
function sommaSet(sets) {
  const T = {};
  for (const st of sets) for (const [id, s] of Object.entries(st.statistiche || {})) {
    const t = T[id] ||= statVuota();
    for (const [k, n] of Object.entries(pDet(s))) t.punti[k] = (t.punti[k] || 0) + n;
    for (const [k, n] of Object.entries(s.errori || {})) t.errori[k] = (t.errori[k] || 0) + n;
  }
  return T;
}
const setGiocati = sets => sets.filter(st => st.noi || st.loro || Object.keys(st.statistiche || {}).length);

function viewEditor(id) {
  const orig = id ? DB.partite.find(p => p.id === id) : null;
  if (id && !orig) { app.innerHTML = '<div class="empty">Partita non trovata.</div>'; return; }
  const p = orig ? JSON.parse(JSON.stringify(orig)) : {
    id: uid('p'), stagione: SEASON, data: new Date().toISOString().slice(0, 10), giornata: '', tipo: 'campionato',
    avversario: '', nome_breve: '', casa: true, set_noi: 0, set_loro: 0, note: '', statistiche: {},
  };
  const nuove = [];
  let avvisi = [];
  if (IMPORT?.tipo === 'partita' && (!orig || !conDati(orig))) {
    const r = applicaImportPartita(IMPORT, p); nuove.push(...r.nuove); avvisi = r.avvisi;
    if (orig) avvisi.unshift(`I dati sono stati inseriti nella partita già convocata contro <b>${esc(orig.avversario)}</b>.`);
    IMPORT = null;
  }
  const conv = p.convocate || [];
  const vergine = !orig || !conDati(orig);              // nessun dato ancora inserito: si può scegliere la modalità
  let perSet = p.set?.length ? true : (vergine && !Object.keys(p.statistiche).length ? store.get('modo-set', true) : false);
  const preIn = () => Object.fromEntries(conv.filter(x => DB.atlete.some(a => a.id === x)).map(x => [x, statVuota()]));
  let sets = p.set?.length ? p.set : [{ noi: 0, loro: 0, statistiche: Object.keys(p.statistiche).length ? p.statistiche : preIn() }];
  if (!perSet && !Object.keys(p.statistiche).length && conv.length) p.statistiche = preIn();
  let cur = 0;
  let tutteRighe = !conv.length;
  const src = () => cur === 'tot' ? sommaSet(sets) : perSet ? sets[cur].statistiche : p.statistiche;
  const tuttiId = () => new Set(perSet ? sets.flatMap(st => Object.keys(st.statistiche)) : Object.keys(p.statistiche));
  const righe = () => { const ids = tuttiId(); return [...DB.atlete, ...nuove].filter(a => ids.has(a.id) || conv.includes(a.id) || nuove.includes(a) || (tutteRighe && a.attiva)).sort(ordCat); };
  const cell = (a, k) => { const s = src()[a.id]; if (!s) return ''; const v = k.startsWith('p_') ? pDet(s)[k.slice(2)] : s.errori?.[k]; return v ? v : ''; };
  const PCOLS = !perSet && Object.values(p.statistiche).some(s => pDet(s).nd) ? [...PFOND, ND] : PFOND;

  app.innerHTML = `
  <div class="head"><div class="grow"><h1>${orig && conDati(orig) ? 'Modifica partita' : orig ? 'Inserisci la partita' : 'Nuova partita'}</h1>
    <div class="muted">Spunta chi è sceso in campo e scrivi punti ed errori. Errori punto e +/- si calcolano da soli.</div></div></div>
  ${conv.length && vergine && !avvisi.length ? `<div class="card alert"><h3>Convocate già spuntate</h3>Le ${conv.length} convocate sono segnate "In campo"${perSet ? ' nel 1° set; ogni nuovo set parte con le stesse spunte del set precedente' : ''}: togli la spunta a chi non è entrata.</div>` : ''}
  ${avvisi.length ? `<div class="card alert"><h3>Dati importati: controllali prima di salvare</h3><ul style="margin:4px 0 0;padding-left:18px">${avvisi.map(x => `<li>${x}</li>`).join('')}</ul></div>` : ''}
  <div class="card"><h2>Partita</h2><div class="form" id="meta">
    <label>Avversario *<input name="avversario" value="${esc(p.avversario)}" placeholder="Net Volley Cinisello" required></label>
    <label>Nome breve nei grafici<input name="nome_breve" value="${esc(p.nome_breve || '')}" placeholder="${esc(nomeBreve(p) || 'Cinisello')}"></label>
    <label>Data<input type="date" name="data" value="${esc(p.data || '')}"></label>
    <label>Giornata<input name="giornata" value="${esc(p.giornata || '')}" placeholder="1"></label>
    <label>Tipo<select name="tipo">${TIPI.map(t => `<option ${t === p.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Dove<select name="casa"><option value="1" ${p.casa ? 'selected' : ''}>Casa</option><option value="0" ${p.casa ? '' : 'selected'}>Trasferta</option></select></label>
    <label>Set vinti da noi<input type="number" min="0" max="5" name="set_noi" value="${p.set_noi}"></label>
    <label>Set vinti da loro<input type="number" min="0" max="5" name="set_loro" value="${p.set_loro}"></label>
    <label>Stagione<input name="stagione" value="${esc(p.stagione)}" list="stagioni"><datalist id="stagioni">${stagioni().map(s => `<option>${esc(s)}</option>`).join('')}</datalist></label>
    <label class="wide">Note<textarea name="note" rows="2">${esc(p.note || '')}</textarea></label>
    <label class="wide">Da riprendere al prossimo allenamento<textarea name="note_allenamento" rows="3" placeholder="Es. ricezione sulle battute flottanti, coperture in attacco, Stella più aggressiva in battuta…">${esc(p.note_allenamento || '')}</textarea></label>
  </div><div class="muted" id="set-hint" style="font-size:12px;margin-top:8px"></div></div>
  <div class="card"><div class="bar" style="margin-bottom:10px"><h2 style="margin:0;flex:1">Statistiche atlete</h2>
    ${vergine ? `<div class="seg" id="modo"><button type="button" data-m="set">Per set</button><button type="button" data-m="tot">Solo totale partita</button></div>` : ''}
    <input id="nuova-atleta" placeholder="Nome nuova atleta" style="width:170px"><select id="nuova-cat">${CATEGORIE.map(c => `<option>${c}</option>`).join('')}</select><button id="add-atleta">+ Aggiungi atleta</button>${conv.length ? '<button id="tutte-righe">Mostra anche le non convocate</button>' : ''}</div>
    <div id="setbar"></div>
    <div class="tablewrap"><table class="entry" id="grid"><thead>
      <tr><th></th><th class="name"></th><th class="grp gp" colspan="${PCOLS.length}">Punti per fondamentale</th><th class="grp ge" colspan="${FOND.length}">Errori per fondamentale</th><th colspan="3"></th></tr>
      <tr><th title="In campo">In campo</th><th class="name">Atleta</th>${PCOLS.map(f => `<th class="gp">${f[1]}</th>`).join('')}${FOND.map(f => `<th class="ge">${f[1]}</th>`).join('')}<th>Punti</th><th>Errori punto</th><th>+/-</th></tr>
    </thead><tbody></tbody><tfoot></tfoot></table></div>
    <div class="muted" style="font-size:12px;margin-top:8px">Invio passa all'atleta sotto. "Altro" è per i punti o gli errori che non sai a quale fondamentale assegnare.${PCOLS.length > PFOND.length ? ' "Non dettagliati" sono i punti delle partite inserite prima della divisione per fondamentale: se vuoi, spostali nelle colonne giuste.' : ''}${!vergine && !perSet ? ' Questa partita è stata inserita come totale partita: l\'inserimento per set vale per le partite nuove.' : ''}</div>
  </div>
  <div class="sticky-actions">
    ${orig ? '<button class="danger" id="del" style="margin-right:auto">Elimina partita</button>' : ''}
    <button onclick="history.back()">Annulla</button><button class="primary" id="save">Salva partita</button></div>`;

  const grid = $('#grid');
  const readRow = tr => {
    const v = k => { const n = parseInt($(`input[data-k="${k}"]`, tr).value, 10); return isNaN(n) || n < 0 ? 0 : n; };
    const errori = {}; FOND.forEach(([k]) => { if (v(k)) errori[k] = v(k); });
    const punti = {}; PCOLS.forEach(([k]) => { if (v('p_' + k)) punti[k] = v('p_' + k); });
    return { punti, errori };
  };
  /* salva nella struttura dati quello che c'è nella griglia (set corrente o totale partita) */
  const snap = () => {
    if (cur === 'tot') return;
    const o = {}; $$('tbody tr', grid).forEach(tr => { if ($('.play', tr).checked) o[tr.dataset.id] = readRow(tr); });
    if (perSet) { sets[cur].statistiche = o; const n = $('#s-noi'), l = $('#s-loro'); if (n) { sets[cur].noi = num(n.value); sets[cur].loro = num(l.value); } }
    else p.statistiche = o;
  };
  const hint = () => {
    const el = $('#set-hint'), f = $('#meta');
    if (!perSet) { el.textContent = ''; return; }
    const g = setGiocati(sets);
    if (g.length && g.every(st => st.noi !== st.loro)) {
      f.querySelector('[name=set_noi]').value = g.filter(st => st.noi > st.loro).length;
      f.querySelector('[name=set_loro]').value = g.filter(st => st.loro > st.noi).length;
      el.textContent = 'Set vinti e persi calcolati dai punteggi dei set: ' + g.map(st => `${st.noi}-${st.loro}`).join(', ');
    } else el.textContent = 'Inserisci il punteggio di ogni set: set vinti e persi si calcolano da soli.';
  };
  const drawBar = () => {
    if ($('#modo')) $$('#modo button').forEach(b => b.className = (b.dataset.m === 'set') === perSet ? 'on' : '');
    const bar = $('#setbar');
    if (!perSet) { bar.innerHTML = ''; return; }
    const tab = (k, l) => `<button type="button" class="${cur === k ? 'on' : ''}" data-t="${k}">${l}</button>`;
    bar.innerHTML = `<div class="setbar"><div class="tabs">${sets.map((st, i) => tab(i, `Set ${i + 1}${st.noi || st.loro ? ` <small>${st.noi}-${st.loro}</small>` : ''}`)).join('')}
      ${sets.length < MAX_SET ? '<button type="button" id="add-set">+ Set</button>' : ''}${tab('tot', 'Totale partita')}</div>
      ${cur === 'tot' ? '<span class="muted">Somma dei set (sola lettura): per correggere, apri il set.</span>'
        : `<label class="check">Punteggio ${cur + 1}° set: noi <input type="number" id="s-noi" min="0" value="${sets[cur].noi || ''}" style="width:64px"> loro <input type="number" id="s-loro" min="0" value="${sets[cur].loro || ''}" style="width:64px"></label>
           ${sets.length > 1 ? '<button type="button" class="small danger" id="del-set">Elimina questo set</button>' : ''}`}</div>`;
    $$('.tabs [data-t]', bar).forEach(b => b.onclick = () => { snap(); cur = b.dataset.t === 'tot' ? 'tot' : +b.dataset.t; drawBar(); drawRows(); });
    if ($('#add-set')) $('#add-set').onclick = () => {
      snap(); const prev = sets[sets.length - 1];
      sets.push({ noi: 0, loro: 0, statistiche: Object.fromEntries(Object.keys(prev.statistiche).map(k => [k, statVuota()])) });
      cur = sets.length - 1; dirty = true; drawBar(); drawRows();
    };
    if ($('#del-set')) $('#del-set').onclick = () => {
      if (!confirm(`Eliminare il ${cur + 1}° set e i suoi dati?`)) return;
      sets.splice(cur, 1); cur = Math.min(cur, sets.length - 1); dirty = true; drawBar(); drawRows(); hint();
    };
    ['#s-noi', '#s-loro'].forEach(sel => { const el = $(sel); if (el) el.oninput = () => { dirty = true; sets[cur].noi = num($('#s-noi').value); sets[cur].loro = num($('#s-loro').value); hint(); }; });
  };
  const drawRows = () => {
    const S = src(), ro = cur === 'tot';
    grid.tBodies[0].innerHTML = righe().map(a => {
      const on = !!S[a.id];
      return `<tr data-id="${a.id}" class="${on ? '' : 'notplay'}">
        <td><input type="checkbox" class="play" ${on ? 'checked' : ''} ${ro ? 'disabled' : ''} aria-label="${esc(a.nome)} in campo"></td>
        <td class="name">${esc(a.nome)} ${catTag(catOf(a))}${conv.length && !conv.includes(a.id) ? ' <span class="muted">(non convocata)</span>' : ''}${a.attiva ? '' : ' <span class="muted">(non attiva)</span>'}</td>
        ${PCOLS.map(([k]) => `<td class="gp"><input type="number" min="0" data-k="p_${k}" value="${cell(a, 'p_' + k)}" ${ro ? 'disabled' : ''}></td>`).join('')}
        ${FOND.map(([k]) => `<td><input type="number" min="0" data-k="${k}" value="${cell(a, k)}" ${ro ? 'disabled' : ''}></td>`).join('')}
        <td class="calc pt"></td><td class="calc ep"></td><td class="calc pm"></td></tr>`;
    }).join('');
    recalc();
  };
  function recalc() {
    let T = { punti: 0, e: {}, p: {}, ep: 0 };
    $$('tbody tr', grid).forEach(tr => {
      const on = $('.play', tr).checked, s = readRow(tr), ep = errTot(s), pp = pt(s), pm = pp - ep;
      tr.classList.toggle('notplay', !on);
      $('.pt', tr).textContent = on ? pp : '';
      $('.ep', tr).textContent = on ? ep : '';
      $('.pm', tr).innerHTML = on ? `<span class="${cls(pm)}">${sgn(pm)}</span>` : '';
      if (on) { T.punti += pp; T.ep += ep; for (const [k, n] of Object.entries(s.errori)) T.e[k] = (T.e[k] || 0) + n; for (const [k, n] of Object.entries(s.punti)) T.p[k] = (T.p[k] || 0) + n; }
    });
    const lab = !perSet ? 'Squadra' : cur === 'tot' ? 'Squadra · partita' : `Squadra · ${cur + 1}° set`;
    grid.tFoot.innerHTML = `<tr class="tot"><td></td><td class="name">${lab}</td>${PCOLS.map(([k]) => `<td>${T.p[k] || ''}</td>`).join('')}${FOND.map(([k]) => `<td>${T.e[k] || ''}</td>`).join('')}<td>${T.punti}</td><td>${T.ep}</td><td class="${cls(T.punti - T.ep)}">${sgn(T.punti - T.ep)}</td></tr>`;
  }
  grid.addEventListener('input', e => {
    dirty = true;
    const tr = e.target.closest('tr');
    if (e.target.type === 'number' && e.target.value !== '' && !$('.play', tr).checked) $('.play', tr).checked = true;
    recalc();
  });
  grid.addEventListener('change', () => { dirty = true; recalc(); });
  grid.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.target.type !== 'number') return;
    e.preventDefault();
    const tr = e.target.closest('tr'), next = e.shiftKey ? tr.previousElementSibling : tr.nextElementSibling;
    const inp = next && $(`input[data-k="${e.target.dataset.k}"]`, next);
    if (inp) { inp.focus(); inp.select(); }
  });
  grid.addEventListener('focusin', e => { if (e.target.type === 'number') e.target.select(); });
  $('#meta').addEventListener('input', () => (dirty = true));
  if ($('#modo')) $$('#modo button').forEach(b => b.onclick = () => {
    const vuole = b.dataset.m === 'set'; if (vuole === perSet) return;
    snap();
    if (vuole) { sets = [{ noi: 0, loro: 0, statistiche: p.statistiche }]; cur = 0; }
    else {
      if (setGiocati(sets).length > 1 && !confirm('I set verranno uniti in un unico totale partita. Continuare?')) return;
      p.statistiche = sommaSet(sets); cur = 0;
    }
    perSet = vuole; store.set('modo-set', vuole); dirty = true; drawBar(); drawRows(); hint();
  });
  $('#add-atleta').onclick = () => {
    const nome = $('#nuova-atleta').value.trim();
    if (!nome) { toast('Scrivi prima il nome', true); return; }
    if ([...DB.atlete, ...nuove].some(a => a.nome.toLowerCase() === nome.toLowerCase())) { toast('Esiste già un\'atleta con questo nome', true); return; }
    if (cur === 'tot') { cur = sets.length - 1; }
    snap();
    let id = slug(nome) || uid('a'); if (DB.atlete.some(a => a.id === id)) id = uid('a');
    nuove.push({ id, nome, nome_completo: '', attiva: true, categoria: $('#nuova-cat').value, scadenza_certificato: null });
    src()[id] = statVuota();
    $('#nuova-atleta').value = ''; dirty = true; drawBar(); drawRows();
  };
  $('#nuova-atleta').addEventListener('keydown', e => { if (e.key === 'Enter') $('#add-atleta').click(); });
  if ($('#tutte-righe')) $('#tutte-righe').onclick = e => { snap(); tutteRighe = true; e.target.remove(); drawRows(); };
  drawBar(); drawRows(); hint();
  if (avvisi.length) dirty = true;

  $('#save').onclick = async () => {
    snap();
    const f = $('#meta'), val = n => f.querySelector(`[name=${n}]`).value.trim();
    if (!val('avversario')) { toast('Inserisci l\'avversario', true); f.querySelector('[name=avversario]').focus(); return; }
    const out = {
      ...p, avversario: val('avversario'), nome_breve: val('nome_breve'), data: val('data') || null, giornata: val('giornata'),
      tipo: val('tipo'), casa: val('casa') === '1', set_noi: parseInt(val('set_noi'), 10) || 0, set_loro: parseInt(val('set_loro'), 10) || 0,
      stagione: val('stagione') || SEASON, note: val('note'), note_allenamento: val('note_allenamento'),
    };
    if (!out.note_allenamento) delete out.note_allenamento;
    else if (!out.data) { toast('Per far ricomparire le note al prossimo allenamento serve la data della partita', true); f.querySelector('[name=data]').focus(); return; }
    if (perSet) {
      const g = setGiocati(sets);
      if (!g.length) { toast('Inserisci almeno un set', true); return; }
      out.set = g; out.statistiche = sommaSet(g);
    } else { delete out.set; out.statistiche = p.statistiche; }
    const backup = JSON.parse(JSON.stringify(DB));
    DB.atlete.push(...nuove.filter(a => out.statistiche[a.id]));
    const i = DB.partite.findIndex(x => x.id === out.id);
    if (i >= 0) DB.partite[i] = out; else DB.partite.push(out);
    if (await save()) {
      dirty = false; SEASON = out.stagione; store.set('stagione', SEASON); fillSeasons();
      toast('Partita salvata'); location.hash = '#/partita/' + out.id;
    }
  };
  if (orig) $('#del').onclick = async () => {
    if (!confirm(`Eliminare la partita contro ${orig.avversario}? Non si può annullare (resta solo nei backup).`)) return;
    DB.partite = DB.partite.filter(x => x.id !== orig.id);
    if (await save()) { dirty = false; toast('Partita eliminata'); location.hash = '#/partite'; }
  };
}

/* ---------- Tabellino partita ---------- */
function viewTabellino(id) {
  const p = DB.partite.find(x => x.id === id);
  if (!p) { app.innerHTML = '<div class="empty">Partita non trovata.</div>'; return; }
  const titolo = `<div class="muted">${p.giornata ? esc(p.giornata) + 'ª giornata · ' : ''}${esc(p.tipo)} · ${p.casa ? 'in casa' : 'in trasferta'}${p.data ? ' · ' + new Date(p.data + 'T00:00:00').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''}</div>
    <h1>${p.casa ? esc(DB.squadra) + ' – ' + esc(p.avversario) : esc(p.avversario) + ' – ' + esc(DB.squadra)}</h1>`;
  const convHtml = () => {
    if (!p.convocate?.length) return '';
    const L = DB.atlete.filter(a => p.convocate.includes(a.id)).sort(ordCat);
    return `<div class="card"><h2>Convocate (${L.length})</h2><div class="chips">${L.map(a => `<span class="chip ${p.statistiche?.[a.id] || !conDati(p) ? 'on' : ''}">${esc(a.nome)} ${catTag(catOf(a))}</span>`).join('')}</div>
      ${conDati(p) ? `<div class="muted" style="font-size:12px;margin-top:8px">In evidenza chi è scesa in campo.${L.filter(a => !p.statistiche?.[a.id]).length ? ' Non entrate: ' + L.filter(a => !p.statistiche?.[a.id]).map(a => esc(a.nome)).join(', ') + '.' : ''}</div>` : ''}</div>`;
  };
  if (!conDati(p)) {
    app.innerHTML = `<div class="head"><div class="grow">${titolo}<div><span class="pill tag">Da giocare</span></div></div>
      <a class="btn" href="#/convoca/${p.id}">Modifica convocazione</a><a class="btn" href="#/foglio/${p.id}">Foglio partita</a>
      <button class="primary" onclick="location.hash='#/partita/${p.id}/modifica'">Inserisci risultato e statistiche</button></div>
      ${p.convocate?.length ? convHtml() : `<div class="card empty">Nessuna convocata. <a href="#/convoca/${p.id}">Fai la convocazione</a></div>`}`;
    return;
  }
  const hasSet = p.set?.length > 0;
  let vista = hasSet ? (TSET[p.id] ?? 'tot') : 'tot';
  if (vista !== 'tot' && !p.set[vista]) vista = 'tot';
  const S = vista === 'tot' ? p.statistiche : p.set[vista].statistiche;
  const t = teamTot({ statistiche: S });
  const cat = store.get('cat', 'Tutte');
  const rows = Object.entries(S).filter(([aid]) => inCat(aid, cat))
    .map(([aid, s]) => ({ id: aid, nome: atleta(aid).nome, cat: catOf(atleta(aid)), punti: pt(s), ep: errTot(s), pm: pmOf(s), e: s.errori || {}, pf: pDet(s) }));
  const usedE = FOND.filter(([k]) => rows.some(r => r.e[k]));
  const usedP = [...PFOND, ND].filter(([k]) => rows.some(r => r.pf[k]));
  const maxE = Math.max(1, ...rows.flatMap(r => usedE.map(([k]) => r.e[k] || 0)));
  const maxP = Math.max(1, ...rows.flatMap(r => usedP.map(([k]) => r.pf[k] || 0)));
  const heat = (n, max, c) => n ? `background:color-mix(in srgb, var(${c}) ${Math.round(12 + 50 * n / max)}%, transparent)` : '';
  const sum = (f, k) => rows.reduce((x, r) => x + (r[f][k] || 0), 0);
  const tr = { punti: rows.reduce((x, r) => x + r.punti, 0), ep: rows.reduce((x, r) => x + r.ep, 0) }; tr.pm = tr.punti - tr.ep;
  app.innerHTML = `
  <div class="head"><div class="grow"><div class="muted">${p.giornata ? esc(p.giornata) + 'ª giornata · ' : ''}${esc(p.tipo)} · ${p.casa ? 'in casa' : 'in trasferta'}${p.data ? ' · ' + new Date(p.data).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''}</div>
    <h1>${p.casa ? esc(DB.squadra) + ' – ' + esc(p.avversario) : esc(p.avversario) + ' – ' + esc(DB.squadra)}</h1><div>${risultato(p)}</div></div>
    ${selCat()}<button onclick="location.hash='#/partita/${p.id}/modifica'">Modifica</button><button onclick="window.print()">Stampa</button></div>
  ${hasSet ? `<div class="setbar noprint"><span class="muted">Mostra:</span><div class="tabs">${[['tot', 'Tutta la partita'], ...p.set.map((st, i) => [i, `${i + 1}° set <small>${st.noi}-${st.loro}</small>`])].map(([k, l]) => `<button type="button" data-v="${k}" class="${vista === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>` : ''}
  <div class="kpis">${kpi('Punti fatti' + (vista !== 'tot' ? ` · ${vista + 1}° set` : ''), t.punti)}${kpi('Errori punto', t.errori)}${kpi('+/- squadra', sgn(t.pm), cls(t.pm))}${kpi('Atlete in campo', Object.keys(S).length)}</div>
  ${hasSet && vista === 'tot' ? tabellaSet(p) + atleteSetPerSet(p, cat) : ''}
  ${p.note ? `<div class="card"><h3>Note</h3>${esc(p.note)}</div>` : ''}
  ${p.note_allenamento ? `<div class="card ripresa"><h3>Da riprendere al prossimo allenamento</h3>${esc(p.note_allenamento).replace(/\n/g, '<br>')}
    <div class="muted" style="font-size:12px;margin-top:6px">${(() => { const t = primoAllenamentoDopo(p); return t ? `Mostrata nell'allenamento del ${dataLunga(t.data)}.` : 'Comparirà nel prossimo allenamento che registri.'; })()}</div></div>` : ''}
  <div class="card"><h2>Tabellino${cat !== 'Tutte' ? ' · solo ' + cat : ''}</h2><div class="tablewrap"><table id="tab"><thead>
    <tr><th colspan="4"></th>${usedP.length ? `<th class="grp gp" colspan="${usedP.length}">Punti</th>` : ''}${usedE.length ? `<th class="grp ge" colspan="${usedE.length}">Errori</th>` : ''}</tr><tr>
    <th class="name sort" data-k="nome">Atleta</th><th class="sort" data-k="punti">Punti</th><th class="sort" data-k="ep">Errori punto</th><th class="sort" data-k="pm">+/-</th>
    ${usedP.map(([k, l]) => `<th class="sort gp" data-k="p_${k}">${k === 'nd' ? 'Non dett.' : l}</th>`).join('')}
    ${usedE.map(([k, l]) => `<th class="sort ge" data-k="${k}">${l}</th>`).join('')}</tr></thead><tbody></tbody>
    <tfoot><tr class="tot"><td class="name">${cat === 'Tutte' ? 'Squadra' : 'Totale ' + cat}</td><td>${tr.punti}</td><td>${tr.ep}</td><td class="${cls(tr.pm)}">${sgn(tr.pm)}</td>
      ${usedP.map(([k]) => `<td>${sum('pf', k)}</td>`).join('')}${usedE.map(([k]) => `<td>${sum('e', k)}</td>`).join('')}</tr></tfoot></table></div>
    <div class="muted" style="font-size:12px;margin-top:8px">Clicca sulle intestazioni per ordinare. Verde più scuro = più punti, rosso più scuro = più errori.</div></div>
  <div class="grid2">
    <div class="card"><h2>+/- per atleta</h2>${Charts.barH([...rows].sort((a, b) => b.pm - a.pm).map(r => ({ label: r.nome, value: r.pm })))}</div>
    <div class="card"><h2>Punti ed errori per fondamentale</h2>${graficoFondamentali(Object.fromEntries(usedP.map(([k]) => [k, sum('pf', k)])), Object.fromEntries(usedE.map(([k]) => [k, sum('e', k)])))}</div>
  </div><div style="height:18px"></div>${convHtml()}`;
  bindCat();
  $$('[data-v]').forEach(b => b.onclick = () => { TSET[p.id] = b.dataset.v === 'tot' ? 'tot' : +b.dataset.v; render(); });
  const cols = { nome: r => r.nome, punti: r => r.punti, ep: r => r.ep, pm: r => r.pm };
  usedE.forEach(([k]) => cols[k] = r => r.e[k] || 0);
  usedP.forEach(([k]) => cols['p_' + k] = r => r.pf[k] || 0);
  sortable($('#tab'), rows, cols, r => `<tr class="click" onclick="location.hash='#/atleta/${r.id}'"><td class="name">${esc(r.nome)} ${catTag(r.cat)}</td><td>${r.punti}</td><td>${r.ep}</td><td class="${cls(r.pm)}">${sgn(r.pm)}</td>
    ${usedP.map(([k]) => `<td style="${heat(r.pf[k] || 0, maxP, '--good')}">${r.pf[k] || ''}</td>`).join('')}
    ${usedE.map(([k]) => `<td style="${heat(r.e[k] || 0, maxE, '--bad')}">${r.e[k] || ''}</td>`).join('')}</tr>`, ['pm', -1]);
}

/* ---------- Analisi per set ---------- */
const TSET = {};
function tabellaSet(p) {
  const R = p.set.map((st, i) => ({ n: i + 1, ...st, ...teamTot(st), conta: Object.keys(st.statistiche).length }));
  return `<div class="grid2"><div class="card"><h2>Set per set</h2><table><thead><tr><th class="name">Set</th><th>Punteggio</th><th>Nostri punti</th><th>Errori punto</th><th>+/-</th><th>In campo</th></tr></thead><tbody>
    ${R.map(r => `<tr><td class="name">${r.n}° set</td><td><span class="pill ${r.noi > r.loro ? 'win' : r.noi < r.loro ? 'loss' : 'tag'}">${r.noi}-${r.loro}</span></td><td>${r.punti}</td><td>${r.errori}</td><td class="${cls(r.pm)}">${sgn(r.pm)}</td><td>${r.conta}</td></tr>`).join('')}
    </tbody></table><div class="muted" style="font-size:12px;margin-top:8px">Nostri punti = punti segnati dalle nostre atlete (attacco, battuta, muro, altro); i punti del punteggio arrivano anche dagli errori avversari.</div></div>
    <div class="card"><h2>Punti ed errori per set</h2>${legenda([['var(--good)', 'Nostri punti'], ['var(--bad)', 'Errori punto']])}
      ${Charts.barV(R.map(r => r.n + '° set'), [{ name: 'Punti', values: R.map(r => r.punti), color: 'var(--good)' }, { name: 'Errori', values: R.map(r => r.errori), color: 'var(--bad)' }], { labels: true })}</div></div><div style="height:18px"></div>`;
}
/* +/- di ogni atleta in ogni set della partita */
function atleteSetPerSet(p, cat) {
  const ids = Object.keys(p.statistiche).filter(id => inCat(id, cat)).sort((x, y) => ordCat(atleta(x), atleta(y)));
  const cella = s => s ? `<td title="Punti ${pt(s)} · Errori ${errTot(s)}" style="${s ? `background:color-mix(in srgb, var(${pmOf(s) >= 0 ? '--good' : '--bad'}) ${Math.min(60, 8 + Math.abs(pmOf(s)) * 10)}%, transparent)` : ''}"><b>${sgn(pmOf(s))}</b><div class="ps">${pt(s)} p · ${errTot(s)} e</div></td>` : '<td class="muted">—</td>';
  const curva = id => Charts.line({ labels: p.set.map((_, i) => i + 1 + '°'), missing: p.set.map(st => !st.statistiche[id]), width: 160, height: 60, showY: false,
    series: [{ values: p.set.map(st => st.statistiche[id] ? pmOf(st.statistiche[id]) : null), color: 'var(--accent)', fill: 'pm', signPoints: true, width: 2.5, r: 4 }], yMin: -8, yMax: 8 });
  return `<div class="card"><h2>Atlete set per set</h2><div class="tablewrap"><table class="sps"><thead><tr><th class="name">Atleta</th>${p.set.map((st, i) => `<th>${i + 1}° set<div class="ps">${st.noi}-${st.loro}</div></th>`).join('')}<th>Partita</th><th class="name">Andamento</th></tr></thead><tbody>
    ${ids.map(id => `<tr class="click" onclick="location.hash='#/atleta/${id}'"><td class="name">${esc(atleta(id).nome)} ${catTag(catOf(atleta(id)))}</td>${p.set.map(st => cella(st.statistiche[id])).join('')}${cella(p.statistiche[id])}<td class="mini">${p.set.length > 1 ? curva(id) : ''}</td></tr>`).join('')}
    </tbody></table></div><div class="muted" style="font-size:12px;margin-top:8px">In ogni casella il +/- del set e, sotto, punti (p) ed errori punto (e). "—" = non è scesa in campo in quel set.</div></div><div style="height:18px"></div>`;
}
/* medie per numero di set (1°, 2°, …) sulle partite inserite per set */
function analisiSet(partite, id = null) {
  const out = [];
  for (let k = 0; k < MAX_SET; k++) {
    const L = partite.filter(p => p.set?.[k] && (!id || p.set[k].statistiche[id]));
    if (!L.length) continue;
    const T = L.map(p => id ? (s => ({ punti: pt(s), errori: errTot(s), pm: pmOf(s) }))(p.set[k].statistiche[id]) : teamTot(p.set[k]));
    const m = f => T.reduce((x, t) => x + t[f], 0) / L.length;
    out.push({ n: k + 1, partite: L.length, vinti: L.filter(p => p.set[k].noi > p.set[k].loro).length, persi: L.filter(p => p.set[k].noi < p.set[k].loro).length, punti: m('punti'), errori: m('errori'), pm: m('pm') });
  }
  return out;
}
/* tutti i set giocati dall'atleta, uno dopo l'altro */
function cardSetAtleta(partite, id) {
  const L = partite.filter(p => p.set?.length);
  if (!L.length) return '';
  const labels = [], vals = [], miss = [], pts = [], errs = [];
  L.forEach(p => p.set.forEach((st, i) => {
    const s = st.statistiche[id];
    labels.push(`${nomeBreve(p)} ${i + 1}°`); vals.push(s ? pmOf(s) : null); miss.push(!s); pts.push(s ? pt(s) : null); errs.push(s ? -errTot(s) : null);
  }));
  if (!vals.some(v => v !== null)) return '';
  return `<div class="card"><h2>Set dopo set</h2><div class="muted" style="font-size:12px;margin:-6px 0 8px">Ogni punto è un set delle partite inserite per set.</div>
    <div class="grid2"><div>${legenda([['var(--good)', 'Più punti che errori'], ['var(--bad)', 'Più errori che punti'], ['', 'In panchina', 'hatch']])}
      ${Charts.line({ labels, missing: miss, height: 200, series: [{ name: '+/-', values: vals, color: 'var(--accent)', fill: 'pm', signPoints: true }] })}</div>
    <div>${legenda([['var(--good)', 'Punti', 'ln'], ['var(--bad)', 'Errori (sotto lo zero)', 'ln']])}
      ${Charts.line({ labels, missing: miss, height: 200, fmt: v => Math.abs(v), series: [{ name: 'Punti', values: pts, color: 'var(--good)', fill: 'area' }, { name: 'Errori', values: errs, color: 'var(--bad)', fill: 'area', marker: 'square', tipFmt: v => -v }] })}</div></div>
    <div class="tablewrap" style="margin-top:10px"><table><thead><tr><th class="name">Partita</th>${[1, 2, 3, 4, 5].slice(0, Math.max(...L.map(p => p.set.length))).map(n => `<th>${n}° set</th>`).join('')}</tr></thead><tbody>
      ${L.map(p => `<tr class="click" onclick="location.hash='#/partita/${p.id}'"><td class="name">${esc(etichetta(p))}</td>${Array.from({ length: Math.max(...L.map(q => q.set.length)) }, (_, i) => { const st = p.set[i]; if (!st) return '<td></td>'; const s = st.statistiche[id]; return s ? `<td class="${cls(pmOf(s))}">${sgn(pmOf(s))}</td>` : '<td class="muted">—</td>'; }).join('')}</tr>`).join('')}
    </tbody></table></div></div><div style="height:18px"></div>`;
}
function cardAnalisiSet(partite, id = null) {
  const A = analisiSet(partite, id);
  if (!A.length) return '';
  const nP = partite.filter(p => p.set?.length).length;
  return `<div class="grid2"><div class="card"><h2>${id ? 'Come va set per set' : 'Andamento per set'}</h2>
    <div class="muted" style="font-size:12px;margin:-6px 0 10px">Medie sulle ${nP} partite inserite per set${id ? ', solo i set in cui è scesa in campo' : ''}.</div>
    <table><thead><tr><th class="name">Set</th>${id ? '<th>Set giocati</th>' : '<th>Vinti – persi</th>'}<th>Punti medi</th><th>Errori medi</th><th>+/- medio</th></tr></thead><tbody>
    ${A.map(r => `<tr><td class="name">${r.n}° set</td><td>${id ? r.partite : `${r.vinti} – ${r.persi}`}</td><td>${r1(r.punti)}</td><td>${r1(r.errori)}</td><td class="${cls(r.pm)}">${sgn(r1(r.pm))}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="card"><h2>+/- medio per set</h2>${Charts.barH(A.map(r => ({ label: r.n + '° set', value: r1(r.pm) })))}
    ${A.length > 1 ? `<div class="muted" style="font-size:12px;margin-top:8px">${(() => { const b = [...A].sort((x, y) => y.pm - x.pm); return `Set migliore: ${b[0].n}°. Più difficile: ${b.at(-1).n}°.`; })()}</div>` : ''}</div></div><div style="height:18px"></div>`;
}

/* punti (verde) ed errori (rosso) affiancati per fondamentale */
function graficoFondamentali(pf, err, opt = {}) {
  const ord = ['battuta', 'attacco', 'muro', 'ricezione', 'difesa', 'alzate', 'copertura', 'altro'];
  const cats = ord.filter(k => (pf[k] || 0) + (err[k] || 0) > 0);
  const nota = pf.nd ? `<div class="muted" style="font-size:12px;margin-top:6px">${pf.nd} punti non divisi per fondamentale (partite inserite prima) non sono nel grafico.</div>` : '';
  if (!cats.length) return '<div class="empty">Nessun dato</div>' + nota;
  const lab = k => k === 'nd' ? 'Non dett.' : (FLAB[k] || PLAB[k]);
  return legenda([['var(--good)', 'Punti'], ['var(--bad)', 'Errori']]) +
    Charts.barV(cats.map(lab), [{ name: 'Punti', values: cats.map(k => pf[k] || 0), color: 'var(--good)' }, { name: 'Errori', values: cats.map(k => err[k] || 0), color: 'var(--bad)' }], { labels: true, ...opt }) + nota;
}
const inCat = (id, cat) => cat === 'Tutte' || catOf(atleta(id)) === cat;
const catTag = c => `<span class="pill tag" style="font-size:10.5px;padding:0 6px">${c}</span>`;
const selCat = (key = 'cat') => `<label class="check">Categoria <select id="sel-cat">${['Tutte', ...CATEGORIE].map(c => `<option ${store.get(key, 'Tutte') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>`;
const bindCat = (key = 'cat') => { const s = $('#sel-cat'); if (s) s.onchange = () => { store.set(key, s.value); render(); }; };

/* ---------- Stagione ---------- */
function viewStagione() {
  const am = store.get('amichevoli', true), cat = store.get('cat', 'Tutte');
  const ps = partiteGiocate(SEASON, am);
  const A = aggrega(ps);
  const CV = convocazioni(ps);
  const rows = Object.values(A).filter(a => inCat(a.id, cat)).map(a => ({ ...a, conv: CV[a.id]?.conv || a.gare, nome: atleta(a.id).nome, cat: catOf(atleta(a.id)), attiva: atleta(a.id).attiva, prio: priorita(a)[0], forza: forza(a) }));
  const giocate = ps.filter(giocata), v = giocate.filter(vinta).length;
  const sv = ps.reduce((a, p) => a + p.set_noi, 0), sp = ps.reduce((a, p) => a + p.set_loro, 0);
  const T = ps.map(teamTot), tp = T.reduce((a, t) => a + t.punti, 0), te = T.reduce((a, t) => a + t.errori, 0);
  const usedE = FOND.filter(([k]) => rows.some(r => r.err[k]));
  const usedP = [...PFOND, ND].filter(([k]) => rows.some(r => r.pf[k]));
  const sum = (f, k) => rows.reduce((x, r) => x + (r[f][k] || 0), 0);
  const labels = ps.map(etichetta);
  app.innerHTML = `
  <div class="head"><div class="grow"><h1>Stagione ${esc(SEASON)}</h1><div class="muted">${ps.length} partite${am ? ' · * = amichevole' : ' · amichevoli escluse'}</div></div>
    ${selCat()}<label class="check"><input type="checkbox" id="am" ${am ? 'checked' : ''}> Includi amichevoli</label></div>
  ${ps.length ? `
  <div class="kpis">${kpi('Partite', ps.length)}${kpi('Vinte – perse', `${v} – ${giocate.length - v}`)}${kpi('Set vinti – persi', `${sv} – ${sp}`)}
    ${kpi('Punti fatti', tp)}${kpi('Errori punto', te)}${kpi('+/- squadra', sgn(tp - te), cls(tp - te))}${kpi('+/- medio a partita', sgn(r1((tp - te) / ps.length)), cls(tp - te))}</div>
  <div class="grid2">
    <div class="card"><h2>Punti ed errori della squadra</h2>${legenda([['var(--good)', 'Punti fatti', 'ln'], ['var(--bad)', 'Errori punto', 'ln']])}
      ${Charts.line({ labels, series: [{ name: 'Punti', values: T.map(t => t.punti), color: 'var(--good)' }, { name: 'Errori punto', values: T.map(t => t.errori), color: 'var(--bad)', marker: 'square' }], fmt: v => v })}</div>
    <div class="card"><h2>+/- della squadra a partita</h2>${legenda([['var(--good)', 'Più punti che errori'], ['var(--bad)', 'Più errori che punti']])}
      ${Charts.line({ labels, series: [{ name: '+/-', values: T.map(t => t.pm), color: 'var(--accent)', fill: 'pm', signPoints: true }] })}</div>
  </div><div style="height:18px"></div>
  ${cardAnalisiSet(ps)}
  <div class="card"><h2>Atlete${cat !== 'Tutte' ? ' · solo ' + cat : ''}</h2><div class="tablewrap"><table id="tab"><thead><tr>
    <th class="name sort" data-k="nome">Atleta</th><th class="sort" data-k="conv">Convocazioni</th><th class="sort" data-k="gare">In campo</th><th class="sort" data-k="punti">Punti</th><th class="sort" data-k="errori">Errori punto</th>
    <th class="sort" data-k="pm">+/-</th><th class="sort" data-k="media">+/- a gara</th><th class="name">Punto di forza</th><th class="name">Priorità</th></tr></thead><tbody></tbody></table></div>
    <div class="muted" style="font-size:12px;margin-top:8px">Punto di forza = fondamentale con più punti (solo partite con i punti divisi per fondamentale). Priorità = fondamentale con più errori (a parità, quello sbagliato in più partite).</div></div>
  <div class="card"><h2>Dettaglio per fondamentale</h2><div class="tablewrap"><table id="tab2"><thead>
    <tr><th colspan="2"></th>${usedP.length ? `<th class="grp gp" colspan="${usedP.length}">Punti</th>` : ''}${usedE.length ? `<th class="grp ge" colspan="${usedE.length}">Errori</th>` : ''}</tr><tr>
    <th class="name sort" data-k="nome">Atleta</th><th class="sort" data-k="gare">Gare</th>
    ${usedP.map(([k, l]) => `<th class="sort gp" data-k="p_${k}">${k === 'nd' ? 'Non dett.' : l}</th>`).join('')}${usedE.map(([k, l]) => `<th class="sort ge" data-k="${k}">${l}</th>`).join('')}</tr></thead><tbody></tbody>
    <tfoot><tr class="tot"><td class="name">Totale</td><td></td>${usedP.map(([k]) => `<td>${sum('pf', k)}</td>`).join('')}${usedE.map(([k]) => `<td>${sum('err', k)}</td>`).join('')}</tr></tfoot></table></div>
    ${usedP.some(([k]) => k === 'nd') ? '<div class="muted" style="font-size:12px;margin-top:8px">"Non dett." = punti delle partite inserite prima della divisione per fondamentale.</div>' : ''}</div>
  <div class="grid2">
    <div class="card"><h2>+/- totale per atleta</h2>${Charts.barH([...rows].sort((a, b) => b.pm - a.pm).map(r => ({ label: r.nome, value: r.pm, muted: !r.attiva })))}</div>
    <div class="card"><h2>Punti ed errori per fondamentale</h2>${graficoFondamentali(Object.fromEntries(usedP.map(([k]) => [k, sum('pf', k)])), Object.fromEntries(usedE.map(([k]) => [k, sum('err', k)])))}</div>
  </div>` : '<div class="card empty">Nessuna partita in questa stagione.</div>'}`;
  $('#am').onchange = e => { store.set('amichevoli', e.target.checked); render(); };
  bindCat();
  if (!ps.length) return;
  sortable($('#tab'), rows, { nome: r => r.nome, conv: r => r.conv, gare: r => r.gare, punti: r => r.punti, errori: r => r.errori, pm: r => r.pm, media: r => r.media },
    r => `<tr class="click ${r.attiva ? '' : 'off'}" onclick="location.hash='#/atleta/${r.id}'">
    <td class="name">${esc(r.nome)} ${catTag(r.cat)}${r.attiva ? '' : ' <span class="muted">(non attiva)</span>'}</td><td>${r.conv}</td><td>${r.gare}</td><td>${r.punti}</td><td>${r.errori}</td>
    <td class="${cls(r.pm)}">${sgn(r.pm)}</td><td class="${cls(r.media)}">${sgn(r1(r.media))}</td>
    <td class="name">${r.forza.length ? `<span class="forza">${elenco(r.forza)}</span>` : '<span class="muted">—</span>'}</td>
    <td class="name">${r.prio.length ? `<span class="prio">${elenco(r.prio)}</span>` : '—'}</td></tr>`, ['pm', -1]);
  const c2 = { nome: r => r.nome, gare: r => r.gare };
  usedE.forEach(([k]) => c2[k] = r => r.err[k] || 0); usedP.forEach(([k]) => c2['p_' + k] = r => r.pf[k] || 0);
  sortable($('#tab2'), rows, c2, r => `<tr class="click" onclick="location.hash='#/atleta/${r.id}'"><td class="name">${esc(r.nome)}</td><td>${r.gare}</td>
    ${usedP.map(([k]) => `<td class="gp">${r.pf[k] || ''}</td>`).join('')}${usedE.map(([k]) => `<td>${r.err[k] || ''}</td>`).join('')}</tr>`, ['nome', 1]);
}
/* fondamentale con più punti (esclusi altro e non dettagliati) */
function forza(a) {
  const l = PFOND.map(([k]) => k).filter(k => k !== 'altro' && a.pf[k] > 0).sort((x, y) => a.pf[y] - a.pf[x]);
  return l.filter(k => a.pf[k] === a.pf[l[0]]);
}

/* ---------- Atlete ---------- */
function viewAtlete() {
  const A = aggrega(partiteGiocate(SEASON));
  const CV = convocazioni(partiteGiocate(SEASON));
  const P = presenzeAgg(allenamentiDi(SEASON));
  const list = [...DB.atlete].sort((a, b) => (b.attiva - a.attiva) || a.nome.localeCompare(b.nome));
  app.innerHTML = `
  <div class="head"><div class="grow"><h1>Atlete</h1><div class="muted">Le atlete non attive restano nelle statistiche passate ma non compaiono più nell'inserimento e nel report. Allenamenti e certificati riguardano solo le U17; le U15 compaiono nelle partite e nelle statistiche.</div></div></div>
  ${avvisoCertificati()}
  <div class="card"><div class="bar" style="margin-bottom:12px"><input id="n-nome" placeholder="Nome (come nei grafici)"><input id="n-full" placeholder="Nome e cognome"><select id="n-cat">${CATEGORIE.map(c => `<option>${c}</option>`).join('')}</select><button class="primary" id="n-add">+ Aggiungi</button></div>
  <div class="tablewrap"><table><thead><tr><th class="name">Nome nei grafici</th><th class="name">Nome e cognome</th><th>Categoria</th><th>Scadenza certificato</th><th>Giorni mancanti</th><th>Attiva</th><th>Presenze ${esc(SEASON)}</th><th>Convocazioni</th><th>In campo</th><th>+/- ${esc(SEASON)}</th><th></th></tr></thead><tbody>
  ${list.map(a => { const s = A[a.id], pr = P[a.id]; return `<tr data-id="${a.id}" class="${a.attiva ? '' : 'off'}">
    <td class="name at-nome"><a href="#/atleta/${a.id}">${esc(a.nome)}</a></td><td class="name">${esc(a.nome_completo || '')}</td>
    <td><select class="f-cat">${CATEGORIE.map(c => `<option ${catOf(a) === c ? 'selected' : ''}>${c}</option>`).join('')}</select></td>
    <td>${isU17(a) ? `<input type="date" class="f-cert" value="${esc(a.scadenza_certificato || '')}">` : '<span class="muted">non gestito</span>'}</td><td>${isU17(a) ? certBadge(a.scadenza_certificato) : ''}</td>
    <td><input type="checkbox" class="f-att" ${a.attiva ? 'checked' : ''}></td><td>${isU17(a) && pr ? pr.perc + '%' : '—'}</td><td>${CV[a.id]?.conv || 0}</td><td>${CV[a.id]?.campo || 0}</td><td class="${s ? cls(s.pm) : ''}">${s ? sgn(s.pm) : '—'}</td>
    <td><a href="#/atleta/${a.id}">Statistiche</a> · <a href="#/scheda/${a.id}">Scheda</a> · <button class="lnk f-mod">Modifica</button> · <button class="lnk-del f-del">Elimina</button></td></tr>`; }).join('')}
  </tbody></table></div>
  <div class="muted" style="font-size:12px;margin-top:10px">Categoria, certificato e "Attiva" si salvano appena li cambi. Per cambiare il nome premi "Modifica" sulla riga.</div></div>`;
  /* salva subito e ridisegna senza tornare in cima */
  const sdo = async (fn, msg) => { fn(); const ok = await save(); if (ok) toast(msg || '✓ Salvato'); RESTA_QUI = window.scrollY; render(); };
  const A0 = tr => DB.atlete.find(x => x.id === tr.dataset.id);
  $$('.f-cat').forEach(s => s.onchange = () => sdo(() => { const a = A0(s.closest('tr')); a.categoria = s.value; if (s.value !== 'U17') a.scadenza_certificato = null; }));
  $$('.f-cert').forEach(i => i.onchange = () => sdo(() => { A0(i.closest('tr')).scadenza_certificato = i.value || null; }));
  $$('.f-att').forEach(c => c.onchange = () => sdo(() => { A0(c.closest('tr')).attiva = c.checked; }));
  $$('.f-mod').forEach(b => b.onclick = () => {
    const tr = b.closest('tr'), a = A0(tr), [c1, c2] = $$('td', tr);
    c1.innerHTML = `<input class="e-nome" value="${esc(a.nome)}" placeholder="Nome nei grafici" style="width:120px">`;
    c2.innerHTML = `<span class="inl" style="gap:6px"><input class="e-full" value="${esc(a.nome_completo || '')}" placeholder="Nome e cognome" style="width:170px"><button class="small primary e-ok">Salva</button><button class="small e-no">Annulla</button></span>`;
    dirty = true; $('.e-nome', tr).focus();
    const conferma = () => {
      const nome = $('.e-nome', tr).value.trim();
      if (!nome) { toast('Il nome non può essere vuoto', true); return; }
      if (DB.atlete.some(x => x.id !== a.id && x.nome.toLowerCase() === nome.toLowerCase())) { toast('Esiste già un\'atleta con questo nome', true); return; }
      dirty = false; sdo(() => { a.nome = nome; a.nome_completo = $('.e-full', tr).value.trim(); }, 'Nome salvato');
    };
    $('.e-ok', tr).onclick = conferma;
    $$('input', tr).forEach(i => i.onkeydown = e => { if (e.key === 'Enter') conferma(); if (e.key === 'Escape') { dirty = false; RESTA_QUI = window.scrollY; render(); } });
    $('.e-no', tr).onclick = () => { dirty = false; RESTA_QUI = window.scrollY; render(); };
  });
  $('#n-add').onclick = async () => {
    const nome = $('#n-nome').value.trim();
    if (!nome) { toast('Scrivi il nome', true); return; }
    if (DB.atlete.some(a => a.nome.toLowerCase() === nome.toLowerCase())) { toast('Esiste già un\'atleta con questo nome', true); return; }
    let id = slug(nome) || uid('a'); if (DB.atlete.some(a => a.id === id)) id = uid('a');
    DB.atlete.push({ id, nome, nome_completo: $('#n-full').value.trim(), attiva: true, categoria: $('#n-cat').value, scadenza_certificato: null });
    if (await save()) { dirty = false; toast('Atleta aggiunta'); render(); }
  };
  $$('.f-del').forEach(b => b.onclick = async () => {
    const id = b.closest('tr').dataset.id, nome = atleta(id).nome;
    const np = DB.partite.filter(p => p.statistiche?.[id]).length, na = (DB.allenamenti || []).filter(t => t.presenze?.[id]).length;
    const extra = np || na ? `\n\nVerranno cancellati anche i suoi dati in ${np} partite e ${na} allenamenti: i totali di squadra di quelle partite cambieranno.` : '';
    if (!confirm(`Eliminare ${nome} da tutto il programma?${extra}\n\nSe non gioca più ma vuoi tenere i suoi numeri, togli invece la spunta "Attiva".`)) return;
    DB.atlete = DB.atlete.filter(a => a.id !== id);
    DB.partite.forEach(p => { if (p.statistiche) delete p.statistiche[id]; if (p.convocate) p.convocate = p.convocate.filter(x => x !== id); });
    (DB.allenamenti || []).forEach(t => { if (t.presenze) delete t.presenze[id]; });
    if (await save()) { dirty = false; toast(nome + ' eliminata'); RESTA_QUI = window.scrollY; render(); }
  });
}

/* ---------- Certificati medici ---------- */
function giorniAl(data) {
  if (!data) return null;
  const oggi = new Date(); oggi.setHours(0, 0, 0, 0);
  const d = new Date(data + 'T00:00:00');
  return Math.round((d - oggi) / 86400000);
}
function certBadge(data) {
  const g = giorniAl(data);
  if (g === null) return '<span class="pill tag">Non inserito</span>';
  if (g < 0) return `<span class="pill loss">Scaduto da ${-g} ${-g === 1 ? 'giorno' : 'giorni'}</span>`;
  if (g === 0) return '<span class="pill loss">Scade oggi</span>';
  const c = g <= 30 ? 'loss' : g <= 60 ? 'warn' : 'win';
  return `<span class="pill ${c}">${g} ${g === 1 ? 'giorno' : 'giorni'}</span>`;
}
function avvisoCertificati() {
  const att = DB.atlete.filter(a => a.attiva && isU17(a));
  const urgenti = att.map(a => [a, giorniAl(a.scadenza_certificato)]).filter(([, g]) => g !== null && g <= 30).sort((x, y) => x[1] - y[1]);
  const mancanti = att.filter(a => !a.scadenza_certificato);
  if (!urgenti.length && !mancanti.length) return '';
  return `<div class="card alert"><h3>Certificati medici</h3>
    ${urgenti.length ? `<div>${urgenti.map(([a]) => `<span style="margin-right:14px"><b>${esc(a.nome)}</b> ${certBadge(a.scadenza_certificato)}</span>`).join('')}</div>` : ''}
    ${mancanti.length ? `<div class="muted" style="font-size:13px;margin-top:6px">Scadenza non inserita: ${mancanti.map(a => esc(a.nome)).join(', ')} · <a href="#/atlete">inseriscila in Atlete</a></div>` : ''}</div>`;
}

/* ---------- Allenamenti ---------- */
const STATI = [['presente', 'Presente', 'P'], ['ritardo', 'Ritardo', 'R'], ['assente', 'Assente', 'A'], ['infortunio', 'Infortunio', 'I']];
const SLAB = Object.fromEntries(STATI.map(s => [s[0], s[1]]));
function stagioneDi(data) {
  const d = new Date(data + 'T00:00:00'), y = d.getFullYear(), s = d.getMonth() >= 7 ? y : y - 1;
  return `${s}/${String(s + 1).slice(2)}`;
}
function allenamentiDi(season) {
  return (DB.allenamenti || []).filter(t => stagioneDi(t.data) === season).sort((a, b) => a.data.localeCompare(b.data));
}
/* % presenza = (presente + ritardo) / allenamenti registrati per quell'atleta */
function presenzeAgg(list) {
  const P = {};
  for (const t of list) for (const [id, st] of Object.entries(t.presenze || {})) {
    const p = P[id] ||= { presente: 0, ritardo: 0, assente: 0, infortunio: 0, tot: 0 };
    p[st]++; p.tot++;
  }
  for (const p of Object.values(P)) p.perc = Math.round(100 * (p.presente + p.ritardo) / p.tot);
  return P;
}
const dataLunga = d => new Date(d + 'T00:00:00').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/* Note di fine partita: compaiono solo nel primo allenamento dopo la partita */
function primoAllenamentoDopo(p) {
  if (!p.data) return null;
  return (DB.allenamenti || []).filter(t => t.data > p.data).sort((x, y) => x.data.localeCompare(y.data) || x.id.localeCompare(y.id))[0] || null;
}
/* note da mostrare per un allenamento (esistente o nuovo) in una certa data */
function noteDaRiprendere(data, idAllenamento = null) {
  if (!data) return [];
  return DB.partite.filter(p => p.note_allenamento && p.data && p.data < data).filter(p => {
    const altri = (DB.allenamenti || []).filter(t => t.id !== idAllenamento && t.data > p.data && t.data < data);
    return !altri.length;
  }).sort((x, y) => x.data.localeCompare(y.data));
}
function cardRipresa(list) {
  if (!list.length) return '';
  return `<div class="card ripresa"><h3>Da riprendere dalla partita</h3>${list.map(p => `<div class="rip"><div class="muted" style="font-size:12px">${esc(p.avversario)} · ${dataLunga(p.data)} · <a href="#/partita/${p.id}">tabellino</a></div><div>${esc(p.note_allenamento).replace(/\n/g, '<br>')}</div></div>`).join('')}</div>`;
}

function viewAllenamenti() {
  const ts = allenamentiDi(SEASON);
  const P = presenzeAgg(ts);
  const ids = Object.keys(P).filter(id => DB.atlete.some(a => a.id === id && isU17(a)));
  DB.atlete.filter(a => a.attiva && isU17(a) && !P[a.id]).forEach(a => ids.push(a.id));
  const media = ids.length && ts.length ? Math.round(ids.filter(id => P[id]).reduce((s, id) => s + P[id].perc, 0) / ids.filter(id => P[id]).length) : 0;
  app.innerHTML = `
  <div class="head"><div class="grow"><h1>Allenamenti</h1><div class="muted">Stagione ${esc(SEASON)} · ${ts.length} allenamenti registrati · solo U17</div></div>
    <button class="primary" onclick="location.hash='#/allenamento/nuovo'">+ Nuovo allenamento</button></div>
  ${cardRipresa(DB.partite.filter(p => p.note_allenamento && p.data && !primoAllenamentoDopo(p)))}
  ${avvisoCertificati()}
  ${ts.length ? `
  <div class="kpis">${kpi('Allenamenti', ts.length)}${kpi('Presenza media', media + '%')}${kpi('Ultimo allenamento', new Date(ts.at(-1).data + 'T00:00:00').toLocaleDateString('it-IT'))}</div>
  <div class="card"><h2>Presenze per atleta</h2><div class="tablewrap"><table id="tab"><thead><tr>
    <th class="name sort" data-k="nome">Atleta</th><th class="sort" data-k="perc">% presenza</th><th class="sort" data-k="presente">Presente</th><th class="sort" data-k="ritardo">Ritardo</th>
    <th class="sort" data-k="assente">Assente</th><th class="sort" data-k="infortunio">Infortunio</th><th class="name">Andamento</th></tr></thead><tbody></tbody></table></div>
    <div class="muted" style="font-size:12px;margin-top:8px">% presenza = presenze e ritardi sugli allenamenti registrati per l'atleta.</div></div>
  <div class="card"><h2>Elenco allenamenti</h2><div class="tablewrap"><table><thead><tr><th class="name">Data</th><th>Presenti</th><th>Ritardi</th><th>Assenti</th><th>Infortuni</th><th class="name">Note</th><th></th></tr></thead><tbody>
    ${[...ts].reverse().map(t => { const c = s => Object.values(t.presenze).filter(x => x === s).length; return `<tr class="click" onclick="location.hash='#/allenamento/${t.id}'">
      <td class="name">${dataLunga(t.data)}</td><td>${c('presente')}</td><td>${c('ritardo') || ''}</td><td>${c('assente') || ''}</td><td>${c('infortunio') || ''}</td>
      <td class="name muted" style="white-space:normal;max-width:380px">${esc(t.note || '')}</td><td><button class="small">Modifica</button></td></tr>`; }).join('')}
  </tbody></table></div></div>`
  : `<div class="card empty">Nessun allenamento registrato in questa stagione.<br><br><button class="primary" onclick="location.hash='#/allenamento/nuovo'">Registra il primo allenamento</button></div>`}`;
  if (!ts.length) return;
  const rows = ids.map(id => ({ id, nome: atleta(id).nome, attiva: atleta(id).attiva, ...(P[id] || { presente: 0, ritardo: 0, assente: 0, infortunio: 0, tot: 0, perc: 0 }) }));
  const dot = st => `<span class="dot ${st || 'none'}" title="${st ? SLAB[st] : 'Non registrata'}"></span>`;
  sortable($('#tab'), rows, { nome: r => r.nome, perc: r => r.perc, presente: r => r.presente, ritardo: r => r.ritardo, assente: r => r.assente, infortunio: r => r.infortunio },
    r => `<tr class="click ${r.attiva ? '' : 'off'}" onclick="location.hash='#/atleta/${r.id}'"><td class="name">${esc(r.nome)}</td>
      <td><span class="pill ${r.tot ? (r.perc >= 85 ? 'win' : r.perc >= 70 ? 'warn' : 'loss') : 'tag'}">${r.tot ? r.perc + '%' : '—'}</span></td>
      <td>${r.presente}</td><td>${r.ritardo || ''}</td><td>${r.assente || ''}</td><td>${r.infortunio || ''}</td>
      <td class="name"><div class="dots">${ts.map(t => dot(t.presenze[r.id])).join('')}</div></td></tr>`, ['nome', 1]);
}

function viewAllenamentoEditor(id) {
  const orig = id ? (DB.allenamenti || []).find(t => t.id === id) : null;
  if (id && !orig) { app.innerHTML = '<div class="empty">Allenamento non trovato.</div>'; return; }
  const t = orig ? JSON.parse(JSON.stringify(orig)) : { id: uid('t'), data: new Date().toISOString().slice(0, 10), note: '', presenze: {} };
  const righe = DB.atlete.filter(a => (a.attiva && isU17(a)) || t.presenze[a.id]).sort((a, b) => a.nome.localeCompare(b.nome));
  if (!orig) righe.forEach(a => t.presenze[a.id] = 'presente');
  app.innerHTML = `
  <div class="head"><div class="grow"><div class="muted"><a href="#/allenamenti">Allenamenti</a></div><h1>${orig ? 'Modifica allenamento' : 'Nuovo allenamento'}</h1>
    <div class="muted">${orig ? '' : 'Sono tutte segnate presenti: cambia solo chi mancava o è arrivata in ritardo.'}</div></div></div>
  <div class="card"><div class="form"><label>Data<input type="date" id="t-data" value="${esc(t.data)}"></label>
    <label class="wide">Note<textarea id="t-note" rows="2" placeholder="Esercizi svolti, chi si è fermata, infortuni…">${esc(t.note || '')}</textarea></label></div></div>
  <div id="ripresa">${cardRipresa(noteDaRiprendere(t.data, orig?.id))}</div>
  <div class="card"><div class="bar" style="margin-bottom:10px"><h2 style="margin:0;flex:1">Presenze</h2>
    <button id="tutte">Tutte presenti</button><button id="nessuna">Azzera</button></div>
    <div class="tablewrap"><table class="presenze"><thead><tr><th class="name">Atleta</th><th class="name">Stato</th><th>Certificato</th></tr></thead><tbody>
    ${righe.map(a => `<tr data-id="${a.id}"><td class="name">${esc(a.nome)}${a.attiva ? '' : ' <span class="muted">(non attiva)</span>'}</td>
      <td class="name"><div class="seg">${STATI.map(([k, l]) => `<button type="button" data-s="${k}" class="${t.presenze[a.id] === k ? 'on ' + k : ''}">${l}</button>`).join('')}</div></td>
      <td>${certBadge(a.scadenza_certificato)}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="muted" style="font-size:12px;margin-top:8px" id="conta"></div></div>
  <div class="sticky-actions">${orig ? '<button class="danger" id="del" style="margin-right:auto">Elimina allenamento</button>' : ''}
    <button onclick="history.back()">Annulla</button><button class="primary" id="save">Salva allenamento</button></div>`;
  const conta = () => {
    const v = Object.values(t.presenze);
    $('#conta').textContent = STATI.map(([k, l]) => `${l}: ${v.filter(x => x === k).length}`).join(' · ') + (righe.length > v.length ? ` · Non registrate: ${righe.length - v.length}` : '');
  };
  const paint = () => $$('table.presenze tr[data-id]').forEach(tr => $$('.seg button', tr).forEach(b => b.className = t.presenze[tr.dataset.id] === b.dataset.s ? 'on ' + b.dataset.s : ''));
  $('table.presenze').addEventListener('click', e => {
    const b = e.target.closest('.seg button'); if (!b) return;
    const aid = b.closest('tr').dataset.id;
    if (t.presenze[aid] === b.dataset.s) delete t.presenze[aid]; else t.presenze[aid] = b.dataset.s;
    dirty = true; paint(); conta();
  });
  $('#tutte').onclick = () => { righe.forEach(a => t.presenze[a.id] = 'presente'); dirty = true; paint(); conta(); };
  $('#nessuna').onclick = () => { t.presenze = {}; dirty = true; paint(); conta(); };
  $('#t-note').oninput = () => (dirty = true);
  $('#t-data').oninput = e => { dirty = true; $('#ripresa').innerHTML = cardRipresa(noteDaRiprendere(e.target.value, orig?.id)); };
  conta();
  $('#save').onclick = async () => {
    const data = $('#t-data').value;
    if (!data) { toast('Inserisci la data', true); return; }
    const out = { ...t, data, note: $('#t-note').value.trim() };
    const backup = JSON.parse(JSON.stringify(DB));
    DB.allenamenti ||= [];
    const i = DB.allenamenti.findIndex(x => x.id === out.id);
    if (i >= 0) DB.allenamenti[i] = out; else DB.allenamenti.push(out);
    if (await save()) {
      dirty = false; SEASON = stagioneDi(data); store.set('stagione', SEASON); fillSeasons();
      toast('Allenamento salvato'); location.hash = '#/allenamenti';
    }
  };
  if (orig) $('#del').onclick = async () => {
    if (!confirm(`Eliminare l'allenamento del ${dataLunga(orig.data)}?`)) return;
    DB.allenamenti = DB.allenamenti.filter(x => x.id !== orig.id);
    if (await save()) { dirty = false; toast('Allenamento eliminato'); location.hash = '#/allenamenti'; }
  };
}

function viewAtleta(id) {
  const a = DB.atlete.find(x => x.id === id);
  if (!a) { app.innerHTML = '<div class="empty">Atleta non trovata.</div>'; return; }
  const am = store.get('amichevoli', true);
  const ps = partiteGiocate(SEASON, am);
  const s = aggrega(ps)[id];
  const labels = ps.map(etichetta), missing = ps.map(p => !p.statistiche[id]);
  const vals = f => ps.map(p => p.statistiche[id] ? f(p.statistiche[id]) : null);
  const pr = presenzeAgg(allenamentiDi(SEASON))[id];
  const cv = convocazioni(ps)[id] || { conv: 0, campo: 0 };
  app.innerHTML = `
  <div class="head"><div class="grow"><div class="muted"><a href="#/atlete">Atlete</a> · stagione ${esc(SEASON)}</div><h1>${esc(a.nome)}${a.nome_completo ? ` <span class="muted" style="font-weight:400;font-size:16px">${esc(a.nome_completo)}</span>` : ''} ${catTag(catOf(a))}</h1></div>
    <label class="check"><input type="checkbox" id="am" ${am ? 'checked' : ''}> Includi amichevoli</label><a class="btn" href="#/scheda/${id}">Scheda da condividere</a></div>
  ${isU17(a) ? `<div class="card"><div class="bar"><span><b>Certificato medico</b> ${a.scadenza_certificato ? 'scade il ' + new Date(a.scadenza_certificato + 'T00:00:00').toLocaleDateString('it-IT') : ''}</span>${certBadge(a.scadenza_certificato)}
    <span style="margin-left:24px"><b>Presenze agli allenamenti</b></span>${pr ? `<span class="pill ${pr.perc >= 85 ? 'win' : pr.perc >= 70 ? 'warn' : 'loss'}">${pr.perc}%</span><span class="muted">${pr.presente + pr.ritardo} su ${pr.tot}${pr.ritardo ? ` · ${pr.ritardo} ritardi` : ''}${pr.infortunio ? ` · ${pr.infortunio} infortuni` : ''}</span>` : '<span class="muted">nessun allenamento registrato</span>'}</div></div>` : ''}
  ${!s ? '<div class="card empty">Nessuna partita giocata in questa stagione.</div>' : (() => {
    const [p1, p2] = priorita(s);
    const used = FOND.filter(([k]) => s.err[k]);
    return `
  <div class="kpis">${kpi('Convocazioni', `${cv.conv} su ${ps.length}`)}${kpi('In campo', s.gare)}${kpi('Punti fatti', s.punti)}${kpi('Errori punto', s.errori)}${kpi('+/- totale', sgn(s.pm), cls(s.pm))}${kpi('+/- a gara', sgn(r1(s.media)), cls(s.media))}</div>
  <div class="card"><h2>Punti di forza e su cosa lavorare</h2><div class="bar"><span>Punto di forza:</span>${forza(s).length ? `<span class="forza">${elenco(forza(s))}</span>` : '<span class="muted">servono partite con i punti divisi per fondamentale</span>'}
    <span style="margin-left:18px">Priorità:</span><span class="prio">${elenco(p1)}</span><span class="muted" style="margin-left:12px">Poi:</span><span>${elenco(p2)}</span></div></div>
  <div class="grid2">
    <div class="card"><h2>+/- partita dopo partita</h2>${legenda([['var(--good)', 'Più punti che errori'], ['var(--bad)', 'Più errori che punti'], ['', 'Non giocata', 'hatch']])}
      ${Charts.line({ labels, missing, series: [{ name: '+/-', values: vals(pmOf), color: 'var(--accent)', fill: 'pm', signPoints: true }] })}</div>
    <div class="card"><h2>Punti ed errori punto</h2>${legenda([['var(--good)', 'Punti fatti', 'ln'], ['var(--bad)', 'Errori punto (sotto lo zero)', 'ln'], ['', 'Non giocata', 'hatch']])}
      ${Charts.line({ labels, missing, series: [{ name: 'Punti', values: vals(pt), color: 'var(--good)', fill: 'area' }, { name: 'Errori punto', values: vals(x => -errTot(x)), color: 'var(--bad)', fill: 'area', marker: 'square', tipFmt: v => -v }], fmt: v => Math.abs(v) })}</div>
  </div><div style="height:18px"></div>
  ${cardSetAtleta(ps, id)}
  ${cardAnalisiSet(ps, id)}
  <div class="grid2">
    <div class="card"><h2>Punti ed errori per fondamentale</h2>${graficoFondamentali(s.pf, s.err)}</div>
    <div class="card"><h2>Partite</h2><div class="tablewrap"><table><thead><tr><th class="name">Partita</th><th>Punti</th><th>Errori</th><th>+/-</th><th class="name">Errori principali</th></tr></thead><tbody>
    ${ps.map(p => { const x = p.statistiche[id]; if (!x) return `<tr class="off"><td class="name">${esc(etichetta(p))}</td><td colspan="4" class="muted">non giocata</td></tr>`;
      const top = Object.entries(x.errori).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, n]) => `${FLAB[k]} ${n}`).join(', ');
      return `<tr class="click" onclick="location.hash='#/partita/${p.id}'"><td class="name">${esc(etichetta(p))}</td><td>${pt(x)}</td><td>${errTot(x)}</td><td class="${cls(pmOf(x))}">${sgn(pmOf(x))}</td><td class="name muted">${top || '—'}</td></tr>`; }).join('')}
    </tbody></table></div></div>
  </div>`; })()}`;
  $('#am').onchange = e => { store.set('amichevoli', e.target.checked); render(); };
}

/* ---------- Report da condividere ---------- */
function viewReport() {
  const am = store.get('rep-amichevoli', true), cat = store.get('rep-cat', 'Tutte');
  const ps = partiteGiocate(SEASON, am);
  const A = aggrega(ps);
  const ids = Object.keys(A).filter(id => atleta(id).attiva && inCat(id, cat)).sort((x, y) => atleta(x).nome.localeCompare(atleta(y).nome));
  const labels = ps.map(etichetta);
  const pmAll = ids.flatMap(id => ps.map(p => p.statistiche[id]).filter(Boolean).map(pmOf));
  const ptAll = ids.flatMap(id => ps.map(p => p.statistiche[id]).filter(Boolean).map(pt));
  const erAll = ids.flatMap(id => ps.map(p => p.statistiche[id]).filter(Boolean).map(errTot));
  const pmLo = Math.min(0, ...pmAll) - 1.5, pmHi = Math.max(0, ...pmAll) + 1.5;
  const peLo = -Math.max(0, ...erAll) - 1.5, peHi = Math.max(0, ...ptAll) + 1.5;
  const rows = Math.ceil(ids.length / 2);
  const hSmall = Math.round(Math.min(190, Math.max(110, 600 * (255 / rows - 9) / 92)));
  const small = (id, kind) => {
    const missing = ps.map(p => !p.statistiche[id]);
    const v = f => ps.map(p => p.statistiche[id] ? f(p.statistiche[id]) : null);
    const series = kind === 'pm'
      ? [{ name: '+/-', values: v(pmOf), color: 'var(--accent)', fill: 'pm', signPoints: true, width: 2.4, r: 4 }]
      : [{ name: 'Punti', values: v(pt), color: 'var(--good)', fill: 'area', width: 2.2, r: 3.8 },
         { name: 'Errori punto', values: v(x => -errTot(x)), color: 'var(--bad)', fill: 'area', marker: 'square', width: 2.2, tipFmt: x => -x }];
    return `<div class="m"><h4>${esc(atleta(id).nome)}</h4>${Charts.line({ labels, missing, series, height: hSmall, showY: false, yMin: kind === 'pm' ? pmLo : peLo, yMax: kind === 'pm' ? pmHi : peHi })}</div>`;
  };
  const note = `<div class="muted" style="font-size:11px;margin:-2px 0 10px">* amichevole · linea punteggiata: salta una partita non giocata</div>`;
  app.innerHTML = `
  <div class="head noprint"><div class="grow"><h1>Report squadra</h1><div class="muted">Pagine pronte da stampare o salvare in PDF (Stampa → Salva come PDF) e condividere con le ragazze. Nessun numero, solo l'andamento.</div></div>
    <a class="btn" href="#/schede">Schede personali</a>${selCat('rep-cat')}<label class="check"><input type="checkbox" id="am" ${am ? 'checked' : ''}> Includi amichevoli</label><button class="primary" onclick="window.print()">Stampa / PDF</button></div>
  ${!ids.length ? '<div class="card empty">Nessuna partita in questa stagione.</div>' : `
  <section class="report-page">${legenda([['var(--good)', 'Più punti che errori'], ['var(--bad)', 'Più errori che punti'], ['var(--accent)', 'Andamento +/-', 'ln'], ['', 'Partita non giocata', 'hatch']])}${note}
    <div class="multi">${ids.map(id => small(id, 'pm')).join('')}</div></section>
  <section class="report-page">${legenda([['var(--good)', 'Punti fatti', 'ln'], ['var(--bad)', 'Errori punto (sotto lo zero)', 'ln'], ['', 'Partita non giocata', 'hatch']])}${note}
    <div class="multi">${ids.map(id => small(id, 'pe')).join('')}</div></section>
  <section class="report-page"><h2>Su cosa lavorare</h2><div class="muted" style="font-size:13px;margin:-6px 0 12px">Il fondamentale in cui hai sbagliato di più nelle partite giocate finora</div>
    <table><thead><tr><th class="name">Atleta</th><th class="name">Priorità</th><th class="name">Poi lavora su</th></tr></thead><tbody>
    ${ids.map(id => { const [p1, p2] = priorita(A[id]); return `<tr><td class="name">${esc(atleta(id).nome)}${A[id].gare === 1 ? ' *' : ''}</td><td class="name">${p1.length ? `<span class="prio">${elenco(p1)}</span>` : '—'}</td><td class="name">${elenco(p2)}</td></tr>`; }).join('')}
    </tbody></table><div class="muted" style="font-size:11px;margin-top:10px">* ha giocato una sola partita: indicazione da confermare nelle prossime gare</div></section>`}`;
  $('#am').onchange = e => { store.set('rep-amichevoli', e.target.checked); render(); };
  bindCat('rep-cat');
}


/* ---------- Importazione (da GoodNotes tramite Claude) ---------- */
let IMPORT = null;
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
function trovaAtleta(nome) {
  const n = norm(nome); if (!n) return null;
  return DB.atlete.find(a => norm(a.nome) === n || norm(a.nome_completo) === n || norm(a.id) === n)
    || DB.atlete.find(a => a.nome_completo && norm(a.nome_completo).split(' ').includes(n) && DB.atlete.filter(b => norm(b.nome_completo).split(' ').includes(n)).length === 1);
}
const STATO_IMPORT = { p: 'presente', presente: 'presente', r: 'ritardo', ritardo: 'ritardo', a: 'assente', assente: 'assente', i: 'infortunio', infortunio: 'infortunio' };
const FIMP = { battuta: 'battuta', ricezione: 'ricezione', difesa: 'difesa', attacco: 'attacco', alzate: 'alzate', alzata: 'alzate', muro: 'muro', copertura: 'copertura', altro: 'altro' };
const num = v => { const n = parseInt(v, 10); return isNaN(n) || n < 0 ? 0 : n; };

function leggiAtlete(lista, target, avvisi, nuove, pre = '') {
  const visti = new Map();
  for (const r of lista || []) {
    let a = trovaAtleta(r.nome);
    if (!a) {
      a = nuove.find(x => norm(x.nome) === norm(r.nome));
      if (!a) {
        a = { id: slug(r.nome) || uid('a'), nome: String(r.nome).trim(), nome_completo: '', attiva: true, categoria: 'U17', scadenza_certificato: null };
        if (DB.atlete.some(x => x.id === a.id)) a.id = uid('a');
        nuove.push(a);
        avvisi.push(`<b>${esc(r.nome)}</b> non è in rosa: verrà aggiunta come nuova atleta (U17, cambiala in Atlete se serve). Se è un nome scritto male, sposta i suoi numeri sulla riga giusta e togli la spunta.`);
      }
    }
    const errori = {};
    for (const [k, v] of Object.entries(r.errori || {})) { const f = FIMP[norm(k)]; if (f && num(v)) errori[f] = (errori[f] || 0) + num(v); else if (!f) avvisi.push(`${pre}fondamentale "${esc(k)}" sconosciuto per ${esc(r.nome)}: ignorato.`); }
    let punti = {};
    if (r.punti && typeof r.punti === 'object') { for (const [k, v] of Object.entries(r.punti)) { const f = FIMP[norm(k)]; if (f && ['battuta', 'attacco', 'muro', 'altro'].includes(f) && num(v)) punti[f] = (punti[f] || 0) + num(v); else if (num(v)) { punti.altro = (punti.altro || 0) + num(v); avvisi.push(`${pre}punti "${esc(k)}" di ${esc(r.nome)} messi in Altro.`); } } }
    else if (num(r.punti)) { punti = { nd: num(r.punti) }; avvisi.push(`${pre}${esc(a.nome)}: punti senza divisione per fondamentale, messi in "Non dettagliati".`); }
    const prev = target[a.id];
    if (prev && visti.has(a.id)) {
      avvisi.push(`${pre}due righe del foglio sembrano riferite a <b>${esc(a.nome)}</b> ("${esc(visti.get(a.id))}" e "${esc(r.nome)}"): ho sommato i numeri, controllali.`);
      for (const [f, n] of Object.entries(punti)) prev.punti[f] = (prev.punti[f] || 0) + n; for (const [f, n] of Object.entries(errori)) prev.errori[f] = (prev.errori[f] || 0) + n;
    } else target[a.id] = { punti, errori };
    visti.set(a.id, r.nome);
    if (r.dubbio) avvisi.push(`${pre}${esc(a.nome)}: ${esc(r.dubbio)}`);
  }
}
function applicaImportPartita(J, p) {
  const avvisi = [], nuove = [];
  for (const k of ['avversario', 'nome_breve', 'giornata', 'note']) if (J[k]) p[k] = String(J[k]);
  if (J.data) { p.data = J.data; p.stagione = stagioneDi(J.data); }
  if (J.casa != null) p.casa = !!J.casa;
  if (TIPI.includes(J.tipo_gara)) p.tipo = J.tipo_gara;
  if (J.set_noi != null) p.set_noi = num(J.set_noi);
  if (J.set_loro != null) p.set_loro = num(J.set_loro);
  if (!p.avversario) avvisi.push('Avversario non letto: scrivilo tu.');
  if (!p.data) avvisi.push('Data non letta: controllala.');
  if (Array.isArray(J.set) && J.set.length) {
    const ord = [...J.set].sort((x, y) => num(x.numero) - num(y.numero)).slice(0, MAX_SET);
    p.set = ord.map((s, i) => {
      const st = { noi: num(s.noi), loro: num(s.loro), statistiche: {} };
      leggiAtlete(s.atlete, st.statistiche, avvisi, nuove, `${i + 1}° set: `);
      if (!st.noi && !st.loro) avvisi.push(`${i + 1}° set: punteggio non letto, inseriscilo tu.`);
      return st;
    });
    p.statistiche = sommaSet(p.set);
  } else {
    p.statistiche = {};
    leggiAtlete(J.atlete, p.statistiche, avvisi, nuove);
  }
  for (const d of J.dubbi || []) avvisi.push(esc(d));
  if (!avvisi.length) avvisi.push('Nessun problema rilevato nella lettura, ma ricontrolla i numeri prima di salvare.');
  return { nuove, avvisi };
}

function viewImporta() {
  app.innerHTML = `
  <div class="head"><div class="grow"><h1>Importa</h1><div class="muted">Incolla qui il testo che ti ha preparato Claude leggendo il foglio di GoodNotes. Niente viene salvato finché non controlli e premi Salva.</div></div>
    <a class="btn" href="#/modelli">Fogli da stampare / GoodNotes</a></div>
  <div class="card"><h2>Copia di sicurezza dei dati</h2>
    <div class="muted" style="margin:-6px 0 12px">Scarica tutti i dati in un file da tenere su chiavetta o cloud, oppure per spostarli su un altro computer.</div>
    <div class="bar"><a class="btn primary" id="scarica" href="/api/db" download>Scarica i dati</a>
      <label class="btn" style="cursor:pointer">Carica dati da un file…<input type="file" id="ripristina" accept=".json,application/json" hidden></label>
      <span class="muted" style="font-size:12px">Caricando un file, i dati attuali vengono sostituiti (la versione precedente resta nella cartella backup).</span></div></div>
  <div class="card"><textarea id="imp" rows="14" style="width:100%;font-family:ui-monospace,Menlo,monospace;font-size:13px" placeholder='{"tipo": "partita", "avversario": "...", ...}'></textarea>
    <div class="bar" style="margin-top:12px"><button class="primary" id="leggi">Controlla e apri</button><span class="muted" id="imp-err" style="color:var(--bad)"></span></div></div>
  <div class="card"><h2>Come funziona</h2><ol style="margin:0;padding-left:20px;line-height:1.8">
    <li>Stampa o importa in GoodNotes i fogli dalla pagina <a href="#/modelli">Fogli</a>.</li>
    <li>Durante la partita o l'allenamento compila il foglio (numeri o stanghette).</li>
    <li>Esporta la pagina da GoodNotes come immagine o PDF e mandala a Claude chiedendo di leggerla per il programma.</li>
    <li>Copia il testo che ti restituisce, incollalo qui e premi "Controlla e apri".</li>
    <li>Si apre il modulo già compilato: controlla, correggi se serve e salva.</li></ol></div>`;
  $('#scarica').download = `volley_stats_dati_${new Date().toISOString().slice(0, 10)}.json`;
  $('#ripristina').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    let J; try { J = JSON.parse(await f.text()); } catch { toast('Il file non è un file di dati valido', true); return; }
    if (!Array.isArray(J.atlete) || !Array.isArray(J.partite)) { toast('Il file non contiene dati del programma', true); return; }
    if (!confirm(`Sostituire i dati attuali con quelli del file?\n\nNel file: ${J.atlete.length} atlete, ${J.partite.length} partite, ${(J.allenamenti || []).length} allenamenti.\nAdesso: ${DB.atlete.length} atlete, ${DB.partite.length} partite, ${(DB.allenamenti || []).length} allenamenti.`)) { e.target.value = ''; return; }
    const prima = DB; DB = J;
    if (await save()) { toast('Dati caricati'); fillSeasons(); location.hash = '#/partite'; }
  };
  $('#leggi').onclick = () => {
    let raw = $('#imp').value.trim();
    const m = raw.match(/```(?:json)?\s*([\s\S]*?)```/); if (m) raw = m[1];
    let J; try { J = JSON.parse(raw); } catch { $('#imp-err').textContent = 'Il testo non è nel formato giusto: assicurati di aver copiato tutto il blocco.'; return; }
    if (J.tipo === 'partita') {
      IMPORT = J;
      const conv = DB.partite.find(p => !conDati(p) && ((J.data && p.data === J.data) || (J.avversario && norm(p.avversario) === norm(J.avversario))));
      location.hash = conv ? `#/partita/${conv.id}/modifica` : '#/partita/nuova';
    }
    else if (J.tipo === 'allenamenti') { IMPORT = J; location.hash = '#/importa/allenamenti'; }
    else $('#imp-err').textContent = 'Manca "tipo": deve essere "partita" o "allenamenti".';
  };
}

function viewImportaAllenamenti() {
  if (IMPORT?.tipo !== 'allenamenti') { location.hash = '#/importa'; return; }
  const J = IMPORT, avvisi = [...(J.dubbi || []).map(esc)];
  const nomi = [...new Set((J.sessioni || []).flatMap(s => Object.keys(s.presenze || {})))];
  const map = {}; nomi.forEach(n => { const a = trovaAtleta(n); if (a) map[n] = a.id; else avvisi.push(`<b>${esc(n)}</b> non è in rosa: le sue presenze verranno ignorate. Aggiungila in Atlete se serve e reimporta.`); });
  const sess = (J.sessioni || []).map(s => {
    const pres = {};
    for (const [n, v] of Object.entries(s.presenze || {})) { const st = STATO_IMPORT[norm(v)]; if (map[n] && st) pres[map[n]] = st; }
    if (s.data && (DB.allenamenti || []).some(t => t.data === s.data)) avvisi.push(`Esiste già un allenamento del ${dataLunga(s.data)}: verrà aggiunto un secondo allenamento con la stessa data. Toglilo se è un doppione.`);
    return { id: uid('t'), data: s.data || '', note: s.note || '', presenze: pres, usa: true };
  });
  const righe = DB.atlete.filter(a => (a.attiva && isU17(a)) || sess.some(s => s.presenze[a.id])).sort((a, b) => a.nome.localeCompare(b.nome));
  dirty = true;
  app.innerHTML = `
  <div class="head"><div class="grow"><div class="muted"><a href="#/importa">Importa</a></div><h1>Controlla le presenze importate</h1><div class="muted">Correggi le caselle se serve. Gli allenamenti con la spunta tolta non verranno salvati.</div></div></div>
  ${avvisi.length ? `<div class="card alert"><h3>Da controllare</h3><ul style="margin:4px 0 0;padding-left:18px">${avvisi.map(x => `<li>${x}</li>`).join('')}</ul></div>` : ''}
  <div class="card"><div class="tablewrap"><table class="imp-all"><thead>
    <tr><th class="name">Salva</th>${sess.map((s, i) => `<th><input type="checkbox" data-u="${i}" checked></th>`).join('')}</tr>
    <tr><th class="name">Data</th>${sess.map((s, i) => `<th><input type="date" data-d="${i}" value="${esc(s.data)}" style="width:140px"></th>`).join('')}</tr></thead><tbody>
    ${righe.map(a => `<tr><td class="name">${esc(a.nome)}</td>${sess.map((s, i) => `<td><select data-i="${i}" data-a="${a.id}" class="st-${s.presenze[a.id] || 'none'}">
      <option value="">—</option>${STATI.map(([k, l]) => `<option value="${k}" ${s.presenze[a.id] === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>`).join('')}</tr>`).join('')}
    <tr><td class="name">Note</td>${sess.map((s, i) => `<td><textarea data-n="${i}" rows="2" style="width:140px">${esc(s.note)}</textarea></td>`).join('')}</tr>
  </tbody></table></div></div>
  <div class="sticky-actions"><button onclick="history.back()">Annulla</button><button class="primary" id="ok">Salva allenamenti</button></div>`;
  app.addEventListener('change', e => { if (e.target.matches('select[data-i]')) e.target.className = 'st-' + (e.target.value || 'none'); });
  $('#ok').onclick = async () => {
    const out = [];
    for (let i = 0; i < sess.length; i++) {
      if (!$(`[data-u="${i}"]`).checked) continue;
      const data = $(`[data-d="${i}"]`).value;
      if (!data) { toast(`Manca la data dell'allenamento ${i + 1}`, true); return; }
      const presenze = {}; $$(`select[data-i="${i}"]`).forEach(s => { if (s.value) presenze[s.dataset.a] = s.value; });
      out.push({ id: sess[i].id, data, note: $(`[data-n="${i}"]`).value.trim(), presenze });
    }
    if (!out.length) { toast('Nessun allenamento selezionato', true); return; }
    const backup = JSON.parse(JSON.stringify(DB));
    (DB.allenamenti ||= []).push(...out);
    if (await save()) { dirty = false; IMPORT = null; SEASON = stagioneDi(out[0].data); store.set('stagione', SEASON); fillSeasons(); toast(`${out.length} allenamenti salvati`); location.hash = '#/allenamenti'; }
  };
}

/* ---------- Fogli da stampare / GoodNotes ---------- */
const MAX_CONV = 14;
/* convocazioni e presenze in campo per atleta. Le partite senza elenco convocate contano chi ha giocato. */
function convocazioni(partite) {
  const C = {};
  for (const p of partite) {
    const conv = p.convocate?.length ? p.convocate : Object.keys(p.statistiche || {});
    for (const id of new Set([...conv, ...Object.keys(p.statistiche || {})])) {
      const c = C[id] ||= { conv: 0, campo: 0 };
      if (conv.includes(id)) c.conv++;
      if (p.statistiche?.[id]) c.campo++;
    }
  }
  return C;
}

/* ---------- Convocazione ---------- */
function viewConvoca(id) {
  const orig = id ? DB.partite.find(p => p.id === id) : null;
  if (id && !orig) { app.innerHTML = '<div class="empty">Partita non trovata.</div>'; return; }
  const p = orig ? JSON.parse(JSON.stringify(orig)) : {
    id: uid('p'), stagione: SEASON, data: '', giornata: '', tipo: 'campionato', avversario: '', nome_breve: '',
    casa: true, set_noi: 0, set_loro: 0, note: '', statistiche: {}, convocate: [],
  };
  p.convocate = (p.convocate || []).filter(x => DB.atlete.some(a => a.id === x));
  const tutte = DB.atlete.filter(a => a.attiva || p.convocate.includes(a.id)).sort(ordCat);
  app.innerHTML = `
  <div class="head"><div class="grow"><div class="muted"><a href="#/partite">Partite</a></div><h1>${orig ? 'Convocazione · ' + esc(orig.avversario) : 'Convoca una nuova partita'}</h1>
    <div class="muted">Scegli fino a ${MAX_CONV} atlete. La partita resta "da giocare" finché non inserisci risultato e statistiche.</div></div></div>
  <div class="card"><h2>Partita</h2><div class="form" id="meta">
    <label>Avversario *<input name="avversario" value="${esc(p.avversario)}" placeholder="Net Volley Cinisello"></label>
    <label>Data<input type="date" name="data" value="${esc(p.data || '')}"></label>
    <label>Giornata<input name="giornata" value="${esc(p.giornata || '')}"></label>
    <label>Dove<select name="casa"><option value="1" ${p.casa ? 'selected' : ''}>Casa</option><option value="0" ${p.casa ? '' : 'selected'}>Trasferta</option></select></label>
    <label>Tipo<select name="tipo">${TIPI.map(t => `<option ${t === p.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  </div></div>
  <div class="card"><div class="bar" style="margin-bottom:10px"><h2 style="margin:0;flex:1">Convocate</h2>
    <span id="conta-conv" class="pill tag"></span><button id="c-u17">Tutte le U17</button><button id="c-none">Svuota</button></div>
    <div class="conv">${CATEGORIE.map(cat => `<div><h3>${cat}</h3><div class="chips">${tutte.filter(a => catOf(a) === cat).map(a =>
      `<label class="chip ${p.convocate.includes(a.id) ? 'on' : ''}"><input type="checkbox" value="${a.id}" ${p.convocate.includes(a.id) ? 'checked' : ''}>${esc(a.nome)}${isU17(a) && giorniAl(a.scadenza_certificato) !== null && giorniAl(a.scadenza_certificato) < 0 ? ' <span title="Certificato scaduto">⚠︎</span>' : ''}</label>`).join('') || '<span class="muted">Nessuna</span>'}</div></div>`).join('')}</div></div>
  <div class="sticky-actions"><button onclick="history.back()">Annulla</button><button id="save">Salva convocazione</button><button class="primary" id="save-print">Salva e prepara il foglio</button></div>`;
  const conta = () => { const n = p.convocate.length; const el = $('#conta-conv'); el.textContent = `${n} / ${MAX_CONV} convocate`; el.className = 'pill ' + (n > MAX_CONV ? 'loss' : n ? 'win' : 'tag'); };
  const paint = () => $$('.conv .chip').forEach(ch => { const cb = $('input', ch); cb.checked = p.convocate.includes(cb.value); ch.classList.toggle('on', cb.checked); });
  $$('.conv input[type=checkbox]').forEach(cb => cb.onchange = () => {
    if (cb.checked && p.convocate.length >= MAX_CONV) { cb.checked = false; toast(`Massimo ${MAX_CONV} convocate`, true); return; }
    p.convocate = cb.checked ? [...p.convocate, cb.value] : p.convocate.filter(x => x !== cb.value);
    dirty = true; paint(); conta();
  });
  $('#c-u17').onclick = () => {
    p.convocate = [...new Set([...p.convocate, ...tutte.filter(a => isU17(a) && a.attiva).map(a => a.id)])];
    if (p.convocate.length > MAX_CONV) toast(`Sei a ${p.convocate.length}: togline qualcuna per arrivare a ${MAX_CONV}`, true);
    dirty = true; paint(); conta();
  };
  $('#c-none').onclick = () => { p.convocate = []; dirty = true; paint(); conta(); };
  $('#meta').addEventListener('input', () => (dirty = true));
  conta();
  const salva = async dopo => {
    const f = $('#meta'), val = n => f.querySelector(`[name=${n}]`).value.trim();
    if (!val('avversario')) { toast('Inserisci l\'avversario', true); return; }
    if (p.convocate.length > MAX_CONV) { toast(`Hai ${p.convocate.length} convocate: il massimo è ${MAX_CONV}`, true); return; }
    const out = { ...p, avversario: val('avversario'), data: val('data') || null, giornata: val('giornata'), casa: val('casa') === '1', tipo: val('tipo') };
    if (out.data) out.stagione = stagioneDi(out.data);
    const backup = JSON.parse(JSON.stringify(DB));
    const i = DB.partite.findIndex(x => x.id === out.id);
    if (i >= 0) DB.partite[i] = out; else DB.partite.push(out);
    if (await save()) { dirty = false; SEASON = out.stagione; store.set('stagione', SEASON); fillSeasons(); toast('Convocazione salvata'); location.hash = dopo(out.id); }
  };
  $('#save').onclick = () => salva(id => '#/partita/' + id);
  $('#save-print').onclick = () => salva(id => '#/foglio/' + id);
}

/* ---------- Fogli da stampare / GoodNotes ---------- */
function foglioPartita(atl, vuote, info = {}, setN = null) {
  const rigaVuota = Array.from({ length: vuote }, () => null);
  const nr = Math.max(1, atl.length + vuote);
  const rhP = Math.min(16, (setN ? 163 : 150) / nr).toFixed(2);
  const fz = Math.min(12, 7 + parseFloat(rhP) * 0.35).toFixed(1);
  const val = v => v ? `<div class="pre">${esc(v)}</div>` : '';
  const chk = on => on ? '☒' : '☐';
  const dataIt = info.data ? new Date(info.data + 'T00:00:00').toLocaleDateString('it-IT') : '';
  const testa = setN ? `
    <div class="sh-meta">
      <div class="f w3">Avversario${val(info.avversario)}</div><div class="f w1">Data${val(dataIt)}</div>
      <div class="f setn"><span>SET</span><b>${setN}</b></div>
      <div class="f pg">Punteggio del set<div class="pgrow">Noi <span class="box wide"></span> Loro <span class="box wide"></span></div></div>
      <div class="f w3">Note<span class="mini-code">VS-SET-1</span></div>
    </div>` : null;
  return testa ? `<section class="sheet land">${testa}${tabellaFoglio(atl, rigaVuota, rhP, fz)}</section>` : `
  <section class="sheet land">
    <div class="sh-meta">
      <div class="f w3">Avversario${val(info.avversario)}</div><div class="f w1">Data${val(dataIt)}</div><div class="f w05">Giornata${val(info.giornata)}</div>
      <div class="f w1 opts"><span>${chk(info.casa === true)} Casa</span><span>${chk(info.casa === false)} Trasferta</span></div>
      <div class="f w15 opts"><span>${chk(info.tipo === 'campionato')} Campionato</span><span>${chk(info.tipo === 'amichevole')} Amichevole</span><span>${chk(info.tipo === 'torneo' || info.tipo === 'coppa')} Torneo/Coppa</span></div>
      <div class="f w1 set"><span class="lbl">Set</span><div>Noi <span class="box"></span></div><div>Loro <span class="box"></span></div></div>
    </div>
    <div class="sh-meta"><div class="f par">Parziali: 1° <span class="lbox"></span> 2° <span class="lbox"></span> 3° <span class="lbox"></span> 4° <span class="lbox"></span> 5° <span class="lbox"></span></div><div class="f w1">Note<span class="mini-code">VS-PARTITA-2</span></div></div>
    ${tabellaFoglio(atl, rigaVuota, rhP, fz)}
  </section>`;
}
function tabellaFoglio(atl, rigaVuota, rhP, fz) {
  return `
    <table class="sh-tab v2" style="--rh:${rhP}mm;--fz:${fz}pt"><thead><tr><th class="c-n" rowspan="2">Atleta</th><th class="c-in" rowspan="2">In</th>
      <th class="h-p" colspan="${PFOND.length}">PUNTI · cosa fa bene</th><th class="h-e" colspan="${FOND.length}">ERRORI · cosa sbaglia</th></tr>
      <tr>${PFOND.map(f => `<th class="h-p">${f[1]}</th>`).join('')}${FOND.map(f => `<th class="h-e">${f[1]}</th>`).join('')}</tr></thead><tbody>
      ${[...atl, ...rigaVuota].map((a, i, arr) => `<tr class="${a && arr[i + 1] && catOf(arr[i + 1]) !== catOf(a) ? 'cat-sep' : ''}"><td class="c-n">${a ? esc(a.nome) + (catOf(a) === 'U15' ? ' <span class="c-cat">U15</span>' : '') : ''}</td><td class="c-in"><span class="sq"></span></td>${PFOND.map((f, i) => `<td class="d-p${i === PFOND.length - 1 ? ' sep' : ''}"></td>`).join('')}${FOND.map(() => '<td></td>').join('')}</tr>`).join('')}
    </tbody></table>`;
}
function foglioPresenze(atl, vuote) {
  const nCol = 12, rigaVuota = Array.from({ length: vuote }, () => null);
  const rhA = Math.min(10, 150 / (atl.length + vuote + 1)).toFixed(2);
  return `
  <section class="sheet land">
    <div class="sh-top"><div class="sh-t">PRESENZE ALLENAMENTI · ${esc(DB.squadra)}</div><div class="sh-code">MODELLO VS-PRESENZE-1</div></div>
    <div class="sh-hint" style="margin:2px 0 6px">Scrivi la data in cima a ogni colonna. In ogni casella: <b>P</b> presente · <b>R</b> ritardo · <b>A</b> assente · <b>I</b> infortunio. Vuota = non registrata.</div>
    <table class="sh-tab pres" style="--rh:${rhA}mm"><thead><tr><th class="c-n">Atleta</th>${Array.from({ length: nCol }, () => '<th class="c-d">__ / __</th>').join('')}</tr></thead><tbody>
      ${[...atl, ...rigaVuota].map(a => `<tr><td class="c-n">${a ? esc(a.nome) : ''}</td>${Array.from({ length: nCol }, () => '<td></td>').join('')}</tr>`).join('')}
      <tr class="notes"><td class="c-n">Note</td>${Array.from({ length: nCol }, () => '<td></td>').join('')}</tr>
    </tbody></table>
  </section>`;
}
const landscape = () => document.head.insertAdjacentHTML('beforeend', '<style id="page-style">@page{size:A4 landscape;margin:0}</style>');

function viewFoglio(id) {
  const p = DB.partite.find(x => x.id === id);
  if (!p) { app.innerHTML = '<div class="empty">Partita non trovata.</div>'; return; }
  const ids = p.convocate?.length ? p.convocate : DB.atlete.filter(a => a.attiva).map(a => a.id);
  const atl = DB.atlete.filter(a => ids.includes(a.id)).sort(ordCat);
  const vuote = store.get('vuote-conv', 0), perSet = store.get('foglio-per-set', true), nF = store.get('fogli-n', 5);
  app.innerHTML = `
  <div class="head noprint"><div class="grow"><div class="muted"><a href="#/partita/${p.id}">${esc(p.avversario)}</a></div><h1>${perSet ? 'Fogli per set' : 'Foglio partita'}</h1>
    <div class="muted">${p.convocate?.length ? `${p.convocate.length} convocate` : 'Nessuna convocazione: ci sono tutte le atlete attive'} · Stampa → Salva come PDF e aprilo in GoodNotes.</div></div>
    <a class="btn" href="#/convoca/${p.id}">Modifica convocazione</a>
    <label class="check"><input type="checkbox" id="per-set" ${perSet ? 'checked' : ''}> Un foglio per set</label>
    ${perSet ? `<label class="check">Fogli <select id="nf">${[3, 4, 5].map(n => `<option ${n === nF ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
    <label class="check">Righe vuote <input type="number" id="vuote" min="0" max="8" value="${vuote}" style="width:60px"></label>
    <button class="primary" onclick="window.print()">Stampa / PDF</button></div>
  <div class="sheet-wrap">${perSet ? Array.from({ length: nF }, (_, i) => foglioPartita(atl, vuote, p, i + 1)).join('') : foglioPartita(atl, vuote, p)}</div>`;
  landscape();
  $('#per-set').onchange = e => { store.set('foglio-per-set', e.target.checked); render(); };
  if ($('#nf')) $('#nf').onchange = e => { store.set('fogli-n', +e.target.value); render(); };
  $('#vuote').onchange = e => { store.set('vuote-conv', Math.max(0, Math.min(8, num(e.target.value)))); render(); };
}

function viewModelli() {
  const tipo = store.get('modello', 'partita');
  const atl = DB.atlete.filter(a => a.attiva && (tipo !== 'presenze' || isU17(a))).sort(ordCat);
  const vuote = store.get('modello-vuote', tipo !== 'presenze' ? 2 : 3);
  const daGiocare = DB.partite.filter(p => !conDati(p)).sort((x, y) => (x.data || '').localeCompare(y.data || ''));
  app.innerHTML = `
  <div class="head noprint"><div class="grow"><div class="muted"><a href="#/importa">Importa</a></div><h1>Fogli da stampare / GoodNotes</h1>
    <div class="muted">Foglio generico con tutte le atlete attive. Per una partita precisa usa la convocazione: il foglio conterrà solo le convocate.</div></div>
    <select id="tipo"><option value="partita" ${tipo === 'partita' ? 'selected' : ''}>Foglio partita generico</option><option value="set" ${tipo === 'set' ? 'selected' : ''}>Fogli per set generici (5)</option><option value="presenze" ${tipo === 'presenze' ? 'selected' : ''}>Foglio presenze (U17)</option></select>
    <label class="check">Righe vuote <input type="number" id="vuote" min="0" max="8" value="${vuote}" style="width:60px"></label>
    <button class="primary" onclick="window.print()">Stampa / PDF</button></div>
  ${tipo !== 'presenze' ? `<div class="card noprint"><div class="bar"><h3 style="margin:0;flex:1">Fogli delle partite da giocare</h3><a class="btn" href="#/convoca/nuova">+ Convoca una partita</a></div>
    ${daGiocare.length ? `<div class="chips" style="margin-top:10px">${daGiocare.map(p => `<a class="chip" href="#/foglio/${p.id}">${esc(p.avversario)}${p.data ? ' · ' + new Date(p.data + 'T00:00:00').toLocaleDateString('it-IT') : ''} · ${p.convocate?.length || 0} conv.</a>`).join('')}</div>` : '<div class="muted" style="margin-top:6px">Nessuna partita convocata.</div>'}</div>` : ''}
  <div class="sheet-wrap">${tipo === 'partita' ? foglioPartita(atl, vuote) : tipo === 'set' ? [1, 2, 3, 4, 5].map(n => foglioPartita(atl, vuote, {}, n)).join('') : foglioPresenze(atl, vuote)}</div>`;
  landscape();
  $('#tipo').onchange = e => { store.set('modello', e.target.value); render(); };
  $('#vuote').onchange = e => { store.set('modello-vuote', Math.max(0, Math.min(8, num(e.target.value)))); render(); };
}

/* ---------- Scheda personale da condividere ---------- */
function schedaHtml(id, ps, numeri) {
  const a = atleta(id), s = aggrega(ps)[id], cv = convocazioni(ps)[id] || { conv: 0, campo: 0 };
  const pr = isU17(a) ? presenzeAgg(allenamentiDi(SEASON))[id] : null;
  const labels = ps.map(etichetta), missing = ps.map(p => !p.statistiche[id]);
  const vals = f => ps.map(p => p.statistiche[id] ? f(p.statistiche[id]) : null);
  const msg = a.messaggi?.[SEASON] || '';
  const [p1, p2] = s ? priorita(s) : [[], []];
  const fz = s ? forza(s) : [];
  const badge = (l, v) => `<div class="sc-b"><div class="l">${l}</div><div class="v">${v}</div></div>`;
  return `
  <section class="scheda">
    <div class="sc-head"><div><div class="sc-name">${esc(a.nome)}</div><div class="sc-sub">${esc(a.nome_completo || '')}${a.nome_completo ? ' · ' : ''}${catOf(a)} · stagione ${esc(SEASON)}</div></div>
      <div class="sc-team">${esc(DB.squadra)}</div></div>
    <div class="sc-badges">${badge('Partite giocate', `${cv.campo}<span> su ${cv.conv} convocazioni</span>`)}
      ${pr ? badge('Presenze agli allenamenti', `${pr.perc}%<span> (${pr.presente + pr.ritardo} su ${pr.tot})</span>`) : ''}
      ${s ? badge('Punto di forza', fz.length ? elenco(fz) : '<span>da scoprire</span>') : ''}
      ${s ? badge('Su cosa lavorare', p1.length ? elenco(p1) : '<span>—</span>') : ''}</div>
    ${s ? `
    <div><h3>Il tuo +/- partita dopo partita</h3>${legenda([['var(--good)', 'Più punti che errori'], ['var(--bad)', 'Più errori che punti'], ['', 'Partita non giocata', 'hatch']])}
      ${Charts.line({ labels, missing, width: 640, height: 175, showY: numeri, series: [{ name: '+/-', values: vals(pmOf), color: 'var(--accent)', fill: 'pm', signPoints: true, width: 3, r: 5.5 }] })}</div>
    <div class="sc-grid">
      <div><h3>Punti fatti ed errori punto</h3>${legenda([['var(--good)', 'Punti', 'ln'], ['var(--bad)', 'Errori (sotto lo zero)', 'ln']])}
        ${Charts.line({ labels, missing, width: 400, height: 225, showY: numeri, fmt: v => Math.abs(v), series: [{ name: 'Punti', values: vals(pt), color: 'var(--good)', fill: 'area', width: 3 }, { name: 'Errori', values: vals(x => -errTot(x)), color: 'var(--bad)', fill: 'area', marker: 'square', width: 3, tipFmt: v => -v }] })}</div>
      <div><h3>Punti ed errori per fondamentale</h3>${graficoFondamentali(s.pf, s.err, { width: 400, height: 225, showY: numeri, labels: numeri ? true : false })}</div>
    </div>
    <div class="sc-obj"><h3>Obiettivi</h3><ul class="sc-goals">
        ${fz.length ? `<li><b>Continua così in ${elenco(fz).toLowerCase()}</b>: è il fondamentale in cui porti più punti alla squadra.</li>` : ''}
        ${p1.length ? `<li><b>Priorità: ${elenco(p1).toLowerCase()}</b>. È dove perdiamo più punti: lavoriamoci insieme in allenamento.</li>` : ''}
        ${p2.length ? `<li><b>Poi: ${elenco(p2).toLowerCase()}</b>.</li>` : ''}
        ${pr && pr.perc < 85 ? `<li><b>Presenza agli allenamenti</b>: ogni allenamento conta, cerca di non mancare.</li>` : ''}
    </ul></div>` : '<div class="empty">Nessuna partita giocata in questa stagione.</div>'}
    <div class="sc-msg"><h3>Dal tuo allenatore</h3><div class="sc-msg-t ${msg ? '' : 'vuoto'}">${msg ? esc(msg).replace(/\n/g, '<br>') : 'Scrivi qui un messaggio personale (compare solo se lo inserisci).'}</div></div>
  </section>`;
}
function viewScheda(id) {
  const a = DB.atlete.find(x => x.id === id);
  if (!a) { app.innerHTML = '<div class="empty">Atleta non trovata.</div>'; return; }
  const am = store.get('amichevoli', true), numeri = store.get('scheda-numeri', false);
  const ps = partiteGiocate(SEASON, am);
  app.innerHTML = `
  <div class="head noprint"><div class="grow"><div class="muted"><a href="#/atleta/${id}">${esc(a.nome)}</a></div><h1>Scheda da condividere</h1>
    <div class="muted">Una pagina A4 da salvare in PDF (Stampa → Salva come PDF) e mandare all'atleta.</div></div>
    <label class="check"><input type="checkbox" id="num" ${numeri ? 'checked' : ''}> Mostra i numeri</label>
    <label class="check"><input type="checkbox" id="am" ${am ? 'checked' : ''}> Includi amichevoli</label>
    <button class="primary" onclick="window.print()">Stampa / PDF</button></div>
  <div class="card noprint"><h3>Messaggio personale (stagione ${esc(SEASON)})</h3>
    <textarea id="msg" rows="3" style="width:100%" placeholder="Es. Grande crescita in attacco nelle ultime partite! Ora concentriamoci sulla ricezione.">${esc(a.messaggi?.[SEASON] || '')}</textarea>
    <div class="bar" style="margin-top:8px"><button id="salva-msg">Salva messaggio</button><span class="muted" style="font-size:12px">Viene stampato in fondo alla scheda.</span></div></div>
  ${schedaHtml(id, ps, numeri)}`;
  document.head.insertAdjacentHTML('beforeend', '<style id="page-style">@page{size:A4 portrait;margin:0}</style>');
  $('#num').onchange = e => { store.set('scheda-numeri', e.target.checked); render(); };
  $('#am').onchange = e => { store.set('amichevoli', e.target.checked); render(); };
  $('#msg').oninput = () => (dirty = true);
  $('#salva-msg').onclick = async () => {
    const t = $('#msg').value.trim();
    a.messaggi = { ...(a.messaggi || {}) }; if (t) a.messaggi[SEASON] = t; else delete a.messaggi[SEASON];
    if (await save()) { dirty = false; toast('Messaggio salvato'); render(); }
  };
}
function viewSchede() {
  const am = store.get('amichevoli', true), numeri = store.get('scheda-numeri', false), cat = store.get('schede-cat', 'Tutte');
  const ps = partiteGiocate(SEASON, am);
  const ids = DB.atlete.filter(a => a.attiva && inCat(a.id, cat)).sort(ordCat).map(a => a.id);
  app.innerHTML = `
  <div class="head noprint"><div class="grow"><div class="muted"><a href="#/report">Report squadra</a></div><h1>Schede personali</h1>
    <div class="muted">Una pagina per atleta: Stampa → Salva come PDF crea un unico file con tutte le schede.</div></div>
    ${selCat('schede-cat')}<label class="check"><input type="checkbox" id="num" ${numeri ? 'checked' : ''}> Mostra i numeri</label>
    <label class="check"><input type="checkbox" id="am" ${am ? 'checked' : ''}> Includi amichevoli</label>
    <button class="primary" onclick="window.print()">Stampa / PDF</button></div>
  ${ids.map(id => schedaHtml(id, ps, numeri)).join('')}`;
  bindCat('schede-cat');
  document.head.insertAdjacentHTML('beforeend', '<style id="page-style">@page{size:A4 portrait;margin:0}</style>');
  $('#num').onchange = e => { store.set('scheda-numeri', e.target.checked); render(); };
  $('#am').onchange = e => { store.set('amichevoli', e.target.checked); render(); };
}

/* ---------- avvio ---------- */
(async () => {
  try { await load(); } catch (e) { app.innerHTML = `<div class="card empty">Non riesco a leggere i dati: ${esc(e.message)}</div>`; return; }
  fillSeasons();
  if (!location.hash) location.hash = '#/partite'; else render();
  lastHash = location.hash;
})();

/* ---------- Tabelle a schermo intero ----------
   Ogni riquadro con una tabella ha il pulsante "Schermo intero": il riquadro occupa tutta la finestra
   e resta così anche dopo i salvataggi (la pagina viene ridisegnata), finché non premi Esc o "Chiudi". */
let FULL = null;
function decoraTabelle() {
  const cards = $$('#app .card').filter(c => $('.tablewrap', c) && !c.closest('.print-only') && !$('.fs-bar', c));
  cards.forEach((c, i) => {
    $('.tablewrap', c).insertAdjacentHTML('beforebegin', `<div class="fs-bar noprint"><button class="small fs-btn" title="Mostra la tabella a tutto schermo (Esc per uscire)">⤢ Schermo intero</button></div>`);
    $('.fs-btn', c).onclick = () => FULL ? esciFull() : entraFull(c, i);
  });
  if (FULL && FULL.hash === location.hash && cards[FULL.idx]) {
    const c = cards[FULL.idx];
    attivaFull(c);
    c.scrollTop = FULL.top; $('.tablewrap', c).scrollLeft = FULL.left;
  } else if (FULL) { FULL = null; document.body.classList.remove('has-full'); }
}
function attivaFull(c) {
  c.classList.add('full'); document.body.classList.add('has-full');
  $('.fs-btn', c).textContent = '✕ Chiudi schermo intero';
  c.onscroll = () => { if (FULL) FULL.top = c.scrollTop; };
  $('.tablewrap', c).onscroll = e => { if (FULL) FULL.left = e.target.scrollLeft; };
}
function entraFull(c, i) { FULL = { hash: location.hash, idx: i, top: 0, left: 0 }; attivaFull(c); }
function esciFull() {
  FULL = null; document.body.classList.remove('has-full');
  $$('#app .card.full').forEach(c => { c.classList.remove('full'); c.onscroll = null; const b = $('.fs-btn', c); if (b) b.textContent = '⤢ Schermo intero'; });
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && FULL && !document.querySelector('dialog[open]')) esciFull(); });
new MutationObserver(() => decoraTabelle()).observe(document.getElementById('app'), { childList: true });
