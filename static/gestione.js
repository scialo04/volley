/* Gestione società: squadre, persone, certificati, pagamenti, abbigliamento, progetti e to do.
   Dati in gestione.json (separato dalle statistiche U17), documenti nella cartella documenti/. */
let GDB = null;
const RUOLI = ['atleta', 'allenatore', 'accompagnatore', 'dirigente', 'genitore'];
const METODI = ['contanti', 'bonifico', 'Satispay', 'carta/POS', 'PayPal', 'altro'];
const STATI_ORD = [['richiesto', 'Richiesto'], ['ordinato', 'Ordinato'], ['consegnato', 'Consegnato']];
const oggi = () => new Date().toISOString().slice(0, 10);
const euro = v => (Math.round(v * 100) / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
const dataBreve = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

async function gload(force) {
  if (GDB && !force) return GDB;
  const r = await fetch('/api/gestione'); const j = await r.json();
  if (!r.ok) throw new Error(j.errore || 'Errore di lettura');
  VER.gestione = r.headers.get('X-Versione');
  GDB = j;
  /* vecchio formato delle richieste di abbigliamento (una riga per persona): convertito in ordini per squadra */
  const vecchie = GDB.ordini.filter(x => x.persona);
  if (vecchie.length) {
    GDB.ordini = GDB.ordini.filter(x => !x.persona);
    const perSq = {};
    for (const r of vecchie) {
      const sq = r.squadra || (P(r.persona)?.squadre || [])[0] || '';
      const o = perSq[sq] ||= { id: uid('od'), nome: `Richieste ${SQ(sq)?.nome || ''}`.trim(), squadra: sq, articoli: [], stato: 'aperto', data: r.data || oggi(), righe: {}, persone: {}, extra: [] };
      if (!o.articoli.includes(r.articolo)) o.articoli.push(r.articolo);
      (o.righe[r.persona] ||= {})[r.articolo] = { taglia: r.taglia || 'Unica', qta: +r.quantita || 1 };
      o.persone[r.persona] = { stampa: r.personalizzazione || '', numero: '', pagato: !!r.pagato };
      if (!(P(r.persona)?.squadre || []).includes(sq)) o.extra.push(r.persona);
    }
    GDB.ordini.push(...Object.values(perSq));
  }
  return GDB;
}
async function gsave() {
  const r = await fetch('/api/gestione', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Versione-Base': VER.gestione || '' }, body: JSON.stringify(GDB) });
  const j = await r.json();
  if (r.status === 409) { dirty = false; alert(j.errore); await gload(true); render(); return false; }
  if (!r.ok) { toast(j.errore || 'Salvataggio non riuscito', true); await gload(true); return false; }
  VER.gestione = r.headers.get('X-Versione');
  GDB = j; aggiornaRiepilogo(); return true;
}
/* esegue una modifica, salva e ridisegna la pagina */
async function gdo(fn, msg) {
  fn();
  const ok = await gsave();
  if (ok) toast(msg ? (typeof msg === 'function' ? msg() : msg) : '✓ Salvato');
  RESTA_QUI = window.scrollY;   /* ridisegna la pagina senza tornare in cima */
  render();
  return ok;
}
function gview(fn) {
  return async (...a) => {
    try { await gload(); } catch (e) { app.innerHTML = `<div class="card empty">Non riesco a leggere i dati di gestione: ${esc(e.message)}</div>`; return; }
    fn(...a);
  };
}

/* ---------- utilità ---------- */
const P = id => GDB.persone.find(p => p.id === id);
const SQ = id => GDB.squadre.find(s => s.id === id);
const PR = id => GDB.progetti.find(p => p.id === id);
const nomeP = p => p ? `${p.nome}${p.cognome ? ' ' + p.cognome : ''}` : '?';
const ordP = (a, b) => (a.cognome || a.nome).localeCompare(b.cognome || b.nome) || a.nome.localeCompare(b.nome);
const optSquadre = (sel, vuota = '—') => `<option value="">${vuota}</option>` + GDB.squadre.map(s => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.nome)}</option>`).join('');
const optPersone = (sel, filtro = () => true) => '<option value="">Scegli…</option>' + [...GDB.persone].filter(filtro).sort(ordP).map(p => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(nomeP(p))}</option>`).join('');
const optRuoli = sel => RUOLI.map(r => `<option ${r === sel ? 'selected' : ''}>${r}</option>`).join('');
const certP = p => certBadge(p.certificato_scadenza);
const form = el => Object.fromEntries([...el.querySelectorAll('[name]')].map(i => [i.name, i.type === 'checkbox' ? i.checked : i.value.trim()]));

/* persone a cui si applica una quota */
function personeVoce(v) {
  const L = personeVoceTutte(v);
  /* con rate per ruolo e rate generali vuote, chi ha un ruolo senza rate non deve niente */
  return v.piani && !(v.rate || []).length ? L.filter(p => v.piani[ruoloIn(v, p.id)]?.length || v.importi?.[p.id]) : L;
}
function personeVoceTutte(v) {
  const a = v.applica || {};
  if (a.tipo === 'squadra') return GDB.persone.filter(p => (p.squadre || []).includes(a.id) && (!a.ruolo || p.ruolo === a.ruolo));
  if (a.tipo === 'progetto') { const pr = PR(a.id); return pr ? pr.partecipanti.filter(x => !a.ruolo || x.ruolo === a.ruolo).map(x => P(x.persona)).filter(Boolean) : []; }
  return (a.ids || []).map(P).filter(Boolean);
}
/* la quota riguarda questa persona? (rispetta squadra/progetto e il ruolo scelto) */
const siApplica = (v, pid) => personeVoce(v).some(p => p.id === pid);
const nonDovuta = '<td class="name"><span class="muted" title="Questa quota non riguarda questa persona">—</span></td>';
/* ruolo con cui la persona partecipa (nel progetto conta il ruolo da partecipante) */
function ruoloIn(v, pid) {
  const a = v.applica || {};
  if (a.tipo === 'progetto') { const x = PR(a.id)?.partecipanti.find(y => y.persona === pid); if (x) return x.ruolo; }
  return P(pid)?.ruolo;
}
/* rate della persona: quelle del suo ruolo se la quota ne ha, altrimenti quelle generali */
const rateDi = (v, pid) => { const r = pid ? ruoloIn(v, pid) : null; return (r && v.piani?.[r]?.length ? v.piani[r] : v.rate) || []; };
const totaleRate = (v, pid) => rateDi(v, pid).reduce((s, r) => s + (+r.importo || 0), 0);
const testoRate = L => L.map(r => `${r.nome} ${euro(r.importo)}${r.scadenza ? ' entro ' + dataBreve(r.scadenza) : ''}`).join(' + ');
function descRate(v) {
  const piani = Object.entries(v.piani || {}).filter(([, L]) => L?.length);
  if (!piani.length) return testoRate(v.rate || []);
  return [...piani.map(([r, L]) => `${r}: ${testoRate(L)}`), ...(v.rate?.length ? [`altri: ${testoRate(v.rate)}`] : [])].join(' · ');
}
/* situazione di una persona su una quota: dovuto, versato, residuo e prossima rata */
function statoQuota(v, pid) {
  const base = totaleRate(v, pid), dovuto = v.importi?.[pid] ?? base, k = base ? dovuto / base : 1;
  const vers = GDB.versamenti.filter(x => x.voce === v.id && x.persona === pid);
  const versato = vers.reduce((s, x) => s + x.importo, 0);
  let cum = 0, prossima = null;
  for (const r of rateDi(v, pid)) {
    cum += (+r.importo || 0) * k;
    if (cum - versato > 0.005) { prossima = { nome: r.nome, manca: cum - versato, scadenza: r.scadenza, scaduta: !!r.scadenza && r.scadenza < oggi() }; break; }
  }
  return { dovuto, versato, residuo: Math.max(0, dovuto - versato), prossima, vers };
}
function pillQuota(st) {
  if (st.dovuto && st.residuo < 0.005) return '<span class="pill win">Pagato</span>';
  if (!st.prossima) return st.versato ? '<span class="pill tag">In corso</span>' : '<span class="pill tag">—</span>';
  return `<span class="pill ${st.prossima.scaduta ? 'loss' : st.versato ? 'warn' : 'tag'}">${st.prossima.scaduta ? 'Scaduta: ' : 'Prossima: '}${esc(st.prossima.nome || 'rata')} ${euro(st.prossima.manca)}${st.prossima.scadenza ? ' · ' + dataBreve(st.prossima.scadenza) : ''}</span>`;
}
async function caricaDocumento(file, persona, tipo) {
  const cartella = slug(nomeP(persona)) || persona.id;
  const r = await fetch(`/api/documenti?cartella=${encodeURIComponent(cartella)}&nome=${encodeURIComponent(file.name)}`, { method: 'POST', body: file });
  const j = await r.json();
  if (!r.ok) { toast(j.errore || 'Caricamento non riuscito', true); return; }
  await gdo(() => { (persona.documenti ||= []).push({ file: j.file, nome: file.name, tipo, data: oggi() }); }, 'Documento salvato');
}
const docLink = d => `<a class="doc" href="/documenti/${encodeURI(d.file)}" target="_blank" rel="noopener">${d.tipo === 'certificato' ? '🩺' : '📄'} ${esc(d.nome)} <span class="muted">${dataBreve(d.data)}</span></a>`;
const urgenza = t => !t.fatto && t.scadenza ? (t.scadenza < oggi() ? 'loss' : t.scadenza <= new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) ? 'warn' : 'tag') : 'tag';

const daConsegnare = () => GDB.versamenti.filter(x => x.da_consegnare);
const chipVers = x => `<span class="doc">${x.data ? dataBreve(x.data) : 'senza data'} · ${euro(x.importo)} · ${esc(x.metodo || '')}${x.note ? ' · ' + esc(x.note) : ''}${x.da_consegnare ? ` <span class="pill warn">da consegnare</span> <a href="#" class="vc" data-v="${x.id}" title="Segna come consegnato in amministrazione">consegnato</a>` : ''} <a href="#" class="vx" data-v="${x.id}" title="Elimina">✕</a></span>`;
function bindConsegna() {
  $$('.vc').forEach(a => a.onclick = e => { e.preventDefault(); gdo(() => { delete GDB.versamenti.find(x => x.id === a.dataset.v).da_consegnare; }, 'Segnato come consegnato'); });
}

/* ---------- Aggiunta da file (non modifica né cancella niente di quello che c'è) ---------- */
const chiaveNome = (c, n) => norm(`${c || ''} ${n || ''}`);
function unisciAggiunta(G, imp, sqId) {
  const rep = { nuove: [], esistenti: [], completati: 0, quoteNuove: [], quoteEsistenti: [], importi: 0, pagamenti: 0, totale: 0, consegnare: 0, saltati: [], errori: [] };
  let sq = sqId ? G.squadre.find(x => x.id === sqId) : null;
  if (!sq) { sq = { id: uid('sq'), nome: imp.squadra?.nome || 'Nuova squadra', stagione: imp.squadra?.stagione || '' }; G.squadre.push(sq); rep.squadraNuova = true; }
  rep.squadra = sq.nome;
  rep.colonneNuove = []; rep.valori = 0;
  const colonne = {};
  for (const c of imp.colonne || []) {
    let k = (sq.campi || []).find(y => norm(y.nome) === norm(c.nome));
    if (!k) { k = { id: uid('cp'), nome: c.nome, tipo: TIPI_CAMPO.some(([t]) => t === c.tipo) ? c.tipo : 'testo', opzioni: c.opzioni || '' }; (sq.campi ||= []).push(k); rep.colonneNuove.push(k.nome); }
    colonne[norm(c.nome)] = k;
  }
  const giaPagato = new Set(G.versamenti.map(x => x.voce + '|' + x.persona));
  const trovaP = k => G.persone.find(q => chiaveNome(q.cognome, q.nome) === k) || G.persone.find(q => chiaveNome(q.nome, q.cognome) === k);
  for (const x of imp.persone || []) {
    if (!String(x.nome || '').trim()) { rep.errori.push('Una persona senza nome è stata saltata'); continue; }
    let p = trovaP(chiaveNome(x.cognome, x.nome));
    if (!p) { p = { id: uid('pe'), nome: x.nome.trim(), cognome: (x.cognome || '').trim(), ruolo: RUOLI.includes(x.ruolo) ? x.ruolo : 'atleta', squadre: [], documenti: [] }; G.persone.push(p); rep.nuove.push(nomeP(p)); }
    else if (!rep.esistenti.includes(nomeP(p))) rep.esistenti.push(nomeP(p));
    for (const f of ['data_nascita', 'certificato_scadenza', 'telefono', 'email']) if (x[f] && !p[f]) { p[f] = x[f]; if (!rep.nuove.includes(nomeP(p))) rep.completati++; }
    if (!(p.squadre ||= []).includes(sq.id)) p.squadre.push(sq.id);
    for (const [nc, val] of Object.entries(x.valori || {})) { const k = colonne[norm(nc)]; if (k && val !== null && val !== '' && p.valori?.[k.id] === undefined) { (p.valori ||= {})[k.id] = val; rep.valori++; } }
    if (x.iscritta && !p.iscrizioni?.[sq.id]) (p.iscrizioni ||= {})[sq.id] = typeof x.iscritta === 'string' ? x.iscritta : oggi();
  }
  const quote = {};
  for (const q of imp.quote || []) {
    let v = G.voci.find(y => norm(y.nome) === norm(q.nome) && y.applica?.tipo === 'squadra' && y.applica.id === sq.id);
    if (!v) { v = { id: uid('vo'), nome: q.nome, applica: { tipo: 'squadra', id: sq.id, ruolo: q.ruolo || null }, rate: (q.rate || []).map(r => ({ nome: r.nome || 'Rata', importo: +r.importo || 0, scadenza: r.scadenza || null })), importi: {} };
      if (q.piani) v.piani = Object.fromEntries(Object.entries(q.piani).map(([r, L]) => [r, L.map(x => ({ nome: x.nome || 'Rata', importo: +x.importo || 0, scadenza: x.scadenza || null }))]));
      G.voci.push(v); rep.quoteNuove.push(v.nome); }
    else rep.quoteEsistenti.push(v.nome);
    quote[norm(q.nome)] = v;
    for (const [chi, val] of Object.entries(q.importi || {})) { const p = trovaP(norm(chi)); if (p && (v.importi ||= {})[p.id] === undefined) { v.importi[p.id] = +val; rep.importi++; } }
  }
  for (const x of imp.pagamenti || []) {
    const p = trovaP(norm(x.persona)), v = quote[norm(x.quota)] || G.voci.find(y => norm(y.nome) === norm(x.quota));
    if (!p || !v || !(+x.importo > 0)) { rep.errori.push(`Pagamento non riconosciuto: ${x.persona} · ${x.quota}`); continue; }
    if (giaPagato.has(v.id + '|' + p.id)) { rep.saltati.push(`${nomeP(p)} · ${v.nome}`); continue; }
    const n = { id: uid('ve'), voce: v.id, persona: p.id, importo: +x.importo, data: x.data || null, metodo: x.metodo || 'altro', note: x.note || '' };
    if (x.da_consegnare) { n.da_consegnare = true; rep.consegnare += n.importo; }
    G.versamenti.push(n); rep.pagamenti++; rep.totale += n.importo;
  }
  rep.saltati = [...new Set(rep.saltati)];
  return rep;
}
function anteprimaAggiunta(imp, nomeFile) {
  const box = $('#agg-box'), ns = norm(imp.squadra?.nome || ''), suggerita = GDB.squadre.find(x => norm(x.nome) === ns) || GDB.squadre.find(x => ns && (norm(x.nome).includes(ns) || ns.includes(norm(x.nome))));
  const disegna = sqId => {
    const rep = unisciAggiunta(JSON.parse(JSON.stringify(GDB)), imp, sqId);
    const elenco = (t, L) => L.length ? `<div style="margin-top:6px"><b>${t}</b> <span class="muted" style="font-size:12px">${L.map(esc).join(', ')}</span></div>` : '';
    box.innerHTML = `<div class="card" style="border-color:var(--accent)"><h2>Aggiungi dati da ${esc(nomeFile)}</h2>
      <div class="muted" style="font-size:12px;margin-bottom:10px">Vengono solo <b>aggiunti</b> persone, quote e pagamenti: niente di quello che c'è già viene cambiato o cancellato. Delle persone già presenti si completano solo i dati vuoti; se una persona ha già un pagamento su quella quota, i pagamenti del file per lei vengono saltati.</div>
      <div class="inl"><label>Squadra<select id="agg-sq"><option value="">Crea nuova: ${esc(imp.squadra?.nome || '')}</option>${GDB.squadre.map(x => `<option value="${x.id}" ${x.id === sqId ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label></div>
      <div class="kpis" style="margin-top:12px">${kpi('Persone nuove', rep.nuove.length)}${kpi('Già presenti', rep.esistenti.length)}${kpi('Quote nuove', rep.quoteNuove.length)}${kpi('Pagamenti', rep.pagamenti)}${kpi('Importo pagamenti', euro(rep.totale))}${kpi('Da consegnare', euro(rep.consegnare))}</div>
      ${elenco('Nuove:', rep.nuove)}${elenco('Già presenti (aggiunte alla squadra, completati solo i dati vuoti):', rep.esistenti)}
      ${elenco('Colonne aggiunte alla squadra:', rep.colonneNuove)}${rep.valori ? `<div style="margin-top:6px"><b>Valori nelle colonne:</b> <span class="muted" style="font-size:12px">${rep.valori}</span></div>` : ''}
      ${elenco('Quote create:', rep.quoteNuove.map(n => { const q = (imp.quote || []).find(y => norm(y.nome) === norm(n)); return `${n} (${(q?.rate || []).map(r => `${r.nome} ${euro(r.importo)}${r.scadenza ? ' entro ' + dataBreve(r.scadenza) : ''}`).join(' + ')})`; }))}${elenco('Quote già esistenti, usate:', rep.quoteEsistenti)}
      ${rep.importi ? `<div style="margin-top:6px"><b>Importi personalizzati:</b> <span class="muted" style="font-size:12px">${rep.importi}</span></div>` : ''}
      ${elenco('Pagamenti saltati perché già presenti:', rep.saltati)}${elenco('Problemi:', rep.errori)}
      ${(imp.avvisi || []).length ? `<div class="warnbox" style="margin-top:10px"><b>Da controllare</b><ul style="margin:4px 0 0 18px;padding:0">${imp.avvisi.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>` : ''}
      <div class="bar" style="margin-top:12px"><button class="primary" id="agg-ok">Conferma e aggiungi</button><button id="agg-no">Annulla</button></div></div>`;
    $('#agg-sq').onchange = e => disegna(e.target.value);
    $('#agg-no').onclick = () => { box.innerHTML = ''; };
    $('#agg-ok').onclick = () => { let r; gdo(() => { r = unisciAggiunta(GDB, imp, sqId); }, () => `Aggiunte ${r.nuove.length} persone e ${r.pagamenti} pagamenti in ${r.squadra}`); };
  };
  disegna(suggerita?.id || '');
  box.scrollIntoView({ behavior: 'smooth' });
}

/* ---------- Riepilogo ---------- */
function viewG() {
  const cert = GDB.persone.filter(p => p.ruolo === 'atleta' || p.certificato_scadenza);
  const scad = cert.filter(p => { const g = giorniAl(p.certificato_scadenza); return g === null || g <= 30; });
  let daIncassare = 0, scadute = [];
  for (const v of GDB.voci) for (const p of personeVoce(v)) { const st = statoQuota(v, p.id); daIncassare += st.residuo; if (st.prossima?.scaduta) scadute.push([v, p, st]); }
  const todo = GDB.todo.filter(t => !t.fatto).sort((a, b) => (a.scadenza || '9').localeCompare(b.scadenza || '9'));
  const daDare = GDB.capi.reduce((t, c) => t + (c.righe || []).filter(r => !r.consegnato).length, 0);
  const dc = daConsegnare();
  app.innerHTML = `
  <div class="head"><div class="grow"><h1>Gestione società</h1><div class="muted">Squadre, persone, certificati, pagamenti, abbigliamento e progetti come le trasferte. I dati stanno in <code>gestione.json</code>, separati dalle statistiche.</div></div>
    <label class="btn" title="File preparato per l'importazione: aggiunge senza cancellare">Aggiungi da file<input type="file" id="agg-file" accept=".json,application/json" hidden></label>
    <a class="btn" href="/api/gestione" download="gestione_${oggi()}.json">Scarica i dati</a></div>
  <div id="agg-box"></div>
  <div class="kpis">${kpi('Squadre', GDB.squadre.length)}${kpi('Persone', GDB.persone.length)}${kpi('Certificati da sistemare', scad.length, scad.length ? 'neg' : '')}
    ${kpi('Da incassare', euro(daIncassare))}${kpi('Rate scadute', scadute.length, scadute.length ? 'neg' : '')}${kpi('To do aperti', todo.length)}${kpi('Capi da consegnare', daDare)}${dc.length ? kpi('Contanti da consegnare', euro(dc.reduce((t, x) => t + x.importo, 0)), 'neg') : ''}</div>
  ${dc.length ? `<div class="card"><div class="bar"><h2 style="margin:0;flex:1">Da consegnare in amministrazione</h2><button class="small" id="dc-tutti">Segna tutti consegnati</button></div>
    ${dc.map(x => { const p = P(x.persona), v = GDB.voci.find(y => y.id === x.voce); return `<div class="todo"><span class="t">${p ? `<a href="#/g/persona/${p.id}">${esc(nomeP(p))}</a>` : '?'}<div class="meta">${v ? `<a href="#/g/quota/${v.id}">${esc(v.nome)}</a>` : ''} · ${esc(x.metodo || '')}${x.data ? ' · ' + dataBreve(x.data) : ''}</div></span><b class="euro">${euro(x.importo)}</b> <a href="#" class="vc small" data-v="${x.id}">consegnato</a></div>`; }).join('')}</div>` : ''}
  <div class="g-grid">
    <div class="card"><div class="bar"><h2 style="margin:0;flex:1">Prossime cose da fare</h2><a href="#/g/todo">Tutte</a></div>
      ${todo.slice(0, 8).map(t => `<div class="todo"><span class="t">${esc(t.testo)}<div class="meta">${t.progetto && PR(t.progetto) ? esc(PR(t.progetto).nome) : ''}${t.responsabile ? ' · ' + esc(t.responsabile) : ''}</div></span>${t.scadenza ? `<span class="pill ${urgenza(t)}">${dataBreve(t.scadenza)}</span>` : ''}</div>`).join('') || '<div class="muted">Niente da fare. </div>'}</div>
    <div class="card"><div class="bar"><h2 style="margin:0;flex:1">Certificati da sistemare</h2><a href="#/g/certificati">Tutti</a></div>
      ${scad.sort((a, b) => (a.certificato_scadenza || '').localeCompare(b.certificato_scadenza || '')).slice(0, 10).map(p => `<div class="todo"><span class="t"><a href="#/g/persona/${p.id}">${esc(nomeP(p))}</a><div class="meta">${(p.squadre || []).map(s => SQ(s)?.nome).filter(Boolean).join(', ')}</div></span>${certP(p)}</div>`).join('') || '<div class="muted">Tutti in regola.</div>'}</div>
    <div class="card"><div class="bar"><h2 style="margin:0;flex:1">Rate scadute</h2><a href="#/g/pagamenti">Pagamenti</a></div>
      ${scadute.slice(0, 10).map(([v, p, st]) => `<div class="todo"><span class="t"><a href="#/g/persona/${p.id}">${esc(nomeP(p))}</a><div class="meta"><a href="#/g/quota/${v.id}">${esc(v.nome)}</a></div></span>${pillQuota(st)}</div>`).join('') || '<div class="muted">Nessuna rata scaduta.</div>'}</div>
    <div class="card"><div class="bar"><h2 style="margin:0;flex:1">Progetti</h2><a href="#/g/progetti">Tutti</a></div>
      ${GDB.progetti.map(pr => { const td = GDB.todo.filter(t => t.progetto === pr.id); return `<div class="todo"><span class="t"><a href="#/g/progetto/${pr.id}">${esc(pr.nome)}</a><div class="meta">${pr.data_inizio ? dataBreve(pr.data_inizio) : ''}${pr.luogo ? ' · ' + esc(pr.luogo) : ''} · ${pr.partecipanti.length} partecipanti</div></span><span class="pill tag">${td.filter(t => t.fatto).length}/${td.length} fatti</span></div>`; }).join('') || '<div class="muted">Nessun progetto. <a href="#/g/progetti">Creane uno</a></div>'}</div>
  </div>
  <div class="card" id="rp-box" style="margin-top:18px"></div>`;
  boxRiepilogo($('#rp-box'));
  bindConsegna();
  if ($('#dc-tutti')) $('#dc-tutti').onclick = () => { if (confirm(`Segnare come consegnati ${dc.length} pagamenti (${euro(dc.reduce((t, x) => t + x.importo, 0))})?`)) gdo(() => dc.forEach(x => delete x.da_consegnare), 'Tutto consegnato'); };
  $('#agg-file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let imp; try { imp = JSON.parse(await f.text()); } catch { toast('Il file non è un JSON valido', true); return; }
    if (imp?.tipo !== 'aggiunta_squadra') { toast('Questo file non è un file di aggiunta (per ripristinare un backup completo usa "Carica dati da un file").', true); return; }
    anteprimaAggiunta(imp, f.name);
  };
}

/* ---------- To do ---------- */
function righeTodo(list) {
  return list.map(t => `<div class="todo ${t.fatto ? 'fatto' : ''}" data-id="${t.id}"><input type="checkbox" class="td-ok" ${t.fatto ? 'checked' : ''} aria-label="Fatto">
    <span class="t">${esc(t.testo)}<div class="meta">${t.progetto && PR(t.progetto) ? `<a href="#/g/progetto/${t.progetto}">${esc(PR(t.progetto).nome)}</a> · ` : ''}${t.responsabile ? esc(t.responsabile) : ''}</div></span>
    ${t.scadenza ? `<span class="pill ${t.fatto ? 'tag' : urgenza(t)}">${dataBreve(t.scadenza)}</span>` : ''}<button class="small danger td-del" aria-label="Elimina">✕</button></div>`).join('') || '<div class="muted" style="padding:8px 0">Nessuna attività.</div>';
}
function formTodo(progetto = '') {
  return `<div class="inl" id="td-form" style="margin-bottom:12px"><label style="flex:1;min-width:220px">Attività<input name="testo" placeholder="Es. mandare a Hans-Peter le iscrizioni con i 200 €"></label>
    <label>Scadenza<input type="date" name="scadenza"></label><label>Chi<input name="responsabile" style="width:130px"></label>
    ${progetto ? `<input type="hidden" name="progetto" value="${progetto}">` : `<label>Progetto<select name="progetto"><option value="">—</option>${GDB.progetti.map(p => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</select></label>`}
    <button class="primary" id="td-add">Aggiungi</button></div>`;
}
function bindTodo() {
  const f = $('#td-form');
  if (f) { const add = () => { const d = form(f); if (!d.testo) { toast('Scrivi l\'attività', true); return; } gdo(() => GDB.todo.push({ id: uid('td'), ...d, fatto: false })); }; $('#td-add').onclick = add; $('[name=testo]', f).onkeydown = e => { if (e.key === 'Enter') add(); }; }
  $$('.td-ok').forEach(c => c.onchange = () => gdo(() => { const t = GDB.todo.find(x => x.id === c.closest('.todo').dataset.id); t.fatto = c.checked; t.fatto_il = c.checked ? oggi() : null; }));
  $$('.td-del').forEach(b => b.onclick = () => { if (confirm('Eliminare questa attività?')) gdo(() => GDB.todo = GDB.todo.filter(x => x.id !== b.closest('.todo').dataset.id)); });
}
function viewGTodo() {
  const filtro = store.get('g-todo-prog', '');
  const L = GDB.todo.filter(t => !filtro || (filtro === '-' ? !t.progetto : t.progetto === filtro));
  const ord = (a, b) => (a.scadenza || '9999').localeCompare(b.scadenza || '9999');
  app.innerHTML = `
  <div class="head"><div class="grow"><h1>To do</h1><div class="muted">Le cose da fare per la società, anche collegate a un progetto.</div></div>
    <label class="check">Mostra <select id="f-prog"><option value="">Tutto</option><option value="-" ${filtro === '-' ? 'selected' : ''}>Senza progetto</option>${GDB.progetti.map(p => `<option value="${p.id}" ${filtro === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></label></div>
  <div class="card">${formTodo(filtro && filtro !== '-' ? filtro : '')}${righeTodo(L.filter(t => !t.fatto).sort(ord))}</div>
  ${L.some(t => t.fatto) ? `<div class="card"><h3>Fatte</h3>${righeTodo(L.filter(t => t.fatto).sort((a, b) => (b.fatto_il || '').localeCompare(a.fatto_il || '')))}</div>` : ''}`;
  $('#f-prog').onchange = e => { store.set('g-todo-prog', e.target.value); render(); };
  bindTodo();
}

/* ---------- Colonne personalizzate (squadre e trasferte) ---------- */
const TIPI_CAMPO = [['sino', 'Sì / No'], ['testo', 'Testo'], ['numero', 'Numero'], ['data', 'Data'], ['scelta', 'Scelta da elenco']];
const opzioniCampo = c => (c.opzioni || '').split(',').map(x => x.trim()).filter(Boolean);
function inputCampo(c, v) {
  const a = `class="cp" data-c="${c.id}" aria-label="${esc(c.nome)}"`;
  if (c.tipo === 'sino') return `<input type="checkbox" ${a} ${v ? 'checked' : ''}>`;
  if (c.tipo === 'data') return `<input type="date" ${a} value="${esc(v || '')}">`;
  if (c.tipo === 'numero') return `<input type="number" step="any" ${a} value="${v ?? ''}" style="width:80px">`;
  if (c.tipo === 'scelta') { const o = opzioniCampo(c); if (v && !o.includes(v)) o.push(v); return `<select ${a}><option value=""></option>${o.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>`; }
  return `<input ${a} value="${esc(v || '')}" style="width:130px">`;
}
function valoreInput(c, el) {
  if (c.tipo === 'sino') return el.checked || null;
  if (c.tipo === 'numero') { const n = parseFloat(el.value); return Number.isFinite(n) ? n : null; }
  return el.value.trim() || null;
}
function testoCampo(c, v) {
  if (c.tipo === 'sino') return v ? 'SI' : 'NO';
  if (c.tipo === 'data') return dataIt(v);
  return v ?? '';
}
function valoreIncollato(c, t) {
  t = String(t || '').trim(); if (!t) return null;
  if (c.tipo === 'sino') return /^(s[iì]?|x|yes|y|1|vero|true|ok)$/i.test(t) ? true : /^(no?|0|falso|false)$/i.test(t) ? false : null;
  if (c.tipo === 'numero') { const n = parseFloat(t.replace(',', '.')); return Number.isFinite(n) ? n : null; }
  if (c.tipo === 'data') { const m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null; }
  return t;
}
const impostaValore = (obj, cid, v) => { obj.valori ||= {}; if (v === null || v === undefined || v === '' || v === false) delete obj.valori[cid]; else obj.valori[cid] = v; };
/* riquadro per creare, rinominare, spostare ed eliminare le colonne di una squadra o di un progetto */
function editorCampi(owner) {
  const C = owner.campi || [];
  return `<details class="campi-ed" ${store.get('campi-open', false) ? 'open' : ''}><summary>Colonne personalizzate${C.length ? ` (${C.length})` : ''}</summary>
    <div class="muted" style="font-size:12px;margin:6px 0 8px">Aggiungi i dati che ti servono (es. Tesserato sì/no, Numero tessera, Taglia): diventano colonne della tabella, finiscono nell'esportazione e vengono lette anche dall'elenco incollato se il titolo della colonna è uguale.</div>
    <table class="campi"><tbody>${C.map((c, i) => `<tr data-c="${c.id}"><td><input class="ce-n" value="${esc(c.nome)}" style="width:160px"></td>
      <td><select class="ce-t">${TIPI_CAMPO.map(([k, l]) => `<option value="${k}" ${c.tipo === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      <td><input class="ce-o" value="${esc(c.opzioni || '')}" placeholder="Opzioni separate da virgola" style="width:200px" ${c.tipo === 'scelta' ? '' : 'hidden'}></td>
      <td><button class="small ce-su" ${i ? '' : 'disabled'} title="Sposta a sinistra">←</button> <button class="small ce-giu" ${i < C.length - 1 ? '' : 'disabled'} title="Sposta a destra">→</button> <button class="small danger ce-del">✕</button></td></tr>`).join('')}
    <tr class="ce-new"><td><input class="ce-n" placeholder="Nuova colonna, es. Tesserato" style="width:160px"></td><td><select class="ce-t">${TIPI_CAMPO.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></td>
      <td><input class="ce-o" placeholder="Opzioni separate da virgola" style="width:200px" hidden></td><td><button class="primary small ce-add">Aggiungi colonna</button></td></tr></tbody></table>
    ${C.length ? '<div class="bar" style="margin-top:8px"><button class="ce-save">Salva modifiche alle colonne</button></div>' : ''}</details>`;
}
function bindEditorCampi(owner, contenitori) {
  const ed = $('.campi-ed'); if (!ed) return;
  ed.addEventListener('toggle', () => store.set('campi-open', ed.open));
  $$('.ce-t', ed).forEach(t => t.onchange = () => { $('.ce-o', t.closest('tr')).hidden = t.value !== 'scelta'; });
  $('.ce-add', ed).onclick = () => { const tr = $('.ce-new', ed), nome = $('.ce-n', tr).value.trim(); if (!nome) { toast('Scrivi il nome della colonna', true); return; }
    if ((owner.campi || []).some(c => norm(c.nome) === norm(nome))) { toast('Esiste già una colonna con questo nome', true); return; }
    gdo(() => (owner.campi ||= []).push({ id: uid('cp'), nome, tipo: $('.ce-t', tr).value, opzioni: $('.ce-o', tr).value.trim() }), 'Colonna aggiunta'); };
  if ($('.ce-save', ed)) $('.ce-save', ed).onclick = () => gdo(() => $$('tr[data-c]', ed).forEach(tr => { const c = owner.campi.find(x => x.id === tr.dataset.c); c.nome = $('.ce-n', tr).value.trim() || c.nome; c.tipo = $('.ce-t', tr).value; c.opzioni = $('.ce-o', tr).value.trim(); }), 'Colonne salvate');
  const sposta = (b, d) => { const i = owner.campi.findIndex(x => x.id === b.closest('tr').dataset.c); gdo(() => { const [c] = owner.campi.splice(i, 1); owner.campi.splice(i + d, 0, c); }); };
  $$('.ce-su', ed).forEach(b => b.onclick = () => sposta(b, -1));
  $$('.ce-giu', ed).forEach(b => b.onclick = () => sposta(b, 1));
  $$('.ce-del', ed).forEach(b => b.onclick = () => { const c = owner.campi.find(x => x.id === b.closest('tr').dataset.c);
    if (!confirm(`Eliminare la colonna "${c.nome}"? Vengono cancellati anche i valori inseriti.`)) return;
    gdo(() => { owner.campi = owner.campi.filter(x => x !== c); contenitori().forEach(o => { if (o.valori) delete o.valori[c.id]; }); }, 'Colonna eliminata'); });
}
/* i valori nella tabella si salvano appena cambiano; trova(tr) = oggetto che contiene i valori della riga */
function bindCampiTabella(owner, trova) {
  $$('.cp').forEach(el => el.onchange = () => { const c = owner.campi.find(x => x.id === el.dataset.c); gdo(() => impostaValore(trova(el.closest('tr')), c.id, valoreInput(c, el))); });
}

/* ---------- Squadre ---------- */
function viewGSquadre() {
  app.innerHTML = `
  <div class="head"><div class="grow"><h1>Squadre</h1><div class="muted">Crea le squadre e assegna atlete, allenatori e accompagnatori.</div></div>
    ${typeof DB !== 'undefined' && DB?.atlete?.length ? '<button id="imp-u17">Importa le atlete dalle statistiche</button>' : ''}</div>
  <div class="card"><div class="inl" id="sq-form"><label style="flex:1">Nome squadra<input name="nome" placeholder="Es. U17 Bianca, U13, Minivolley"></label><label>Stagione<input name="stagione" value="${esc(stagioneCorrente())}" style="width:100px"></label><button class="primary" id="sq-add">Crea squadra</button></div></div>
  <div class="card">${GDB.squadre.length ? `<table><thead><tr><th class="name">Squadra</th><th>Stagione</th><th>Atlete</th><th>Staff e altri</th><th>Certificati da sistemare</th><th>Da incassare</th></tr></thead><tbody>
    ${GDB.squadre.map(s => { const M = GDB.persone.filter(p => (p.squadre || []).includes(s.id)); const at = M.filter(p => p.ruolo === 'atleta');
      const cs = at.filter(p => { const g = giorniAl(p.certificato_scadenza); return g === null || g <= 30; }).length;
      let res = 0; GDB.voci.filter(v => v.applica?.tipo === 'squadra' && v.applica.id === s.id).forEach(v => personeVoce(v).forEach(p => res += statoQuota(v, p.id).residuo));
      return `<tr class="click" onclick="location.hash='#/g/squadra/${s.id}'"><td class="name">${esc(s.nome)}</td><td>${esc(s.stagione || '')}</td><td>${at.length}</td><td>${M.length - at.length}</td><td>${cs ? `<span class="pill loss">${cs}</span>` : '<span class="pill win">0</span>'}</td><td class="euro">${euro(res)}</td></tr>`; }).join('')}
    </tbody></table>` : '<div class="empty">Nessuna squadra ancora.</div>'}</div>`;
  $('#sq-add').onclick = () => { const d = form($('#sq-form')); if (!d.nome) { toast('Scrivi il nome', true); return; } gdo(() => GDB.squadre.push({ id: uid('sq'), ...d }), 'Squadra creata'); };
  if ($('#imp-u17')) $('#imp-u17').onclick = () => {
    const att = DB.atlete.filter(a => a.attiva);
    if (!confirm(`Creare le squadre U17/U15 (se mancano) e importare ${att.length} atlete attive dalle statistiche? Le persone già presenti con lo stesso nome non vengono duplicate.`)) return;
    gdo(() => {
      for (const a of att) {
        const cat = catOf(a); let sq = GDB.squadre.find(s => s.nome === cat);
        if (!sq) { sq = { id: uid('sq'), nome: cat, stagione: stagioneCorrente() }; GDB.squadre.push(sq); }
        const full = (a.nome_completo || a.nome).trim().split(/\s+/), nome = full[0], cognome = full.slice(1).join(' ');
        let p = GDB.persone.find(x => norm(nomeP(x)) === norm(a.nome_completo || a.nome));
        if (!p) { p = { id: uid('pe'), nome, cognome, ruolo: 'atleta', squadre: [], soprannome: a.nome, certificato_scadenza: isU17(a) ? a.scadenza_certificato : null, documenti: [] }; GDB.persone.push(p); }
        if (!p.squadre.includes(sq.id)) p.squadre.push(sq.id);
      }
    }, 'Atlete importate');
  };
}
function viewGSquadra(id) {
  const s = SQ(id); if (!s) { app.innerHTML = '<div class="empty">Squadra non trovata.</div>'; return; }
  const M = membri(id);
  const voci = GDB.voci.filter(v => v.applica?.tipo === 'squadra' && v.applica.id === id);
  const capi = GDB.capi.filter(c => c.squadra === id);
  const trasf = GDB.progetti.filter(pr => pr.partecipanti.some(x => x.squadra === id));
  const iscr = M.filter(p => p.iscrizioni?.[id]).length;
  const C = s.campi || [];
  app.innerHTML = `
  <div class="head"><div class="grow"><div class="muted"><a href="#/g/squadre">Squadre</a></div><h1>${esc(s.nome)}</h1><div class="muted">${esc(s.stagione || '')}</div></div>
    <button id="n-quota">+ Quota / iscrizione</button><a class="btn" href="#/g/abbigliamento/${id}">+ Capo da consegnare</a><button id="n-tr">+ Trasferta</button><button class="danger" id="sq-del">Elimina squadra</button></div>
  <div class="kpis">${kpi('Persone', M.length)}${kpi('Iscritte', `${iscr} su ${M.filter(p => p.ruolo === 'atleta').length}`)}${kpi('Certificati da sistemare', M.filter(p => p.ruolo === 'atleta' && (giorniAl(p.certificato_scadenza) ?? -1) <= 30).length)}
    ${voci.map(v => { const L = personeVoce(v).map(p => statoQuota(v, p.id)); return kpi('Da incassare', euro(L.reduce((x, st) => x + st.residuo, 0)), '', esc(v.nome)); }).join('')}</div>
  <div id="qf"></div>
  <div class="card"><h2>Iscrizioni</h2><div class="tablewrap"><table class="isc"><thead><tr><th class="name">Cognome</th><th class="name">Nome</th><th>Ruolo</th><th>Nascita</th><th>Telefono</th><th>Certificato</th><th></th><th>Iscritta</th>${C.map(c => `<th>${esc(c.nome)}</th>`).join('')}
    ${voci.map(v => `<th class="name"><a href="#/g/quota/${v.id}">${esc(v.nome)}</a></th>`).join('')}<th></th></tr></thead><tbody>
    ${M.map(p => `<tr data-id="${p.id}"><td class="name"><a href="#/g/persona/${p.id}">${esc(p.cognome || '')}</a></td><td class="name"><a href="#/g/persona/${p.id}">${esc(p.nome)}</a></td><td>${esc(p.ruolo)}</td>
      <td>${p.data_nascita ? dataBreve(p.data_nascita) : ''}</td><td>${esc(p.telefono || '')}</td>
      <td><input type="date" class="i-cert" value="${esc(p.certificato_scadenza || '')}"></td><td>${p.ruolo === 'atleta' || p.certificato_scadenza ? certP(p) : ''}</td>
      <td><input type="checkbox" class="i-isc" ${p.iscrizioni?.[id] ? 'checked' : ''} title="${p.iscrizioni?.[id] ? 'Iscritta il ' + dataBreve(p.iscrizioni[id]) : ''}"></td>${C.map(c => `<td>${inputCampo(c, p.valori?.[c.id])}</td>`).join('')}
      ${voci.map(v => { if (!siApplica(v, p.id)) return nonDovuta; const st = statoQuota(v, p.id); return `<td class="name"><a href="#/g/quota/${v.id}" style="text-decoration:none">${pillQuota(st)}</a><div class="ps">${euro(st.versato)} su ${euro(st.dovuto)}</div></td>`; }).join('')}
      <td><button class="small" data-out="${p.id}">Togli</button></td></tr>`).join('') || `<tr><td colspan="${9 + C.length + voci.length}" class="muted">Nessuno ancora: aggiungi le persone qui sotto o incolla l'elenco.</td></tr>`}
  </tbody></table></div><div class="muted" style="font-size:12px;margin-top:8px">Certificato e iscrizione si salvano appena li cambi. Per registrare un pagamento clicca sulla situazione della quota.</div>
  ${editorCampi(s)}</div>
  <div class="g-grid">
    <div class="card"><h3>Aggiungi una persona</h3><div class="inl" id="m-form">
      <label>Già inserita<select name="persona">${optPersone('', p => !(p.squadre || []).includes(id))}</select></label>
      <label>oppure Nome<input name="nome" style="width:110px"></label><label>Cognome<input name="cognome" style="width:120px"></label>
      <label>Nascita<input type="date" name="data_nascita"></label><label>Ruolo<select name="ruolo">${optRuoli('atleta')}</select></label><button class="primary" id="m-add">Aggiungi</button></div></div>
    <div class="card"><h3>Incolla un elenco</h3><div class="muted" style="font-size:12px;margin-bottom:6px">Copia le righe da Google Fogli o Excel <b>con la riga dei titoli</b> (Cognome, Nome, Data di nascita, Certificato medico, Telefono, Email) e incollale qui.</div>
      <textarea id="paste" rows="4" style="width:100%;font-family:ui-monospace,Menlo,monospace;font-size:12px"></textarea><div class="bar" style="margin-top:8px"><button id="paste-go">Importa elenco</button><span id="paste-info" class="muted" style="font-size:12px"></span></div></div>
  </div><div style="height:18px"></div>
  <div class="g-grid">
    <div class="card"><h3>Abbigliamento</h3>${capi.map(c => { const st = statoCapo(c); return `<div class="todo"><span class="t"><a href="#/g/capo/${c.id}">${esc(c.nome)}</a><div class="meta">${c.data ? dataBreve(c.data) : ''} · ${st.n} persone${st.prezzo ? ` · pagati ${st.pag}` : ''}</div></span><span class="pill ${st.cons === st.n ? 'win' : 'warn'}">consegnati ${st.cons} su ${st.n}</span></div>`; }).join('') || '<div class="muted">Nessun capo.</div>'}</div>
    <div class="card"><h3>Trasferte ed eventi</h3>${trasf.map(pr => `<div class="todo"><span class="t"><a href="#/g/progetto/${pr.id}">${esc(pr.nome)}</a><div class="meta">${pr.data_inizio ? dataBreve(pr.data_inizio) : ''}${pr.luogo ? ' · ' + esc(pr.luogo) : ''}</div></span><span class="pill tag">${pr.partecipanti.filter(x => x.squadra === id).length} della squadra</span></div>`).join('') || '<div class="muted">Nessuna trasferta.</div>'}</div>
  </div><div style="height:18px"></div>
  ${pannelloExport('sq-' + id, s.nome, [{ id: 'iscrizioni', nome: 'Iscrizioni', colonne: colonneIscrizioni(id, voci, C), righe: () => M.map(p => rigaIscrizione(p, id, voci, C, p.valori)) }])}`;
  $('#m-add').onclick = () => {
    const d = form($('#m-form'));
    if (d.persona) return gdo(() => P(d.persona).squadre = [...(P(d.persona).squadre || []), id]);
    if (!d.nome) { toast('Scegli una persona o scrivi il nome', true); return; }
    gdo(() => GDB.persone.push({ id: uid('pe'), nome: d.nome, cognome: d.cognome, data_nascita: d.data_nascita || null, ruolo: d.ruolo, squadre: [id], documenti: [] }));
  };
  bindEditorCampi(s, () => GDB.persone);
  bindCampiTabella(s, tr => P(tr.dataset.id));
  $$('.i-cert').forEach(i => i.onchange = () => gdo(() => P(i.closest('tr').dataset.id).certificato_scadenza = i.value || null));
  $$('.i-isc').forEach(c => c.onchange = () => gdo(() => { const p = P(c.closest('tr').dataset.id); p.iscrizioni ||= {}; if (c.checked) p.iscrizioni[id] = oggi(); else delete p.iscrizioni[id]; }));
  $$('[data-out]').forEach(b => b.onclick = () => gdo(() => { const p = P(b.dataset.out); p.squadre = p.squadre.filter(x => x !== id); }));
  $('#paste').oninput = () => { const r = leggiElenco($('#paste').value, C); $('#paste-info').textContent = r.err || `${r.righe.length} persone riconosciute (colonne: ${r.trovate.join(', ')})`; };
  $('#paste-go').onclick = () => {
    const r = leggiElenco($('#paste').value, C);
    if (r.err || !r.righe.length) { toast(r.err || 'Nessuna riga riconosciuta', true); return; }
    let nuove = 0, agg = 0;
    gdo(() => r.righe.forEach(x => {
      let p = GDB.persone.find(q => norm(q.nome) === norm(x.nome) && norm(q.cognome || '') === norm(x.cognome || ''));
      if (!p) { p = { id: uid('pe'), nome: x.nome, cognome: x.cognome || '', ruolo: x.ruolo || 'atleta', squadre: [], documenti: [] }; GDB.persone.push(p); nuove++; } else agg++;
      for (const k of ['data_nascita', 'certificato_scadenza', 'telefono', 'email']) if (x[k]) p[k] = x[k];
      for (const [cid, v] of Object.entries(x.valori)) impostaValore(p, cid, v);
      if (!p.squadre.includes(id)) p.squadre.push(id);
    }), `${r.righe.length} persone importate`);
  };
  $('#n-quota').onclick = () => { $('#qf').innerHTML = formQuota({ nome: 'Iscrizione ' + (s.stagione || ''), dest: 'squadra:' + id }); bindFormQuota(); };
  $('#n-tr').onclick = () => { const pid = uid('pr'); gdo(() => GDB.progetti.push({ id: pid, nome: `Trasferta ${s.nome}`, luogo: '', data_inizio: '', data_fine: '', note: '', partecipanti: M.map(p => ({ persona: p.id, squadra: id, ruolo: p.ruolo })) })); location.hash = '#/g/progetto/' + pid; };
  bindExport();
  $('#sq-del').onclick = () => { if (!confirm(`Eliminare la squadra ${s.nome}? Le persone restano in anagrafica.`)) return; gdo(() => { GDB.squadre = GDB.squadre.filter(x => x.id !== id); GDB.persone.forEach(p => p.squadre = (p.squadre || []).filter(x => x !== id)); }); location.hash = '#/g/squadre'; };
}
const membri = id => GDB.persone.filter(p => (p.squadre || []).includes(id)).sort((a, b) => RUOLI.indexOf(a.ruolo) - RUOLI.indexOf(b.ruolo) || ordP(a, b));
function colonneIscrizioni(id, voci, C = []) {
  return [['cognome', 'Cognome'], ['nome', 'Nome'], ['ruolo', 'Ruolo'], ['nascita', 'Data di nascita'], ['telefono', 'Telefono'], ['email', 'Email'], ['cert', 'Certificato medico'], ['giorni', 'Giorni al certificato'], ['iscritta', 'Iscritta'],
    ...C.map(c => ['c_' + c.id, c.nome]),
    ...voci.flatMap(v => [[`v_${v.id}_vers`, `${v.nome} · versato`], [`v_${v.id}_res`, `${v.nome} · residuo`], [`v_${v.id}_stato`, `${v.nome} · situazione`], [`v_${v.id}_met`, `${v.nome} · metodo`]])];
}
const testoQuota = st => st.dovuto && st.residuo < 0.005 ? 'Pagato' : st.prossima ? `${st.prossima.scaduta ? 'Scaduta' : 'Prossima'}: ${st.prossima.nome} ${Math.round(st.prossima.manca * 100) / 100} €${st.prossima.scadenza ? ' entro ' + dataBreve(st.prossima.scadenza) : ''}` : '';
const dataIt = d => d ? d.split('-').reverse().join('/') : '';
function rigaIscrizione(p, id, voci, C = [], valori = {}) {
  const r = { cognome: p.cognome || '', nome: p.nome, ruolo: p.ruolo, nascita: dataIt(p.data_nascita), telefono: p.telefono || '', email: p.email || '', cert: dataIt(p.certificato_scadenza), giorni: giorniAl(p.certificato_scadenza) ?? '', iscritta: p.iscrizioni?.[id] ? 'SI' : 'NO' };
  for (const c of C) r['c_' + c.id] = testoCampo(c, valori?.[c.id]);
  for (const v of voci) { if (!siApplica(v, p.id)) { for (const k of ['vers', 'res', 'stato', 'met']) r[`v_${v.id}_${k}`] = ''; continue; } const st = statoQuota(v, p.id); r[`v_${v.id}_vers`] = Math.round(st.versato * 100) / 100; r[`v_${v.id}_res`] = Math.round(st.residuo * 100) / 100; r[`v_${v.id}_stato`] = testoQuota(st); r[`v_${v.id}_met`] = [...new Set(st.vers.map(x => x.metodo))].join(', '); }
  return r;
}
/* legge righe incollate da Google Fogli / Excel (tab) o CSV (; o ,) con la riga dei titoli */
function leggiElenco(txt, campi = []) {
  const righe = txt.split(/\r?\n/).filter(l => l.trim());
  if (righe.length < 2) return { righe: [], trovate: [], err: txt.trim() ? 'Serve la riga dei titoli più almeno una persona' : '' };
  const sep = righe[0].includes('\t') ? '\t' : righe[0].includes(';') ? ';' : ',';
  const cell = l => l.split(sep).map(x => x.trim().replace(/^"|"$/g, ''));
  const h0 = cell(righe[0]).map(norm);
  const colC = campi.map(c => [c, h0.indexOf(norm(c.nome))]).filter(([, i]) => i >= 0);
  const h = h0.map((x, i) => colC.some(([, j]) => j === i) ? '\u0000' : x);  /* le colonne personalizzate non vengono scambiate per quelle standard */
  const trova = (...k) => h.findIndex(x => k.some(y => x.includes(y)));
  const col = { cognome: trova('cognome'), nome: h.findIndex(x => x === 'nome' || (x.includes('nome') && !x.includes('cognome'))), data_nascita: trova('nascita'), certificato_scadenza: trova('certificato'), telefono: trova('telefono', 'cellulare'), email: trova('mail'), ruolo: trova('ruolo') };
  if (col.nome < 0) return { righe: [], trovate: [], err: 'Non trovo la colonna "Nome" nella prima riga' };
  const data = v => { if (!v) return null; let m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; } m = v.match(/^\d{4}-\d{2}-\d{2}$/); return m ? v : null; };
  const out = righe.slice(1).map(cell).filter(c => c[col.nome]).map(c => {
    const g = k => col[k] >= 0 ? c[col[k]] : '';
    return { nome: g('nome'), cognome: g('cognome'), data_nascita: data(g('data_nascita')), certificato_scadenza: data(g('certificato_scadenza')), telefono: g('telefono'), email: g('email'), ruolo: RUOLI.includes((g('ruolo') || '').toLowerCase()) ? g('ruolo').toLowerCase() : null,
      valori: Object.fromEntries(colC.map(([k, i]) => [k.id, valoreIncollato(k, c[i])]).filter(([, v]) => v !== null)) };
  });
  return { righe: out, trovate: [...Object.entries(col).filter(([, i]) => i >= 0).map(([k]) => k.replace('_', ' ')), ...colC.map(([c]) => c.nome)] };
}

/* ---------- Esportazione Excel / PDF con scelta colonne ---------- */
let EXPORT = {};
function pannelloExport(key, titolo, viste) {
  EXPORT = { key, titolo, viste };
  const sel = store.get('exp-' + key, {});
  return `<div class="card" id="exp"><h2>Esporta</h2><div class="muted" style="font-size:12px;margin:-6px 0 10px">Scegli quali tabelle e quali colonne mettere nel file. La scelta viene ricordata.</div>
    ${viste.map(v => { const s = sel[v.id] || { on: v.on !== false, col: v.colonne.filter(c => !v.nascoste?.includes(c[0])).map(c => c[0]) }; return `<div class="exp-v" data-v="${v.id}"><label class="check"><input type="checkbox" class="exp-on" ${s.on ? 'checked' : ''}> <b>${esc(v.nome)}</b></label>
      <div class="chips" style="margin:6px 0 12px 24px">${v.colonne.map(([k, l]) => `<label class="chip ${s.col.includes(k) ? 'on' : ''}"><input type="checkbox" class="exp-c" value="${k}" ${s.col.includes(k) ? 'checked' : ''}>${esc(l)}</label>`).join('')}</div></div>`; }).join('')}
    <div class="bar"><button class="primary" id="exp-xlsx">Scarica Excel</button><button id="exp-pdf">PDF / Stampa</button></div></div>`;
}
function scelteExport() {
  const sel = {};
  $$('#exp .exp-v').forEach(d => sel[d.dataset.v] = { on: $('.exp-on', d).checked, col: $$('.exp-c', d).filter(c => c.checked).map(c => c.value) });
  store.set('exp-' + EXPORT.key, sel);
  return EXPORT.viste.filter(v => sel[v.id]?.on && sel[v.id].col.length).map(v => {
    const cols = v.colonne.filter(c => sel[v.id].col.includes(c[0]));
    return { nome: v.nome, intest: cols.map(c => c[1]), righe: v.righe().map(r => cols.map(c => r[c[0]] ?? '')) };
  });
}
function bindExport() {
  if (!$('#exp')) return;
  $$('#exp .exp-c').forEach(c => c.onchange = () => c.closest('.chip').classList.toggle('on', c.checked));
  $('#exp-xlsx').onclick = async () => {
    const T = scelteExport(); if (!T.length) { toast('Scegli almeno una tabella con delle colonne', true); return; }
    const r = await fetch('/api/xlsx', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: `${EXPORT.titolo} ${oggi()}`, fogli: T.map(t => ({ nome: t.nome, righe: [t.intest, ...t.righe] })) }) });
    if (!r.ok) { toast('Esportazione non riuscita', true); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `${slug(EXPORT.titolo)}_${oggi()}.xlsx`; a.click(); URL.revokeObjectURL(a.href);
  };
  $('#exp-pdf').onclick = () => {
    const T = scelteExport(); if (!T.length) { toast('Scegli almeno una tabella con delle colonne', true); return; }
    document.getElementById('print-area')?.remove();
    document.body.insertAdjacentHTML('beforeend', `<div id="print-area"><h1>${esc(EXPORT.titolo)}</h1><div class="muted">${dataBreve(oggi())}</div>${T.map(t => `<h2>${esc(t.nome)}</h2><table><thead><tr>${t.intest.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${t.righe.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`).join('')}</div>`);
    document.body.classList.add('stampa');
    const fine = () => { document.body.classList.remove('stampa'); document.getElementById('print-area')?.remove(); window.removeEventListener('afterprint', fine); };
    window.addEventListener('afterprint', fine);
    window.print();
  };
}

/* ---------- Persone ---------- */
function viewGPersone() {
  const f = store.get('g-pers-sq', ''), q = store.get('g-pers-q', '');
  const L = GDB.persone.filter(p => (!f || (p.squadre || []).includes(f)) && (!q || norm(nomeP(p)).includes(norm(q)))).sort(ordP);
  app.innerHTML = `
  <div class="head"><div class="grow"><h1>Persone</h1><div class="muted">Atlete, allenatori, accompagnatori e genitori: una scheda per persona, usata in squadre, pagamenti, ordini e progetti.</div></div>
    <input id="q" placeholder="Cerca" value="${esc(q)}" style="width:160px"><select id="f-sq">${optSquadre(f, 'Tutte le squadre')}</select></div>
  <div class="card"><div class="inl" id="p-form"><label>Nome<input name="nome"></label><label>Cognome<input name="cognome"></label><label>Ruolo<select name="ruolo">${optRuoli('atleta')}</select></label>
    <label>Squadra<select name="squadra">${optSquadre(f)}</select></label><label>Telefono<input name="telefono" style="width:130px"></label><button class="primary" id="p-add">Aggiungi persona</button></div></div>
  <div class="card"><div class="tablewrap"><table><thead><tr><th class="name">Persona</th><th>Ruolo</th><th class="name">Squadre</th><th>Telefono</th><th>Certificato</th><th>Documenti</th><th>Da pagare</th></tr></thead><tbody>
    ${L.map(p => { let res = 0; GDB.voci.forEach(v => { if (personeVoce(v).includes(p)) res += statoQuota(v, p.id).residuo; });
      return `<tr class="click" onclick="location.hash='#/g/persona/${p.id}'"><td class="name">${esc(nomeP(p))}</td><td>${esc(p.ruolo)}</td><td class="name">${(p.squadre || []).map(s => esc(SQ(s)?.nome || '')).join(', ')}</td><td>${esc(p.telefono || '')}</td>
      <td>${p.ruolo === 'atleta' || p.certificato_scadenza ? certP(p) : ''}</td><td>${(p.documenti || []).length || ''}</td><td class="euro">${res ? euro(res) : ''}</td></tr>`; }).join('') || '<tr><td colspan="7" class="muted">Nessuna persona.</td></tr>'}
  </tbody></table></div></div>`;
  $('#f-sq').onchange = e => { store.set('g-pers-sq', e.target.value); render(); };
  $('#q').onchange = e => { store.set('g-pers-q', e.target.value); render(); };
  $('#p-add').onclick = () => { const d = form($('#p-form')); if (!d.nome) { toast('Scrivi il nome', true); return; }
    gdo(() => GDB.persone.push({ id: uid('pe'), nome: d.nome, cognome: d.cognome, ruolo: d.ruolo, telefono: d.telefono, squadre: d.squadra ? [d.squadra] : [], documenti: [] }), 'Persona aggiunta'); };
}
function viewGPersona(id) {
  const p = P(id); if (!p) { app.innerHTML = '<div class="empty">Persona non trovata.</div>'; return; }
  const voci = GDB.voci.filter(v => personeVoce(v).includes(p));
  const capiP = GDB.capi.map(c => [c, (c.righe || []).find(r => r.persona === id)]).filter(([, r]) => r);
  const prog = GDB.progetti.filter(pr => pr.partecipanti.some(x => x.persona === id));
  app.innerHTML = `
  <div class="head"><div class="grow"><div class="muted"><a href="#/g/persone">Persone</a></div><h1>${esc(nomeP(p))}</h1><div class="muted">${esc(p.ruolo)} · ${(p.squadre || []).map(s => SQ(s)?.nome).filter(Boolean).map(esc).join(', ') || 'nessuna squadra'}</div></div>
    <button class="danger" id="p-del">Elimina</button></div>
  <div class="g-grid">
    <div class="card"><h2>Dati</h2><div class="form" id="pf">
      <label>Nome<input name="nome" value="${esc(p.nome)}"></label><label>Cognome<input name="cognome" value="${esc(p.cognome || '')}"></label>
      <label>Ruolo<select name="ruolo">${optRuoli(p.ruolo)}</select></label><label>Data di nascita<input type="date" name="data_nascita" value="${esc(p.data_nascita || '')}"></label>
      <label>Telefono<input name="telefono" value="${esc(p.telefono || '')}"></label><label>Email<input name="email" value="${esc(p.email || '')}"></label>
      <label>Taglia<input name="taglia" value="${esc(p.taglia || '')}" placeholder="M"></label><label>Numero di maglia<input name="numero" value="${esc(p.numero || '')}"></label>
      <label class="wide">Squadre<div class="chips">${GDB.squadre.map(s => `<label class="chip ${(p.squadre || []).includes(s.id) ? 'on' : ''}"><input type="checkbox" class="sqc" value="${s.id}" ${(p.squadre || []).includes(s.id) ? 'checked' : ''}>${esc(s.nome)}</label>`).join('') || '<span class="muted">Nessuna squadra creata</span>'}</div></label>
      <label class="wide">Note<textarea name="note" rows="2">${esc(p.note || '')}</textarea></label></div>
      <div class="bar" style="margin-top:12px"><button class="primary" id="pf-save">Salva dati</button></div></div>
    <div class="card"><h2>Certificato medico e documenti</h2>
      <div class="inl"><label>Scadenza certificato<input type="date" id="cs" value="${esc(p.certificato_scadenza || '')}"></label><span id="cs-b" style="padding-bottom:8px">${certP(p)}</span><button id="cs-save">Salva scadenza</button></div>
      <div style="margin:14px 0 6px">${(p.documenti || []).map(docLink).join('') || '<span class="muted">Nessun documento caricato.</span>'}</div>
      <div class="inl"><label>Tipo<select id="d-tipo"><option value="certificato">Certificato medico</option><option value="altro">Altro documento</option></select></label>
        <label class="btn" style="cursor:pointer">Carica file (PDF o foto)…<input type="file" id="d-file" accept=".pdf,image/*" hidden></label></div>
      <div class="muted" style="font-size:12px;margin-top:8px">I file vengono salvati nella cartella <code>documenti/${esc(slug(nomeP(p)))}</code> accanto al programma.</div></div>
  </div><div style="height:18px"></div>
  <div class="g-grid">
    <div class="card"><h2>Pagamenti</h2>${voci.map(v => { const st = statoQuota(v, id); return `<div class="todo"><span class="t"><a href="#/g/quota/${v.id}">${esc(v.nome)}</a><div class="meta">Versati ${euro(st.versato)} su ${euro(st.dovuto)}${st.vers.length ? ' · ' + st.vers.map(x => `${x.data ? dataBreve(x.data) + ' ' : ''}${euro(x.importo)} (${esc(x.metodo)})${x.da_consegnare ? ' da consegnare' : ''}`).join(', ') : ''}</div></span>${pillQuota(st)}</div>`; }).join('') || '<div class="muted">Nessuna quota.</div>'}</div>
    <div class="card"><h2>Abbigliamento</h2>${capiP.map(([c, r]) => `<div class="todo"><span class="t"><a href="#/g/capo/${c.id}">${esc(c.nome)}</a><div class="meta">${esc(SQ(c.squadra)?.nome || '')}${r.taglia ? ' · taglia ' + esc(r.taglia) : ''}</div></span><span class="pill ${r.consegnato ? 'win' : 'warn'}">${r.consegnato ? 'consegnato' : 'da consegnare'}</span>${+c.prezzo ? `<span class="pill ${r.pagato ? 'win' : 'warn'}">${r.pagato ? 'pagato' : 'da pagare ' + euro(c.prezzo)}</span>` : ''}</div>`).join('') || '<div class="muted">Nessun capo.</div>'}</div>
    <div class="card"><h2>Progetti</h2>${prog.map(pr => `<div class="todo"><span class="t"><a href="#/g/progetto/${pr.id}">${esc(pr.nome)}</a><div class="meta">${esc(pr.partecipanti.find(x => x.persona === id).ruolo)}</div></span></div>`).join('') || '<div class="muted">Nessun progetto.</div>'}</div>
  </div>`;
  $$('.sqc').forEach(c => c.onchange = () => c.closest('.chip').classList.toggle('on', c.checked));
  $('#pf-save').onclick = () => { const d = form($('#pf')); if (!d.nome) { toast('Il nome non può essere vuoto', true); return; }
    gdo(() => { Object.assign(p, d); p.squadre = $$('.sqc').filter(c => c.checked).map(c => c.value); }, 'Dati salvati'); };
  $('#cs').oninput = e => $('#cs-b').innerHTML = certBadge(e.target.value);
  $('#cs-save').onclick = () => gdo(() => p.certificato_scadenza = $('#cs').value || null, 'Scadenza salvata');
  $('#d-file').onchange = e => { const f = e.target.files[0]; if (f) caricaDocumento(f, p, $('#d-tipo').value); };
  $('#p-del').onclick = () => {
    const nv = GDB.versamenti.filter(x => x.persona === id).length;
    if (!confirm(`Eliminare ${nomeP(p)}?${nv ? `\n\nVerranno eliminati anche ${nv} pagamenti registrati.` : ''} I documenti restano nella cartella documenti.`)) return;
    gdo(() => { GDB.persone = GDB.persone.filter(x => x.id !== id); GDB.versamenti = GDB.versamenti.filter(x => x.persona !== id); GDB.ordini.forEach(o => { delete o.righe?.[id]; delete o.persone?.[id]; o.extra = (o.extra || []).filter(x => x !== id); }); GDB.capi.forEach(c => c.righe = (c.righe || []).filter(r => r.persona !== id)); GDB.progetti.forEach(pr => pr.partecipanti = pr.partecipanti.filter(x => x.persona !== id)); GDB.voci.forEach(v => { if (v.applica?.ids) v.applica.ids = v.applica.ids.filter(x => x !== id); }); });
    location.hash = '#/g/persone';
  };
}

/* ---------- Certificati ---------- */
function viewGCertificati() {
  const f = store.get('g-cert-sq', '');
  const L = GDB.persone.filter(p => (p.ruolo === 'atleta' || p.certificato_scadenza) && (!f || (p.squadre || []).includes(f)))
    .sort((a, b) => (a.certificato_scadenza || '0').localeCompare(b.certificato_scadenza || '0'));
  app.innerHTML = `
  <div class="head"><div class="grow"><h1>Certificati medici</h1><div class="muted">In cima i mancanti e i più vicini alla scadenza. Carica il PDF o la foto del certificato direttamente dalla riga.</div></div>
    <select id="f-sq">${optSquadre(f, 'Tutte le squadre')}</select></div>
  <div class="card"><div class="tablewrap"><table><thead><tr><th class="name">Persona</th><th class="name">Squadre</th><th>Scadenza</th><th>Stato</th><th class="name">Documento</th><th></th></tr></thead><tbody>
    ${L.map(p => { const d = (p.documenti || []).filter(x => x.tipo === 'certificato').at(-1); return `<tr data-id="${p.id}"><td class="name"><a href="#/g/persona/${p.id}">${esc(nomeP(p))}</a></td><td class="name">${(p.squadre || []).map(s => esc(SQ(s)?.nome || '')).join(', ')}</td>
      <td><input type="date" class="c-d" value="${esc(p.certificato_scadenza || '')}"></td><td>${certP(p)}</td><td class="name">${d ? docLink(d) : '<span class="muted">—</span>'}</td>
      <td><label class="btn small" style="cursor:pointer">Carica…<input type="file" class="c-f" accept=".pdf,image/*" hidden></label></td></tr>`; }).join('') || '<tr><td colspan="6" class="muted">Nessuna atleta.</td></tr>'}
  </tbody></table></div></div>`;
  $('#f-sq').onchange = e => { store.set('g-cert-sq', e.target.value); render(); };
  $$('.c-d').forEach(i => i.onchange = () => gdo(() => P(i.closest('tr').dataset.id).certificato_scadenza = i.value || null, 'Scadenza salvata'));
  $$('.c-f').forEach(i => i.onchange = () => { const f = i.files[0]; if (f) caricaDocumento(f, P(i.closest('tr').dataset.id), 'certificato'); });
}

/* ---------- Pagamenti ---------- */
function descApplica(v) {
  const a = v.applica || {};
  const r = a.ruolo ? ` (solo ${a.ruolo})` : '';
  if (a.tipo === 'squadra') return 'Squadra ' + (SQ(a.id)?.nome || '?') + r;
  if (a.tipo === 'progetto') return 'Partecipanti a ' + (PR(a.id)?.nome || '?') + r;
  return `${(a.ids || []).length} persone scelte`;
}
function formQuota(pre = {}) {
  return `<div class="card" id="q-form"><h2>Nuova quota</h2><div class="form">
    <label>Nome<input name="nome" placeholder="Es. Iscrizione 2026/27, Viaggio Austria" value="${esc(pre.nome || '')}"></label>
    <label>Chi deve pagare<select name="dest">${GDB.squadre.map(s => `<option value="squadra:${s.id}" ${pre.dest === 'squadra:' + s.id ? 'selected' : ''}>Squadra ${esc(s.nome)}</option>`).join('')}${GDB.progetti.map(p => `<option value="progetto:${p.id}" ${pre.dest === 'progetto:' + p.id ? 'selected' : ''}>Partecipanti a ${esc(p.nome)}</option>`).join('')}</select></label>
    <label>Solo ruolo<select name="ruolo"><option value="">Tutti</option>${optRuoli(pre.ruolo)}</select></label></div>
    <h3 style="margin-top:14px">Rate</h3><div id="rate">${[['Anticipo', '', ''], ['Saldo', '', '']].map(r => rigaRata(...r)).join('')}</div>
    <div class="bar" style="margin-top:8px"><button id="r-add">+ Rata</button><span class="muted" style="font-size:12px">Una sola rata = pagamento unico. Dopo averla creata puoi dare rate diverse a ogni ruolo.</span><span style="flex:1"></span><button class="primary" id="q-save">Crea quota</button></div></div>`;
}
const rigaRata = (n, i, s) => `<div class="inl rata" style="margin-bottom:6px"><label>Rata<input class="r-n" value="${esc(n)}" style="width:130px"></label><label>Importo €<input type="number" min="0" step="0.01" class="r-i" value="${i}" style="width:100px"></label><label>Scadenza<input type="date" class="r-s" value="${s}"></label><button class="small danger r-del">✕</button></div>`;
function bindFormQuota() {
  const bindDel = () => $$('.r-del').forEach(b => b.onclick = () => b.closest('.rata').remove());
  $('#r-add').onclick = () => { $('#rate').insertAdjacentHTML('beforeend', rigaRata('Rata', '', '')); bindDel(); };
  bindDel();
  $('#q-save').onclick = () => {
    const d = form($('#q-form'));
    const rate = $$('.rata').map(r => ({ nome: $('.r-n', r).value.trim() || 'Rata', importo: parseFloat($('.r-i', r).value) || 0, scadenza: $('.r-s', r).value || null })).filter(r => r.importo > 0);
    if (!d.nome) { toast('Scrivi il nome della quota', true); return; }
    if (!d.dest) { toast('Crea prima una squadra o un progetto', true); return; }
    if (!rate.length) { toast('Inserisci almeno una rata con l\'importo', true); return; }
    const [tipo, id] = d.dest.split(':'), nid = uid('vo');
    gdo(() => GDB.voci.push({ id: nid, nome: d.nome, applica: { tipo, id, ruolo: d.ruolo || null }, rate, importi: {} }), 'Quota creata');
    location.hash = '#/g/quota/' + nid;
  };
}
function viewGPagamenti() {
  app.innerHTML = `
  <div class="head"><div class="grow"><h1>Pagamenti</h1><div class="muted">Ogni quota (iscrizione, viaggio, kit…) si applica a una squadra o ai partecipanti di un progetto, con una o più rate.</div></div></div>
  <div class="card">${GDB.voci.length ? `<table><thead><tr><th class="name">Quota</th><th class="name">Chi</th><th>Persone</th><th>Totale previsto</th><th>Incassato</th><th>Da incassare</th><th>Rate scadute</th></tr></thead><tbody>
    ${GDB.voci.map(v => { const L = personeVoce(v).map(p => statoQuota(v, p.id)); const dov = L.reduce((s, x) => s + x.dovuto, 0), ver = L.reduce((s, x) => s + x.versato, 0), sc = L.filter(x => x.prossima?.scaduta).length;
      return `<tr class="click" onclick="location.hash='#/g/quota/${v.id}'"><td class="name">${esc(v.nome)}</td><td class="name">${esc(descApplica(v))}</td><td>${L.length}</td><td class="euro">${euro(dov)}</td><td class="euro">${euro(ver)}</td><td class="euro">${euro(Math.max(0, dov - ver))}</td><td>${sc ? `<span class="pill loss">${sc}</span>` : ''}</td></tr>`; }).join('')}
  </tbody></table>` : '<div class="empty">Nessuna quota ancora.</div>'}</div>
  ${GDB.squadre.length || GDB.progetti.length ? formQuota() : '<div class="card muted">Per creare una quota serve prima una squadra o un progetto.</div>'}`;
  if ($('#q-form')) bindFormQuota();
}
function viewGQuota(id) {
  const v = GDB.voci.find(x => x.id === id); if (!v) { app.innerHTML = '<div class="empty">Quota non trovata.</div>'; return; }
  const L = personeVoce(v).sort(ordP).map(p => ({ p, st: statoQuota(v, p.id) }));
  const dov = L.reduce((s, x) => s + x.st.dovuto, 0), ver = L.reduce((s, x) => s + x.st.versato, 0);
  app.innerHTML = `
  <div class="head"><div class="grow"><div class="muted"><a href="#/g/pagamenti">Pagamenti</a></div><h1>${esc(v.nome)}</h1><div class="muted">${esc(descApplica(v))} · ${esc(descRate(v))}</div></div>
    <button class="danger" id="v-del">Elimina quota</button></div>
  <div class="kpis">${kpi('Persone', L.length)}${kpi('Totale previsto', euro(dov))}${kpi('Incassato', euro(ver))}${kpi('Da incassare', euro(Math.max(0, dov - ver)))}${kpi('Pagato tutto', L.filter(x => x.st.residuo < 0.005).length)}</div>
  <div class="card"><div class="tablewrap"><table><thead><tr><th class="name">Persona</th><th>Dovuto</th><th>Versato</th><th>Residuo</th><th class="name">Situazione</th><th class="name">Pagamenti</th><th></th></tr></thead><tbody>
    ${L.map(({ p, st }) => `<tr data-id="${p.id}"><td class="name"><a href="#/g/persona/${p.id}">${esc(nomeP(p))}</a> <span class="muted">${esc(ruoloIn(v, p.id) || '')}</span></td>
      <td class="euro"><input type="number" class="imp" min="0" step="0.01" value="${st.dovuto}" title="Importo per questa persona" style="width:90px"></td><td class="euro">${euro(st.versato)}</td><td class="euro">${euro(st.residuo)}</td>
      <td class="name">${pillQuota(st)}</td><td class="name" style="white-space:normal;font-size:13px">${st.vers.map(chipVers).join('')}</td>
      <td>${st.residuo > 0.005 ? '<button class="small primary paga">Registra pagamento</button>' : ''}</td></tr>
      <tr class="pay-row" data-id="${p.id}" hidden><td colspan="7"><div class="inl"><label>Importo €<input type="number" class="pi" min="0" step="0.01" value="${Math.round((st.prossima?.manca ?? st.residuo) * 100) / 100}" style="width:100px"></label>
        <label>Data<input type="date" class="pd" value="${oggi()}"></label><label>Metodo<select class="pm">${METODI.map(m => `<option>${m}</option>`).join('')}</select></label><label>Note<input class="pn" placeholder="Es. ricevuta n. 12" style="width:180px"></label>
        <label class="check"><input type="checkbox" class="pc"> Li ho io, da consegnare</label>
        <button class="primary ok">Salva pagamento</button><button class="annulla">Annulla</button></div></td></tr>`).join('') || '<tr><td colspan="7" class="muted">Nessuna persona: aggiungi persone alla squadra o al progetto.</td></tr>'}
  </tbody></table></div><div class="muted" style="font-size:12px;margin-top:8px">L'importo dovuto si può cambiare per la singola persona (es. accompagnatori, sconti fratelli): le rate si riproporzionano.</div></div>
  ${editorRate(v)}`;
  bindEditorRate(v);
  $$('.paga').forEach(b => b.onclick = () => { const r = $(`.pay-row[data-id="${b.closest('tr').dataset.id}"]`); r.hidden = !r.hidden; });
  $$('.pay-row .annulla').forEach(b => b.onclick = () => b.closest('.pay-row').hidden = true);
  $$('.pay-row .ok').forEach(b => b.onclick = () => {
    const r = b.closest('.pay-row'), imp = parseFloat($('.pi', r).value);
    if (!(imp > 0)) { toast('Inserisci un importo', true); return; }
    gdo(() => GDB.versamenti.push({ id: uid('ve'), voce: id, persona: r.dataset.id, importo: imp, data: $('.pd', r).value || oggi(), metodo: $('.pm', r).value, note: $('.pn', r).value.trim(), ...($('.pc', r).checked ? { da_consegnare: true } : {}) }), 'Pagamento registrato');
  });
  bindConsegna();
  $$('.vx').forEach(a => a.onclick = e => { e.preventDefault(); if (confirm('Eliminare questo pagamento?')) gdo(() => GDB.versamenti = GDB.versamenti.filter(x => x.id !== a.dataset.v)); });
  $$('.imp').forEach(i => i.onchange = () => gdo(() => { const pid = i.closest('tr').dataset.id, val = parseFloat(i.value); v.importi ||= {}; if (isNaN(val) || Math.abs(val - totaleRate(v, pid)) < 0.005) delete v.importi[pid]; else v.importi[pid] = val; }));
  $('#v-del').onclick = () => { const n = GDB.versamenti.filter(x => x.voce === id).length; if (!confirm(`Eliminare la quota ${v.nome}?${n ? ` Verranno eliminati anche ${n} pagamenti registrati.` : ''}`)) return; gdo(() => { GDB.voci = GDB.voci.filter(x => x.id !== id); GDB.versamenti = GDB.versamenti.filter(x => x.voce !== id); }); location.hash = '#/g/pagamenti'; };
}

/* rate generali + rate diverse per ruolo, nella stessa quota */
const bloccoRate = (ruolo, L, titolo) => `<div class="piano" data-ruolo="${esc(ruolo)}" style="margin-bottom:14px"><div class="bar" style="margin-bottom:6px"><b style="flex:1">${titolo}</b>
    ${ruolo ? '<button class="small danger pi-del">Togli rate per questo ruolo</button>' : ''}</div>
  <div class="righe">${(L.length ? L : [{ nome: 'Rata', importo: '', scadenza: '' }]).map(r => rigaRata(r.nome, r.importo, r.scadenza || '')).join('')}</div><button class="small r-add">+ Rata</button></div>`;
function editorRate(v) {
  const piani = Object.entries(v.piani || {});
  const liberi = RUOLI.filter(r => !v.piani?.[r]);
  return `<div class="card" id="rate-ed"><h2>Rate</h2>
    <div class="muted" style="font-size:12px;margin-bottom:10px">Puoi dare a ogni ruolo rate e importi diversi nella stessa quota (es. atlete anticipo 100 + saldo 125, allenatori 225 in un'unica rata). Chi ha un ruolo senza rate proprie usa quelle generali; se le generali sono vuote, quel ruolo non paga niente.</div>
    <div id="piani">${piani.map(([r, L]) => bloccoRate(r, L, 'Ruolo: ' + esc(r))).join('')}</div>
    ${bloccoRate('', v.rate || [], 'Tutti gli altri ruoli')}
    <div class="bar">${liberi.length ? `<label class="check">Rate diverse per<select id="pi-ruolo">${liberi.map(r => `<option>${r}</option>`).join('')}</select></label><button id="pi-add">Aggiungi</button>` : ''}<span style="flex:1"></span><span class="muted" id="rate-dirty" style="font-size:12px"></span><button class="primary" id="rate-save">Salva rate</button></div></div>`;
}
function bindEditorRate(v) {
  const ed = $('#rate-ed'), sporco = () => { $('#rate-dirty').textContent = 'Modifiche non salvate'; };
  const bind = () => {
    $$('.r-del', ed).forEach(b => b.onclick = () => { b.closest('.rata').remove(); sporco(); });
    $$('.r-add', ed).forEach(b => b.onclick = () => { $('.righe', b.closest('.piano')).insertAdjacentHTML('beforeend', rigaRata('Rata', '', '')); bind(); sporco(); });
    $$('.pi-del', ed).forEach(b => b.onclick = () => { const pn = b.closest('.piano'); const sel = $('#pi-ruolo'); if (sel) sel.insertAdjacentHTML('beforeend', `<option>${esc(pn.dataset.ruolo)}</option>`); pn.remove(); sporco(); });
    $$('input', ed).forEach(i => i.oninput = sporco);
  };
  bind();
  if ($('#pi-add')) $('#pi-add').onclick = () => {
    const sel = $('#pi-ruolo'), r = sel.value; if (!r) return;
    const base = $$('.piano[data-ruolo=""] .rata', ed).map(x => ({ nome: $('.r-n', x).value, importo: $('.r-i', x).value, scadenza: $('.r-s', x).value }));
    $('#piani').insertAdjacentHTML('beforeend', bloccoRate(r, base, 'Ruolo: ' + esc(r)));
    sel.querySelector(`option[value="${r}"]`)?.remove() ?? [...sel.options].find(o => o.value === r)?.remove();
    bind(); sporco();
  };
  $('#rate-save').onclick = () => {
    const P0 = Object.fromEntries($$('.piano', ed).map(pn => [pn.dataset.ruolo, $$('.rata', pn).map(r => ({ nome: $('.r-n', r).value.trim() || 'Rata', importo: parseFloat($('.r-i', r).value) || 0, scadenza: $('.r-s', r).value || null })).filter(r => r.importo > 0)]));
    const piani = Object.fromEntries(Object.entries(P0).filter(([r, L]) => r && L.length));
    if (!(P0[''] || []).length && !Object.keys(piani).length) { toast('Inserisci almeno una rata con l\'importo', true); return; }
    gdo(() => { v.rate = P0[''] || []; if (Object.keys(piani).length) v.piani = piani; else delete v.piani; }, 'Rate salvate');
  };
}

/* ---------- Abbigliamento: capi da consegnare ----------
   Un capo (es. "Felpa") per una squadra, dato a tutte o ad alcune persone; per ognuna taglia, pagato e consegnato.
   I vecchi "ordini" restano nel file così com'erano ma non vengono più mostrati. */
const CAPO = id => GDB.capi.find(c => c.id === id);
const statoCapo = c => {
  const R = c.righe || [], prezzo = +c.prezzo || 0;
  const cons = R.filter(r => r.consegnato).length, pag = R.filter(r => r.pagato).length;
  return { n: R.length, cons, pag, prezzo, incassato: pag * prezzo, daIncassare: (R.length - pag) * prezzo };
};
/* colonna della squadra con la taglia (es. "Maglia" o "Taglia"), per proporla in automatico */
const campoTaglia = sq => (SQ(sq)?.campi || []).find(k => /taglia|maglia/.test(norm(k.nome)));
const sceltaPersone = (sq, escludi = []) => {
  const M = membri(sq).filter(p => !escludi.includes(p.id));
  if (!M.length) return '<div class="muted">Nessuna persona da aggiungere in questa squadra.</div>';
  return `<div class="bar" style="margin:4px 0 8px;gap:6px"><button type="button" class="small sp-tutte">Tutte le atlete</button><button type="button" class="small sp-tutti">Tutti</button><button type="button" class="small sp-nessuno">Nessuno</button><span class="muted sp-n" style="font-size:12px"></span></div>
    <div class="chips">${M.map(p => `<label class="chip"><input type="checkbox" class="sp" value="${p.id}" data-ruolo="${esc(p.ruolo)}">${esc(nomeP(p))}${p.ruolo !== 'atleta' ? ` <span class="muted">${esc(p.ruolo)}</span>` : ''}</label>`).join('')}</div>`;
};
function bindScelta(box) {
  const conta = () => { $$('.sp', box).forEach(c => c.closest('.chip').classList.toggle('on', c.checked)); const n = $$('.sp', box).filter(c => c.checked).length; if ($('.sp-n', box)) $('.sp-n', box).textContent = n ? `${n} selezionate` : ''; };
  $$('.sp', box).forEach(c => c.onchange = conta);
  if ($('.sp-tutte', box)) {
    $('.sp-tutte', box).onclick = () => { $$('.sp', box).forEach(c => c.checked = c.dataset.ruolo === 'atleta'); conta(); };
    $('.sp-tutti', box).onclick = () => { $$('.sp', box).forEach(c => c.checked = true); conta(); };
    $('.sp-nessuno', box).onclick = () => { $$('.sp', box).forEach(c => c.checked = false); conta(); };
  }
  return () => $$('.sp', box).filter(c => c.checked).map(c => c.value);
}
const rigaNuova = (sq, pid) => { const k = campoTaglia(sq); return { persona: pid, taglia: (k && P(pid)?.valori?.[k.id]) || '', pagato: false, consegnato: false }; };

function viewGCapi(filtro) {
  filtro = filtro && SQ(filtro) ? filtro : '';
  const L = GDB.capi.filter(c => !filtro || c.squadra === filtro).sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  const sqNuovo = filtro || store.get('capo-sq', '') || GDB.squadre[0]?.id || '';
  app.innerHTML = `
  <div class="head"><div class="grow"><h1>Abbigliamento</h1><div class="muted">Scegli la squadra e le persone, scrivi il capo da consegnare (ed eventualmente il prezzo): poi per ognuna segni taglia, pagato e consegnato.</div></div></div>
  ${GDB.squadre.length ? `<div class="card" id="capo-new"><h2>Nuovo capo da consegnare</h2>
    <div class="inl"><label>Squadra<select id="c-sq">${GDB.squadre.map(s => `<option value="${s.id}" ${s.id === sqNuovo ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select></label>
      <label>Capo<input id="c-nome" placeholder="Es. Felpa, Maglia gara, Borraccia" style="width:220px"></label>
      <label>Prezzo € <span class="muted">(se si paga)</span><input id="c-prezzo" type="number" min="0" step="0.01" placeholder="—" style="width:110px"></label>
      <label>Data<input id="c-data" type="date" value="${oggi()}"></label></div>
    <h3 style="margin:14px 0 4px">A chi va</h3><div id="c-persone">${sceltaPersone(sqNuovo)}</div>
    <div class="bar" style="margin-top:12px"><button class="primary" id="c-crea">Crea</button></div></div>` : '<div class="card empty">Crea prima una squadra.</div>'}
  <div class="card"><div class="bar" style="margin-bottom:10px"><h2 style="margin:0;flex:1">Capi</h2><label class="check">Squadra<select id="c-filtro"><option value="">Tutte</option>${GDB.squadre.map(s => `<option value="${s.id}" ${s.id === filtro ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select></label></div>
    ${L.length ? `<div class="tablewrap"><table><thead><tr><th class="name">Capo</th><th class="name">Squadra</th><th>Data</th><th>Persone</th><th>Consegnati</th><th>Pagati</th><th>Da incassare</th></tr></thead><tbody>
    ${L.map(c => { const st = statoCapo(c); return `<tr><td class="name"><a href="#/g/capo/${c.id}">${esc(c.nome)}</a></td><td class="name">${esc(SQ(c.squadra)?.nome || '')}</td><td>${c.data ? dataBreve(c.data) : ''}</td><td>${st.n}</td>
      <td><span class="pill ${st.cons === st.n && st.n ? 'win' : 'warn'}">${st.cons} su ${st.n}</span></td><td>${st.prezzo ? `<span class="pill ${st.pag === st.n && st.n ? 'win' : 'warn'}">${st.pag} su ${st.n}</span>` : '<span class="muted">—</span>'}</td><td>${st.prezzo ? euro(st.daIncassare) : ''}</td></tr>`; }).join('')}
    </tbody></table></div>` : '<div class="muted">Nessun capo ancora.</div>'}</div>`;
  $('#c-filtro').onchange = e => { location.hash = '#/g/abbigliamento' + (e.target.value ? '/' + e.target.value : ''); };
  if (!$('#capo-new')) return;
  let scelte = bindScelta($('#c-persone'));
  $('#c-sq').onchange = e => { store.set('capo-sq', e.target.value); $('#c-persone').innerHTML = sceltaPersone(e.target.value); scelte = bindScelta($('#c-persone')); };
  $('#c-crea').onclick = () => {
    const sq = $('#c-sq').value, nome = $('#c-nome').value.trim(), ids = scelte(), prezzo = parseFloat($('#c-prezzo').value);
    if (!nome) { toast('Scrivi il capo da consegnare', true); return; }
    if (!ids.length) { toast('Scegli almeno una persona', true); return; }
    const id = uid('ca');
    gdo(() => GDB.capi.push({ id, nome, squadra: sq, prezzo: prezzo > 0 ? prezzo : null, data: $('#c-data').value || oggi(), note: '', righe: ids.map(pid => rigaNuova(sq, pid)) }), `${nome}: ${ids.length} persone`)
      .then(ok => { if (ok) location.hash = '#/g/capo/' + id; });
  };
}

function viewGCapo(id) {
  const c = CAPO(id); if (!c) { app.innerHTML = '<div class="empty">Capo non trovato. <a href="#/g/abbigliamento">Torna all\'abbigliamento</a></div>'; return; }
  const st = statoCapo(c), conPrezzo = st.prezzo > 0;
  const R = [...(c.righe || [])].filter(r => P(r.persona)).sort((a, b) => ordP(P(a.persona), P(b.persona)));
  const qui = R.map(r => r.persona);
  app.innerHTML = `
  <div class="head"><div class="grow"><div class="muted"><a href="#/g/abbigliamento">Abbigliamento</a> · <a href="#/g/squadra/${c.squadra}">${esc(SQ(c.squadra)?.nome || '')}</a></div><h1>${esc(c.nome)}</h1>
    <div class="muted">${c.data ? dataBreve(c.data) : ''}${conPrezzo ? ' · ' + euro(st.prezzo) + ' a persona' : ' · senza pagamento'}</div></div>
    <button class="danger" id="c-del">Elimina capo</button></div>
  <div class="kpis">${kpi('Persone', st.n)}${kpi('Consegnati', `${st.cons} su ${st.n}`, st.cons < st.n ? 'neg' : '')}${conPrezzo ? kpi('Pagati', `${st.pag} su ${st.n}`, st.pag < st.n ? 'neg' : '') + kpi('Incassato', euro(st.incassato)) + kpi('Da incassare', euro(st.daIncassare)) : ''}</div>
  <div class="card"><h2>Persone</h2>
    <div class="bar" style="margin:-4px 0 10px;gap:6px"><button class="small" id="c-tutti-cons">Segna tutti consegnati</button>${conPrezzo ? '<button class="small" id="c-tutti-pag">Segna tutti pagati</button>' : ''}</div>
    <div class="tablewrap"><table><thead><tr><th class="name">Persona</th><th>Ruolo</th><th>Taglia</th>${conPrezzo ? '<th>Pagato</th>' : ''}<th>Consegnato</th><th></th></tr></thead><tbody>
    ${R.map(r => { const p = P(r.persona); return `<tr data-id="${p.id}" class="${r.consegnato && (!conPrezzo || r.pagato) ? 'fatto' : ''}"><td class="name"><a href="#/g/persona/${p.id}">${esc(nomeP(p))}</a></td><td class="muted">${esc(p.ruolo)}</td>
      <td><input class="r-tg" value="${esc(r.taglia || '')}" placeholder="—" style="width:80px;text-align:center"></td>
      ${conPrezzo ? `<td><input type="checkbox" class="r-pag" ${r.pagato ? 'checked' : ''}></td>` : ''}<td><input type="checkbox" class="r-cons" ${r.consegnato ? 'checked' : ''}></td>
      <td><button class="small r-via">Togli</button></td></tr>`; }).join('') || `<tr><td colspan="${conPrezzo ? 6 : 5}" class="muted">Nessuna persona.</td></tr>`}
    </tbody></table></div>
    <details style="margin-top:14px"><summary style="cursor:pointer;font-weight:600;font-size:13px">Aggiungi persone della squadra</summary><div id="c-agg" style="margin-top:8px">${sceltaPersone(c.squadra, qui)}</div>
      ${membri(c.squadra).some(p => !qui.includes(p.id)) ? '<button class="primary small" id="c-agg-ok" style="margin-top:8px">Aggiungi</button>' : ''}</details></div>
  <div class="card"><h2>Dati del capo</h2><div class="inl"><label>Capo<input id="d-nome" value="${esc(c.nome)}" style="width:220px"></label>
    <label>Prezzo €<input id="d-prezzo" type="number" min="0" step="0.01" value="${c.prezzo ?? ''}" placeholder="—" style="width:110px"></label>
    <label>Data<input id="d-data" type="date" value="${esc(c.data || '')}"></label><label style="flex:1">Note<input id="d-note" value="${esc(c.note || '')}" placeholder="Es. fornitore, data di arrivo"></label>
    <button id="d-save">Salva</button></div></div>
  ${pannelloExport('capo', `${c.nome} ${SQ(c.squadra)?.nome || ''}`.trim(), [{ id: 'capo', nome: c.nome, colonne: [['cognome', 'Cognome'], ['nome', 'Nome'], ['ruolo', 'Ruolo'], ['taglia', 'Taglia'], ...(conPrezzo ? [['prezzo', 'Prezzo'], ['pagato', 'Pagato']] : []), ['consegnato', 'Consegnato']],
    righe: () => R.map(r => { const p = P(r.persona); return { cognome: p.cognome || '', nome: p.nome, ruolo: p.ruolo, taglia: r.taglia || '', prezzo: conPrezzo ? euro(st.prezzo) : '', pagato: r.pagato ? 'SI' : 'NO', consegnato: r.consegnato ? 'SI' : 'NO' }; }) }])}`;
  const riga = tr => c.righe.find(r => r.persona === tr.dataset.id);
  $$('.r-tg').forEach(i => i.onchange = () => gdo(() => { riga(i.closest('tr')).taglia = i.value.trim(); }));
  $$('.r-pag').forEach(i => i.onchange = () => gdo(() => { riga(i.closest('tr')).pagato = i.checked; }));
  $$('.r-cons').forEach(i => i.onchange = () => gdo(() => { riga(i.closest('tr')).consegnato = i.checked; }));
  $$('.r-via').forEach(b => b.onclick = () => { const p = P(b.closest('tr').dataset.id); if (confirm(`Togliere ${nomeP(p)} da ${c.nome}?`)) gdo(() => { c.righe = c.righe.filter(r => r.persona !== p.id); }, 'Tolta'); });
  $('#c-tutti-cons').onclick = () => gdo(() => c.righe.forEach(r => r.consegnato = true), 'Tutti consegnati');
  if ($('#c-tutti-pag')) $('#c-tutti-pag').onclick = () => gdo(() => c.righe.forEach(r => r.pagato = true), 'Tutti pagati');
  const scelte = bindScelta($('#c-agg'));
  if ($('#c-agg-ok')) $('#c-agg-ok').onclick = () => { const ids = scelte(); if (!ids.length) { toast('Scegli almeno una persona', true); return; } gdo(() => ids.forEach(pid => c.righe.push(rigaNuova(c.squadra, pid))), `Aggiunte ${ids.length} persone`); };
  $('#d-save').onclick = () => { const nome = $('#d-nome').value.trim(); if (!nome) { toast('Il nome del capo non può essere vuoto', true); return; }
    const pr = parseFloat($('#d-prezzo').value);
    gdo(() => { c.nome = nome; c.prezzo = pr > 0 ? pr : null; c.data = $('#d-data').value || null; c.note = $('#d-note').value.trim(); }, 'Capo salvato'); };
  $('#c-del').onclick = () => { if (!confirm(`Eliminare ${c.nome} con tutte le sue righe (taglie, pagato, consegnato)?`)) return; gdo(() => { GDB.capi = GDB.capi.filter(x => x.id !== id); }, 'Capo eliminato').then(() => location.hash = '#/g/abbigliamento/' + c.squadra); };
  bindExport();
}

/* ---------- Progetti (trasferte, tornei, eventi) ---------- */
function viewGProgetti() {
  app.innerHTML = `
  <div class="head"><div class="grow"><h1>Progetti</h1><div class="muted">Trasferte, tornei, eventi: ognuno con la sua lista di cose da fare, i partecipanti divisi per squadra e le quote da pagare.</div></div></div>
  <div class="card"><div class="inl" id="pr-form"><label style="flex:1">Nome<input name="nome" placeholder="Es. Viaggio Austria – Sparkassencup"></label><label>Luogo<input name="luogo" style="width:130px"></label>
    <label>Dal<input type="date" name="data_inizio"></label><label>Al<input type="date" name="data_fine"></label><button class="primary" id="pr-add">Crea progetto</button></div></div>
  <div class="g-grid">${GDB.progetti.map(pr => { const td = GDB.todo.filter(t => t.progetto === pr.id); return `<a class="card" href="#/g/progetto/${pr.id}" style="color:inherit"><h2>${esc(pr.nome)}</h2>
    <div class="muted">${pr.luogo ? esc(pr.luogo) + ' · ' : ''}${pr.data_inizio ? dataBreve(pr.data_inizio) : ''}${pr.data_fine ? ' – ' + dataBreve(pr.data_fine) : ''}</div>
    <div class="bar" style="margin-top:10px"><span class="pill tag">${pr.partecipanti.length} partecipanti</span><span class="pill ${td.some(t => !t.fatto && urgenza(t) === 'loss') ? 'loss' : 'tag'}">${td.filter(t => !t.fatto).length} cose da fare</span></div></a>`; }).join('')}</div>`;
  $('#pr-add').onclick = () => { const d = form($('#pr-form')); if (!d.nome) { toast('Scrivi il nome', true); return; } const id = uid('pr'); gdo(() => GDB.progetti.push({ id, ...d, note: '', partecipanti: [] }), 'Progetto creato'); location.hash = '#/g/progetto/' + id; };
}
function viewGProgetto(id) {
  const pr = PR(id); if (!pr) { app.innerHTML = '<div class="empty">Progetto non trovato.</div>'; return; }
  const voci = GDB.voci.filter(v => v.applica?.tipo === 'progetto' && v.applica.id === id);
  const td = GDB.todo.filter(t => t.progetto === id);
  const C = pr.campi || [];
  const gruppi = {};
  pr.partecipanti.forEach(x => (gruppi[x.squadra || ''] ||= []).push(x));
  const conta = r => pr.partecipanti.filter(x => x.ruolo === r).length;
  let res = 0, inc = 0; voci.forEach(v => personeVoce(v).forEach(p => { const st = statoQuota(v, p.id); res += st.residuo; inc += st.versato; }));
  app.innerHTML = `
  <div class="head"><div class="grow"><div class="muted"><a href="#/g/progetti">Progetti</a></div><h1>${esc(pr.nome)}</h1>
    <div class="muted">${pr.luogo ? esc(pr.luogo) + ' · ' : ''}${pr.data_inizio ? dataBreve(pr.data_inizio) : ''}${pr.data_fine ? ' – ' + dataBreve(pr.data_fine) : ''}</div></div>
    <button class="danger" id="pr-del">Elimina progetto</button></div>
  <div class="kpis">${kpi('Partecipanti', pr.partecipanti.length)}${kpi('Atlete', conta('atleta'))}${kpi('Staff e accompagnatori', pr.partecipanti.length - conta('atleta'))}${kpi('Cose da fare', td.filter(t => !t.fatto).length)}${kpi('Incassato', euro(inc))}${kpi('Da incassare', euro(res))}</div>
  <div class="card"><h2>Cose da fare</h2>${formTodo(id)}${righeTodo(td.filter(t => !t.fatto).sort((a, b) => (a.scadenza || '9').localeCompare(b.scadenza || '9')))}
    ${td.some(t => t.fatto) ? `<details style="margin-top:8px"><summary class="muted">Fatte (${td.filter(t => t.fatto).length})</summary>${righeTodo(td.filter(t => t.fatto))}</details>` : ''}</div>
  <div class="card"><div class="bar" style="margin-bottom:10px"><h2 style="margin:0;flex:1">Partecipanti</h2>${voci.length ? '' : '<button id="crea-quota">+ Quota del progetto (anticipo e rate)</button>'}</div>
    <div class="inl" id="pa-form" style="margin-bottom:8px"><label>Persona<select name="persona">${optPersone('', p => !pr.partecipanti.some(x => x.persona === p.id))}</select></label><span class="muted" style="padding-bottom:8px">oppure nuova:</span>
      <label>Nome<input name="nome" style="width:110px"></label><label>Cognome<input name="cognome" style="width:130px"></label>
      <label>Squadra<select name="squadra">${optSquadre('')}</select></label><label>Ruolo<select name="ruolo">${optRuoli('atleta')}</select></label><button class="primary" id="pa-add">Aggiungi</button></div>
    ${GDB.squadre.length ? `<div class="inl" style="margin-bottom:12px"><label>Aggiungi tutta una squadra<select id="pa-sq">${optSquadre('', 'Scegli…')}</select></label><button id="pa-sq-add">Aggiungi squadra</button></div>` : ''}
    <div class="tablewrap"><table><thead><tr><th class="name">Persona</th><th>Ruolo</th><th>Telefono</th><th>Certificato</th>${C.map(c => `<th>${esc(c.nome)}</th>`).join('')}${voci.map(v => `<th class="name"><a href="#/g/quota/${v.id}">${esc(v.nome)}</a></th>`).join('')}<th></th></tr></thead><tbody>
    ${Object.entries(gruppi).sort(([a], [b]) => (SQ(a)?.nome || 'zzz').localeCompare(SQ(b)?.nome || 'zzz')).map(([sq, L]) => `<tr class="grp-h"><td colspan="${5 + C.length + voci.length}">${esc(SQ(sq)?.nome || 'Senza squadra')} · ${L.length}</td></tr>` +
      L.sort((a, b) => RUOLI.indexOf(a.ruolo) - RUOLI.indexOf(b.ruolo) || ordP(P(a.persona), P(b.persona))).map(x => { const p = P(x.persona); return `<tr data-id="${x.persona}"><td class="name"><a href="#/g/persona/${p.id}">${esc(nomeP(p))}</a></td>
        <td><select class="pa-r">${optRuoli(x.ruolo)}</select></td><td>${esc(p.telefono || '')}</td><td>${x.ruolo === 'atleta' ? certP(p) : ''}</td>${C.map(c => `<td>${inputCampo(c, x.valori?.[c.id])}</td>`).join('')}
        ${voci.map(v => siApplica(v, p.id) ? `<td class="name">${pillQuota(statoQuota(v, p.id))}</td>` : nonDovuta).join('')}<td><button class="small pa-out">Togli</button></td></tr>`; }).join('')).join('') || `<tr><td colspan="${5 + C.length + voci.length}" class="muted">Nessun partecipante ancora.</td></tr>`}
    </tbody></table></div>
    ${editorCampi(pr)}
    ${voci.length ? '<div class="muted" style="font-size:12px;margin-top:8px">Per registrare un pagamento (anticipo, rata) apri la quota cliccando sul suo nome nell\'intestazione.</div>' : ''}</div>
  <div id="qf"></div>
  ${pannelloExport('pr-' + id, pr.nome, [{ id: 'part', nome: 'Partecipanti', colonne: [['squadra', 'Squadra'], ['cognome', 'Cognome'], ['nome', 'Nome'], ['ruolo', 'Ruolo'], ['nascita', 'Data di nascita'], ['telefono', 'Telefono'], ['cert', 'Certificato medico'], ...C.map(c => ['c_' + c.id, c.nome]),
      ...voci.flatMap(v => [[`v_${v.id}_vers`, `${v.nome} · versato`], [`v_${v.id}_res`, `${v.nome} · residuo`], [`v_${v.id}_stato`, `${v.nome} · situazione`], [`v_${v.id}_met`, `${v.nome} · metodo`]])],
    righe: () => pr.partecipanti.map(x => ({ ...rigaIscrizione(P(x.persona), '', voci, C, x.valori), squadra: SQ(x.squadra)?.nome || '', ruolo: x.ruolo })).sort((a, b) => a.squadra.localeCompare(b.squadra) || a.cognome.localeCompare(b.cognome)) }])}
  <div class="card"><h2>Note</h2><textarea id="pr-note" rows="4" style="width:100%" placeholder="Hotel, contatti, orari, cosa portare…">${esc(pr.note || '')}</textarea><div class="bar" style="margin-top:8px"><button id="pr-note-save">Salva note</button></div></div>`;
  bindTodo();
  bindEditorCampi(pr, () => pr.partecipanti);
  bindCampiTabella(pr, tr => pr.partecipanti.find(x => x.persona === tr.dataset.id));
  $('#pa-add').onclick = () => {
    const d = form($('#pa-form'));
    let pid = d.persona;
    if (!pid && !d.nome) { toast('Scegli una persona o scrivi il nome', true); return; }
    gdo(() => {
      if (!pid) { if (!d.nome) return; pid = uid('pe'); GDB.persone.push({ id: pid, nome: d.nome, cognome: d.cognome, ruolo: d.ruolo, squadre: d.squadra ? [d.squadra] : [], documenti: [] }); }
      pr.partecipanti.push({ persona: pid, squadra: d.squadra || (P(pid).squadre || [])[0] || '', ruolo: d.persona ? (d.ruolo || P(pid).ruolo) : d.ruolo });
    });
  };
  if ($('#pa-sq-add')) $('#pa-sq-add').onclick = () => { const sq = $('#pa-sq').value; if (!sq) return;
    gdo(() => GDB.persone.filter(p => (p.squadre || []).includes(sq) && !pr.partecipanti.some(x => x.persona === p.id)).forEach(p => pr.partecipanti.push({ persona: p.id, squadra: sq, ruolo: p.ruolo })), 'Squadra aggiunta'); };
  $$('.pa-r').forEach(s => s.onchange = () => gdo(() => pr.partecipanti.find(x => x.persona === s.closest('tr').dataset.id).ruolo = s.value));
  $$('.pa-out').forEach(b => b.onclick = () => gdo(() => pr.partecipanti = pr.partecipanti.filter(x => x.persona !== b.closest('tr').dataset.id)));
  if ($('#crea-quota')) $('#crea-quota').onclick = () => { $('#qf').innerHTML = formQuota({ nome: pr.nome, dest: 'progetto:' + id }); bindFormQuota(); $('#qf').scrollIntoView({ behavior: 'smooth' }); };
  $('#pr-note-save').onclick = () => gdo(() => pr.note = $('#pr-note').value, 'Note salvate');
  bindExport();
  $('#pr-del').onclick = () => { if (!confirm(`Eliminare il progetto ${pr.nome}? Le persone restano, le cose da fare del progetto vengono eliminate.`)) return; gdo(() => { GDB.progetti = GDB.progetti.filter(x => x.id !== id); GDB.todo = GDB.todo.filter(t => t.progetto !== id); }); location.hash = '#/g/progetti'; };
}

routes.push(
  [/^#\/g\/?$/, gview(viewG)],
  [/^#\/g\/todo$/, gview(viewGTodo)],
  [/^#\/g\/squadre$/, gview(viewGSquadre)],
  [/^#\/g\/squadra\/([^/]+)$/, gview(viewGSquadra)],
  [/^#\/g\/persone$/, gview(viewGPersone)],
  [/^#\/g\/persona\/([^/]+)$/, gview(viewGPersona)],
  [/^#\/g\/certificati$/, gview(viewGCertificati)],
  [/^#\/g\/pagamenti$/, gview(viewGPagamenti)],
  [/^#\/g\/quota\/([^/]+)$/, gview(viewGQuota)],
  [/^#\/g\/abbigliamento(?:\/([^/]+))?$/, gview(viewGCapi)],
  [/^#\/g\/capo\/([^/]+)$/, gview(viewGCapo)],
  [/^#\/g\/ordin[ie](?:\/.*)?$/, () => { location.hash = '#/g/abbigliamento'; }],
  [/^#\/g\/progetti$/, gview(viewGProgetti)],
  [/^#\/g\/progetto\/([^/]+)$/, gview(viewGProgetto)],
);
