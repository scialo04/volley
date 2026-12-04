/* Grafici SVG senza dipendenze esterne */
(function () {
  let uid = 0;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const r1 = v => Math.round(v * 10) / 10;

  function niceStep(span, target) {
    const raw = span / Math.max(target, 1);
    const p = Math.pow(10, Math.floor(Math.log10(raw)));
    const m = raw / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  }

  function extent(series, opt) {
    const all = series.flatMap(s => s.values.filter(v => v !== null && v !== undefined));
    let lo = opt.yMin ?? Math.min(0, ...all), hi = opt.yMax ?? Math.max(0, ...all);
    if (lo === hi) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.08;
    return [opt.yMin ?? lo - pad, opt.yMax ?? hi + pad];
  }

  /* Grafico a linee.
     opt: labels[], series[{name, values[], color, width, marker, fill:'pm'|'area'|null, signPoints}],
          missing[] (colonne a righe), height, yMin, yMax, showY, fmt */
  function line(opt) {
    const id = 'c' + (++uid);
    const W = opt.width || 600, H = opt.height || 220, n = opt.labels.length;
    const rot = n > 8;
    const padL = opt.showY === false ? 6 : 38, padR = 8, padT = 10, padB = rot ? 54 : 26;
    const pw = W - padL - padR, ph = H - padT - padB;
    const [lo, hi] = extent(opt.series, opt);
    const X = i => padL + (i + 0.5) * pw / n;
    const Y = v => padT + (hi - v) / (hi - lo) * ph;
    const fmt = opt.fmt || (v => (v > 0 ? '+' : '') + v);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.title || 'grafico')}">`;
    s += `<defs><pattern id="${id}h" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" style="stroke:var(--line2)" stroke-width="1.2"/></pattern></defs>`;
    s += `<rect x="${padL}" y="${padT}" width="${pw}" height="${ph}" rx="6" style="fill:var(--card2)"/>`;
    (opt.missing || []).forEach((m, i) => {
      if (m) s += `<rect x="${X(i) - pw / n / 2}" y="${padT}" width="${pw / n}" height="${ph}" fill="url(#${id}h)"/>`;
    });
    if (opt.showY !== false) {
      const st = niceStep(hi - lo, 4);
      for (let t = Math.ceil(lo / st) * st; t <= hi + 1e-9; t += st) {
        const y = Y(t);
        if (Math.abs(t) > 1e-9) s += `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" style="stroke:var(--line)" stroke-width="1"/>`;
        s += `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="11" style="fill:var(--muted)">${esc(fmt(r1(t)))}</text>`;
      }
    }
    if (lo < 0 && hi > 0) s += `<line x1="${padL}" x2="${W - padR}" y1="${Y(0)}" y2="${Y(0)}" style="stroke:var(--line2)" stroke-width="1.4"/>`;
    const y0 = Y(Math.min(Math.max(0, lo), hi));
    for (const se of opt.series) {
      const pts = se.values.map((v, i) => [i, v]).filter(p => p[1] !== null && p[1] !== undefined);
      const w = se.width || 2.6;
      for (let k = 1; k < pts.length; k++) {
        const [i0, v0] = pts[k - 1], [i1, v1] = pts[k];
        const x0 = X(i0), x1 = X(i1), ya = Y(v0), yb = Y(v1);
        if (i1 === i0 + 1) {
          if (se.fill === 'area') s += `<path d="M${x0},${y0}L${x0},${ya}L${x1},${yb}L${x1},${y0}Z" style="fill:${se.color}" opacity=".14"/>`;
          if (se.fill === 'pm') {
            const poly = (xa, va, xb, vb) => `<path d="M${xa},${y0}L${xa},${Y(va)}L${xb},${Y(vb)}L${xb},${y0}Z" style="fill:${(va + vb) >= 0 ? 'var(--good)' : 'var(--bad)'}" opacity=".2"/>`;
            if (v0 * v1 < 0) { const t = v0 / (v0 - v1), xc = x0 + t * (x1 - x0); s += poly(x0, v0, xc, 0) + poly(xc, 0, x1, v1); }
            else s += poly(x0, v0, x1, v1);
          }
          s += `<line x1="${x0}" y1="${ya}" x2="${x1}" y2="${yb}" style="stroke:${se.color}" stroke-width="${w}" stroke-linecap="round"/>`;
        } else {
          s += `<line x1="${x0}" y1="${ya}" x2="${x1}" y2="${yb}" style="stroke:${se.color}" stroke-width="${w * 0.65}" stroke-dasharray="1.5 4" stroke-linecap="round"/>`;
        }
      }
      for (const [i, v] of pts) {
        const c = se.signPoints ? (v > 0 ? 'var(--good)' : v < 0 ? 'var(--bad)' : 'var(--muted)') : se.color;
        const tip = `<title>${esc(opt.labels[i])}${se.name ? ' · ' + esc(se.name) : ''}: ${esc(se.tipFmt ? se.tipFmt(v) : fmt(v))}</title>`;
        if (se.marker === 'square') s += `<rect x="${X(i) - 4}" y="${Y(v) - 4}" width="8" height="8" rx="1.5" style="fill:${c};stroke:var(--card2)" stroke-width="2">${tip}</rect>`;
        else s += `<circle cx="${X(i)}" cy="${Y(v)}" r="${se.r || 4.5}" style="fill:${c};stroke:var(--card2)" stroke-width="2">${tip}</circle>`;
      }
    }
    opt.labels.forEach((l, i) => {
      if (rot) s += `<text transform="translate(${X(i) + 4},${H - padB + 14}) rotate(-35)" text-anchor="end" font-size="10.5" style="fill:var(--muted)">${esc(l)}</text>`;
      else s += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" font-size="11" style="fill:var(--muted)">${esc(l)}</text>`;
    });
    return s + '</svg>';
  }

  /* Barre orizzontali con segno (es. +/- per atleta). items: [{label, value, muted}] */
  function barH(items, opt = {}) {
    const W = 600, rowH = 26, padL = 120, padR = 44, padT = 6;
    const H = padT * 2 + items.length * rowH;
    const vals = items.map(i => i.value);
    const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals, lo === 0 ? 1 : 0);
    const gap = lo < 0 ? 40 : 0, pw = W - padL - padR - gap;
    const X = v => padL + gap + (v - lo) / ((hi - lo) || 1) * pw;
    const fmt = opt.fmt || (v => (v > 0 ? '+' : '') + v);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.title || 'grafico a barre')}">`;
    items.forEach((it, k) => {
      const y = padT + k * rowH, x0 = X(0), x1 = X(it.value);
      const col = it.color || (it.value > 0 ? 'var(--good)' : it.value < 0 ? 'var(--bad)' : 'var(--muted)');
      s += `<text x="${padL - 10}" y="${y + rowH / 2 + 4}" text-anchor="end" font-size="12.5" style="fill:${it.muted ? 'var(--muted)' : 'var(--ink)'}">${esc(it.label)}</text>`;
      s += `<rect x="${Math.min(x0, x1)}" y="${y + 4}" width="${Math.max(Math.abs(x1 - x0), 1.5)}" height="${rowH - 8}" rx="4" style="fill:${col}" opacity="${it.muted ? .45 : .9}"><title>${esc(it.label)}: ${esc(fmt(it.value))}</title></rect>`;
      const tx = it.value >= 0 ? x1 + 6 : x1 - 6;
      s += `<text x="${tx}" y="${y + rowH / 2 + 4}" text-anchor="${it.value >= 0 ? 'start' : 'end'}" font-size="12" font-weight="600" style="fill:var(--ink2)">${esc(fmt(it.value))}</text>`;
    });
    s += `<line x1="${X(0)}" x2="${X(0)}" y1="${padT}" y2="${H - padT}" style="stroke:var(--line2)" stroke-width="1.4"/>`;
    return s + '</svg>';
  }

  /* Barre verticali raggruppate. cats[], series[{name, values[], color}] */
  function barV(cats, series, opt = {}) {
    const W = opt.width || 600, H = opt.height || 220, padL = opt.showY === false ? 8 : 30, padR = 8, padT = 18, padB = 26;
    const pw = W - padL - padR, ph = H - padT - padB;
    const hi = Math.max(1, ...series.flatMap(s => s.values));
    const st = niceStep(hi, 4), top = Math.ceil(hi / st) * st;
    const Y = v => padT + (top - v) / top * ph;
    const gw = pw / cats.length, bw = Math.min(26, (gw - 10) / series.length);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.title || 'grafico a barre')}">`;
    for (let t = 0; t <= top + 1e-9; t += st) {
      if (opt.showY === false && t) continue;
      s += `<line x1="${padL}" x2="${W - padR}" y1="${Y(t)}" y2="${Y(t)}" style="stroke:${t ? 'var(--line)' : 'var(--line2)'}"/>`;
      if (opt.showY !== false) s += `<text x="${padL - 6}" y="${Y(t) + 4}" text-anchor="end" font-size="11" style="fill:var(--muted)">${r1(t)}</text>`;
    }
    cats.forEach((c, i) => {
      const gx = padL + i * gw + (gw - bw * series.length) / 2;
      series.forEach((se, k) => {
        const v = se.values[i], x = gx + k * bw;
        if (v > 0) {
          s += `<rect x="${x + 1}" y="${Y(v)}" width="${bw - 2}" height="${Y(0) - Y(v)}" rx="3" style="fill:${se.color}"><title>${esc(c)}${se.name ? ' · ' + esc(se.name) : ''}: ${r1(v)}</title></rect>`;
          if (opt.labels !== false && (series.length === 1 || opt.labels)) s += `<text x="${x + bw / 2}" y="${Y(v) - 5}" text-anchor="middle" font-size="${series.length > 1 ? 10 : 11}" font-weight="600" style="fill:var(--ink2)">${r1(v)}</text>`;
        }
      });
      s += `<text x="${padL + i * gw + gw / 2}" y="${H - 8}" text-anchor="middle" font-size="12" style="fill:var(--muted)">${esc(c)}</text>`;
    });
    return s + '</svg>';
  }

  window.Charts = { line, barH, barV };
})();
