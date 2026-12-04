# Formato per "Importa"

Testo JSON da incollare nella pagina **Importa** del programma. Claude lo prepara leggendo la foto o il PDF del foglio compilato in GoodNotes (modelli VS-SET-1, VS-PARTITA-2 e VS-PRESENZE-1). Niente viene salvato finché non controlli e premi Salva.

## Partita

```json
{
  "tipo": "partita",
  "avversario": "Net Volley Cinisello",
  "data": "2026-11-22",
  "giornata": "6",
  "casa": true,
  "tipo_gara": "campionato",
  "set_noi": 3,
  "set_loro": 1,
  "note": "Parziali: 25-20, 18-25, 25-22, 25-19",
  "atlete": [
    { "nome": "Stella", "punti": { "attacco": 5, "battuta": 2 }, "errori": { "battuta": 2, "ricezione": 3 } },
    { "nome": "Gio", "punti": {}, "errori": {} }
  ],
  "dubbi": ["Riga di Mati: il numero dei punti potrebbe essere 4 o 9"]
}
```

- `tipo_gara` (facoltativo): campionato, amichevole, torneo o coppa. Si può scrivere anche come `"tipo": "partita"` + campo `"tipo_gara"`.
- `atlete`: solo chi ha la spunta "In campo" o almeno un numero. Le stanghette vanno contate e scritte come numero.
- `punti`: chiavi tra battuta, attacco, muro, altro. Omettere quelli a zero. Se sul foglio c'è solo il totale, si può scrivere un numero (`"punti": 7`): finisce in "Non dettagliati".
- `errori`: chiavi tra battuta, ricezione, difesa, attacco, alzate, muro, copertura, altro. Omettere quelli a zero.
- `nome`: come scritto sul foglio (il programma lo abbina al nome in rosa o al nome e cognome).
- `dubbi`: tutto ciò che non era leggibile con certezza. Compare in giallo nel modulo da controllare.

## Partita per set

Quando la partita è stata segnata con un foglio per ogni set (modello VS-SET-1, oppure più copie del foglio partita), si usa `set` al posto di `atlete`. Ogni set ha il suo punteggio e le sue atlete; i totali della partita e i set vinti/persi si calcolano da soli.

```json
{
  "tipo": "partita",
  "avversario": "Monza Volley",
  "data": "2026-11-22",
  "casa": false,
  "tipo_gara": "campionato",
  "set": [
    { "numero": 1, "noi": 25, "loro": 21, "atlete": [ { "nome": "Stella", "punti": { "attacco": 3 }, "errori": { "ricezione": 1 } } ] },
    { "numero": 2, "noi": 19, "loro": 25, "atlete": [ { "nome": "Stella", "punti": {}, "errori": { "battuta": 1 } } ] }
  ],
  "dubbi": []
}
```

Se esiste già una partita convocata e non ancora inserita con la stessa data o lo stesso avversario, i dati vengono messi in quella partita (le convocate restano).

## Allenamenti

```json
{
  "tipo": "allenamenti",
  "sessioni": [
    { "data": "2026-11-24", "note": "Gaia ferma per stanchezza", "presenze": { "Stella": "P", "Gio": "R", "Barba": "A", "Marika": "I" } }
  ],
  "dubbi": []
}
```

Stati: P presente, R ritardo, A assente, I infortunio. Una casella vuota non va inserita. L'anno della data va dedotto dalla stagione se sul foglio c'è solo giorno/mese.


## File di aggiunta per la gestione società

Si importa da Gestione società › Riepilogo › **Aggiungi da file**. Aggiunge soltanto: niente di esistente viene modificato o cancellato.

```json
{
  "tipo": "aggiunta_squadra",
  "squadra": { "nome": "Minivolley", "stagione": "2026/27" },
  "colonne": [ { "nome": "Maglia", "tipo": "scelta", "opzioni": "S, M, L, XL" } ],
  "persone": [
    { "cognome": "Rossi", "nome": "Giulia", "ruolo": "atleta", "certificato_scadenza": "2027-10-13", "iscritta": true, "valori": { "Maglia": "M" } }
  ],
  "quote": [
    { "nome": "Iscrizione 2026/27", "ruolo": "atleta",
      "rate": [ { "nome": "1ª rata", "importo": 140, "scadenza": "2026-10-15" }, { "nome": "2ª rata", "importo": 140, "scadenza": "2026-12-15" } ],
      "importi": { "Rossi Giulia": 230 } }
  ],
  "pagamenti": [
    { "persona": "Rossi Giulia", "quota": "Iscrizione 2026/27", "importo": 140, "data": null, "metodo": "contanti", "note": "1ª rata", "da_consegnare": true }
  ],
  "avvisi": [ "Testo mostrato nell'anteprima, da controllare prima di confermare" ]
}
```

- Le persone si riconoscono da cognome e nome (anche in ordine inverso); in `importi` e `pagamenti` si scrivono come "Cognome Nome".
- In una quota si può aggiungere `"piani": { "allenatore": [ { "nome": "Unica", "importo": 225, "scadenza": "2026-12-20" } ] }` per dare rate diverse a un ruolo.
- `importi` è l'importo totale per quella persona (es. sconto fratelli): le rate si riproporzionano.
- `colonne` crea le colonne personalizzate della squadra (se non ci sono già con lo stesso nome); `valori` le riempie per quella persona, solo se vuote.
- `data` può essere `null` se non si conosce; `da_consegnare: true` = contanti che hai tu e devi portare in amministrazione.
