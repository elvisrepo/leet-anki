# Algorithm cheatsheet sources

These 18 Markdown guides and `AlgorithmCourses.md` come from Yangshun Tay's
[Tech Interview Handbook](https://github.com/yangshun/tech-interview-handbook),
revision `e1d28e8886c0b6ff3e50da991ce0e895134ddc59`, under
`apps/website/contents/algorithms/` and `apps/website/contents/_courses/`.
They are MIT licensed; see `../tech-interview-handbook-LICENSE.txt`.

Run `node scripts/prepare-interview-cheatsheets.mjs` to rebuild
`../interview-cheatsheets.json` from these local sources. The generator removes
site metadata and comments, expands the shared course section, converts inline
HTML superscripts/code to Markdown, and indexes headings without splitting code
fences. It runs independently of app startup and makes no network requests.

The solve workspace loads the reader and reference text when Cheatsheets is first
opened. Topic/pattern mappings are in `lib/interview-cheatsheets.ts`; adding a
pattern can point to a whole guide or an existing section anchor. No problem
solutions are inferred from the mapping. External references and the upstream
tree illustration retain their original URLs.
