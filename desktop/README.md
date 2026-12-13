# math-hub per Windows

Lo stesso codice di `app/` in una finestra propria (Tauri 2, WebView2), con dispense, catalogo e indice di ricerca dentro l'installer.

```
npm install
npm run dev      # finestra di prova
npm run build    # installer in src-tauri/target/release/bundle/nsis/
```

`stage.mjs` copia in `dist/` quello che finisce nel programma; non va modificato a mano.

**Pubblicare una versione:** aggiorna `version` in `src-tauri/tauri.conf.json` e in `src-tauri/Cargo.toml`, fai commit, poi `git tag v1.0.1` e `git push origin v1.0.1`. La CI (`.github/workflows/windows.yml`) costruisce l'installer e crea la release.

**Dispense nuove:** non serve una release. Con la rete il programma confronta il suo manifest con quello del sito, scarica solo i PDF cambiati e ne verifica lo sha256 (`app/desktop.js`).

**Dati di chi lo usa:** note, segnalibri e ultime pagine stanno in `%LOCALAPPDATA%\io.github.donatomartinelli.math-hub`; un aggiornamento non li tocca.
