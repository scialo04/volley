# Statistiche pallavolo

Programma locale per inserire le statistiche delle partite e vedere tabellini, andamento della stagione e report da condividere con la squadra.

## Avvio

Apri il Terminale nella cartella del programma e scrivi:

    python3 app.py

Si apre il browser su http://127.0.0.1:8765. Per chiudere, torna nel Terminale e premi Ctrl+C.

Serve solo Python 3.8 o successivo, senza installare altro. Funziona anche senza internet.

## Le sezioni

- **Partite**: elenco delle partite della stagione. Con "+ Nuova partita" inserisci avversario, risultato e, per ogni atleta in campo, i punti per fondamentale (battuta, attacco, muro, altro) e gli errori per fondamentale. Punti totali, errori punto e +/- si calcolano da soli. Nella tabella, il tasto Invio passa all'atleta sotto. Le partite inserite prima della divisione dei punti hanno la colonna "Non dettagliati": puoi lasciarla così o spostare i punti nelle colonne giuste.
- **Inserimento per set**: nelle partite nuove (o convocate e non ancora inserite) il modulo parte "Per set": in alto ci sono le schede Set 1, Set 2, … con il punteggio di ogni set; "+ Set" ne aggiunge uno (fino a 5) partendo con le stesse spunte del set precedente, "Totale partita" mostra la somma. Set vinti e persi si calcolano dai punteggi. Se preferisci inserire solo il totale, scegli "Solo totale partita". Le partite inserite prima restano come totale partita.
- **Atlete set per set**: nel tabellino di una partita per set, la tabella "Atlete set per set" mostra il +/- (con punti ed errori) di ogni ragazza in ogni set e una mini curva. Nella pagina di ogni atleta, "Set dopo set" mette in fila tutti i set giocati, con grafici e tabella per partita.
- **Da riprendere al prossimo allenamento**: nel modulo partita c'è un campo per gli errori visti in partita. Le note compaiono in Allenamenti finché non registri l'allenamento successivo, e dentro quell'allenamento (solo quello). Serve la data della partita.
- **Statistiche per set**: nel tabellino di una partita per set trovi la tabella "Set per set" e puoi vedere il tabellino di un solo set; in Stagione e nella pagina di ogni atleta c'è "Andamento per set" con le medie del 1°, 2°, 3°… set, per capire in quale set si cala.
- **Convocazioni**: quando inserisci i dati di una partita convocata, le convocate sono già spuntate "In campo" (togli chi non è entrata) e le altre atlete sono nascoste ("Mostra anche le non convocate" per vederle). In Stagione, Atlete e nella scheda di ogni atleta vedi quante volte è stata convocata e quante è scesa in campo.
- **Scheda personale**: dalla pagina di un'atleta, "Scheda da condividere" crea una pagina A4 con le sue curve, punto di forza, priorità, presenze e un messaggio tuo. Con "Mostra i numeri" scegli se far vedere i valori. In **Report squadra → Schede personali** le stampi tutte in un unico PDF, una pagina per atleta.
- **Tabellino**: clicca una partita. Vedi il tabellino di squadra, il +/- per atleta e gli errori per fondamentale.
- **Stagione**: totali della stagione, andamento della squadra e classifica delle atlete con la priorità su cui lavorare. Puoi includere o escludere le amichevoli.
- **Categorie**: ogni atleta è U17 o U15 (si cambia in Atlete). Allenamenti, presenze e certificati riguardano solo le U17; le U15 compaiono nelle partite e in tutte le statistiche. Tabellino, Stagione e Report hanno un filtro "Categoria".
- **Allenamenti**: con "+ Nuovo allenamento" scegli la data e segna per ogni atleta Presente, Ritardo, Assente o Infortunio (all'inizio sono tutte presenti: cambi solo chi mancava). Cliccando di nuovo sullo stato selezionato lo togli. In alto vedi la % di presenza di ogni atleta e la sequenza colorata degli allenamenti.
- **Atlete**: aggiungi atlete, correggi i nomi, inserisci la scadenza del certificato medico (accanto compaiono i giorni mancanti: verde oltre 60, arancione entro 60, rosso entro 30 o scaduto) e segna chi non gioca più con la spunta "Attiva". Le non attive restano nelle statistiche passate ma spariscono dall'inserimento e dal report. "Elimina" invece cancella l'atleta da tutto il programma, comprese partite e allenamenti. Clicca "Scheda" per i grafici della singola atleta.

I certificati in scadenza entro 30 giorni, scaduti o non inseriti vengono segnalati in cima alle pagine Partite, Allenamenti e Atlete.
- **Report squadra**: tre pagine pronte da stampare o salvare in PDF (Stampa → Salva come PDF): andamento +/-, punti ed errori punto, tabella "Su cosa lavorare". Nessun numero, solo l'andamento.

## Gestione società (bozza)

In alto puoi passare da **Squadra U17** (statistiche) a **Gestione società**, una parte separata con i suoi dati in `gestione.json` e i documenti nella cartella `documenti/`:

- **Riepilogo**: cose da fare in scadenza, certificati da sistemare, rate scadute, progetti.
- **To do**: attività con scadenza e responsabile, anche legate a un progetto.
- Al primo avvio trovi già il progetto "Viaggio Austria – Sparkassencup" con le prime cose da fare.
- **Squadre**: ogni squadra (U17, Minivolley, Genitori…) ha la sua tabella **Iscrizioni** con cognome, nome, nascita, telefono, scadenza del certificato (modificabile in riga), "Iscritta" e la situazione di ogni quota. "Incolla un elenco" importa le righe copiate da Google Fogli o Excel con la riga dei titoli (Cognome, Nome, Data di nascita, Certificato medico, Telefono, Email). Dalla squadra crei con un clic una quota/iscrizione, un ordine di abbigliamento o una trasferta con tutta la squadra. "Importa le atlete dalle statistiche" crea le squadre U17/U15 con le atlete attive.
- **Persone**: anagrafica unica usata ovunque (squadre, pagamenti, abbigliamento, trasferte), con documenti caricati.
- **Certificati**: scadenze di tutte le squadre e caricamento del PDF o della foto del certificato, salvato in `documenti/<nome-cognome>/`.
- **Pagamenti**: quote (iscrizione, quota associativa, viaggio, kit…) per una squadra o per i partecipanti di una trasferta, con una o più rate e scadenze. Per ogni persona: dovuto, versato, residuo, prossima rata o rata scaduta, e i pagamenti registrati con data e metodo (contanti, bonifico, Satispay…). L'importo si può cambiare per la singola persona.
- **Abbigliamento**: scegli la squadra, le persone (tutte le atlete, tutti o solo alcune) e il capo da consegnare, con il prezzo se si paga. Per ogni persona segni taglia, **pagato** e **consegnato** (si salvano subito); ci sono anche "Segna tutti consegnati/pagati". Se la squadra ha una colonna personalizzata "Maglia" o "Taglia", la taglia viene proposta da lì. I vecchi ordini restano nel file ma non sono più mostrati.
- **Aggiungi da file** (Gestione società › Riepilogo): importa un file preparato (`"tipo": "aggiunta_squadra"`) con persone, quote e pagamenti di una squadra. Prima mostra un'anteprima con la squadra di destinazione, le persone nuove e quelle già presenti e le cose da controllare; poi **aggiunge soltanto**: non cambia e non cancella niente, delle persone già presenti completa solo i dati vuoti e salta i pagamenti di chi ne ha già su quella quota. Reimportare lo stesso file non duplica niente.
- **Rate diverse per ruolo** (nella pagina di una quota, riquadro "Rate"): la stessa quota può avere rate e importi diversi per ogni ruolo, per esempio per una trasferta atlete con anticipo 100 + saldo 125, allenatori 225 in un'unica rata, genitori un altro importo. Chi ha un ruolo senza rate proprie usa le rate generali; se queste sono vuote, quel ruolo non paga. Nei progetti conta il ruolo da partecipante. Resta possibile cambiare l'importo della singola persona (sconti fratelli).
- **Contanti da consegnare**: quando registri un pagamento puoi spuntare "Li ho io, da consegnare". Nel Riepilogo compare il totale da portare in amministrazione, con "consegnato" per ogni pagamento (o "Segna tutti consegnati"); lo stesso elenco è nel riepilogo per il telefono.
- **Colonne personalizzate** (in ogni squadra e in ogni trasferta, sotto la tabella): aggiungi i dati che ti servono, per esempio "Tesserato" sì/no, "Numero tessera", "Turno" con un elenco di scelte, oppure una data. Diventano colonne della tabella, si salvano appena le cambi, finiscono nell'esportazione e nel riepilogo per il telefono. Se incolli un elenco con una colonna che ha lo stesso titolo, i valori vengono letti anche da lì. Puoi rinominarle, spostarle o eliminarle; eliminando una colonna si cancellano anche i suoi valori.
- **Esporta** (in squadre, capi di abbigliamento e trasferte): scegli quali tabelle (iscrizioni, partecipanti, persone di un capo) e quali colonne, poi "Scarica Excel" (un foglio per tabella) o "PDF / Stampa".
- **Trasferte e progetti**: partecipanti divisi per squadra con ruolo, certificato e pagamenti (anticipo, rate, scadenze, metodo), cose da fare, note ed esportazione dell'elenco.

I dati della gestione si scaricano dal pulsante "Scarica i dati" nel Riepilogo. Nelle copie di sicurezza tieni anche la cartella `documenti/`.

## Vedere i dati dal telefono

A ogni salvataggio il programma riscrive una pagina di riepilogo, solo da leggere: abbigliamento (per ogni capo chi deve ancora riceverlo o pagarlo, con il conteggio delle taglie), pagamenti da incassare e rate scadute, certificati scaduti o in scadenza, cose da fare, trasferte e squadre con i numeri di telefono.

- Su Mac con iCloud Drive il file va in **iCloud Drive › Volley Solaro › riepilogo.html**: sul telefono lo apri dall'app **File**, anche con il PC spento. Puoi salvarlo nei Preferiti dell'app File per trovarlo subito.
- Il percorso si cambia in **Gestione società**, nel riquadro "Riepilogo per il telefono", dove ci sono anche i pulsanti **Aggiorna ora** e **Apri**. L'impostazione resta in `impostazioni.json`.
- Il riepilogo contiene dati personali: tienilo in una cartella cloud tua, non condivisa.

## Usarlo su due computer

Metti l'intera cartella `volley_stats` in una cartella sincronizzata (iCloud Drive, Google Drive, Dropbox o OneDrive) e avvia il programma da lì su entrambi i computer: programma, dati e documenti sono sempre gli stessi.

- Su iCloud imposta la cartella come **"Mantieni scaricato"** (clic destro sulla cartella), così i file sono sempre presenti sul disco.
- Il programma controlla che i dati non siano cambiati sull'altro computer prima di salvare: se lo sono, non sovrascrive niente, ti avvisa e ricarica i dati aggiornati. Quando torni sulla finestra del programma, ricarica da solo le modifiche arrivate dall'altro computer.
- Prima di iniziare su un computer aspetta che la sincronizzazione abbia finito (icona del cloud tranquilla). Se il servizio di sincronizzazione crea copie come `db 2.json` o `db (conflitto).json`, vuol dire che i due computer hanno salvato insieme: tieni il file giusto e cancella l'altro.
- Per aggiornare il programma basta estrarre lo zip di aggiornamento una volta sola, nella cartella sincronizzata.

## Da GoodNotes al programma

1. Prima di ogni partita vai in **Partite → + Convoca partita**: inserisci avversario, data, casa/trasferta e tipo e scegli le convocate (massimo 14). Con "Salva e prepara il foglio" ottieni il foglio con le sole convocate, prima le U17 e poi le U15, con le righe alte il più possibile. Premi **Stampa / PDF**, salva il PDF e aprilo in GoodNotes. La partita resta "da giocare" finché non inserisci i dati; il foglio generico con tutte le atlete e il foglio presenze sono in **Importa → Fogli da stampare**.
2. Compila il foglio durante la partita o gli allenamenti: numeri o stanghette, P/R/A/I per le presenze.
3. Esporta la pagina da GoodNotes (immagine o PDF) e mandala a Claude chiedendo di leggerla per il programma. Claude restituisce un blocco di testo nel formato descritto in `FORMATO_IMPORT.md`, segnalando ciò che non riesce a leggere con certezza.
4. In **Importa** incolla il testo e premi "Controlla e apri": si apre il modulo già compilato, con in giallo i punti da verificare. Correggi e salva. Niente viene salvato prima.

## I dati e gli aggiornamenti

I dati stanno **solo** in `db.json`. Il programma (`app.py`, la cartella `static` e i file `.md`) non contiene dati. I dati della gestione società stanno in `gestione.json` e nella cartella `documenti/`: anche questi non vanno mai sostituiti.

**Per aggiornare il programma senza perdere niente:** chiudi il programma, copia nella cartella `volley_stats` i file dello zip di aggiornamento (`app.py`, `static/`, `LEGGIMI.md`, `FORMATO_IMPORT.md`) sostituendo quelli vecchi, e **non toccare `db.json`, `gestione.json` e la cartella `documenti`**. Lo zip di aggiornamento non contiene nessuno di questi, quindi non può sovrascriverli. Alla riapertura il Terminale scrive quante atlete, partite e allenamenti ha letto: controlla che i numeri siano quelli che ti aspetti.

**Copia di sicurezza:** in **Importa → Copia di sicurezza dei dati** il pulsante "Scarica i dati" salva un file con tutto. "Carica dati da un file" lo rimette nel programma (utile anche per passare da un Mac all'altro).


Tutto è salvato in `db.json`, nella stessa cartella. A ogni salvataggio la versione precedente viene copiata in `backup/` (vengono tenute le ultime 30): se qualcosa va storto, rinomina un backup in `db.json`.

Opzioni:

    python3 app.py --porta 8800        # se la porta 8765 è occupata
    python3 app.py --db u13.json       # un file dati diverso, ad esempio per un'altra squadra
    python3 app.py --no-browser        # non aprire il browser da solo
