@AGENTS.md

# Note specifiche per Claude

AGENTS.md vale integralmente anche per Claude: regole di lavoro, commit e push,
segreti e guide da leggere per area stanno lì e non vanno ripetute qui.

Se AGENTS.md o una guida in `docs/` non corrisponde più al codice o al database
(rotte, migrazioni, flussi), aggiornala nella stessa modifica. I dettagli vanno
in `docs/`, in AGENTS.md solo regole e rimandi.

## Lingua

- Rispondi a Francesco in italiano.
- Testi dell'interfaccia in italiano; codice, nomi di variabili e messaggi di
  commit seguono lo stile esistente (commit tipo `feat(ui): ...` in italiano).

## Ambiente

- Il progetto vive sul Mac di Francesco (`~/Documents/smart-fuel`). I
  `node_modules` sono installati per macOS arm64.
- Dev server: usa il preview `web` di `.claude/launch.json` (porta 3000),
  non avviarlo da Bash.
- I worktree di Claude stanno in `.claude/worktrees/` (esclusi da Vitest).
- Connettori Supabase e Vercel: usali liberamente in sola lettura (tabelle,
  log, deploy) per verificare lo stato reale. Migrazioni, scritture sul
  database, variabili d'ambiente e deploy solo su richiesta esplicita.
- Se lavori da una sessione cloud/VM Linux collegata alla cartella:
  - NON eseguire `npm install`/`npm ci` né cancellare `node_modules`:
    sostituiresti i binari macOS e romperesti l'ambiente sul Mac.
  - Funzionano: `npx tsc --noEmit`, `npx eslint <file>`, `git diff --check`,
    `git status/diff/log` (non `npm run check`, che lancia anche i test).
  - Non funzionano (binari nativi solo darwin: rolldown, swc, lightningcss):
    `npm test`/`vitest`, `npm run build`, `npm run dev`. In quel caso
    dichiaralo e chiedi a Francesco di lanciarli sul Mac.
  - Le cancellazioni nella cartella vanno abilitate una volta per sessione
    (permesso di cancellazione): senza, `git commit`, `checkout`, `stash`
    lasciano file `.lock` in `.git`. Chiedilo subito se serve.
  - La rete in questa VM può essere chiusa (GitHub e npm rispondono 403):
    in quel caso `git push`/`fetch` e le installazioni non sono possibili,
    li fa Francesco dal Mac.

## Autonomia

- Francesco vuole lavorare come con Codex: scrive la richiesta e tu esegui
  fino in fondo senza chiedere conferme intermedie (leggi, modifica, verifica,
  riassumi). Chiedi solo per scelte di prodotto ambigue o irreversibili.
- Commit: solo quando Francesco lo chiede (anche "committa" basta).
- Push: solo su richiesta esplicita.

## Skill del progetto

In `.claude/skills/` (collegamenti ai file originali, non duplicarli):

- `apple-design` → `.agents/skills/apple-design/` (UI fluida, animazioni,
  gesture, tipografia).
- `3d-web-experience` → `SKILL_3D Web Experience.md` (Three.js, scene 3D come
  il simulatore in homepage).

## graphify

Mappa locale del codice in `graphify-out/` (in `.gitignore`, mai committata;
esclusioni in `.graphifyignore`). Il CLI è solo sul Mac (`~/.local/bin`, via uv):
nelle sessioni cloud/VM e nei worktree senza `graphify-out/graph.json` ignora
questa sezione.

- Usalo per domande che toccano più file (come funziona un flusso, chi usa cosa,
  impatto di una modifica): `graphify query "<domanda>"`,
  `graphify path "<A>" "<B>"`, `graphify explain "<concetto>"`. Dillo anche ai
  subagent che esplorano il codice.
- Per un file, un simbolo o un testo già noto usa direttamente lettura e grep.
- `graphify-out/GRAPH_REPORT.md` solo per una revisione generale
  dell'architettura.
- Dopo aver modificato il codice: `graphify update .` (solo AST, nessun costo).
- Mappa completa con i nomi delle aree:
  `graphify extract . --code-only && graphify cluster-only . --backend=claude-cli`.
- Non lanciare `graphify claude install`: riscriverebbe questa sezione e il
  promemoria a ogni comando.
