# bad~~prompts~~

A portfolio of small, silly, occasionally useful AI projects.

**Live:** https://badprompts.pages.dev

Single static page. To add a project, add an entry to the `PROJECTS` array in `index.html`, then:

```bash
npx wrangler pages deploy . --project-name badprompts --branch main
```

## Hosted games

- `tactic-trail/` is the built output of `~/dev/chess-puzzles` (Tactic Trail). To update it, run `npm run build` there, then replace this folder with its `dist/` and redeploy.
- `quantacrack/` is QuantaCrack, plain static files with no build step. Source: https://github.com/chipsforbeer/quantacrack (local: `~/dev/misc/quantacrack`). To update it, copy its files (not `README.md`, `LICENSE` or `.git`) over this folder and redeploy.
