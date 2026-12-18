# SIMON-LOGIC-006 — Sources and provenance

| Item | Commit / reference | Note |
|---|---|---|
| Pinned production baseline | `641045cc3490e73ce25e8943ee4b017360be93cf` | `repl/creative-console`, latest observed receipt SIMON-REPL-002C; loaded via git archive + local esbuild into temp only |
| Roadmap | `ace6696646a4d78a4f3d37df81d49a4af6ace2ef:docs/SIMON-0.1-ROADMAP.md` | agreed provisional direction; LIBRARY-002/LANGUAGE-001 requirements |
| Prior library architecture | `3fd3898:docs/SIMON-LIBRARY-ARCHITECTURE.md` | `./library` contracts/discovery/native module slot |
| Prior REPL architecture | `641045c:docs/SIMON-REPL-ARCHITECTURE.md` | session/transactional context |
| Language guide / semantics | `641045c:docs/LANGUAGE_GUIDE.md`, `docs/SEMANTICS.md` | existing A+/Simon-P, typed holes, revisions |
| Previous logic rounds | `8b004f7`, `f9cd9dd`, `6c39b63`, `bba9380`, `febf1de`, `1fe4baa` | R1 canonical/typed holes; R2 Patch/typed-hole foundations; R3 Simon-P holes; R4 recursion deferred; R5 transactional session reference oracle |
| Local BPE tokenizer | existing `gpt-tokenizer` 4.1.2 in `F:\Projects\simon\node_modules` | read-only dynamic import; no install/download |

## Independence and licensing

- `research/logic/round6/lib/*.mjs` and fixtures are original MIT-compatible research work;
  they import no production Simon code and no third-party code. Node built-ins `node:crypto`,
  `TextEncoder`/`Buffer` used only in prototype research code.
- Pinned baseline bundle is imported only for baseline probes in `run.mjs`.
- No network, paid API, model call, production edit or other worktree write occurred.
