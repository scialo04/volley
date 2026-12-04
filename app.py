#!/usr/bin/env python3
"""Statistiche pallavolo - server locale.

Avvio:  python3 app.py            (apre il browser su http://127.0.0.1:8765)
Opzioni: --porta 8800  --db altro.json  --no-browser

Usa solo la libreria standard di Python (3.8+). I dati stanno in db.json,
accanto a questo file; a ogni salvataggio la versione precedente viene
copiata nella cartella backup/ (ne vengono tenute le ultime 30).
"""
import argparse
import hashlib
import json
import mimetypes
import re
import os
import shutil
import sys
import threading
import webbrowser
import zipfile
from io import BytesIO
from xml.sax.saxutils import escape as xesc
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

BASE = Path(__file__).resolve().parent
STATIC = BASE / "static"
FONDAMENTALI = ["battuta", "ricezione", "difesa", "attacco", "alzate", "muro", "copertura", "altro"]
PUNTI_FOND = ["battuta", "attacco", "muro", "altro", "nd"]  # nd = non dettagliati (partite inserite prima della divisione)
CATEGORIE = {"U17", "U15"}
MAX_SET = 5
STATI_PRESENZA = {"presente", "assente", "ritardo", "infortunio"}
MAX_BACKUP = 30
_lock = threading.Lock()
_scrittura = threading.Lock()


def impronta(path: Path):
    """Versione del file su disco: cambia se un altro computer (cartella sincronizzata) lo ha modificato."""
    try:
        return hashlib.sha1(path.read_bytes()).hexdigest()[:16]
    except OSError:
        return ""


def db_vuoto():
    return {"versione": 1, "squadra": "La mia squadra", "atlete": [], "partite": [], "allenamenti": []}


def carica(db_path: Path):
    if not db_path.exists():
        return db_vuoto()
    with db_path.open(encoding="utf-8") as f:
        return json.load(f)


def _int(v, campo):
    if v in (None, ""):
        return 0
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v < 0 or int(v) != v:
        raise ValueError(f"{campo}: deve essere un numero intero ≥ 0")
    return int(v)


def valida(db):
    """Controlla la struttura e normalizza i numeri. Solleva ValueError se qualcosa non va."""
    if not isinstance(db, dict):
        raise ValueError("Formato non valido")
    atlete = db.get("atlete")
    partite = db.get("partite")
    if not isinstance(atlete, list) or not isinstance(partite, list):
        raise ValueError("Mancano le liste 'atlete' o 'partite'")
    ids = set()
    for a in atlete:
        if not a.get("id") or not str(a.get("nome", "")).strip():
            raise ValueError("Ogni atleta deve avere id e nome")
        if a["id"] in ids:
            raise ValueError(f"Atleta duplicata: {a['id']}")
        ids.add(a["id"])
        a["nome"] = a["nome"].strip()
        a["attiva"] = bool(a.get("attiva", True))
        a["categoria"] = a.get("categoria") or "U17"
        if a["categoria"] not in CATEGORIE:
            raise ValueError(f"{a['nome']}: categoria non valida")
    pids = set()
    for p in partite:
        if not p.get("id") or p["id"] in pids:
            raise ValueError("Ogni partita deve avere un id univoco")
        pids.add(p["id"])
        if not str(p.get("avversario", "")).strip():
            raise ValueError("Ogni partita deve avere un avversario")
        p["set_noi"] = _int(p.get("set_noi"), "Set vinti")
        p["set_loro"] = _int(p.get("set_loro"), "Set persi")
        sets = p.get("set") or []
        if not isinstance(sets, list) or len(sets) > MAX_SET:
            raise ValueError(f"Partita contro {p['avversario']}: al massimo {MAX_SET} set")
        if sets:
            # inserimento per set: i totali della partita si ricalcolano sempre dai set
            for i, st in enumerate(sets, 1):
                st["noi"] = _int(st.get("noi"), f"Set {i} - punteggio noi")
                st["loro"] = _int(st.get("loro"), f"Set {i} - punteggio loro")
                st["statistiche"] = _stats(st.get("statistiche") or {}, ids, atlete)
            p["statistiche"] = _somma_set(sets)
            if all(st["noi"] != st["loro"] for st in sets):
                p["set_noi"] = sum(st["noi"] > st["loro"] for st in sets)
                p["set_loro"] = sum(st["loro"] > st["noi"] for st in sets)
            p["set"] = sets
        else:
            p.pop("set", None)
            p["statistiche"] = _stats(p.get("statistiche") or {}, ids, atlete)
        conv = p.get("convocate") or []
        if not isinstance(conv, list) or any(c not in ids for c in conv):
            raise ValueError(f"Convocazione non valida nella partita contro {p['avversario']}")
        p["convocate"] = list(dict.fromkeys(conv))
    allenamenti = db.setdefault("allenamenti", [])
    if not isinstance(allenamenti, list):
        raise ValueError("'allenamenti' deve essere una lista")
    tids = set()
    for t in allenamenti:
        if not t.get("id") or t["id"] in tids:
            raise ValueError("Ogni allenamento deve avere un id univoco")
        tids.add(t["id"])
        if not _data_ok(t.get("data")):
            raise ValueError("Ogni allenamento deve avere una data valida")
        pres = t.get("presenze") or {}
        for aid, stato in pres.items():
            if aid not in ids:
                raise ValueError(f"Presenza per un'atleta sconosciuta: {aid}")
            if stato not in STATI_PRESENZA:
                raise ValueError(f"Stato di presenza non valido: {stato}")
        t["presenze"] = pres
    for a in atlete:
        if a["categoria"] != "U17":
            a["scadenza_certificato"] = None
            continue
        sc = a.get("scadenza_certificato") or None
        if sc is not None and not _data_ok(sc):
            raise ValueError(f"{a['nome']}: data di scadenza del certificato non valida")
        a["scadenza_certificato"] = sc
    return db


def _stats(stats, ids, atlete):
    """Normalizza le statistiche {atleta: {punti: {...}, errori: {...}}}."""
    out = {}
    for aid, s in stats.items():
        if aid not in ids:
            raise ValueError(f"Statistiche per un'atleta sconosciuta: {aid}")
        nome = next(a["nome"] for a in atlete if a["id"] == aid)
        punti = s.get("punti")
        if not isinstance(punti, dict):  # vecchio formato: solo il totale
            n = _int(punti, f"{nome} - punti")
            punti = {"nd": n} if n else {}
        pn = {}
        for k, v in punti.items():
            if k not in PUNTI_FOND:
                raise ValueError(f"Fondamentale dei punti sconosciuto: {k}")
            n = _int(v, f"{nome} - punti {k}")
            if n:
                pn[k] = n
        err = {}
        for k, v in (s.get("errori") or {}).items():
            if k not in FONDAMENTALI:
                raise ValueError(f"Fondamentale sconosciuto: {k}")
            n = _int(v, f"{nome} - errori {k}")
            if n:
                err[k] = n
        out[aid] = {"punti": pn, "errori": err}
    return out


def _somma_set(sets):
    tot = {}
    for st in sets:
        for aid, s in st["statistiche"].items():
            t = tot.setdefault(aid, {"punti": {}, "errori": {}})
            for campo in ("punti", "errori"):
                for k, n in s[campo].items():
                    t[campo][k] = t[campo].get(k, 0) + n
    return tot


def _data_ok(s):
    try:
        datetime.strptime(str(s), "%Y-%m-%d")
        return True
    except ValueError:
        return False


def salva(db_path: Path, db):
    with _lock:
        if db_path.exists():
            bdir = db_path.parent / "backup"
            bdir.mkdir(exist_ok=True)
            stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
            shutil.copy2(db_path, bdir / f"{db_path.stem}-{stamp}.json")
            vecchi = sorted(bdir.glob(f"{db_path.stem}-*.json"))
            for f in vecchi[:-MAX_BACKUP]:
                f.unlink()
        tmp = db_path.with_suffix(".tmp")
        with tmp.open("w", encoding="utf-8") as f:
            json.dump(db, f, ensure_ascii=False, indent=2)
        os.replace(tmp, db_path)


GESTIONE_LISTE = ["squadre", "persone", "voci", "versamenti", "articoli", "ordini", "capi", "progetti", "todo"]
MAX_DOC = 25 * 1024 * 1024


def gestione_vuota():
    return {"versione": 1, **{k: [] for k in GESTIONE_LISTE}}


def valida_gestione(g):
    """Controllo leggero dei dati di gestione società: liste presenti e id univoci."""
    if not isinstance(g, dict):
        raise ValueError("Formato non valido")
    for k in GESTIONE_LISTE:
        lista = g.setdefault(k, [])
        if not isinstance(lista, list):
            raise ValueError(f"'{k}' deve essere una lista")
        ids = set()
        for el in lista:
            if not isinstance(el, dict) or not el.get("id"):
                raise ValueError(f"Elemento senza id in '{k}'")
            if el["id"] in ids:
                raise ValueError(f"Id duplicato in '{k}': {el['id']}")
            ids.add(el["id"])
    persone = {p["id"] for p in g["persone"]}
    for p in g["persone"]:
        if not str(p.get("nome", "")).strip():
            raise ValueError("Ogni persona deve avere un nome")
    for v in g["versamenti"]:
        if v.get("persona") not in persone:
            raise ValueError("Pagamento riferito a una persona che non esiste")
        if not isinstance(v.get("importo"), (int, float)) or v["importo"] <= 0:
            raise ValueError("Ogni pagamento deve avere un importo maggiore di zero")
    return g


def _col(i):
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def xlsx_bytes(fogli):
    """File Excel minimale (solo libreria standard): fogli = [{nome, righe: [[...], ...]}]; prima riga in grassetto."""
    buf = BytesIO()
    nomi = []
    for i, f in enumerate(fogli):
        n = re.sub(r"[\\/?*\[\]:]", " ", str(f.get("nome") or f"Foglio{i + 1}"))[:31] or f"Foglio{i + 1}"
        while n in nomi:
            n = n[:28] + f"_{i}"
        nomi.append(n)
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                   '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
                   '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                   '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
                   + "".join(f'<Override PartName="/xl/worksheets/sheet{i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' for i in range(len(fogli)))
                   + "</Types>")
        z.writestr("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        z.writestr("xl/workbook.xml", '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
                   + "".join(f'<sheet name="{xesc(n, {chr(34): "&quot;"})}" sheetId="{i + 1}" r:id="rId{i + 1}"/>' for i, n in enumerate(nomi)) + "</sheets></workbook>")
        z.writestr("xl/_rels/workbook.xml.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   + "".join(f'<Relationship Id="rId{i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{i + 1}.xml"/>' for i in range(len(fogli)))
                   + f'<Relationship Id="rId{len(fogli) + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')
        z.writestr("xl/styles.xml", '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                   '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
                   '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF8"/></patternFill></fill></fills>'
                   '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
                   '<cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs>'
                   '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')
        for i, f in enumerate(fogli):
            righe = f.get("righe") or []
            larg = {}
            xml = []
            for r, riga in enumerate(righe):
                celle = []
                for c, v in enumerate(riga):
                    ref = f"{_col(c)}{r + 1}"
                    st = ' s="1"' if r == 0 else ""
                    if v is None or v == "":
                        continue
                    if isinstance(v, bool):
                        v = "sì" if v else "no"
                    if isinstance(v, (int, float)):
                        celle.append(f'<c r="{ref}"{st}><v>{v}</v></c>')
                    else:
                        celle.append(f'<c r="{ref}" t="inlineStr"{st}><is><t xml:space="preserve">{xesc(str(v))}</t></is></c>')
                    larg[c] = max(larg.get(c, 6), min(60, len(str(v)) + 2))
                xml.append(f'<row r="{r + 1}">{"".join(celle)}</row>')
            cols = "".join(f'<col min="{c + 1}" max="{c + 1}" width="{w}" customWidth="1"/>' for c, w in sorted(larg.items()))
            z.writestr(f"xl/worksheets/sheet{i + 1}.xml", '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                       + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
                       + (f"<cols>{cols}</cols>" if cols else "") + f'<sheetData>{"".join(xml)}</sheetData></worksheet>')
    return buf.getvalue()


def _nome_file(s):
    s = re.sub(r"[^A-Za-z0-9._-]+", "_", s).strip("._")
    return s[:80] or "documento"


ICLOUD = Path.home() / "Library" / "Mobile Documents" / "com~apple~CloudDocs"
MAX_RIEPILOGO = 10 * 1024 * 1024


def riepilogo_default():
    """Su Mac con iCloud Drive il riepilogo va in iCloud (si apre dall'app File del telefono), altrimenti accanto al programma."""
    if ICLOUD.is_dir():
        return "~/Library/Mobile Documents/com~apple~CloudDocs/Volley Solaro/riepilogo.html"
    return str(BASE / "riepilogo.html")


def leggi_impostazioni(path: Path):
    imp = {}
    try:
        imp = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        pass
    if not isinstance(imp, dict):
        imp = {}
    imp.setdefault("riepilogo", riepilogo_default())
    return imp


def percorso_riepilogo(testo: str) -> Path:
    t = str(testo or "").strip()
    if not t:
        raise ValueError("Indica dove salvare il riepilogo")
    p = Path(t).expanduser()
    if not p.is_absolute():
        p = BASE / p
    if p.suffix.lower() != ".html":
        p = p / "riepilogo.html" if p.suffix == "" else p
    if p.suffix.lower() != ".html":
        raise ValueError("Il riepilogo deve essere un file .html")
    return p


def crea_handler(db_path: Path, g_path: Path, doc_dir: Path):
    imp_path = db_path.parent / "impostazioni.json"

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def _send(self, code, body, ctype="application/json; charset=utf-8", extra=None):
            data = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(data)

        def _file(self, base: Path, rel: str):
            f = (base / unquote(rel)).resolve()
            if base.resolve() not in f.parents or not f.is_file():
                return self._send(404, {"errore": "Non trovato"})
            ctype = mimetypes.guess_type(f.name)[0] or "application/octet-stream"
            if ctype.startswith("text/") or ctype.endswith("javascript"):
                ctype += "; charset=utf-8"
            self._send(200, f.read_bytes(), ctype)

        def do_GET(self):
            path = self.path.split("?")[0]
            if path == "/api/db":
                try:
                    return self._send(200, valida(carica(db_path)), extra={"X-Versione": impronta(db_path)})
                except Exception as e:
                    return self._send(500, {"errore": f"Impossibile leggere {db_path.name}: {e}"})
            if path == "/api/gestione":
                try:
                    g = json.loads(g_path.read_text(encoding="utf-8")) if g_path.exists() else gestione_vuota()
                    return self._send(200, valida_gestione(g), extra={"X-Versione": impronta(g_path)})
                except Exception as e:
                    return self._send(500, {"errore": f"Impossibile leggere {g_path.name}: {e}"})
            if path == "/api/versione":
                return self._send(200, {"db": impronta(db_path), "gestione": impronta(g_path)})
            if path == "/api/impostazioni":
                imp = leggi_impostazioni(imp_path)
                try:
                    f = percorso_riepilogo(imp["riepilogo"])
                    imp["riepilogo_file"] = str(f)
                    imp["riepilogo_esiste"] = f.is_file()
                    if f.is_file():
                        imp["riepilogo_data"] = datetime.fromtimestamp(f.stat().st_mtime).strftime("%d/%m/%Y %H:%M")
                except ValueError as e:
                    imp["riepilogo_errore"] = str(e)
                return self._send(200, imp)
            if path == "/riepilogo":
                try:
                    f = percorso_riepilogo(leggi_impostazioni(imp_path)["riepilogo"])
                    return self._send(200, f.read_bytes(), "text/html; charset=utf-8")
                except (ValueError, OSError):
                    return self._send(404, "Riepilogo non ancora creato: apri Gestione società e premi Aggiorna ora.".encode(), "text/plain; charset=utf-8")
            if path.startswith("/documenti/"):
                return self._file(doc_dir, path[len("/documenti/"):])
            if path == "/":
                path = "/index.html"
            self._file(STATIC, path.lstrip("/"))

        def _leggi_json(self):
            n = int(self.headers.get("Content-Length", 0))
            return json.loads(self.rfile.read(n).decode("utf-8"))

        def do_PUT(self):
            if self.path == "/api/impostazioni":
                try:
                    d = self._leggi_json()
                    imp = leggi_impostazioni(imp_path)
                    if "riepilogo" in d:
                        percorso_riepilogo(d["riepilogo"])
                        imp["riepilogo"] = str(d["riepilogo"]).strip()
                    imp_path.write_text(json.dumps(imp, ensure_ascii=False, indent=2), encoding="utf-8")
                except (ValueError, json.JSONDecodeError) as e:
                    return self._send(400, {"errore": str(e)})
                except OSError as e:
                    return self._send(500, {"errore": f"Salvataggio non riuscito: {e}"})
                return self._send(200, imp)
            if self.path not in ("/api/db", "/api/gestione"):
                return self._send(404, {"errore": "Non trovato"})
            gest = self.path == "/api/gestione"
            try:
                dati = (valida_gestione if gest else valida)(self._leggi_json())
            except (ValueError, json.JSONDecodeError) as e:
                return self._send(400, {"errore": str(e)})
            dest = g_path if gest else db_path
            base = self.headers.get("X-Versione-Base")
            with _scrittura:
                if base is not None and dest.exists() and base != impronta(dest):
                    return self._send(409, {"conflitto": True, "errore": "I dati sono stati modificati da un'altra finestra o dall'altro computer dopo che li hai aperti. Per non cancellare quelle modifiche, le tue ultime non sono state salvate: la pagina si ricarica con i dati aggiornati, poi rifai la modifica."})
                try:
                    salva(dest, dati)
                except OSError as e:
                    return self._send(500, {"errore": f"Salvataggio non riuscito: {e}"})
            self._send(200, dati, extra={"X-Versione": impronta(dest)})

        def do_POST(self):
            u = urlparse(self.path)
            if u.path == "/api/xlsx":
                try:
                    d = self._leggi_json()
                    dati = xlsx_bytes(d.get("fogli") or [])
                except (ValueError, json.JSONDecodeError) as e:
                    return self._send(400, {"errore": str(e)})
                nome = _nome_file(d.get("nome") or "export") + ".xlsx"
                return self._send(200, dati, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                  {"Content-Disposition": f'attachment; filename="{nome}"'})
            if u.path == "/api/riepilogo":
                n = int(self.headers.get("Content-Length", 0))
                if not n or n > MAX_RIEPILOGO:
                    return self._send(400, {"errore": "Riepilogo vuoto o troppo grande"})
                try:
                    f = percorso_riepilogo(leggi_impostazioni(imp_path)["riepilogo"])
                    f.parent.mkdir(parents=True, exist_ok=True)
                    tmp = f.with_name(f.name + ".tmp")
                    tmp.write_bytes(self.rfile.read(n))
                    os.replace(tmp, f)
                except ValueError as e:
                    return self._send(400, {"errore": str(e)})
                except OSError as e:
                    return self._send(500, {"errore": f"Non riesco a scrivere il riepilogo in {f}: {e}"})
                return self._send(200, {"file": str(f), "data": datetime.now().strftime("%d/%m/%Y %H:%M")})
            if u.path != "/api/documenti":
                return self._send(404, {"errore": "Non trovato"})
            q = parse_qs(u.query)
            n = int(self.headers.get("Content-Length", 0))
            if not n or n > MAX_DOC:
                return self._send(400, {"errore": "File vuoto o più grande di 25 MB"})
            cartella = _nome_file(q.get("cartella", ["varie"])[0])
            nome = datetime.now().strftime("%Y%m%d-%H%M%S_") + _nome_file(q.get("nome", ["documento"])[0])
            dest = doc_dir / cartella
            try:
                dest.mkdir(parents=True, exist_ok=True)
                (dest / nome).write_bytes(self.rfile.read(n))
            except OSError as e:
                return self._send(500, {"errore": f"Salvataggio del documento non riuscito: {e}"})
            self._send(200, {"file": f"{cartella}/{nome}"})

    return Handler


def main():
    ap = argparse.ArgumentParser(description="Statistiche pallavolo")
    ap.add_argument("--porta", type=int, default=8765)
    ap.add_argument("--db", default=str(BASE / "db.json"))
    ap.add_argument("--gestione", help="file dati della gestione società (default: gestione.json accanto a db.json)")
    ap.add_argument("--no-browser", action="store_true")
    args = ap.parse_args()
    db_path = Path(args.db).resolve()
    g_path = Path(args.gestione).resolve() if args.gestione else db_path.parent / "gestione.json"
    doc_dir = db_path.parent / "documenti"
    esempio = BASE / "gestione_esempio.json"
    if not g_path.exists() and esempio.exists():
        shutil.copy2(esempio, g_path)  # primo avvio: parte con la bozza del viaggio in Austria
    if not db_path.exists():
        salva(db_path, db_vuoto())
    try:
        srv = ThreadingHTTPServer(("127.0.0.1", args.porta), crea_handler(db_path, g_path, doc_dir))
    except OSError:
        sys.exit(f"La porta {args.porta} è occupata: forse il programma è già aperto. "
                 f"Prova http://127.0.0.1:{args.porta} oppure usa --porta 8800")
    url = f"http://127.0.0.1:{args.porta}"
    try:
        d = valida(carica(db_path))
        riepilogo = f"{len(d['atlete'])} atlete, {len(d['partite'])} partite, {len(d['allenamenti'])} allenamenti"
    except Exception as e:  # il programma parte comunque e mostra l'errore nella pagina
        riepilogo = f"ATTENZIONE, dati non leggibili: {e}"
    print(f"Statistiche pallavolo attive su {url}")
    print(f"Dati: {db_path}  ({riepilogo})")
    if g_path.exists():
        try:
            g = valida_gestione(json.loads(g_path.read_text(encoding="utf-8")))
            print(f"Gestione società: {g_path.name}  ({len(g['squadre'])} squadre, {len(g['persone'])} persone, {len(g['progetti'])} progetti)")
        except Exception as e:
            print(f"Gestione società: ATTENZIONE, {g_path.name} non leggibile: {e}")
    print("Per chiudere premi Ctrl+C")
    if not args.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nChiuso.")


if __name__ == "__main__":
    main()
