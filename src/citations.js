import { normalizeWhitespace } from './mjml/utils.js';

/**
 * Strip matching leading/trailing straight or curly quotes from a string for deduplication only.
 */
function normalizeFootnoteKey(raw) {
  let clean = String(raw ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\s+/g, ' ')
    .trim();
  while (
    (clean.startsWith('"') && clean.endsWith('"')) ||
    (clean.startsWith('“') && clean.endsWith('”'))
  ) {
    clean = clean.slice(1, -1).trim();
  }
  return clean.toLowerCase();
}

/**
 * Clean outer redundant quotes for display ONLY when the entire footnote is wrapped in quotes.
 */
function cleanFootnoteDisplay(raw) {
  let clean = String(raw ?? '').replace(/\r\n/g, '\n').trim();
  if (
    (clean.startsWith('"') && clean.endsWith('"')) ||
    (clean.startsWith('“') && clean.endsWith('”'))
  ) {
    clean = clean.slice(1, -1).trim();
  }
  return clean;
}

/**
 * Split semicolon-delimited abbreviation/glossary text into clean individual entries.
 * e.g. "IC: intervalo de confianza; OR: odds ratio; VIH: virus de inmunodeficiencia humana."
 */
function splitGlossaryEntries(raw) {
  if (!raw) return [];
  return String(raw)
    .replace(/\r\n/g, ' ')
    .split(';')
    .map((part) => part.replace(/\s+/g, ' ').trim().replace(/\.+$/, '').trim())
    .filter(Boolean);
}

/**
 * Normalize an abbreviation/glossary entry key (case-insensitive on TERM if `TERM: def`, else full text).
 */
function normalizeGlossaryKey(entry) {
  const colonIdx = entry.indexOf(':');
  if (colonIdx > 0 && colonIdx <= 24) {
    const term = entry.slice(0, colonIdx).trim().toLowerCase();
    const def = entry.slice(colonIdx + 1).trim().toLowerCase();
    return `${term}::${def}`;
  }
  return entry.toLowerCase();
}

/**
 * Convert sequential 1-based index to compact lowercase letter (a, b, ..., z, aa, ab) when requested.
 */
export function indexToAlpha(idx) {
  let n = idx;
  let out = '';
  while (n > 0) {
    n--;
    out = String.fromCharCode(97 + (n % 26)) + out;
    n = Math.floor(n / 26);
  }
  return out;
}

/**
 * Build deterministic, deduplicated Footnotes, Abbreviations/Glossary, and References indexes
 * mapped to each claim so matching <sup> markers can be placed directly on claims.
 *
 * Reads:
 *  - claim.footnotes
 *  - claim.abbreviation AND optional claim.glossary (merged into Glossary)
 *  - claim.references
 */
export function buildCitations(normalized, { superscriptMode = 'per-section', colors = null } = {}) {
  const units =
    normalized.mode === 'merged'
      ? [{ claims: normalized.merged.claims, relatedClaims: normalized.merged.relatedClaims }]
      : normalized.modules;

  const footnoteMap = new Map(); // normKey -> { index, text }
  const glossaryMap = new Map(); // normKey -> { index, label, text }
  const referenceMap = new Map(); // normName -> { index, name, url }

  const footnotes = [];
  const glossary = [];
  const references = [];
  const byClaimId = new Map();

  const processClaim = (claim) => {
    const entry = byClaimId.get(claim.id) || {
      footnoteIds: [],
      glossaryIds: [],
      glossaryLabels: [],
      referenceIds: [],
    };

    // 1. Footnotes
    if (claim.footnotes) {
      const display = cleanFootnoteDisplay(claim.footnotes);
      const key = normalizeFootnoteKey(display);
      if (key) {
        let item = footnoteMap.get(key);
        if (!item) {
          item = { index: footnotes.length + 1, text: display };
          footnoteMap.set(key, item);
          footnotes.push(item);
        }
        if (!entry.footnoteIds.includes(item.index)) {
          entry.footnoteIds.push(item.index);
        }
      }
    }

    // 2. Abbreviations + optional Glossary -> unified Glossary table
    const glossaryRawSources = [];
    if (claim.abbreviation) glossaryRawSources.push(claim.abbreviation);
    if (claim.glossary) {
      if (Array.isArray(claim.glossary)) {
        glossaryRawSources.push(...claim.glossary);
      } else {
        glossaryRawSources.push(claim.glossary);
      }
    }

    for (const raw of glossaryRawSources) {
      for (const part of splitGlossaryEntries(raw)) {
        const key = normalizeGlossaryKey(part);
        if (!key) continue;
        let item = glossaryMap.get(key);
        if (!item) {
          const index = glossary.length + 1;
          const label = superscriptMode === 'alpha-glossary' ? indexToAlpha(index) : String(index);
          item = { index, label, text: part };
          glossaryMap.set(key, item);
          glossary.push(item);
        }
        if (!entry.glossaryIds.includes(item.index)) {
          entry.glossaryIds.push(item.index);
          entry.glossaryLabels.push(item.label);
        }
      }
    }

    // 3. References
    for (const ref of claim.references || []) {
      const name = normalizeWhitespace(ref?.documentName || '');
      if (!name) continue;
      const key = name.toLowerCase();
      let item = referenceMap.get(key);
      if (!item) {
        item = { index: references.length + 1, name, url: ref?.documentUrl || null };
        referenceMap.set(key, item);
        references.push(item);
      }
      if (!entry.referenceIds.includes(item.index)) {
        entry.referenceIds.push(item.index);
      }
    }

    byClaimId.set(claim.id, entry);
  };

  for (const unit of units) {
    for (const claim of unit.claims || []) processClaim(claim);
    for (const rc of unit.relatedClaims || []) processClaim(rc);
  }

  // Sort each claim's superscript arrays ascending for neat editorial display
  for (const entry of byClaimId.values()) {
    entry.footnoteIds.sort((a, b) => a - b);
    entry.glossaryIds.sort((a, b) => a - b);
    entry.glossaryLabels = entry.glossaryIds.map(
      (id) => glossary.find((g) => g.index === id)?.label || String(id)
    );
    entry.referenceIds.sort((a, b) => a - b);
  }

  return {
    footnotes,
    glossary,
    references,
    byClaimId,
    colors: {
      footnote: colors?.footnoteColor || colors?.footnote || '#0284C7',
      glossary: colors?.glossaryColor || colors?.glossary || '#0D9488',
      reference: colors?.referenceColor || colors?.reference || '#475569',
    },
  };
}

/**
 * Format inline <sup> markers for a claim.
 * Renders compact color-coded superscripts so footnotes, glossary/abbreviations, and references
 * remain clearly distinguishable while matching exact "1. ..." numbering in each section.
 */
export function formatClaimSuperscripts(citationEntry, colors = {}) {
  if (!citationEntry) return '';
  const fnColor = colors.footnote || '#0284C7';
  const glColor = colors.glossary || '#0D9488';
  const refColor = colors.reference || '#475569';

  const parts = [];
  if (citationEntry.footnoteIds?.length) {
    const label = citationEntry.footnoteIds.join(',');
    parts.push(
      `<sup data-cite="footnote" title="Footnote ${label}" style="font-size:9px;line-height:0;vertical-align:super;font-weight:700;color:${fnColor};padding-left:1px;">${label}</sup>`
    );
  }
  if (citationEntry.glossaryLabels?.length) {
    const label = citationEntry.glossaryLabels.join(',');
    parts.push(
      `<sup data-cite="glossary" title="Abbreviation ${label}" style="font-size:9px;line-height:0;vertical-align:super;font-weight:700;color:${glColor};padding-left:1px;">${label}</sup>`
    );
  }
  if (citationEntry.referenceIds?.length) {
    const label = citationEntry.referenceIds.join(',');
    parts.push(
      `<sup data-cite="reference" title="Reference ${label}" style="font-size:9px;line-height:0;vertical-align:super;font-weight:600;color:${refColor};padding-left:1px;">${label}</sup>`
    );
  }

  return parts.join(
    `<sup style="font-size:8px;line-height:0;vertical-align:super;color:#94A3B8;padding:0 1px;">&#183;</sup>`
  );
}
