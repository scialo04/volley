/* Riepilogo da leggere sul telefono: una pagina HTML autonoma, riscritta a ogni salvataggio
   nel percorso scelto in Gestione società (di solito iCloud Drive). Solo lettura. */

function certInfo(data) {
  const g = giorniAl(data);
  if (g === null) return ['tag', 'non inserito'];
  if (g < 0) return ['loss', `scaduto da ${-g} gg`];
  if (g === 0) return ['loss', 'scade oggi'];
  return [g <= 30 ? 'loss' : g <= 60 ? 'warn' : 'win', `${dataBreve(data)} (${g} gg)`];
}
const n = (k, uno, piu) => `${k} ${k === 1 ? uno : piu}`;
const valoriCampi = (C, V) => (C || []).filter(c => c.tipo === 'sino' || (V?.[c.id] ?? '') !== '').map(c => `${esc(c.nome)}: ${esc(c.tipo === 'sino' ? (V?.[c.id] ? 'sì' : 'no') : c.tipo === 'data' ? dataBreve(V[c.id]) : V[c.id])}`).join(' · ');
const rPill = (cls, txt) => `<span class="p ${cls}">${esc(txt)}</span>`;
const rTel = t => t ? ` <a href="tel:${esc(String(t).replace(/[^\d+]/g, ''))}">${esc(t)}</a>` : '';

function rOrdini() {
  if (!GDB.ordini.length) return '<p class="m">Nessun ordine.</p>';
  const peso = { aperto: 0, inviato: 1, consegnato: 2 };
  return [...GDB.ordini].sort((a, b) => (peso[a.stato] ?? 0) - (peso[b.stato] ?? 0) || (b.data || '').localeCompare(a.data || '')).map(o => {
    const A = (o.articoli || []).map(ART).filter(Boolean), L = personeOrdine(o), righe = o.righe || {}, pers = o.persone || {};
    const C = contaPivot(o, A);
    const T = [...new Set(A.flatMap(a => taglie(a)))].filter(t => A.some(a => C[a.id]?.[t]));
    const pezzi = Object.values(C).reduce((s, x) => s + Object.values(x).reduce((t, n) => t + n, 0), 0);
    const imp = pid => A.reduce((s, a) => { const r = righe[pid]?.[a.id]; return s + (r?.taglia ? (a.prezzo || 0) * (+r.qta || 1) : 0); }, 0);
    const con = L.filter(p => righe[p.id] && Object.keys(righe[p.id]).length), senza = L.filter(p => !con.includes(p));
    const tot = con.reduce((s, p) => s + imp(p.id), 0), inc = con.filter(p => pers[p.id]?.pagato).reduce((s, p) => s + imp(p.id), 0);
    const pivot = T.length ? `<div class="tw"><table><tr><th></th>${T.map(t => `<th>${esc(t)}</th>`).join('')}<th>Tot</th></tr>
      ${A.filter(a => C[a.id]).map(a => `<tr><td class="n">${esc(a.nome)}</td>${T.map(t => `<td>${C[a.id][t] || ''}</td>`).join('')}<td><b>${Object.values(C[a.id]).reduce((s, n) => s + n, 0)}</b></td></tr>`).join('')}</table></div>` : '<p class="m">Ancora nessuna taglia segnata.</p>';
    const persone = con.map(p => {
      const cosa = A.filter(a => righe[p.id][a.id]?.taglia).map(a => { const r = righe[p.id][a.id]; return `${esc(a.nome)} <b>${esc(r.taglia)}</b>${(+r.qta || 1) > 1 ? ' ×' + r.qta : ''}`; }).join(' · ');
      const st = pers[p.id] || {}, extra = [st.stampa && `“${esc(st.stampa)}”`, st.numero && `n. ${esc(st.numero)}`].filter(Boolean).join(' ');
      const pag = imp(p.id) || st.pagato ? (st.pagato ? rPill('win', 'pagato') : rPill('warn', 'da pagare' + (imp(p.id) ? ' ' + euro(imp(p.id)) : ''))) : '';
      return `<li><div class="r"><b>${esc(nomeP(p))}</b>${pag}</div><div class="s">${cosa}${extra ? ' · ' + extra : ''}</div></li>`;
    }).join('');
    return `<details class="blk" ${o.stato === 'consegnato' ? '' : 'open'}><summary><span class="t">${esc(o.nome)}</span>${rPill(o.stato === 'consegnato' ? 'win' : o.stato === 'inviato' ? 'warn' : 'tag', o.stato || 'aperto')}
      <div class="m">${esc(SQ(o.squadra)?.nome || '')}${o.data ? ' · ' + dataBreve(o.data) : ''} · ${pezzi} ${pezzi === 1 ? 'pezzo' : 'pezzi'}${tot ? ` · ${euro(tot)}, incassati ${euro(inc)}` : ''}</div></summary>
      <h4>Quantità per taglia</h4>${pivot}
      ${con.length ? `<h4>Per persona (${con.length})</h4><ul>${persone}</ul>` : ''}
      ${senza.length ? `<h4>Taglie non ancora date (${senza.length})</h4><p class="s">${senza.map(p => esc(nomeP(p))).join(', ')}</p>` : ''}</details>`;
  }).join('');
}

function rPagamenti() {
  if (!GDB.voci.length) return '<p class="m">Nessuna quota.</p>';
  const dc = GDB.versamenti.filter(x => x.da_consegnare);
  const testa = dc.length ? `<details class="blk" open><summary><span class="t">Da consegnare in amministrazione</span>${rPill('warn', euro(dc.reduce((t, x) => t + x.importo, 0)))}</summary><ul>${dc.map(x => { const p = P(x.persona), v = GDB.voci.find(y => y.id === x.voce);
    return `<li><div class="r"><b>${esc(p ? nomeP(p) : '?')}</b><span class="eu">${euro(x.importo)}</span></div><div class="s">${esc(v?.nome || '')} · ${esc(x.metodo || '')}</div></li>`; }).join('')}</ul></details>` : '';
  return testa + GDB.voci.map(v => {
    const L = personeVoce(v).map(p => [p, statoQuota(v, p.id)]).sort(([a, x], [b, y]) => (y.prossima?.scaduta ? 1 : 0) - (x.prossima?.scaduta ? 1 : 0) || ordP(a, b));
    const ok = L.filter(([, st]) => st.dovuto && st.residuo < 0.005), no = L.filter(x => !ok.includes(x));
    const res = L.reduce((s, [, st]) => s + st.residuo, 0), ver = L.reduce((s, [, st]) => s + st.versato, 0), sc = no.filter(([, st]) => st.prossima?.scaduta).length;
    return `<details class="blk"><summary><span class="t">${esc(v.nome)}</span>${sc ? rPill('loss', sc + ' scadute') : ''}
      <div class="m">${ok.length}/${L.length} in regola · incassati ${euro(ver)} · mancano ${euro(res)}</div></summary>
      ${no.length ? `<ul>${no.map(([p, st]) => `<li><div class="r"><b>${esc(nomeP(p))}</b><span class="eu">${euro(st.residuo)}</span></div><div class="s">${st.prossima ? rPill(st.prossima.scaduta ? 'loss' : 'tag', testoQuota(st)) : ''}${st.versato ? ` versati ${euro(st.versato)}` : ''}${rTel(p.telefono)}</div></li>`).join('')}</ul>` : '<p class="m">Tutti in regola.</p>'}
      ${ok.length ? `<h4>Pagato (${ok.length})</h4><p class="s">${ok.map(([p]) => esc(nomeP(p))).join(', ')}</p>` : ''}</details>`;
  }).join('');
}

function rCertificati() {
  const riga = (nome, sotto, data) => { const [c, t] = certInfo(data); return `<li><div class="r"><b>${esc(nome)}</b>${rPill(c, t)}</div>${sotto ? `<div class="s">${esc(sotto)}</div>` : ''}</li>`; };
  const daVedere = d => { const g = giorniAl(d); return g === null || g <= 30; };
  const u17 = (DB?.atlete || []).filter(a => a.attiva !== false && a.categoria === 'U17' && daVedere(a.scadenza_certificato)).sort((a, b) => (a.scadenza_certificato || '0').localeCompare(b.scadenza_certificato || '0'));
  const soc = GDB.persone.filter(p => (p.ruolo === 'atleta' || p.certificato_scadenza) && daVedere(p.certificato_scadenza)).sort((a, b) => (a.certificato_scadenza || '0').localeCompare(b.certificato_scadenza || '0'));
  if (!u17.length && !soc.length) return '<p class="m">Nessun certificato scaduto, mancante o in scadenza nei prossimi 30 giorni.</p>';
  return `<p class="m">Scaduti, mancanti o in scadenza entro 30 giorni.</p>
    ${u17.length ? `<h4>Squadra U17</h4><ul>${u17.map(a => riga(a.nome_completo || a.nome, '', a.scadenza_certificato)).join('')}</ul>` : ''}
    ${soc.length ? `<h4>Società</h4><ul>${soc.map(p => riga(nomeP(p), (p.squadre || []).map(s => SQ(s)?.nome).filter(Boolean).join(', '), p.certificato_scadenza)).join('')}</ul>` : ''}`;
}

function rTodo() {
  const aperti = GDB.todo.filter(t => !t.fatto).sort((a, b) => (a.scadenza || '9').localeCompare(b.scadenza || '9'));
  if (!aperti.length) return '<p class="m">Niente da fare.</p>';
  const gruppi = {};
  aperti.forEach(t => (gruppi[t.progetto && PR(t.progetto) ? t.progetto : ''] ||= []).push(t));
  return Object.entries(gruppi).sort(([a], [b]) => (a ? 0 : 1) - (b ? 0 : 1)).map(([pid, L]) => `<h4>${esc(pid ? PR(pid).nome : 'Generali')}</h4><ul>${L.map(t =>
    `<li><div class="r"><span>${esc(t.testo)}</span>${t.scadenza ? rPill(urgenza(t), dataBreve(t.scadenza)) : ''}</div>${t.responsabile ? `<div class="s">${esc(t.responsabile)}</div>` : ''}</li>`).join('')}</ul>`).join('');
}

function rProgetti() {
  if (!GDB.progetti.length) return '<p class="m">Nessun progetto.</p>';
  return GDB.progetti.map(pr => {
    const gr = {};
    pr.partecipanti.forEach(x => (gr[x.squadra || ''] ||= []).push(x));
    return `<details class="blk"><summary><span class="t">${esc(pr.nome)}</span><div class="m">${pr.luogo ? esc(pr.luogo) + ' · ' : ''}${pr.data_inizio ? dataBreve(pr.data_inizio) : ''}${pr.data_fine ? ' – ' + dataBreve(pr.data_fine) : ''} · ${pr.partecipanti.length} partecipanti</div></summary>
      ${Object.entries(gr).sort(([a], [b]) => (SQ(a)?.nome || 'zzz').localeCompare(SQ(b)?.nome || 'zzz')).map(([sq, L]) => {
        const at = L.filter(x => x.ruolo === 'atleta').length;
        return `<h4>${esc(SQ(sq)?.nome || 'Senza squadra')} · ${n(at, 'atleta', 'atlete')}, ${n(L.length - at, 'altro', 'altri')}</h4><p class="s">${L.map(x => P(x.persona)).filter(Boolean).sort(ordP).map(p => esc(nomeP(p))).join(', ')}</p>`;
      }).join('')}
      ${pr.note ? `<h4>Note</h4><p class="s pre">${esc(pr.note)}</p>` : ''}</details>`;
  }).join('');
}

function rSquadre() {
  if (!GDB.squadre.length) return '<p class="m">Nessuna squadra.</p>';
  return GDB.squadre.map(s => { const L = membri(s.id);
    return `<details class="blk"><summary><span class="t">${esc(s.nome)}</span><div class="m">${n(L.filter(p => p.ruolo === 'atleta').length, 'atleta', 'atlete')} · ${n(L.length, 'persona', 'persone')}</div></summary>
      <ul>${L.map(p => `<li><div class="r"><b>${esc(nomeP(p))}</b><span class="m">${p.ruolo !== 'atleta' ? esc(p.ruolo) : ''}</span></div>${p.telefono || valoriCampi(s.campi, p.valori) ? `<div class="s">${[rTel(p.telefono).trim(), valoriCampi(s.campi, p.valori)].filter(Boolean).join(' · ')}</div>` : ''}</li>`).join('') || '<li class="m">Nessuno iscritto.</li>'}</ul></details>`;
  }).join('');
}

function riepilogoHtml() {
  const ora = new Date().toLocaleString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const sez = [['ordini', 'Abbigliamento', rOrdini], ['pagamenti', 'Pagamenti', rPagamenti], ['certificati', 'Certificati', rCertificati], ['todo', 'Cose da fare', rTodo], ['progetti', 'Trasferte e progetti', rProgetti], ['squadre', 'Squadre', rSquadre]];
  return `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Riepilogo Polisportiva Solaro</title><style>
:root{--bg:#f6f7f9;--card:#fff;--tx:#1b1f24;--mu:#68707a;--ln:#e3e6ea;--ac:#1d5fd1;--win:#1e7a3c;--winb:#e3f4e8;--warn:#8a5a00;--warnb:#fff2d6;--loss:#b3261e;--lossb:#fde5e3;--tag:#4a515a;--tagb:#eceef1}
@media (prefers-color-scheme:dark){:root{--bg:#121417;--card:#1c1f24;--tx:#e8eaed;--mu:#9aa1a9;--ln:#2c3036;--ac:#7aa7ff;--win:#7fd49a;--winb:#1d3325;--warn:#f0c060;--warnb:#3a2f14;--loss:#ff8a80;--lossb:#3d1d1b;--tag:#c3c8ce;--tagb:#2a2e34}}
*{box-sizing:border-box}body{margin:0;font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:var(--bg);color:var(--tx);padding:0 12px 40px;max-width:760px;margin:auto}
header{padding:16px 0 8px}h1{font-size:22px;margin:0}nav{display:flex;gap:6px;overflow-x:auto;padding:10px 0;position:sticky;top:0;background:var(--bg);z-index:2}
nav a{white-space:nowrap;padding:6px 11px;border-radius:16px;background:var(--card);border:1px solid var(--ln);color:var(--tx);text-decoration:none;font-size:13px}
h2{font-size:18px;margin:22px 0 8px;scroll-margin-top:52px}h4{font-size:13px;text-transform:uppercase;letter-spacing:.03em;color:var(--mu);margin:14px 0 6px}
.m{color:var(--mu);font-size:13px}.s{font-size:13px;color:var(--mu);margin-top:2px}.pre{white-space:pre-wrap}a{color:var(--ac)}
.blk{background:var(--card);border:1px solid var(--ln);border-radius:12px;padding:10px 12px;margin:8px 0}
summary{cursor:pointer;list-style:none;position:relative;padding-right:18px}summary::-webkit-details-marker{display:none}summary .t{font-weight:600;margin-right:6px}
summary::after{content:"›";position:absolute;right:2px;top:0;font-size:20px;line-height:1.2;color:var(--mu);transition:transform .15s}details[open]>summary::after{transform:rotate(90deg)}
ul{list-style:none;margin:0;padding:0}li{padding:8px 0;border-top:1px solid var(--ln)}li:first-child{border-top:0}
section>ul,section>p+ul,section>h4+ul{background:var(--card);border:1px solid var(--ln);border-radius:12px;padding:2px 12px}
.r{display:flex;gap:8px;align-items:baseline;justify-content:space-between}.eu{font-variant-numeric:tabular-nums;white-space:nowrap}
.p{display:inline-block;font-size:12px;padding:1px 8px;border-radius:10px;white-space:nowrap;background:var(--tagb);color:var(--tag)}
.p.win{background:var(--winb);color:var(--win)}.p.warn{background:var(--warnb);color:var(--warn)}.p.loss{background:var(--lossb);color:var(--loss)}
.tw{overflow-x:auto}table{border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}th,td{padding:4px 7px;text-align:center;border-bottom:1px solid var(--ln)}td.n{text-align:left;white-space:nowrap}th{color:var(--mu);font-weight:600}
</style></head><body>
<header><h1>Riepilogo Polisportiva Solaro</h1><div class="m">Aggiornato il ${esc(ora)} · solo lettura</div></header>
<nav>${sez.map(([id, t]) => `<a href="#${id}">${t}</a>`).join('')}</nav>
${sez.map(([id, t, f]) => `<section><h2 id="${id}">${t}</h2>${f()}</section>`).join('\n')}
</body></html>`;
}

let _riepTimer = null, _riepAttese = [], RIEP = null, RIEP_IN_CORSO = null;
function aggiornaRiepilogo(subito) {
  clearTimeout(_riepTimer);
  return RIEP_IN_CORSO = new Promise(res => { _riepAttese.push(res); _riepTimer = setTimeout(async () => {
    try {
      await gload();
      const r = await fetch('/api/riepilogo', { method: 'POST', headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: riepilogoHtml() });
      const j = await r.json();
      RIEP = r.ok ? { ok: true, ...j } : { ok: false, errore: j.errore };
    } catch (e) { RIEP = { ok: false, errore: e.message }; }
    const attese = _riepAttese; _riepAttese = []; RIEP_IN_CORSO = null;
    attese.forEach(f => f(RIEP));
  }, subito ? 0 : 1500); });
}

/* riquadro nella home di Gestione società */
async function boxRiepilogo(el) {
  if (RIEP_IN_CORSO) { el.innerHTML = '<span class="muted">Aggiornamento del riepilogo…</span>'; await RIEP_IN_CORSO; }
  const imp = await (await fetch('/api/impostazioni')).json();
  const stato = RIEP && !RIEP.ok ? `<span class="pill loss">${esc(RIEP.errore)}</span>` : imp.riepilogo_esiste ? `<span class="muted">Ultimo aggiornamento: ${esc(RIEP?.data || imp.riepilogo_data || '')}</span>` : '<span class="muted">Non ancora creato.</span>';
  el.innerHTML = `<div class="bar"><h2 style="margin:0;flex:1">Riepilogo per il telefono</h2><a class="btn small" href="/riepilogo" target="_blank" rel="noopener">Apri</a></div>
    <div class="muted" style="margin:4px 0 10px">Una pagina con ordini, pagamenti, certificati, cose da fare e trasferte, riscritta a ogni salvataggio. Mettila in iCloud Drive e la apri dall'app File del telefono, anche senza il PC acceso.</div>
    <div class="inl"><label style="flex:1">File del riepilogo<input id="rp-path" value="${esc(imp.riepilogo)}"></label><button id="rp-save">Salva percorso</button><button class="primary" id="rp-now">Aggiorna ora</button></div>
    <div style="margin-top:8px;font-size:12px">${stato}${imp.riepilogo_file && imp.riepilogo_file !== imp.riepilogo ? `<div class="muted">${esc(imp.riepilogo_file)}</div>` : ''}</div>`;
  $('#rp-save', el).onclick = async () => {
    const r = await fetch('/api/impostazioni', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ riepilogo: $('#rp-path', el).value }) });
    const j = await r.json(); if (!r.ok) { toast(j.errore, true); return; }
    await aggiornaRiepilogo(true); toast(RIEP.ok ? 'Riepilogo salvato nel nuovo percorso' : RIEP.errore, !RIEP.ok); boxRiepilogo(el);
  };
  $('#rp-now', el).onclick = async () => { await aggiornaRiepilogo(true); toast(RIEP.ok ? 'Riepilogo aggiornato' : RIEP.errore, !RIEP.ok); boxRiepilogo(el); };
}

window.addEventListener('load', () => aggiornaRiepilogo(true));
