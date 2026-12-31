import { escapeHtml } from './utils.js';

const FONT_STACK = "'Segoe UI', Helvetica, Arial, sans-serif";

/**
 * Distinct highlight card variants cycled across modules so consecutive modules
 * never repeat the same visual box style.
 */
export const HIGHLIGHT_CARD_VARIANTS = Object.freeze([
  'accent-stripe',
  'dark-spotlight',
  'top-rule-card',
  'minimal-quote',
]);

/**
 * Pick a distinct card variant per module index (no consecutive repeats).
 */
export function pickModuleCardVariant(moduleIndex, preferredVariant = null) {
  if (preferredVariant && HIGHLIGHT_CARD_VARIANTS.includes(preferredVariant)) {
    return preferredVariant;
  }
  return HIGHLIGHT_CARD_VARIANTS[moduleIndex % HIGHLIGHT_CARD_VARIANTS.length];
}

/**
 * Build dark-background-safe superscript HTML by adjusting citation colors when rendered inside dark spotlight cards.
 */
export function adaptSuperscriptsForDark(html, citationColors = {}) {
  const fnHex = String(citationColors.footnote || citationColors.footnoteColor || '#0284C7').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const glHex = String(citationColors.glossary || citationColors.glossaryColor || '#0D9488').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const refHex = String(citationColors.reference || citationColors.referenceColor || '#475569').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  return String(html || '')
    .replace(new RegExp(`color:${fnHex};`, 'gi'), 'color:#7DD3FC;')
    .replace(new RegExp(`color:${glHex};`, 'gi'), 'color:#5EEAD4;')
    .replace(new RegExp(`color:${refHex};`, 'gi'), 'color:#CBD5E1;')
    .replace(/color:#0284C7;/gi, 'color:#7DD3FC;')
    .replace(/color:#0D9488;/gi, 'color:#5EEAD4;')
    .replace(/color:#475569;/gi, 'color:#CBD5E1;')
    .replace(/color:#94A3B8;/gi, 'color:#64748B;');
}

/**
 * Render one highlighted claim using one of 4 distinct, polished, email-safe card variants.
 * Zero extra words are added — only verbatim claim HTML (with <sup> citations).
 */
export function renderHighlightCard(bodyHtml, variant, palette = {}, tokens = {}) {
  const accent = palette.accent || '#0D9488';
  const primaryDark = palette.primaryDark || '#0F172A';
  const cardBg = palette.cardBg || '#FFFFFF';
  const calloutBg = palette.calloutBg || '#F0F7FC';
  const border = palette.border || '#DCE8F2';
  const textPrimary = palette.textPrimary || '#0F172A';
  const fontStack = tokens.fontFamily || FONT_STACK;
  const radius = tokens.imageRadius || '10px';
  const citationColors = tokens.citationColors || {};

  if (variant === 'dark-spotlight') {
    const darkBody = adaptSuperscriptsForDark(bodyHtml, citationColors);
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 14px 0;border-collapse:separate;border-spacing:0;border-radius:${escapeHtml(radius)};overflow:hidden;background-color:${escapeHtml(primaryDark)};">
      <tr>
        <td style="padding:16px 20px;font-family:${fontStack};font-size:14px;font-weight:700;line-height:1.52;color:#FFFFFF;">
          ${darkBody}
        </td>
      </tr>
    </table>`;
  }

  if (variant === 'top-rule-card') {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 14px 0;border-collapse:separate;border-spacing:0;border-radius:${escapeHtml(radius)};overflow:hidden;border:1px solid ${escapeHtml(border)};background-color:${escapeHtml(cardBg)};">
      <tr>
        <td style="height:3px;line-height:3px;font-size:1px;background-color:${escapeHtml(accent)};">&nbsp;</td>
      </tr>
      <tr>
        <td style="padding:15px 18px;font-family:${fontStack};font-size:14px;font-weight:700;line-height:1.52;color:${escapeHtml(textPrimary)};text-align:center;">
          ${bodyHtml}
        </td>
      </tr>
    </table>`;
  }

  if (variant === 'minimal-quote') {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 16px 0;border-collapse:collapse;">
      <tr>
        <td style="border-top:2px solid ${escapeHtml(accent)};border-bottom:1px solid ${escapeHtml(border)};padding:14px 6px;font-family:${fontStack};font-size:14.5px;font-weight:700;line-height:1.52;color:${escapeHtml(textPrimary)};">
          ${bodyHtml}
        </td>
      </tr>
    </table>`;
  }

  // Default: 'accent-stripe' with crisp flush vertical bar (no jagged rounded corner overhang!)
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 14px 0;border-collapse:separate;border-spacing:0;border-radius:8px;overflow:hidden;border:1px solid ${escapeHtml(border)};background-color:${escapeHtml(calloutBg)};">
    <tr>
      <td style="width:4px;background-color:${escapeHtml(accent)};font-size:1px;line-height:1px;">&nbsp;</td>
      <td style="padding:14px 18px;font-family:${fontStack};font-size:14px;font-weight:700;line-height:1.52;color:${escapeHtml(textPrimary)};">
        ${bodyHtml}
      </td>
    </tr>
  </table>`;
}

/**
 * Render a multiline colon-lead claim (e.g. "Adherencia subóptima se asocia con:\n...")
 * as a clean structured mini-table list block with header row + soft zebra rows.
 * Verbatim wording preserved 100%.
 */
export function renderStructuredListTable(rawText, supHtml = '', palette = {}, tokens = {}) {
  const lines = String(rawText ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 3 || !lines[0].endsWith(':')) return null;

  const accent = palette.accent || '#0D9488';
  const accentSoft = palette.accentSoft || '#E6F4F1';
  const border = palette.border || '#E2E8F0';
  const cardBg = palette.cardBg || '#FFFFFF';
  const textPrimary = palette.textPrimary || '#1E293B';
  const fontStack = tokens.fontFamily || FONT_STACK;
  const [header, ...items] = lines;

  const rows = items
    .map((line, idx) => {
      const bg = idx % 2 === 0 ? cardBg : '#F8FAFC';
      const suffix = idx === items.length - 1 ? supHtml : '';
      const borderBottom = idx === items.length - 1 ? '' : `border-bottom:1px solid ${escapeHtml(border)};`;
      return `<tr>
        <td valign="top" style="width:28px;padding:9px 0 9px 14px;background-color:${escapeHtml(bg)};${borderBottom}font-family:${fontStack};font-size:11px;font-weight:700;color:${escapeHtml(accent)};line-height:1.6;">
          <span style="display:inline-block;width:16px;height:16px;line-height:16px;text-align:center;border-radius:999px;background-color:${escapeHtml(accentSoft)};color:${escapeHtml(accent)};font-size:10px;font-weight:700;">${idx + 1}</span>
        </td>
        <td valign="top" style="padding:9px 14px 9px 8px;background-color:${escapeHtml(bg)};${borderBottom}font-family:${fontStack};font-size:13.5px;font-weight:500;line-height:1.5;color:${escapeHtml(textPrimary)};">
          ${escapeHtml(line)}${suffix}
        </td>
      </tr>`;
    })
    .join('\n');

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 12px 0;border-collapse:separate;border-spacing:0;border-radius:10px;overflow:hidden;border:1px solid ${escapeHtml(border)};">
    <tr>
      <td colspan="2" style="padding:10px 14px;background-color:#F1F5F9;border-bottom:1px solid ${escapeHtml(border)};font-family:${fontStack};font-size:13px;font-weight:700;line-height:1.45;color:${escapeHtml(palette.primaryDark || '#0F172A')};">
        ${escapeHtml(header)}
      </td>
    </tr>
    ${rows}
  </table>`;
}

/**
 * Detect whether a consecutive run of short claims shares a common leading pattern
 * (e.g., 3+ claims starting with "0 Resistencias...") and group them into a clean 2-column
 * checkmark grid table block.
 */
export function groupPatternClaims(items) {
  const groups = [];
  let i = 0;

  const getPrefix = (text) => {
    const clean = String(text || '').replace(/\r\n/g, '\n').trim();
    if (clean.includes('\n') || clean.length > 90) return null;
    const words = clean.split(/\s+/);
    if (words.length < 3) return null;
    return `${words[0]} ${words[1]}`.toLowerCase();
  };

  while (i < items.length) {
    const current = items[i];
    if (current.isHighlight || current.isMultilineList) {
      groups.push({ type: 'single', item: current });
      i++;
      continue;
    }

    const prefix = getPrefix(current.matchText);
    if (!prefix) {
      groups.push({ type: 'single', item: current });
      i++;
      continue;
    }

    let j = i + 1;
    while (
      j < items.length &&
      !items[j].isHighlight &&
      !items[j].isMultilineList &&
      getPrefix(items[j].matchText) === prefix
    ) {
      j++;
    }

    if (j - i >= 3) {
      groups.push({ type: 'kpi-grid', items: items.slice(i, j) });
      i = j;
    } else {
      groups.push({ type: 'single', item: current });
      i++;
    }
  }

  return groups;
}

/**
 * Render a 2-column compact checkmark matrix table for repeated-pattern claims
 * (e.g., 6 "0 Resistencias..." claims -> sleek 3x2 grid!).
 */
export function renderKpiGridTable(items, palette = {}, tokens = {}) {
  const accent = palette.accent || '#0D9488';
  const accentSoft = palette.accentSoft || '#E6F4F1';
  const border = palette.border || '#E2E8F0';
  const cardBg = palette.cardBg || '#FFFFFF';
  const textPrimary = palette.textPrimary || '#1E293B';
  const fontStack = tokens.fontFamily || FONT_STACK;
  const rows = [];

  for (let i = 0; i < items.length; i += 2) {
    const pair = items.slice(i, i + 2);
    const cells = pair.map((item) => {
      return `<td width="50%" valign="top" style="padding:4px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${escapeHtml(border)};border-radius:8px;background-color:${escapeHtml(cardBg)};">
          <tr>
            <td valign="top" style="width:26px;padding:10px 0 10px 10px;">
              <span style="display:inline-block;width:17px;height:17px;line-height:17px;text-align:center;border-radius:999px;background-color:${escapeHtml(accentSoft)};color:${escapeHtml(accent)};font-family:${fontStack};font-size:10px;font-weight:700;">&#10003;</span>
            </td>
            <td valign="top" style="padding:10px 10px 10px 6px;font-family:${fontStack};font-size:12.5px;font-weight:500;line-height:1.45;color:${escapeHtml(textPrimary)};">
              ${item.bodyHtml}
            </td>
          </tr>
        </table>
      </td>`;
    });

    if (cells.length === 1) {
      cells.push(`<td width="50%" style="padding:4px;">&nbsp;</td>`);
    }

    rows.push(`<tr>${cells.join('')}</tr>`);
  }

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 10px 0;border-collapse:collapse;">
    ${rows.join('\n')}
  </table>`;
}

/**
 * Render a clean unboxed bullet claim row.
 */
export function renderCleanBulletRow(bodyHtml, palette = {}, tokens = {}) {
  const accent = palette.accent || '#0D9488';
  const textPrimary = palette.textPrimary || '#1E293B';
  const fontStack = tokens.fontFamily || FONT_STACK;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:4px;">
    <tr>
      <td valign="top" style="width:14px;padding:7px 6px 4px 2px;font-family:${fontStack};font-size:14px;line-height:1.35;color:${escapeHtml(accent)};font-weight:700;">&#8226;</td>
      <td valign="top" style="padding:5px 0 6px 0;font-family:${fontStack};font-size:13.5px;font-weight:400;line-height:1.58;color:${escapeHtml(textPrimary)};">
        ${bodyHtml}
      </td>
    </tr>
  </table>`;
}
