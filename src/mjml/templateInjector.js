import json2mjmlPkg from 'json2mjml';
import mjml2html from 'mjml';
import { formatClaimSuperscripts } from '../citations.js';
import { escapeHtml, formatVerbatimText, resolveClaimVariants } from './utils.js';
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

function createTextNode(content, attributes = {}) {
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
      'font-family': FONT_STACK,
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
  const resolvedVariants = resolveClaimVariants(claims, styleMap, { maxCards: maxHighlightCards });
  const moduleCardVariant = pickModuleCardVariant(moduleIndex);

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
      return renderKpiGridTable(group.items, palette);
    }
    const item = group.item;
    if (item.isMultilineList) {
      return renderStructuredListTable(item.matchText, item.supHtml, palette) || renderCleanBulletRow(item.bodyHtml, palette);
    }
    if (item.isHighlight) {
      return renderHighlightCard(item.bodyHtml, moduleCardVariant, palette);
    }
    return renderCleanBulletRow(item.bodyHtml, palette);
  });

  return createSectionNode(
    [
      createColumnNode([
        createTextNode(`<div data-eb-section="claims">${blocks.join('\n')}</div>`, {
          padding: '6px 25px 4px 25px',
          'font-size': '13.5px',
          'line-height': '20px',
          color: '#1E293B',
        }),
      ]),
    ],
    { 'css-class': 'eb-claims-section', 'background-color': '#FFFFFF' }
  );
}

/**
 * Render Related Claims as native MJML AST section (when non-empty).
 */
function buildRelatedClaimsAstSection(relatedClaims, citations, design) {
  if (!relatedClaims || relatedClaims.length === 0) return null;
  const { palette } = design;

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
          <td style="background-color:#F8FAFC;border:1px dashed #CBD5E1;border-radius:8px;padding:11px 15px;font-family:${FONT_STACK};font-size:13px;font-weight:500;line-height:1.52;color:#334155;">
            ${bodyHtml}
          </td>
        </tr>
      </table>`;
    })
    .join('\n');

  return createSectionNode(
    [
      createColumnNode([
        createTextNode(`<div data-eb-section="relatedClaims">${cards}</div>`, {
          padding: '4px 25px 4px 25px',
          'font-size': '13px',
          'line-height': '20px',
          color: '#334155',
        }),
      ]),
    ],
    { 'css-class': 'eb-related-section', 'background-color': '#FFFFFF' }
  );
}

/**
 * Render Reusable Texts as clean normal text paragraphs (no boxes, borders, or left accent bars).
 */
function buildReusableTextsAstSection(reusableTexts, design) {
  if (!reusableTexts || reusableTexts.length === 0) return null;
  const { palette } = design;

  const paragraphs = reusableTexts
    .map((rt, idx) => {
      const bodyHtml = formatVerbatimText(rt.matchText, { bulletColor: palette.accent });
      const marginBottom = idx === reusableTexts.length - 1 ? '4px' : '10px';
      return `<p style="margin:0 0 ${marginBottom} 0;font-family:${FONT_STACK};font-size:13.5px;font-weight:400;line-height:1.6;color:#334155;">${bodyHtml}</p>`;
    })
    .join('\n');

  return createSectionNode(
    [
      createColumnNode([
        createTextNode(`<div data-eb-section="reusableTexts">${paragraphs}</div>`, {
          padding: '10px 25px 8px 25px',
          'font-size': '13.5px',
          'line-height': '22px',
          color: '#334155',
        }),
      ]),
    ],
    { 'css-class': 'eb-reusable-section', 'background-color': '#FFFFFF' }
  );
}

/**
 * Render Condition A (Chart/Graphic) components:
 * Single-column layout: `components.title` FIRST, directly above `components.componentUrl` image.
 */
function buildConditionAAstSections(chartComponents) {
  if (!chartComponents || chartComponents.length === 0) return [];

  return chartComponents.map((comp) => {
    const titleHtml = comp.title ? formatVerbatimText(comp.title) : '';
    const children = [];

    if (titleHtml) {
      children.push(
        createTextNode(
          `<div data-eb-condition="A" style="border:1px solid #E2E8F0;border-bottom:none;border-radius:10px 10px 0 0;background-color:#F8FAFC;padding:12px 16px;font-family:${FONT_STACK};font-size:14px;font-weight:700;line-height:1.4;color:#0F172A;">${titleHtml}</div>`,
          { padding: '8px 25px 0px 25px' }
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
        border: '1px solid #E2E8F0',
        'border-radius': titleHtml ? '0 0 10px 10px' : '10px',
        padding: '0px 25px 12px 25px',
        'css-class': 'eb-chart-img',
      },
    });

    return createSectionNode([createColumnNode(children)], {
      'css-class': 'eb-component-a',
      'background-color': '#FFFFFF',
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
function buildConditionBAstSections(otherRows, totalOtherCount) {
  if (!otherRows || otherRows.length === 0) return [];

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
                `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:10px;">` +
                `<tr><td align="center" valign="middle" style="padding:${framePad};">` +
                `<img src="${escapeHtml(comp.componentUrl)}" alt="" style="display:block;width:100%;max-width:${maxImgW};height:auto;border:0;border-radius:6px;margin:0 auto;" />` +
                `</td></tr></table></div>`,
              { padding: `8px 25px ${isLast ? '16px' : '8px'} 25px`, align: 'center' }
            ),
          ]),
        ],
        { 'css-class': 'eb-component-b', 'background-color': '#FFFFFF' }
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
              `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:10px;">` +
              `<tr><td align="center" valign="middle" style="padding:12px;height:${tileHeight};">` +
              `<img src="${escapeHtml(comp.componentUrl)}" alt="" style="display:block;max-width:100%;max-height:118px;width:auto;height:auto;border:0;border-radius:6px;margin:0 auto;" width="${imgMaxW.replace('px', '')}" />` +
              `</td></tr></table></div>`,
            { padding: '7px', align: 'center' }
          ),
        ],
        colWidth,
        { 'vertical-align': 'middle' }
      )
    );

    return createSectionNode(columns, {
      'css-class': 'eb-component-b',
      'background-color': '#FFFFFF',
      padding: `0px 18px ${padBottom} 18px`,
    });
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

    const condASections = buildConditionAAstSections(unit.chartComponents);
    const condBSections = buildConditionBAstSections(unit.otherRows, unit.otherComponents.length);
    unitSections.push(...condASections, ...condBSections);

    if (unitSections.length === 0) return;

    if (output.length > 0 && idx > 0) {
      output.push(createDividerSection('#E2E8F0', '10px', '14px'));
    }

    output.push(...unitSections);
  });

  return output;
}

/**
 * Append numbered Footnotes, Abbreviations/Glossary, or References directly into the matching
 * named section of template.json while preserving its original bold lead-in prefix.
 */
function appendToNamedSection(sections, sectionName, itemsHtml, { accentColor, polishFooter = true, addTopDivider = false } = {}) {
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
      'background-color': '#111827',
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
      'font-family': FONT_STACK,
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
    textNode.content = `${baseWithDot}\n${itemsHtml}`;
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

  // Splice right AFTER the {{customText(60)}} salutation section
  sections.splice(anchorIdx + 1, 0, ...injectedSections);

  // Append Footnotes -> sectionName: "Footnotes"
  const footnotesHtml = citations.footnotes
    .map(
      (fn) =>
        `<div data-eb-cite-row="footnote" style="margin-top:5px;color:#CBD5E1;font-size:11px;line-height:17px;">` +
        `<strong style="color:#F8FAFC;">${fn.index}.</strong> ${escapeHtml(fn.text).replace(/\n/g, '<br/>')}` +
        `</div>`
    )
    .join('\n');

  appendToNamedSection(sections, 'Footnotes', footnotesHtml, {
    accentColor: citations.colors.footnote,
    polishFooter: options.polishTemplateFooter !== false,
    addTopDivider: false,
  });

  // Append Abbreviations / Glossary -> sectionName: "Glossary"
  const glossaryHtml = citations.glossary
    .map(
      (g) =>
        `<div data-eb-cite-row="glossary" style="margin-top:4px;color:#CBD5E1;font-size:11px;line-height:17px;">` +
        `<strong style="color:#F8FAFC;">${escapeHtml(g.label)}.</strong> ${escapeHtml(g.text)}` +
        `</div>`
    )
    .join('\n');

  appendToNamedSection(sections, 'Glossary', glossaryHtml, {
    accentColor: citations.colors.glossary,
    polishFooter: options.polishTemplateFooter !== false,
    addTopDivider: true,
  });

  // Append References -> sectionName: "References"
  const referencesHtml = citations.references
    .map((ref) => {
      const label = escapeHtml(ref.name);
      const linked = ref.url
        ? `<a href="${escapeHtml(ref.url)}" style="color:#E2E8F0;text-decoration:underline;">${label}</a>`
        : label;
      return (
        `<div data-eb-cite-row="reference" style="margin-top:5px;color:#CBD5E1;font-size:11px;line-height:17px;">` +
        `<strong style="color:#F8FAFC;">${ref.index}.</strong> ${linked}` +
        `</div>`
      );
    })
    .join('\n');

  appendToNamedSection(sections, 'References', referencesHtml, {
    accentColor: citations.colors.reference,
    polishFooter: options.polishTemplateFooter !== false,
    addTopDivider: true,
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
