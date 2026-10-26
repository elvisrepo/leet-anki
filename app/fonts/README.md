# Local interface fonts

Unmodified Geist Sans and Geist Mono variable WOFF2 files from Vercel's
`geist` npm package, version **1.8.2**:

- `dist/fonts/geist-sans/Geist-Variable.woff2` → `Geist.woff2`
- `dist/fonts/geist-mono/GeistMono-Variable.woff2` → `GeistMono.woff2`

Upstream: https://github.com/vercel/geist-font

Both cover weights 100–900. The accompanying `LICENSE.txt` is the original
SIL Open Font License. `app/layout.tsx` loads these files through
`next/font/local`; development and production builds require no Google Fonts
connection. Next generates and serves the optimized font assets itself.

The files are committed directly, so installing the entire Geist package or
downloading fonts during startup is unnecessary.
