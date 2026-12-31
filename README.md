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

### Unified Library API
Pass `brandDesign`, `cta` (`label` & `link`), and optional `template` (JSON file path or parsed MJML AST object) through one single flow:

```js
import { generatePharmaEmail } from './src/index.js';

const { mjml, html, design, auditReport } = await generatePharmaEmail(modulesArray, {
  mode: 'per-module', // or 'merged'
  useAI: true,
  onlyAvailableForUse: false,
  deduplicateRelatedClaims: true,
  includeComplianceFooter: true,
  brandDesign: {
    palette: {
      primary: '#0F4C5C',
      primaryDark: '#0A2540',
      accent: '#0EA5A4',
      accentSoft: '#E6F7F7',
      footerBg: '#0F172A',
    },
    typography: {
      fontFamily: "'Segoe UI', Helvetica, Arial, sans-serif",
      baseFontSize: '14px',
    },
    radius: {
      card: '16px',
      button: '999px',
      image: '10px',
    },
    citations: {
      footnoteColor: '#0284C7',
      glossaryColor: '#0D9488',
      referenceColor: '#475569',
    },
    // componentStyles: { highlightCardVariant: 'accent-stripe' }, 'accent-stripe' | 'dark-spotlight' | 'top-rule-card' | 'minimal-quote'
  },
  cta: {
    enabled: true,
    label: 'Explore Medical Resources',
    link: 'https://your-portal.example/resources',
    // Optional overrides:
    // headline: '...',
    // description: '...',
    // eyebrow: '...',
    // secondaryNote: '...',
    // templateMode: 'when-provided', // 'when-provided' | 'always' | 'never'
  },
  // Omit `template` for standalone mode, or pass a file path / parsed MJML JSON AST object:
  template: './template.json',
});
```

Legacy option aliases (`templateAst`, `themeOverrides`, `cta.buttonLabel`, `cta.url`) remain supported for backward compatibility. `brandDesign` can also be passed as a path to a JSON file.

### CLI
```bash
npm run generate           # Standalone modern email (Azure OpenAI)
npm run generate:template  # Inject into template.json after {{customText(60)}} with <sup> citations
npm run generate:offline   # Deterministic curated default theme
npm run generate:merged    # Merges sections across modules
npm test                   # Runs automated unit & compliance tests

# Unified flow with brandDesign tokens, CTA label & link, and template:
node src/cli.js \
  --input moduleDataTest.json \
  --template template.json \
  --brand-design brand-design.json \
  --cta-label "Explore Resources" \
  --cta-link "https://your-portal.example/resources" \
  --out output
```
node src/cli.js --input moduleDataTest.json --template template.json --out output --superscript-mode alpha-glossary

Outputs are written to `output/`:
- `template-merged.json` (when using `--template`)
- `email.mjml`
- `email.html`
- `design.json`
- `audit-report.json`
