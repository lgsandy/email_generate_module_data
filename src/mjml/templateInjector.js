import json2mjmlPkg from 'json2mjml';
import mjml2html from 'mjml';
import { formatClaimSuperscripts } from '../citations.js';
import { shouldRenderTemplateCta } from '../config.js';
import { escapeHtml, formatVerbatimText, getReadableTextColor, resolveClaimVariants } from './utils.js';
import {
  groupPatternClaims,
  pickModuleCardVariant,
  renderCleanBulletRow,
  renderHighlightCard,
  renderKpiGridTable,
  renderStructuredListTable,
} from './designBlocks.js';

const json2mjml = typeof json2mjmlPkg === 'function' ? json2mjmlPkg : json2mjmlPkg.default;

const FONT_STACK = "'Segoe UI', Helvetica, Arial, sans-serif";

function getTemplateTokens(design = {}, citations = null) {
  return {
    fontFamily: design.typography?.fontFamily || FONT_STACK,
    baseFontSize: design.typography?.baseFontSize || '14px',
    cardRadius: design.radius?.card || '16px',
    buttonRadius: design.radius?.button || '999px',
    imageRadius: design.radius?.image || '10px',
    citationColors: citations?.colors || design.citations || {},
    preferredCardVariant: design.componentStyles?.highlightCardVariant || null,
  };
}

/**
 * Recursively check whether an MJML JSON AST node contains `token` inside any `mj-text.content`.
 */
function nodeContainsToken(node, token) {
  if (!node || typeof node !== 'object') return false;
  if (node.tagName === 'mj-text' && typeof node.content === 'string' && node.content.includes(token)) {
    return true;
  }
  if (Array.isArray(node.children)) {
    return node.children.some((child) => nodeContainsToken(child, token));
  }
  return false;
}

/**
 * Find the target `mj-wrapper` (or `mj-body`) containing template sections.
 */
function getSectionsContainer(ast) {
  const body = ast?.children?.find((c) => c.tagName === 'mj-body');
  if (!body) throw new Error('Invalid template AST: missing mj-body.');
  const wrapper = body.children?.find((c) => c.tagName === 'mj-wrapper');
  const container = wrapper || body;
  if (!Array.isArray(container.children)) {
    throw new Error('Invalid template AST: missing sections array.');
  }
  return container;
}

/**
 * Find the exact index of the section holding `{{customText(60)}}` salutation.
 */
export function findSalutationSectionIndex(sections, token = '{{customText(60)}}') {
  return sections.findIndex((sec) => nodeContainsToken(sec, token));
}

/**
 * Create a clean native `mj-section` AST node.
 * Avoid setting longhand 0px paddings when shorthand `padding` is provided (MJML longhands override shorthand).
 */
function createSectionNode(columns, attributes = {}, extra = {}) {
  const defaultPad = attributes.padding
    ? {}
    : {
        'padding-top': '0px',
        'padding-bottom': '0px',
        'padding-left': '0px',
        'padding-right': '0px',
      };
  return {
    tagName: 'mj-section',
    attributes: {
      ...defaultPad,
      ...attributes,
    },
    children: columns,
    ...extra,
  };
}

function createColumnNode(children, width = '100%', attributes = {}) {
  const defaultPad = attributes.padding
    ? {}
    : {
        'padding-top': '0px',
        'padding-bottom': '0px',
        'padding-left': '0px',
        'padding-right': '0px',
      };
  return {
    tagName: 'mj-column',
    attributes: {
      width,
      ...defaultPad,
      ...attributes,
    },
    children,
  };
}

function createTextNode(content, attributes = {}, fontFamily = FONT_STACK) {
  const defaultPad = attributes.padding
    ? {}
    : {
        'padding-top': '0px',
        'padding-bottom': '0px',
        'padding-left': '0px',
        'padding-right': '0px',
      };
  return {
    tagName: 'mj-text',
    attributes: {
      ...defaultPad,
      'font-family': fontFamily,
      ...attributes,
    },
    content,
  };
}

function createDividerSection(marginColor = '#E2E8F0', padTop = '8px', padBottom = '16px') {
  return createSectionNode(
    [
      createColumnNode([
        {
          tagName: 'mj-divider',
          attributes: {
            'border-width': '1px',
            'border-style': 'solid',
            'border-color': marginColor,
            padding: `${padTop} 25px ${padBottom} 25px`,
          },
        },
      ]),
    ],
    { 'css-class': 'eb-divider-section' }
  );
}

/**
 * Format verbatim claim text with inline superscripts attached cleanly.
 * For multiline bullet claims (e.g. CL-005864), places superscripts right after the final word
 * of the lead-in line so bullets remain crisp and undisturbed.
 */
function formatClaimWithSuperscripts(matchText, citationEntry, palette, citationColors) {
  const supHtml = formatClaimSuperscripts(citationEntry, citationColors);
  const raw = String(matchText ?? '').replace(/\r\n/g, '\n').trim();

  if (!raw.includes('\n')) {
    return `${escapeHtml(raw)}${supHtml}`;
  }

  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length <= 1) {
    return `${escapeHtml(raw)}${supHtml}`;
  }

  const [first, ...rest] = lines;
  const isList = first.endsWith(':') && rest.length >= 2;

  if (!isList) {
    const htmlLines = lines.map((line) => escapeHtml(line));
    htmlLines[htmlLines.length - 1] += supHtml;
    return htmlLines.join('<br/>');
  }

  const bulletColor = palette.accent || '#0284C7';
  const rows = rest
    .map((line, i) => {
      const suffix = i === rest.length - 1 ? supHtml : '';
      return (
        `<tr>` +
        `<td valign="top" style="width:14px;padding:4px 6px 2px 0;color:${escapeHtml(bulletColor)};font-size:14px;line-height:1.4;font-weight:700;">&#8226;</td>` +
        `<td valign="top" style="padding:3px 0 2px 0;line-height:1.52;">${escapeHtml(line)}${suffix}</td>` +
        `</tr>`
      );
    })
    .join('');

  return (
    `<div>${escapeHtml(first)}</div>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:6px;">${rows}</table>`
  );
}

/**
 * Render Claims as native MJML AST section (ZERO moduleName, ZERO extra labels).
 */
function buildClaimsAstSection(
  claims,
  citations,
  design,
  styleMap,
  maxHighlightCards = 1,
  moduleIndex = 0
) {
  if (!claims || claims.length === 0) return null;
  const { palette } = design;
  const tokens = getTemplateTokens(design, citations);
  const resolvedVariants = resolveClaimVariants(claims, styleMap, { maxCards: maxHighlightCards });
  const moduleCardVariant = pickModuleCardVariant(moduleIndex, tokens.preferredCardVariant);

  const prepared = claims.map((claim) => {
    const variant = resolvedVariants.get(claim.id) || 'clean-item';
    const citeEntry = citations.byClaimId.get(claim.id);
    const supHtml = formatClaimSuperscripts(citeEntry, citations.colors);
    const raw = String(claim.matchText ?? '').replace(/\r\n/g, '\n').trim();
    const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
    const isMultilineList = lines.length >= 3 && lines[0].endsWith(':');
    const isHighlight = variant !== 'clean-item' && !isMultilineList;

    return {
      claim,
      matchText: claim.matchText,
      isHighlight,
      isMultilineList,
      supHtml,
      bodyHtml: formatClaimWithSuperscripts(
        claim.matchText,
        citeEntry,
        palette,
        citations.colors
      ),
    };
  });

  const blocks = groupPatternClaims(prepared).map((group) => {
    if (group.type === 'kpi-grid') {
      return renderKpiGridTable(group.items, palette, tokens);
    }
    const item = group.item;
    if (item.isMultilineList) {
      return (
        renderStructuredListTable(item.matchText, item.supHtml, palette, tokens) ||
        renderCleanBulletRow(item.bodyHtml, palette, tokens)
      );
    }
    if (item.isHighlight) {
      return renderHighlightCard(item.bodyHtml, moduleCardVariant, palette, tokens);
    }
    return renderCleanBulletRow(item.bodyHtml, palette, tokens);
  });

  return createSectionNode(
    [
      createColumnNode([
        createTextNode(
          `<div data-eb-section="claims">${blocks.join('\n')}</div>`,
          {
            padding: '6px 25px 4px 25px',
            'font-size': '13.5px',
            'line-height': '20px',
            color: palette.textPrimary || '#1E293B',
          },
          tokens.fontFamily
        ),
      ]),
    ],
    { 'css-class': 'eb-claims-section', 'background-color': palette.cardBg || '#FFFFFF' }
  );
}

/**
 * Render Related Claims as native MJML AST section (when non-empty).
 */
function buildRelatedClaimsAstSection(relatedClaims, citations, design) {
  if (!relatedClaims || relatedClaims.length === 0) return null;
  const { palette } = design;
  const tokens = getTemplateTokens(design, citations);
  const border = palette.border || '#CBD5E1';
  const textPrimary = palette.textPrimary || '#334155';

  const cards = relatedClaims
    .map((rc) => {
      const citeEntry = citations.byClaimId.get(rc.id);
      const bodyHtml = formatClaimWithSuperscripts(
        rc.matchText,
        citeEntry,
        palette,
        citations.colors
      );
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:8px;">
        <tr>
          <td style="background-color:#F8FAFC;border:1px dashed ${escapeHtml(border)};border-radius:${escapeHtml(tokens.imageRadius)};padding:11px 15px;font-family:${tokens.fontFamily};font-size:13px;font-weight:500;line-height:1.52;color:${escapeHtml(textPrimary)};">
            ${bodyHtml}
          </td>
        </tr>
      </table>`;
    })
    .join('\n');

  return createSectionNode(
    [
      createColumnNode([
        createTextNode(
          `<div data-eb-section="relatedClaims">${cards}</div>`,
          {
            padding: '4px 25px 4px 25px',
            'font-size': '13px',
            'line-height': '20px',
            color: textPrimary,
          },
          tokens.fontFamily
        ),
      ]),
    ],
    { 'css-class': 'eb-related-section', 'background-color': palette.cardBg || '#FFFFFF' }
  );
}

/**
 * Render Reusable Texts as clean normal text paragraphs (no boxes, borders, or left accent bars).
 */
function buildReusableTextsAstSection(reusableTexts, design) {
  if (!reusableTexts || reusableTexts.length === 0) return null;
  const { palette } = design;
  const tokens = getTemplateTokens(design);
  const textPrimary = palette.textPrimary || '#334155';

  const paragraphs = reusableTexts
    .map((rt, idx) => {
      const bodyHtml = formatVerbatimText(rt.matchText, { bulletColor: palette.accent });
      const marginBottom = idx === reusableTexts.length - 1 ? '4px' : '10px';
      return `<p style="margin:0 0 ${marginBottom} 0;font-family:${tokens.fontFamily};font-size:13.5px;font-weight:400;line-height:1.6;color:${escapeHtml(textPrimary)};">${bodyHtml}</p>`;
    })
    .join('\n');

  return createSectionNode(
    [
      createColumnNode([
        createTextNode(
          `<div data-eb-section="reusableTexts">${paragraphs}</div>`,
          {
            padding: '10px 25px 8px 25px',
            'font-size': '13.5px',
            'line-height': '22px',
            color: textPrimary,
          },
          tokens.fontFamily
        ),
      ]),
    ],
    { 'css-class': 'eb-reusable-section', 'background-color': palette.cardBg || '#FFFFFF' }
  );
}

/**
 * Render Condition A (Chart/Graphic) components:
 * Single-column layout: `components.title` FIRST, directly above `components.componentUrl` image.
 */
function buildConditionAAstSections(chartComponents, design = {}) {
  if (!chartComponents || chartComponents.length === 0) return [];
  const palette = design.palette || {};
  const tokens = getTemplateTokens(design);
  const border = palette.border || '#E2E8F0';
  const headingColor = palette.primaryDark || '#0F172A';
  const radius = tokens.imageRadius;

  return chartComponents.map((comp) => {
    const titleHtml = comp.title ? formatVerbatimText(comp.title) : '';
    const children = [];

    if (titleHtml) {
      children.push(
        createTextNode(
          `<div data-eb-condition="A" style="border:1px solid ${escapeHtml(border)};border-bottom:none;border-radius:${escapeHtml(radius)} ${escapeHtml(radius)} 0 0;background-color:#F8FAFC;padding:12px 16px;font-family:${tokens.fontFamily};font-size:14px;font-weight:700;line-height:1.4;color:${escapeHtml(headingColor)};">${titleHtml}</div>`,
          { padding: '8px 25px 0px 25px' },
          tokens.fontFamily
        )
      );
    }

    children.push({
      tagName: 'mj-image',
      attributes: {
        src: comp.componentUrl,
        alt: comp.title || comp.componentName || 'Chart',
        width: '550px',
        'fluid-on-mobile': 'true',
        align: 'center',
        border: `1px solid ${border}`,
        'border-radius': titleHtml ? `0 0 ${radius} ${radius}` : radius,
        padding: '0px 25px 12px 25px',
        'css-class': 'eb-chart-img',
      },
    });

    return createSectionNode([createColumnNode(children)], {
      'css-class': 'eb-component-a',
      'background-color': palette.cardBg || '#FFFFFF',
    });
  });
}

/**
 * Render Condition B (All other) components:
 * NO title displayed.
 *  - length === 1: single-column centered
 *  - length === 2: 2 equal columns
 *  - length === 3: 3 equal columns
 *  - length >= 4: grid max 3 columns per row, wrapping remaining items onto next row
 */
function buildConditionBAstSections(otherRows, totalOtherCount, design = {}) {
  if (!otherRows || otherRows.length === 0) return [];
  const palette = design.palette || {};
  const tokens = getTemplateTokens(design);
  const border = palette.border || '#E5E7EB';
  const cardBg = palette.cardBg || '#FFFFFF';
  const radius = tokens.imageRadius;

  return otherRows.map((row, rowIdx) => {
    const isLast = rowIdx === otherRows.length - 1;
    const padBottom = isLast ? '14px' : '0px';

    if (row.items.length === 1) {
      const comp = row.items[0];
      const maxImgW = totalOtherCount === 1 ? '440px' : '170px';
      const framePad = totalOtherCount === 1 ? '14px' : '14px';

      return createSectionNode(
        [
          createColumnNode([
            createTextNode(
              `<div data-eb-condition="B" data-eb-row="${rowIdx}" data-eb-cols="1">` +
                `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;background-color:${escapeHtml(cardBg)};border:1px solid ${escapeHtml(border)};border-radius:${escapeHtml(radius)};">` +
                `<tr><td align="center" valign="middle" style="padding:${framePad};">` +
                `<img src="${escapeHtml(comp.componentUrl)}" alt="" style="display:block;width:100%;max-width:${maxImgW};height:auto;border:0;border-radius:6px;margin:0 auto;" />` +
                `</td></tr></table></div>`,
              { padding: `8px 25px ${isLast ? '16px' : '8px'} 25px`, align: 'center' },
              tokens.fontFamily
            ),
          ]),
        ],
        { 'css-class': 'eb-component-b', 'background-color': cardBg }
      );
    }

    const colWidth = row.items.length === 2 ? '50%' : '33.3333%';
    const imgMaxW = row.items.length === 2 ? '230px' : '142px';
    const tileHeight = row.items.length === 2 ? '150px' : '132px';

    const columns = row.items.map((comp) =>
      createColumnNode(
        [
          createTextNode(
            `<div data-eb-condition="B" data-eb-row="${rowIdx}" data-eb-cols="${row.items.length}">` +
              `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${escapeHtml(cardBg)};border:1px solid ${escapeHtml(border)};border-radius:${escapeHtml(radius)};">` +
              `<tr><td align="center" valign="middle" style="padding:12px;height:${tileHeight};">` +
              `<img src="${escapeHtml(comp.componentUrl)}" alt="" style="display:block;max-width:100%;max-height:118px;width:auto;height:auto;border:0;border-radius:6px;margin:0 auto;" width="${imgMaxW.replace('px', '')}" />` +
              `</td></tr></table></div>`,
            { padding: '7px', align: 'center' },
            tokens.fontFamily
          ),
        ],
        colWidth,
        { 'vertical-align': 'middle' }
      )
    );

    return createSectionNode(columns, {
      'css-class': 'eb-component-b',
      'background-color': cardBg,
      padding: `0px 18px ${padBottom} 18px`,
    });
  });
}

/**
 * Build a clean native MJML AST CTA section for template injection mode.
 * Blends natively into the template white canvas while honoring brandDesign tokens.
 */
export function buildCtaAstSection(design, ctaOptions = {}) {
  const { palette } = design;
  const tokens = getTemplateTokens(design);
  const buttonLabel = ctaOptions.label || ctaOptions.buttonLabel || design.cta?.buttonLabel || 'Learn More';
  const buttonLink = ctaOptions.link || ctaOptions.url || 'https://www.gileadmedicalinformation.com/';
  const headline = ctaOptions.headline || null;
  const description = ctaOptions.description || null;
  const eyebrow = ctaOptions.eyebrow || null;
  const secondaryNote = ctaOptions.secondaryNote || null;

  const buttonBg = palette.accent || '#0D9488';
  const buttonText = getReadableTextColor(buttonBg, '#FFFFFF', '#0F172A');
  const cardBg = palette.cardBg || '#FFFFFF';

  const children = [];
  if (eyebrow) {
    children.push(
      createTextNode(
        `<div data-eb-section="cta" style="text-align:center;"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background-color:${escapeHtml(palette.accentSoft || '#E6F7F7')};color:${escapeHtml(palette.primary || '#0F4C5C')};font-size:10px;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;">${escapeHtml(eyebrow)}</span></div>`,
        { padding: '6px 25px 6px 25px', align: 'center' },
        tokens.fontFamily
      )
    );
  }
  if (headline) {
    children.push(
      createTextNode(
        `<div${eyebrow ? '' : ' data-eb-section="cta"'} style="font-size:18px;font-weight:700;line-height:1.3;color:${escapeHtml(palette.primaryDark || '#0F172A')};">${escapeHtml(headline)}</div>`,
        { padding: '4px 25px 6px 25px', align: 'center' },
        tokens.fontFamily
      )
    );
  }
  if (description) {
    children.push(
      createTextNode(
        `<div${eyebrow || headline ? '' : ' data-eb-section="cta"'} style="font-size:13px;font-weight:400;line-height:1.5;color:${escapeHtml(palette.textMuted || '#64748B')};">${escapeHtml(description)}</div>`,
        { padding: '0px 25px 10px 25px', align: 'center' },
        tokens.fontFamily
      )
    );
  }
  if (!eyebrow && !headline && !description) {
    // Lightweight marker so auditors and downstream tooling can reliably locate the CTA section.
    children.push(
      createTextNode(
        `<div data-eb-section="cta" style="font-size:1px;line-height:1px;">&nbsp;</div>`,
        { padding: '0px' },
        tokens.fontFamily
      )
    );
  }

  children.push({
    tagName: 'mj-button',
    attributes: {
      href: buttonLink,
      'background-color': buttonBg,
      color: buttonText,
      'font-family': tokens.fontFamily,
      'font-size': '14px',
      'font-weight': '700',
      'border-radius': tokens.buttonRadius,
      'inner-padding': '12px 28px',
      padding: '8px 25px 10px 25px',
      align: 'center',
      'css-class': 'eb-cta-button',
    },
    content: escapeHtml(buttonLabel),
  });

  if (secondaryNote) {
    children.push(
      createTextNode(
        `<div style="font-size:11px;line-height:1.4;color:${escapeHtml(palette.textMuted || '#64748B')};">${escapeHtml(secondaryNote)}</div>`,
        { padding: '0px 25px 6px 25px', align: 'center' },
        tokens.fontFamily
      )
    );
  }

  return createSectionNode([createColumnNode(children)], {
    'css-class': 'eb-cta-section',
    'background-color': cardBg,
    padding: '10px 0px 14px 0px',
  });
}

/**
 * Build all native MJML AST sections for the modules WITHOUT moduleName or any extra text.
 */
export function buildModuleAstSections(normalized, citations, design, { maxHighlightCardsPerModule = 1 } = {}) {
  const units =
    normalized.mode === 'merged'
      ? [normalized.merged]
      : normalized.modules;

  const claimStyleMap = new Map((design.claimStyles || []).map((s) => [s.claimId, s.variant]));

  const output = [];

  units.forEach((unit, idx) => {
    const unitSections = [];

    const claimsSec = buildClaimsAstSection(
      unit.claims,
      citations,
      design,
      claimStyleMap,
      maxHighlightCardsPerModule,
      idx
    );
    if (claimsSec) unitSections.push(claimsSec);

    const relatedSec = buildRelatedClaimsAstSection(unit.relatedClaims, citations, design);
    if (relatedSec) unitSections.push(relatedSec);

    const reusableSec = buildReusableTextsAstSection(unit.reusableTexts, design);
    if (reusableSec) unitSections.push(reusableSec);

    const condASections = buildConditionAAstSections(unit.chartComponents, design);
    const condBSections = buildConditionBAstSections(unit.otherRows, unit.otherComponents.length, design);
    unitSections.push(...condASections, ...condBSections);

    if (unitSections.length === 0) return;

    if (output.length > 0 && idx > 0) {
      output.push(createDividerSection(design.palette?.border || '#E2E8F0', '10px', '14px'));
    }

    output.push(...unitSections);
  });

  return output;
}

/**
 * Append numbered Footnotes, Abbreviations/Glossary, or References directly into the matching
 * named section of template.json while preserving its original bold lead-in prefix.
 */
function appendToNamedSection(
  sections,
  sectionName,
  itemsHtml,
  { accentColor, polishFooter = true, addTopDivider = false, footerBg = '#111827', fontFamily = FONT_STACK } = {}
) {
  const section = sections.find(
    (s) => s.attributes?.sectionName === sectionName || s.sectionName === sectionName
  );
  if (!section) return false;

  const col = section.children?.find((c) => c.tagName === 'mj-column');
  const textNode = col?.children?.find((el) => el.tagName === 'mj-text');
  if (!textNode) return false;

  if (polishFooter) {
    section.attributes = {
      ...section.attributes,
      'background-color': footerBg,
      'padding-top': addTopDivider ? '8px' : '14px',
      'padding-bottom': '10px',
      'padding-left': '0px',
      'padding-right': '0px',
      ...(addTopDivider ? { 'border-top': '1px solid #1F2937' } : {}),
    };
    textNode.attributes = {
      ...textNode.attributes,
      color: '#CBD5E1',
      'font-size': '11px',
      'line-height': '17px',
      'padding-top': '4px',
      'padding-bottom': '4px',
      'padding-left': '25px',
      'padding-right': '25px',
      'font-family': fontFamily,
    };
  }

  // Keep the exact existing lead-in prefix (e.g., "<div><b>Footnotes: </b></div>")
  const baseContent = String(textNode.content || '').trim();
  const baseWithDot =
    polishFooter && accentColor && baseContent.includes('<b>')
      ? baseContent.replace(
          '<b>',
          `<b style="color:#F8FAFC;"><span style="display:inline-block;width:6px;height:6px;border-radius:999px;background-color:${accentColor};margin-right:6px;vertical-align:middle;"></span>`
        )
      : baseContent;

  if (itemsHtml) {
    // Inject inline immediately after the lead-in prefix (inside its existing </div>)
    // so citations flow on the same line instead of breaking onto new lines.
    if (/<\/div>\s*$/i.test(baseWithDot)) {
      textNode.content = baseWithDot.replace(/<\/div>\s*$/i, `${itemsHtml}</div>`);
    } else {
      textNode.content = `${baseWithDot} ${itemsHtml}`;
    }
  } else {
    textNode.content = baseWithDot;
  }

  return true;
}

/**
 * Lightly enhance template.json's mj-head with clean superscript & card image CSS.
 */
function enhanceTemplateHead(ast) {
  const head = ast?.children?.find((c) => c.tagName === 'mj-head');
  if (!head || !Array.isArray(head.children)) return;

  head.children.push({
    tagName: 'mj-style',
    attributes: {},
    content: `
      sup { line-height: 0; vertical-align: super; font-size: 9px; }
      .eb-chart-img img { border-radius: 0 0 10px 10px !important; }
      .eb-component-b table td img { max-width: 100%; height: auto; }
      @media (max-width: 480px) {
        .eb-claims-section td, .eb-related-section td, .eb-reusable-section td {
          word-break: break-word;
        }
      }
    `,
  });
}

const BUILDER_ONLY_ATTRS = new Set(['sectionName', 'block_type', 'approved', 'approvedContentId']);

/**
 * Return a copy of an MJML AST with builder-only metadata attributes stripped
 * ONLY for clean standard MJML serialization/compilation (never mutates templateAst output).
 */
function stripBuilderOnlyAttrs(node) {
  if (!node || typeof node !== 'object') return node;
  const clone = { ...node };
  if (clone.attributes && typeof clone.attributes === 'object') {
    const cleanAttrs = {};
    for (const [k, v] of Object.entries(clone.attributes)) {
      if (BUILDER_ONLY_ATTRS.has(k)) continue;
      if (k === 'id' && (clone.tagName === 'mj-style' || clone.tagName === 'mj-image')) continue;
      cleanAttrs[k] = v;
    }
    clone.attributes = cleanAttrs;
  }
  if (Array.isArray(clone.children)) {
    clone.children = clone.children.map(stripBuilderOnlyAttrs);
  }
  return clone;
}

/**
 * Main entry point for template.json injection mode.
 * Splices generated native MJML AST sections immediately after `{{customText(60)}}`
 * and appends numbered Footnotes, Abbreviations/Glossary, and References into their existing sections.
 */
export function buildTemplatedEmail(templateAst, normalized, citations, design, options = {}) {
  const ast = structuredClone(templateAst);
  const container = getSectionsContainer(ast);
  const sections = container.children;
  const anchorToken = options.insertAfterToken || '{{customText(60)}}';
  const anchorIdx = findSalutationSectionIndex(sections, anchorToken);

  if (anchorIdx < 0) {
    throw new Error(`Could not find anchor token "${anchorToken}" in template.json.`);
  }

  // Build native MJML AST sections (no moduleName, no extra chrome)
  const injectedSections = buildModuleAstSections(normalized, citations, design, {
    maxHighlightCardsPerModule: options.maxHighlightCardsPerModule ?? 1,
  });

  // Append clean native CTA section when requested in the unified flow
  if (shouldRenderTemplateCta(options.cta)) {
    injectedSections.push(buildCtaAstSection(design, options.cta));
  }

  // Splice right AFTER the {{customText(60)}} salutation section
  sections.splice(anchorIdx + 1, 0, ...injectedSections);

  const tokens = getTemplateTokens(design, citations);
  const footerBg = design.palette?.footerBg || '#111827';

  // Append Footnotes inline -> sectionName: "Footnotes"
  const footnotesHtml = citations.footnotes
    .map(
      (fn) =>
        `<span data-eb-cite-row="footnote" style="color:#CBD5E1;font-size:11px;line-height:17px;">` +
        `<strong style="color:#F8FAFC;">${fn.index}.</strong> ${escapeHtml(fn.text).replace(/\s*\n\s*/g, ' ')}` +
        `</span>`
    )
    .join(' &nbsp;');

  appendToNamedSection(sections, 'Footnotes', footnotesHtml, {
    accentColor: citations.colors.footnote,
    polishFooter: options.polishTemplateFooter !== false,
    addTopDivider: false,
    footerBg,
    fontFamily: tokens.fontFamily,
  });

  // Append Abbreviations / Glossary inline -> sectionName: "Glossary"
  const glossaryHtml = citations.glossary
    .map(
      (g) =>
        `<span data-eb-cite-row="glossary" style="color:#CBD5E1;font-size:11px;line-height:17px;">` +
        `<strong style="color:#F8FAFC;">${escapeHtml(g.label)}.</strong> ${escapeHtml(g.text).replace(/\s*\n\s*/g, ' ')}` +
        `</span>`
    )
    .join('; ');

  appendToNamedSection(sections, 'Glossary', glossaryHtml, {
    accentColor: citations.colors.glossary,
    polishFooter: options.polishTemplateFooter !== false,
    addTopDivider: true,
    footerBg,
    fontFamily: tokens.fontFamily,
  });

  // Append References inline -> sectionName: "References"
  const referencesHtml = citations.references
    .map((ref) => {
      const label = escapeHtml(ref.name).replace(/\s*\n\s*/g, ' ');
      const linked = ref.url
        ? `<a href="${escapeHtml(ref.url)}" style="color:#E2E8F0;text-decoration:underline;">${label}</a>`
        : label;
      return (
        `<span data-eb-cite-row="reference" style="color:#CBD5E1;font-size:11px;line-height:17px;">` +
        `<strong style="color:#F8FAFC;">${ref.index}.</strong> ${linked}` +
        `</span>`
      );
    })
    .join(' &nbsp;');

  appendToNamedSection(sections, 'References', referencesHtml, {
    accentColor: citations.colors.reference,
    polishFooter: options.polishTemplateFooter !== false,
    addTopDivider: true,
    footerBg,
    fontFamily: tokens.fontFamily,
  });

  enhanceTemplateHead(ast);

  // Keep full builder metadata inside `templateAst`, while producing clean standard MJML for compile.
  const mjml = json2mjml(stripBuilderOnlyAttrs(ast));
  const compiled = mjml2html(mjml, {
    validationLevel: options.validationLevel || 'soft',
    keepComments: true,
    beautify: false,
  });

  return {
    templateAst: ast,
    mjml,
    html: compiled.html,
    mjmlErrors: compiled.errors || [],
  };
}
