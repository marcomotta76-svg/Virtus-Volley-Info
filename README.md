# Virtus Caserta — Volley Info

App informativa installabile su Android e iPhone (PWA), dedicata esclusivamente a Virtus Caserta e alle sue avversarie.

## Come aprirla sul telefono

[Apri Volley Info](https://marcomotta76-svg.github.io/Virtus-Volley-Info/).

- Android (Chrome): menu ⋮ → Installa app / Aggiungi a schermata Home.
- iPhone (Safari): Condividi → Aggiungi alla schermata Home.

La PWA include Home, ricerca di tutte le squadre nei gironi seguiti, scelta della squadra Virtus preferita, calendari, risultati, classifiche, dettagli delle gare e navigazione alle palestre.

## Acquisizione autonoma FIPAV

**Non utilizza feed di terzi, né il feed dell'app Kushnir.**

Il sistema `importer/direct.py` legge direttamente:
- [FIPAV Caserta](https://caserta.portalefipav.net/), calendari completi e classifiche di nove campionati territoriali e interterritoriali, compreso l'Under 14 Maschile Interritoriale (ID FIPAV 94865).
- [FIPAV Campania](https://www.fipavcampania.it/mobile/), calendario, classifica e pagine di dettaglio della Serie D femminile, girone C.

Il workflow `.github/workflows/pages.yml` aggiorna il sito con una programmazione mirata alle gare: **ogni 30 minuti dal lunedì al venerdì 17:17–23:47 e il sabato/domenica 09:17–23:47**, con due ulteriori controlli dopo mezzanotte nelle notti di venerdì, sabato e domenica. Fuori dalle fasce di gara mantiene aggiornamenti distanziati (~3 ore). Tutti gli orari usano `Europe/Rome`, con cambio automatico tra ora solare e legale; GitHub Actions può ritardare le esecuzioni. La PWA mostra gli ultimi dati effettivamente pubblicati, non un live score. Se una fonte non risponde o un girone risulta illeggibile, il workflow fallisce e **non sostituisce la copia valida già pubblicata**.

Le date e i parziali del campionato regionale provengono direttamente dalle pagine delle gare; quando disponibili vengono riutilizzati dalla precedente copia **già acquisita autonomamente** per limitare le richieste.

L'acquisizione originale del 16 novembre 2026 comprendeva 9 competizioni, 60 squadre e 400 gare. Dal 10 dicembre 2026 la configurazione include anche il campionato **Under 14 Maschile Interritoriale** della Virtus Caserta (ID FIPAV Caserta 94865), per un totale di 10 competizioni monitorate. Per le stagioni successive rimane necessario verificare i nuovi identificativi e l'elenco dei campionati.

**I dati non sono punteggi live.** Una partita non viene considerata conclusa solo perché è trascorso l'orario d'inizio.

## Struttura

- `index.html`, `app.js`, `style.css`: interfaccia mobile-first.
- `manifest.webmanifest`, `sw.js`: installazione e cache offline.
- `logos/` e `icons/`: stemma Virtus e icona Volley Info (proposta 1).
- `importer/direct.py`: scraper autonomo, validazione, import e conservazione dei dati.
- `importer/probe.py`: test diagnostico delle due fonti ufficiali.
- `data.json`: ultima fotografia pubblicata verificata; la provenienza deve avere `method: direct-fipav`.

## Limiti e rispetto delle fonti

L'importazione dipende dai portali ufficiali FIPAV, che possono modificare il formato delle pagine. Le richieste sono sequenziali e limitate; non sono effettuate da ogni smartphone. La classifica è letta dai siti FIPAV, non ricalcolata da dati eventualmente incompleti.

L'app non richiede login, non contiene chat, convocazioni, registrazioni o scouting.

## Logo Virtus in alta definizione

La PWA usa `logos/virtus_caserta_hq.webp` ottenuto dal PNG ufficiale `https://www.virtuscaserta.com/images/negativo@4x.png` (1732x2310 pixel), scalato in WebP trasparente con alta qualità. GitHub Actions ne controlla risoluzione e proporzioni; dopo la prima pubblicazione salva una copia nel repository e la riutilizza se il sito ufficiale non è momentaneamente raggiungibile. Il vecchio PNG a risoluzione ridotta non viene più utilizzato nella UI.


## Aggiornamento forzato pubblico (servizio opzionale)
Il comando per forzare una raccolta FIPAV è progettato per essere uguale per tutti,
senza account, password o PIN. Il backend usa una singola istanza Cloudflare Durable
Object con storage SQLite (concorrenza atomica) e impone **15 minuti globali** fra
due avvii manuali. Blocca nuove richieste se un workflow è già in corso, anche
quando avviato automaticamente. Espone soltanto uno stato pubblico e il countdown:
nessun token GitHub viene distribuito nell'app. I controlli programmati ogni
30 minuti nelle fasce di gara non vengono modificati.

Per attivare il servizio una volta sola:
1. Crea/accedi a un account Cloudflare Workers, piano Free; da una postazione
   autorizzata installa Wrangler e apri la cartella worker/refresh.
2. Crea su GitHub un **Fine-grained Personal Access Token** limitato al solo
   repository marcomotta76-svg/Virtus-Volley-Info, con permesso **Actions: Read and
   write**, senza permessi Contents: Write, e durata di scadenza ragionevole.
   Non incollare questo token in chat, in GitHub o nel codice del frontend.
3. Esegui dalla cartella worker/refresh: npx wrangler login; npx wrangler deploy;
   poi npx wrangler secret put GITHUB_ACTIONS_TOKEN. Incolla il token solo
   nel terminale/dash Cloudflare in modalità segreto.
4. Prendi l'URL HTTPS del Worker restituito da Wrangler e impostalo nel solo file
   refresh-api.json come valore di endpoint (senza barra finale).
5. Verifica GET /status e POST /force, il countdown di 15 minuti, la
   mancata duplicazione e la pubblicazione su GitHub Pages.

Il file refresh-api.json è inizialmente disattivato (endpoint vuoto), per
evitare di mostrare una funzione non operativa. Fino alla prima attivazione,
il vecchio accesso a GitHub rimane disponibile come alternativa temporanea.
Solo dopo aver configurato il segreto e distribuito il Worker si potrà
attivare il comando pubblico aggiornando la configurazione.

Cloudflare Worker e Durable Objects sono disponibili anche nel piano Free,
entro le rispettive quote. Non si può garantire un aggiornamento istantaneo:
l'esecuzione di GitHub Actions e la pubblicazione richiedono alcuni minuti.
