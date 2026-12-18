(function () {
  'use strict';

  I18n.add({
    'Fatto': 'Done', "Di' un comando…": 'Say a command…', 'Scrivi o detta…': 'Type or dictate…', 'Non ho sentito niente': 'I heard nothing', 'Testo troppo lungo': 'Text too long',
    'Musica': 'Music', 'App': 'Apps', 'Desktop virtuali': 'Virtual desktops',
    'Email': 'Email', 'Note': 'Notes', 'Diagnostica': 'Diagnostics', 'Rete': 'Network',
    'Apri': 'Open', 'Salva': 'Save',
    'Annulla': 'Undo', 'Ripeti': 'Redo', 'Tema': 'Theme', 'Indietro': 'Back', 'Chiudi': 'Close', 'Cambia': 'Switch',
    'Blocca': 'Lock', 'Schermo': 'Screen', 'Schermo off': 'Screen off', 'Terminale': 'Terminal', 'Task mgr': 'Task mgr',
    'Camera': 'Camera', 'Destra': 'Right', 'Alto': 'Top',
    'Intero': 'Full',
    'Simula': 'Simulate',
    'Sposta': 'Move', 'Scala': 'Scale',
    'Spazio': 'Space', 'Ctrl+Spazio': 'Ctrl+Space', 'Muto': 'Muted', 'Mute': 'Mute',
    'Pulisci': 'Clear', 'Nuova': 'New', 'Invia': 'Send', 'Tutte': 'All',
    'Progetti': 'Projects', 'Progetto': 'Project', 'Task': 'Tasks',
    'Aperta': 'Open', 'In corso': 'In progress', 'In coda': 'Up next',
    'Collega': 'Connect',
    'Codice': 'Code', 'Principale': 'Main',
    'Branch': 'Branches',
    'Desktop': 'Desktop', 'Nuovo': 'New'
  });

  I18n.add({
    'Claude Code chiede il permesso': 'Claude Code asks for permission', 'NEGA': 'DENY', 'CONSENTI': 'ALLOW', '(nessun dettaglio)': '(no details)',
    'Musica, stato del PC e TODO delle Memo': 'Music, PC status and TODO from Sticky Notes',
    'Musica, stato del PC e TODO': 'Music, PC status and TODO',
    'Brano in riproduzione e coda della playlist': 'Now playing and playlist queue',
    'Avvio app (pallino verde se aperte), schermo, volume di sistema': 'Launch apps (green dot when open), screen, system volume',
    'sistema': 'system', 'di sistema': 'system', 'area': 'area', 'mostra': 'show', 'riavvia': 'restart', 'vista': 'view',
    'precedente': 'previous', 'successivo': 'next', 'qui': 'here', '+ qui': '+ here'
  });

  I18n.add({
    'Connessione al PC…': 'Connecting to the PC…', 'Il PC non risponde': 'The PC is not responding',
    'Il PC non risponde. Nuovo tentativo…': 'The PC is not responding. Retrying…',
    'Collega il tablet': 'Connect the tablet', 'Scrivi il codice di accesso mostrato nella finestra del server sul PC.': 'Type the access code shown in the server window on the PC.',
    'Codice non più valido: inseriscilo di nuovo': 'Code no longer valid: enter it again', 'Codice errato': 'Wrong code',
    'PC non raggiungibile': 'PC unreachable', 'Non riesco a parlare con Vibe Deck su': 'I cannot reach Vibe Deck at',
    'Collega questo dispositivo alla': 'Connect this device to the', 'stessa rete Wi-Fi (LAN) del PC': 'same Wi-Fi network (LAN) as the PC',
    'e controlla che Vibe Deck sia acceso sul PC.': 'and check that Vibe Deck is running on the PC.',
    'o al suo': 'or to its', 'Bluetooth (Accesso Internet)': 'Bluetooth (Internet access)',
    'Il PC risponde via Bluetooth: passo lì…': 'The PC answers over Bluetooth: switching…',
    'Il PC risponde su un altro indirizzo: passo lì…': 'The PC answers at another address: switching…',
    'Riprova ora': 'Retry now', 'Provo a collegarmi…': 'Trying to connect…', 'Configurazione aggiornata': 'Configuration updated',
    'Configurazione aggiornata, ricarico...': 'Configuration updated, reloading...', 'Pagina vuota: aggiungi tile in config/dock.json': 'Empty page: add tiles in config/dock.json',
    'Il PC ha una versione vecchia della dock: riavviala (icona vicino all\'orologio → Riavvia).': 'The PC runs an old version of the dock: restart it (icon near the clock → Restart).',
    'Caricamento…': 'Loading…', 'Carico…': 'Loading…', 'Errore': 'Error', 'Non disponibili': 'Not available',
    'Su questo sistema non è supportato': 'Not supported on this system',
    'Classico': 'Classic', 'Neo-brutalista': 'Neo-brutalist', 'Lingua': 'Language',
    'Impostazioni': 'Settings', 'Aggiorna': 'Refresh', 'Sempre attivo': 'Always on',
    'Niente schermata con l\'ora per il risparmio energetico.': 'No power-saving clock screen.',
    'Passa da solo alla pagina giusta: MUSICA quando parte un brano, HOME dopo un po\' che non tocchi.': 'Switches to the right page by itself: MUSIC when a song starts, HOME after a while without touching.',
    'SALTO A CLAUDE': 'JUMP TO CLAUDE', 'Mai': 'Never', 'RESTA': 'STAY', 'VAI': 'GO',
    'Quando Claude chiede un permesso, dopo qualche secondo il tablet apre da solo la pagina CLAUDE (tocca RESTA per fermarlo).': 'When Claude asks for permission, after a few seconds the tablet opens the CLAUDE page by itself (tap STAY to stop it).',
    'Suoni': 'Sounds', 'Tasto': 'Key', 'Morbido': 'Soft', 'SUONI': 'SOUNDS',
    'Un piccolo click a ogni tocco e un avviso leggero quando Claude chiede un permesso.': 'A small click on every tap and a light alert when Claude asks for permission.',
    'Sposta lo schermo di un paio di pixel ogni minuto, per non lasciare segni sui display OLED.': 'Moves the screen by a couple of pixels every minute, so OLED displays do not keep marks.'
  });

  I18n.add({
    'Niente in riproduzione': 'Nothing playing', 'Niente in riproduzione.': 'Nothing playing.', 'Titolo sconosciuto': 'Unknown title',
    'Nessun player musicale attivo': 'No music player running', 'Now Playing non disponibile': 'Now Playing not available',
    'Avvia Apple Music, YouTube o Spotify sul PC': 'Start Apple Music, YouTube or Spotify on the PC',
    'Avvia la musica sul PC (per Apple Music web serve l\'estensione)': 'Start music on the PC (Apple Music web needs the extension)',
    'La coda è disponibile per Apple Music, YouTube e YouTube Music nel browser, con l\'estensione Vibe Deck Bridge (vedi README).': 'The queue is available for Apple Music, YouTube and YouTube Music in the browser, with the Vibe Deck Bridge extension (see README).',
    'non espone la coda. È disponibile per Apple Music e YouTube nel browser con l\'estensione Vibe Deck Bridge.': 'does not expose the queue. It is available for Apple Music and YouTube in the browser with the Vibe Deck Bridge extension.',
    'Questa app': 'This app', 'questa app': 'this app'
  });

  I18n.add({
    'Memo': 'Sticky Notes',
    'Scrivi a Claude…': 'Write to Claude…',
    'Scegli una sessione a sinistra: quello che scrivi qui arriva nella sessione aperta nell\'app sul PC. Con + accanto a una sezione ne apri una nuova.': 'Choose a session on the left: what you write here goes to the session open in the app on the PC. Use + next to a section to open a new one.',
    'Fai una domanda a Claude. La conversazione resta sul PC finché il server è acceso.': 'Ask Claude a question. The conversation stays on the PC while the server is running.',
    'Aperta nell\'app sul PC': 'Opened in the app on the PC', 'Dal tablet': 'From the tablet',
    'al lavoro': 'working',
    'Dettatura non riuscita: usa il microfono della tastiera': 'Dictation failed: use the keyboard microphone',
    'Microfono non consentito dal browser': 'Microphone not allowed by the browser', 'Trascrivo sul PC…': 'Transcribing on the PC…',
    'Trascrizione non riuscita': 'Transcription failed', 'Tocca il microfono sulla tastiera di Android per dettare': 'Tap the microphone on the Android keyboard to dictate',
    'Testo mancante': 'Missing text', 'Testo vuoto': 'Empty text'
  });

  I18n.add({
    'Manca l\'autorizzazione': 'Authorization missing',
    'Go Live avviato': 'Go Live started',
    'Scegli cosa trasmettere nella finestra di Discord sul PC': 'Choose what to stream in the Discord window on the PC',
    'Scegli cosa trasmettere sul PC. Non si apre niente? In Discord > Impostazioni > Giochi registrati spegni il rilevamento del gioco': 'Choose what to stream on the PC. Nothing opens? In Discord > Settings > Registered Games turn off detection for the game',
    'non configurato': 'not configured',
    'dal pannello di controllo sul PC': 'from the control panel on the PC'
  });

  I18n.add({
    'Monitor': 'Monitor',
    'Attività': 'Activities',
    'Stesso menu: la finestra (o tutte quelle dell\'app) resta visibile su ogni desktop. Comodo per musica e chat.': 'Same menu: the window (or all of the app\'s windows) stays visible on every desktop. Handy for music and chat.',
    'Griglia dei desktop: tutti i desktop affiancati, trascini le finestre dall\'uno all\'altro.': 'Desktop grid: all desktops side by side, drag windows from one to another.',
    'Impostazioni di sistema → cerca "Desktop virtuali": numero, righe, nomi e scorciatoie. Di base ce n\'è uno solo.': 'System Settings → search "Virtual desktops": number, rows, names and shortcuts. By default there is only one.',
    'In GNOME i desktop si chiamano spazi di lavoro e se ne crea uno nuovo da solo quando l\'ultimo si riempie.': 'In GNOME desktops are called workspaces and a new one is created automatically when the last one fills up.',
    'Sposta la finestra sull\'altro monitor, mantenendo la posizione.': 'Moves the window to the other monitor, keeping its position.',
    'Sposta la finestra sull\'altro monitor.': 'Moves the window to the other monitor.'
  });

  I18n.add({
    'Scarica da GitHub le novità (anche quelle fatte dall\'altro PC). Fallo sempre prima di iniziare.': 'Downloads the latest changes from GitHub (including those from the other PC). Always do it before starting.',
    'Annulla l\'ultimo commit ma tiene le modifiche, pronte da ricommitare.': 'Undoes the last commit but keeps the changes, ready to commit again.',
    'Corregge l\'ultimo commit (messaggio o file dimenticati). Solo se non l\'hai ancora pushato.': 'Fixes the last commit (message or forgotten files). Only if you have not pushed it yet.',
    'Butta via TUTTE le modifiche non salvate e torna all\'ultimo commit. Non si recuperano.': 'Throws away ALL uncommitted changes and goes back to the last commit. They cannot be recovered.',
    'Sovrascrive il branch su GitHub con il tuo. Può cancellare lavoro di altri o dell\'altro PC.': 'Overwrites the branch on GitHub with yours. It can delete work by others or from the other PC.'
  });

  I18n.add({
    'Aperto sul PC': 'Opened on the PC', 'Scritto sul PC': 'Typed on the PC', 'Inviato sul PC': 'Sent to the PC', 'Macro completata': 'Macro completed',
    'Azione non valida': 'Invalid action', 'Azione mancante': 'Missing action',
    'Disposizione non valida': 'Invalid layout',
    'Pulsante non trovato (configurazione cambiata?)': 'Button not found (configuration changed?)', 'Questo pulsante non ha un\'azione': 'This button has no action',
    'Macro senza passi': 'Macro without steps', 'Percorso mancante': 'Missing path',
    'Token mancante o errato': 'Missing or wrong token', 'Troppi tentativi, aspetta un minuto': 'Too many attempts, wait a minute',
    'Solo rete locale': 'Local network only', 'Endpoint inesistente': 'Unknown endpoint'
  });

  I18n.add({
    'Ricarica': 'Reload',
    'Dispositivo': 'Device', 'Comandi': 'Commands',
    'Schermo intero': 'Full screen'
  });

  I18n.add({
    'Auto': 'Auto',
    'Intero': 'Full',
    'Uscita': 'Output', 'Suoni di sistema': 'System sounds',
    'Nessuna app sta usando l\'audio': 'No app is playing audio',
    'Il tuo flusso: una modifica dall\'inizio alla fine': 'Your workflow: one change from start to finish',
    'Sul PC': 'On the PC',
    'Scrivi il primo messaggio: la sessione si apre nell\'app sul PC, nella stessa cartella delle altre di questa sezione.': 'Write the first message: the session opens in the app on the PC, in the same folder as the others in this section.',
    'Qui ci sono le chat fatte dal tablet. Quelle di claude.ai e dell\'app restano sul tuo account e non sono leggibili dal PC.': 'Here are the chats made from the tablet. Those from claude.ai and the app stay in your account and cannot be read from the PC.',
    'pronto': 'done', 'tocca per riattivare': 'tap to wake up', 'Server spento · si riattiva da solo': 'Server off · wakes up on its own', '(nessun output)': '(no output)', 'il PC': 'the PC', 'ora': 'now', 'ieri': 'yesterday',
    'Widget già esistente:': 'Widget already exists:', 'Mute inviato a Discord (scorciatoia)': 'Mute sent to Discord (shortcut)',
    'Silenzia inviato a Discord (scorciatoia)': 'Deafen sent to Discord (shortcut)'
  });

  var DAYS = { dom: 'Sun', lun: 'Mon', mar: 'Tue', mer: 'Wed', gio: 'Thu', ven: 'Fri', sab: 'Sat' };
  I18n.rules([
    [/^Vado a CLAUDE tra (\d+) s$/, 'Going to CLAUDE in $1 s'],
    [/^(\d+) persone$/, '$1 people'], [/^1 persona$/, '1 person'], [/^\(tu\)$/, '(you)'], [/^(\d+) core$/, '$1 cores'],
    [/^(\d+) finestre$/, '$1 windows'], [/^1 finestra$/, '1 window'],
    [/^si azzera alle (.+)$/, 'resets at $1'],
    [/^si azzera (dom|lun|mar|mer|gio|ven|sab) (.+)$/, function (m, d, t) { return 'resets ' + DAYS[d] + ' ' + t; }],
    [/^Nuovo tentativo automatico tra (\d+) s$/, 'Automatic retry in $1 s'],
    [/^CONNESSIONE PERSA\s+·\s+nuovo tentativo tra (\d+)s$/, 'CONNECTION LOST  ·  retrying in $1s'],
    [/^Spostata su (.+)$/, 'Moved to $1'], [/^È già su (.+)$/, 'Already on $1'], [/^In primo piano: (.+)$/, 'In front: $1'],
    [/^Ancorata nella zona (\d+)(?: del monitor (\d+))?: (.+)$/, function (m, z, mon, t) { return 'Snapped to zone ' + z + (mon ? ' of monitor ' + mon : '') + ': ' + t; }],
    [/^Le app dal tablet si aprono sul monitor (\d+)$/, 'Apps from the tablet open on monitor $1'],
    [/^Creato (.+)$/, 'Created $1'], [/^Non disponibile per (.+)$/, 'Not available for $1'],
    [/^Aggiunta a (.+)$/, 'Added to $1'], [/^Aggiungi a (.+)$/, 'Add to $1'],
    [/^(\d+) da fare$/, '$1 to do'], [/^(\d+) da leggere$/, '$1 unread'], [/^(\d+) in arrivo$/, '$1 incoming'],
    [/^PR aperte (\d+)$/, 'Open PRs $1'], [/^CI falliti (\d+)$/, 'Failed CI $1'],
    [/^Errore (\d+)$/, 'Error $1'], [/^Tipo di azione sconosciuto: (.+)$/, 'Unknown action type: $1'],
    [/^Macro interrotta al passo (\d+): (.+)$/, 'Macro stopped at step $1: $2'],
    [/^App "(.+)" non trovata(.*)$/, 'App "$1" not found$2'], [/^Comando "(.+)" non consentito(.*)$/, 'Command "$1" not allowed$2'],
    [/^Sincronizzazione: (.+)$/, 'Sync: $1'], [/^Desktop virtuali · (.+)$/i, 'VIRTUAL DESKTOPS · $1'],
    [/^(dom|lun|mar|mer|gio|ven|sab) (\d{1,2})$/, function (m, d, n) { return { dom: 'Sun', lun: 'Mon', mar: 'Tue', mer: 'Wed', gio: 'Thu', ven: 'Fri', sab: 'Sat' }[d] + ' ' + n; }],
    [/^(\d{1,2}) (gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic)( \d{4})?$/, function (m, n, mo, y) { return n + ' ' + { gen: 'Jan', feb: 'Feb', mar: 'Mar', apr: 'Apr', mag: 'May', giu: 'Jun', lug: 'Jul', ago: 'Aug', set: 'Sep', ott: 'Oct', nov: 'Nov', dic: 'Dec' }[mo] + (y || ''); }],
    [/^(\d+) g fa$/, '$1 d ago'], [/^(\d+) g (\d+) h$/, '$1 d $2 h'], [/^Forma sconosciuta: (.+)$/, 'Unknown shape: $1'], [/^Comando non riconosciuto: (.+)$/, 'Command not recognized: $1'],
    [/^(\d+) min fa$/, '$1 min ago'], [/^(\d+) h fa$/, '$1 h ago'], [/^(\d+) giorni fa$/, '$1 days ago'],
    [/^tocca una zona del monitor (\d+)$/, 'tap a zone of monitor $1'],
    [/^(.+): fatto$/, function (m, a) { return I18n.t(a) + ': done'; }],
    [/^(.+): chiusura in corso$/, '$1: closing'], [/^(.+) in primo piano$/, '$1 brought to front'], [/^(.+) avviata$/, '$1 started'],
    [/^(.+) fallito \(codice (\d+)\)(.*)$/, function (m, a, c, rest) { return I18n.t(a) + ' failed (code ' + c + ')' + rest; }],
    [/^Comando "(.+)" non definito in commands\.json$/, 'Command "$1" is not defined in commands.json'],
    [/^Comando "(.+)" non disponibile su questo sistema$/, 'Command "$1" is not available on this system'],
    [/^Impossibile eseguire (.+)$/, 'Cannot run $1'], [/^Volume (\d+)%$/, 'Volume $1%']
  ]);
})();