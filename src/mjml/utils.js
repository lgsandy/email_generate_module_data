import { CHART_CLASSIFICATIONS } from '../config.js';

/**
 * Escape text strictly for safe HTML / MJML rendering while preserving visible characters
 * such as "<85%", "≥65", "&", "®", and Spanish diacritics.
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Decode basic HTML entities back to plain text (used by the compliance auditor).
 */
export function decodeHtmlEntities(html) {
  if (!html) return '';
  return String(html)
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/**
 * Normalize whitespace for comparison only (never modifies rendered text).
 */
export function normalizeWhitespace(text) {
  return String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n+/g, ' ')
    .trim();
}

/**
 * Format verbatim multiline text into safe HTML.
 * Single-line text returns escaped string.
 * Multi-line text renders lead-in line followed by cleanly spaced bullet lines
 * WITHOUT adding, removing, or modifying a single word of the original matchText.
 */
export function formatVerbatimText(text, { bulletColor = '#0D9488' } = {}) {
  const raw = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (!raw.includes('\n')) return escapeHtml(raw);

  const lines = raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length <= 1) return escapeHtml(raw);

  const [first, ...rest] = lines;
  const shouldFormatAsList = first.endsWith(':') && rest.length >= 2;

  if (!shouldFormatAsList) {
    return lines.map((line) => escapeHtml(line)).join('<br/>');
  }

  const listItems = rest
    .map(
      (line) =>
        `<tr>` +
        `<td valign="top" style="width:14px;padding:4px 6px 2px 0;color:${escapeHtml(bulletColor)};font-size:14px;line-height:1.4;font-weight:700;">&#8226;</td>` +
        `<td valign="top" style="padding:3px 0 2px 0;line-height:1.5;">${escapeHtml(line)}</td>` +
        `</tr>`
    )
    .join('');

  return (
    `<div>${escapeHtml(first)}</div>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:6px;">${listItems}</table>`
  );
}

/**
 * Highlight trailing/inline numeric emphasis purely with CSS spans?
 * NO — to stay 100% MLR-safe, keep matchText visually intact as verbatim text
 * and let card styling carry visual emphasis instead.
 */

/**
 * Check if a component matches Condition A (Chart/Graphic classifications), case-insensitive.
 */
export function isChartClassification(classification, allowedList = CHART_CLASSIFICATIONS) {
  if (!classification) return false;
  const normalized = String(classification).trim().toLowerCase();
  return allowedList.includes(normalized);
}

/**
 * Split an array into rows with at most `maxPerRow` items.
 */
export function chunkArray(items, maxPerRow = 3) {
  const safeMax = Math.max(1, Number(maxPerRow) || 3);
  const rows = [];
  for (let i = 0; i < items.length; i += safeMax) {
    rows.push(items.slice(i, i + safeMax));
  }
  return rows;
}

/**
 * Format exact MJML percentage width for equal columns.
 */
export function getColumnWidthPercent(count) {
  if (count <= 1) return '100%';
  if (count === 2) return '50%';
  return '33.3333%';
}

/**
 * Heuristic check for whether a claim contains prominent clinical figures/metrics.
 * Used as a metadata signal for the AI Design Director & fallback styling.
 */
export function hasQuantitativeData(text) {
  if (!text) return false;
  return /(\d+\s*%|\bOR:\s*[\d,.]+|\bIC\s*95%|\bx\d+\b|^0\s+resistencia)/i.test(String(text).trim());
}

/**
 * Compute relative luminance of a #RRGGBB hex color (WCAG 2.1).
 */
export function getLuminance(hex) {
  const clean = String(hex || '').replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return 0.5;
  const rgb = [0, 2, 4].map((offset) => {
    const channel = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

/**
 * Check whether a hex color is visually dark.
 */
export function isDarkColor(hex) {
  return getLuminance(hex) < 0.35;
}

/**
 * Pick high-contrast foreground text color for any background hex color.
 */
export function getReadableTextColor(bgHex, light = '#FFFFFF', dark = '#0F172A') {
  return getLuminance(bgHex) < 0.42 ? light : dark;
}

/**
 * Enforce editorial restraint so callout cards stand out instead of boxing every claim.
 * Allows at most `maxCards` claims in a module to render as boxed cards ('stat-callout' or 'highlight-card'),
 * turning all remaining claims into clean, unboxed editorial rows ('clean-item').
 */
export function resolveClaimVariants(claims, styleMap, { maxCards = 1 } = {}) {
  const result = new Map();
  if (!Array.isArray(claims) || claims.length === 0) return result;

  const limit = Math.max(0, Number(maxCards) ?? 1);
  // Pick preferred candidates: AI 'stat-callout' > quantitative mustUse > AI 'highlight-card' > mustUse
  const scored = claims.map((c, idx) => {
    const aiVar = styleMap?.get(c.id);
    let score = 0;
    if (aiVar === 'stat-callout') score += 4;
    else if (aiVar === 'highlight-card') score += 2;
    if (c.hasQuant) score += 2;
    if (c.mustUse) score += 1;
    return { id: c.id, idx, score, aiVar };
  });

  const chosen = new Set(
    scored
      .filter((s) => s.score >= 2)
      .sort((a, b) => b.score - a.score || a.idx - b.idx)
      .slice(0, limit)
      .map((s) => s.id)
  );

  for (const claim of claims) {
    if (chosen.has(claim.id)) {
      const aiVar = styleMap?.get(claim.id);
      result.set(claim.id, aiVar === 'highlight-card' ? 'highlight-card' : 'stat-callout');
    } else {
      result.set(claim.id, 'clean-item');
    }
  }

  return result;
}

/**
 * Deep-merge theme overrides safely.
 */
export function mergeDesign(base, overrides) {
  if (!overrides) return base;
  return {
    ...base,
    ...overrides,
    sectionLabels: {
      ...base.sectionLabels,
      ...(overrides.sectionLabels || {}),
    },
    palette: {
      ...base.palette,
      ...(overrides.palette || {}),
    },
    typography: {
      ...(base.typography || {}),
      ...(overrides.typography || {}),
    },
    radius: {
      ...(base.radius || {}),
      ...(overrides.radius || {}),
    },
    citations: {
      ...(base.citations || {}),
      ...(overrides.citations || {}),
    },
    componentStyles: {
      ...(base.componentStyles || {}),
      ...(overrides.componentStyles || {}),
    },
    cta: {
      ...base.cta,
      ...(overrides.cta || {}),
    },
    claimStyles: overrides.claimStyles ?? base.claimStyles,
    reusableTextStyles: overrides.reusableTextStyles ?? base.reusableTextStyles,
  };
}
