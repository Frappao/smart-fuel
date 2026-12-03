@AGENTS.md

# Note specifiche per Claude

Le istruzioni in AGENTS.md valgono integralmente anche per Claude, in
particolare "Working rules for agents" (niente commit/push senza richiesta
esplicita: un push su `main` va in produzione su rifornio.it).

Se noti che AGENTS.md non corrisponde più al codice o al database (rotte,
migrazioni, flussi), aggiornalo nella stessa modifica.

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
    `git status/diff/log`.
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
- Push: solo su richiesta esplicita, perché un push su `main` va in
  produzione.
- Non leggere né stampare `.env.local`, `.vercel/` o keystore Android.
  Per sapere quali variabili esistono usa `.env.example`.

## Skill del progetto

In `.claude/skills/` (collegamenti ai file originali, non duplicarli):

- `apple-design` → `.agents/skills/apple-design/` (UI fluida, animazioni,
  gesture, tipografia).
- `3d-web-experience` → `SKILL_3D Web Experience.md` (Three.js, scene 3D come
  il simulatore in homepage).

## graphify

Nota: il CLI `graphify` è installato solo sul Mac (`~/.local/bin`, via uv) e
gli hook che ricordano il grafo stanno in `.claude/settings.local.json` (non
committato). `graphify-out/` è in `.gitignore`; esclusioni in
`.graphifyignore`. In una sessione cloud/VM senza CLI ignora queste regole.
Mappa completa da rigenerare con nomi delle aree:
`graphify extract . --code-only && graphify cluster-only . --backend=claude-cli`.

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
