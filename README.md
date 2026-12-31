# Pharma MJML Email Builder

Reusable Node.js (ESM) library & CLI that builds modern, eye-catching, responsive pharma emails in MJML & HTML from structured PromoMats-style module arrays using the **Vercel AI SDK (`ai` + `@ai-sdk/azure`)** and a **deterministic MLR-safe layout engine**.

## Features

- **Strict Content Order**: `Claims` → `Related Claims` → `Reusable Texts` → `Components` → **Final CTA Section** → Optional Compliance Drawer (Abbreviations, Footnotes, References) → Legal Footer.
- **MLR-Safe AI Design Director**: Uses Azure OpenAI via `generateObject` + `zod` to generate palette, hero copy, localized section headers, claim visual variants, and final CTA copy — **never** rewriting or omitting approved `matchText`, `title`, or `componentUrl` strings.
- **Component Layout Rules**:
  - **Condition A** (`Data Chart`, `Data Graphic`, `Pie chart`, `Bar Chart`, case-insensitive): single-column card with `components.title` directly above `components.componentUrl`.
  - **Condition B** (all other classifications): no title rendered; `1` item centered, `2` equal columns, `3` equal columns, `≥4` max 3 columns per row wrapping cleanly.
- **Automated Compliance Audit**: Checks verbatim text presence, image URLs, Condition A/B title rules, strict ordering, CTA position, and zero MJML errors.

## Usage

### Library API
```js
import { generatePharmaEmail } from './src/index.js';

const { mjml, html, design, auditReport } = await generatePharmaEmail(modulesArray, {
  mode: 'per-module', // or 'merged'
  useAI: true,
  onlyAvailableForUse: false,
  deduplicateRelatedClaims: true,
  includeComplianceFooter: true,
  cta: {
    enabled: true,
    url: 'https://your-portal.example/resources',
    // Optional copy overrides (otherwise AI/default theme generates localized copy):
    // headline: '...',
    // buttonLabel: '...',
  },
});
```

### CLI
```bash
npm run generate           # Standalone modern email (Azure OpenAI)
npm run generate:template  # Inject into template.json after {{customText(60)}} with <sup> citations
npm run generate:offline   # Deterministic curated default theme
npm run generate:merged    # Merges sections across modules
npm test                   # Runs automated unit & compliance tests
```
node src/cli.js --input moduleDataTest.json --template template.json --out output --superscript-mode alpha-glossary

Outputs are written to `output/`:
- `template-merged.json` (when using `--template`)
- `email.mjml`
- `email.html`
- `design.json`
- `audit-report.json`
