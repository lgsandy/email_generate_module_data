import { escapeHtml, formatVerbatimText, getReadableTextColor, isDarkColor, resolveClaimVariants } from './utils.js';
import {
  groupPatternClaims,
  pickModuleCardVariant,
  renderCleanBulletRow,
  renderHighlightCard,
  renderKpiGridTable,
  renderStructuredListTable,
} from './designBlocks.js';

const FONT_STACK = "'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Helvetica, Arial, sans-serif";

/**
 * Helper to create a compact uppercase section header eyebrow with an accent dot.
 */
function getDesignTokens(design = {}) {
  return {
    fontFamily: design.typography?.fontFamily || FONT_STACK,
    baseFontSize: design.typography?.baseFontSize || '14px',
    cardRadius: design.radius?.card || '16px',
    buttonRadius: design.radius?.button || '999px',
    imageRadius: design.radius?.image || '10px',
    citationColors: design.citations || {},
    preferredCardVariant: design.componentStyles?.highlightCardVariant || null,
  };
}

function renderSectionHeading(label, palette, accentColor = null, fontStack = FONT_STACK) {
  const color = accentColor || palette.accent;
  return `
    <mj-text padding="4px 0 12px 0" font-family="${fontStack}" font-size="11px" font-weight="700" letter-spacing="1.2px" color="${palette.primary}">
      <span style="display:inline-block;width:8px;height:8px;border-radius:999px;background-color:${color};margin-right:8px;vertical-align:middle;"></span>
      <span style="vertical-align:middle;text-transform:uppercase;">${escapeHtml(label)}</span>
    </mj-text>`;
}

/**
 * Hero Header Wrapper (modern navy-to-teal gradient with solid Outlook fallback).
 */
export function renderHeroWrapper(design, meta) {
  const { palette } = design;
  const tokens = getDesignTokens(design);
  const metaPills = [meta.productName, meta.countryName, meta.topics?.[0]]
    .filter(Boolean)
    .slice(0, 3)
    .map(
      (pill) =>
        `<span style="display:inline-block;margin:0 6px 6px 0;padding:4px 10px;border-radius:999px;background-color:rgba(255,255,255,0.14);border:1px solid rgba(255,255,255,0.22);color:#FFFFFF;font-size:11px;font-weight:600;letter-spacing:0.2px;">${escapeHtml(pill)}</span>`
    )
    .join('');

  return `
  <!-- SECTION:hero -->
  <mj-wrapper css-class="card-shell hero-shell" padding="0" background-color="${palette.primaryDark}" border-radius="${tokens.cardRadius}">
    <mj-section padding="0" background-color="${palette.accent}">
      <mj-column width="100%" padding="0">
        <mj-spacer height="4px" padding="0" />
      </mj-column>
    </mj-section>
    <mj-section css-class="hero-gradient" padding="32px 30px 26px 30px" background-color="${palette.primaryDark}">
      <mj-column width="100%" padding="0">
        <mj-text padding="0 0 14px 0" font-family="${tokens.fontFamily}">
          <span style="display:inline-block;padding:5px 12px;border-radius:999px;background-color:rgba(255,255,255,0.14);border:1px solid rgba(255,255,255,0.28);color:#E0F2FE;font-size:10px;font-weight:700;letter-spacing:1.3px;text-transform:uppercase;">
            ${escapeHtml(design.heroEyebrow)}
          </span>
        </mj-text>
        <mj-text padding="0 0 12px 0" font-family="${tokens.fontFamily}" font-size="28px" font-weight="800" line-height="1.2" letter-spacing="-0.4px" color="#FFFFFF">
          ${escapeHtml(design.heroHeadline)}
        </mj-text>
        <mj-text padding="0 0 18px 0" font-family="${tokens.fontFamily}" font-size="14px" font-weight="400" line-height="1.55" color="#E2E8F0">
          ${escapeHtml(design.heroSubtitle)}
        </mj-text>
        <mj-text padding="0" font-family="${tokens.fontFamily}">
          ${metaPills}
        </mj-text>
      </mj-column>
    </mj-section>
  </mj-wrapper>`;
}

/**
 * Spacer between top-level card wrappers.
 */
export function renderCardGap(height = '18px') {
  return `
  <mj-section padding="0">
    <mj-column width="100%" padding="0">
      <mj-spacer height="${height}" padding="0" />
    </mj-column>
  </mj-section>`;
}

/**
 * Optional module header band at the top of each module card.
 */
export function renderModuleHeaderSection(mod, design, displayIndex) {
  const { palette } = design;
  const tokens = getDesignTokens(design);
  const codeBadge = mod.moduleDamName || mod.nextUniqueModuleCode || `M${displayIndex + 1}`;
  const topicText = mod.topicName ? `${mod.topicName}` : '';
  const audienceText = mod.audienceName ? `${mod.audienceName}` : '';

  const tags = [topicText, audienceText]
    .filter(Boolean)
    .map(
      (tag) =>
        `<span style="display:inline-block;padding:3px 9px;border-radius:999px;background-color:${palette.accentSoft};color:${palette.primary};font-size:10px;font-weight:700;letter-spacing:0.4px;margin-left:6px;">${escapeHtml(tag)}</span>`
    )
    .join('');

  return `
    <mj-section padding="0" background-color="${palette.cardBg}" border-bottom="1px solid ${palette.border}">
      <mj-column width="100%" padding="16px 26px 14px 26px">
        <mj-text padding="0" font-family="${tokens.fontFamily}" line-height="1.3">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td align="left" valign="middle">
                <span style="display:inline-block;padding:3px 8px;border-radius:6px;background-color:${palette.primaryDark};color:#FFFFFF;font-size:10px;font-weight:700;letter-spacing:0.6px;margin-right:8px;vertical-align:middle;">
                  ${escapeHtml(String(displayIndex + 1).padStart(2, '0'))}
                </span>
                <span style="font-size:15px;font-weight:700;color:${palette.primaryDark};vertical-align:middle;">
                  ${escapeHtml(mod.moduleName)}
                </span>
                <span style="font-size:11px;font-weight:500;color:${palette.textMuted};margin-left:6px;vertical-align:middle;">
                  ${escapeHtml(codeBadge)}
                </span>
              </td>
              <td align="right" valign="middle" style="white-space:nowrap;">
                ${tags}
              </td>
            </tr>
          </table>
        </mj-text>
      </mj-column>
    </mj-section>`;
}

/**
 * 1. CLAIMS SECTION — Strictly verbatim matchText values styled with visual hierarchy variants.
 */
export function renderClaimsSection(
  claims,
  design,
  label,
  { maxHighlightCards = 1, moduleIndex = 0 } = {}
) {
  if (!claims || claims.length === 0) return '';
  const { palette } = design;
  const tokens = getDesignTokens(design);
  const styleMap = new Map((design.claimStyles || []).map((s) => [s.claimId, s.variant]));
  const resolvedVariants = resolveClaimVariants(claims, styleMap, { maxCards: maxHighlightCards });
  const moduleCardVariant = pickModuleCardVariant(moduleIndex, tokens.preferredCardVariant);

  const prepared = claims.map((claim) => {
    const variant = resolvedVariants.get(claim.id) || 'clean-item';
    const raw = String(claim.matchText ?? '').replace(/\r\n/g, '\n').trim();
    const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
    const isMultilineList = lines.length >= 3 && lines[0].endsWith(':');
    const isHighlight = variant !== 'clean-item' && !isMultilineList;

    return {
      claim,
      matchText: claim.matchText,
      isHighlight,
      isMultilineList,
      bodyHtml: formatVerbatimText(claim.matchText, { bulletColor: palette.accent }),
    };
  });

  const claimCards = groupPatternClaims(prepared)
    .map((group) => {
      if (group.type === 'kpi-grid') return renderKpiGridTable(group.items, palette, tokens);
      const item = group.item;
      if (item.isMultilineList) {
        return renderStructuredListTable(item.matchText, '', palette, tokens) || renderCleanBulletRow(item.bodyHtml, palette, tokens);
      }
      if (item.isHighlight) return renderHighlightCard(item.bodyHtml, moduleCardVariant, palette, tokens);
      return renderCleanBulletRow(item.bodyHtml, palette, tokens);
    })
    .join('\n');

  return `
    <!-- SECTION:claims -->
    <mj-section padding="22px 26px 8px 26px" background-color="${palette.cardBg}">
      <mj-column width="100%" padding="0">
        ${renderSectionHeading(label, palette, palette.accent, tokens.fontFamily)}
        <mj-text padding="0" font-family="${tokens.fontFamily}">
          ${claimCards}
        </mj-text>
      </mj-column>
    </mj-section>`;
}

/**
 * 2. RELATED CLAIMS SECTION — Strictly verbatim matchText values from relatedClaims.
 */
export function renderRelatedClaimsSection(relatedClaims, design, label) {
  if (!relatedClaims || relatedClaims.length === 0) return '';
  const { palette } = design;
  const tokens = getDesignTokens(design);

  const itemsHtml = relatedClaims
    .map((rc) => {
      const formattedText = formatVerbatimText(rc.matchText, { bulletColor: palette.primary });
      return `
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:8px;">
          <tr>
            <td style="background-color:#F8FAFC;border:1px dashed ${palette.border};border-radius:${tokens.imageRadius};padding:12px 15px;font-family:${tokens.fontFamily};font-size:13.5px;font-weight:500;line-height:1.52;color:${palette.textPrimary};">
              ${formattedText}
            </td>
          </tr>
        </table>`;
    })
    .join('\n');

  return `
    <!-- SECTION:relatedClaims -->
    <mj-section padding="12px 26px 8px 26px" background-color="${palette.cardBg}">
      <mj-column width="100%" padding="0">
        ${renderSectionHeading(label, palette, palette.primary, tokens.fontFamily)}
        <mj-text padding="0" font-family="${tokens.fontFamily}">
          ${itemsHtml}
        </mj-text>
      </mj-column>
    </mj-section>`;
}

/**
 * 3. REUSABLE TEXTS SECTION — Clean normal text paragraphs (no boxes, borders, or left accent bars).
 */
export function renderReusableTextsSection(reusableTexts, design, label) {
  if (!reusableTexts || reusableTexts.length === 0) return '';
  const { palette } = design;
  const tokens = getDesignTokens(design);

  const itemsHtml = reusableTexts
    .map((item, idx) => {
      const formattedText = formatVerbatimText(item.matchText, { bulletColor: palette.accent });
      const marginBottom = idx === reusableTexts.length - 1 ? '2px' : '10px';
      return `<p style="margin:0 0 ${marginBottom} 0;font-family:${tokens.fontFamily};font-size:13.5px;font-weight:400;line-height:1.6;color:${palette.textPrimary};">${formattedText}</p>`;
    })
    .join('\n');

  return `
    <!-- SECTION:reusableTexts -->
    <mj-section padding="12px 26px 8px 26px" background-color="${palette.cardBg}">
      <mj-column width="100%" padding="0">
        ${renderSectionHeading(label, palette, palette.accent, tokens.fontFamily)}
        <mj-text padding="0" font-family="${tokens.fontFamily}">
          ${itemsHtml}
        </mj-text>
      </mj-column>
    </mj-section>`;
}

/**
 * 4A. CONDITION A — Chart / Graphic Classifications
 * Single-column layout: `components.title` FIRST, then `components.componentUrl` image directly below.
 */
function renderConditionACharts(chartComponents, design, label) {
  if (!chartComponents || chartComponents.length === 0) return '';
  const { palette } = design;
  const tokens = getDesignTokens(design);

  const chartBlocks = chartComponents
    .map((comp) => {
      const titleHtml = comp.title ? formatVerbatimText(comp.title) : '';
      const badgeLabel = escapeHtml(comp.classification || 'Data Chart');
      return `
      <!-- COMPONENT_CONDITION:A -->
      <mj-text padding="0" font-family="${tokens.fontFamily}">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${palette.border};border-bottom:none;border-radius:${tokens.imageRadius} ${tokens.imageRadius} 0 0;background-color:#F8FAFC;">
          <tr>
            <td style="padding:14px 18px 12px 18px;">
              <div style="margin-bottom:6px;">
                <span style="display:inline-block;padding:2px 8px;border-radius:999px;background-color:${palette.accentSoft};color:${palette.primary};font-size:10px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;">${badgeLabel}</span>
              </div>
              <div style="font-family:${tokens.fontFamily};font-size:14.5px;font-weight:700;line-height:1.4;color:${palette.primaryDark};">
                ${titleHtml}
              </div>
            </td>
          </tr>
        </table>
      </mj-text>
      <mj-image
        src="${escapeHtml(comp.componentUrl)}"
        alt="${escapeHtml(comp.title || comp.componentName || 'Chart')}"
        width="552px"
        fluid-on-mobile="true"
        padding="0 0 14px 0"
        align="center"
        border="1px solid ${palette.border}"
        border-radius="0 0 ${tokens.imageRadius} ${tokens.imageRadius}"
        css-class="chart-img"
      />`;
    })
    .join('\n');

  return `
    <mj-section padding="14px 26px 8px 26px" background-color="${palette.cardBg}">
      <mj-column width="100%" padding="0">
        ${renderSectionHeading(label, palette, palette.primary, tokens.fontFamily)}
        ${chartBlocks}
      </mj-column>
    </mj-section>`;
}

/**
 * 4B. CONDITION B — All Other Classifications
 * NO title displayed.
 * Layout rules:
 *  - length === 1: 1-column centered
 *  - length === 2: 2 equal columns (50% / 50%)
 *  - length === 3: 3 equal columns (33.33% x 3)
 *  - length >= 4: max 3 columns per row, wrapping remaining items onto next row
 */
function renderConditionBGallery(otherRows, otherCount, design, label) {
  if (!otherRows || otherRows.length === 0) return '';
  const { palette } = design;
  const tokens = getDesignTokens(design);

  const headingSection = `
    <mj-section padding="12px 26px 4px 26px" background-color="${palette.cardBg}">
      <mj-column width="100%" padding="0">
        ${renderSectionHeading(label, palette, palette.accent, tokens.fontFamily)}
      </mj-column>
    </mj-section>`;

  const rowSections = otherRows
    .map((row, rowIndex) => {
      const isLastRow = rowIndex === otherRows.length - 1;
      const bottomPad = isLastRow ? '22px' : '12px';

      // Single item (either total === 1 OR last wrapping row of length === 1)
      if (row.items.length === 1) {
        const comp = row.items[0];
        const imgWidth = otherCount === 1 ? '440px' : '180px';
        const framePad = otherCount === 1 ? '10px' : '12px';
        return `
    <!-- COMPONENT_CONDITION:B row=${rowIndex} cols=1 -->
    <mj-section padding="4px 26px ${bottomPad} 26px" background-color="${palette.cardBg}">
      <mj-column width="100%" padding="0">
        <mj-text align="center" padding="0">
          <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;background-color:#FFFFFF;border:1px solid ${palette.border};border-radius:12px;">
            <tr>
              <td align="center" valign="middle" style="padding:${framePad};">
                <img src="${escapeHtml(comp.componentUrl)}" alt="${escapeHtml(comp.classification || 'Visual')}" style="display:block;width:100%;max-width:${imgWidth};height:auto;border:0;border-radius:8px;margin:0 auto;" />
              </td>
            </tr>
          </table>
        </mj-text>
      </mj-column>
    </mj-section>`;
      }

      // 2 equal columns or 3 equal columns
      const colWidth = row.items.length === 2 ? '50%' : '33.3333%';
      const imgMaxWidth = row.items.length === 2 ? '248px' : '156px';
      const columnsMarkup = row.items
        .map((comp) => {
          return `
        <mj-column width="${colWidth}" padding="7px" vertical-align="middle">
          <mj-text align="center" padding="0">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FFFFFF;border:1px solid ${palette.border};border-radius:12px;">
              <tr>
                <td align="center" valign="middle" style="padding:12px;height:140px;">
                  <img src="${escapeHtml(comp.componentUrl)}" alt="${escapeHtml(comp.classification || 'Visual')}" style="display:block;max-width:100%;max-height:130px;width:auto;height:auto;border:0;border-radius:6px;margin:0 auto;" width="${imgMaxWidth.replace('px', '')}" />
                </td>
              </tr>
            </table>
          </mj-text>
        </mj-column>`;
        })
        .join('\n');

      return `
    <!-- COMPONENT_CONDITION:B row=${rowIndex} cols=${row.items.length} -->
    <mj-section padding="0 19px ${isLastRow ? '22px' : '0px'} 19px" background-color="${palette.cardBg}">
      ${columnsMarkup}
    </mj-section>`;
    })
    .join('\n');

  return `${headingSection}\n${rowSections}`;
}

/**
 * 4. COMPONENTS SECTION — Condition A first (single-column with title above image),
 * then Condition B gallery grid (no titles, 1/2/3/max-3-per-row).
 */
export function renderComponentsSection(chartComponents, otherRows, otherCount, design, labels) {
  const chartsHtml = renderConditionACharts(chartComponents, design, labels.charts);
  const galleryHtml = renderConditionBGallery(otherRows, otherCount, design, labels.gallery);
  if (!chartsHtml && !galleryHtml) return '';
  return `
    <!-- SECTION:components -->
    ${chartsHtml}
    ${galleryHtml}`;
}

/**
 * Ensure bottom padding exists inside a module card when it has no Condition B gallery rows.
 */
export function renderCardBottomPadding(hasGallery, palette) {
  if (hasGallery) return '';
  return `
    <mj-section padding="0" background-color="${palette.cardBg}">
      <mj-column width="100%" padding="0">
        <mj-spacer height="18px" padding="0" />
      </mj-column>
    </mj-section>`;
}

/**
 * Full Module Card Wrapper strictly enforcing:
 *   1. Claims -> 2. Related Claims -> 3. Reusable Texts -> 4. Components
 */
export function renderModuleCard(mod, design, { showHeader = true, displayIndex = 0, maxHighlightCards = 1 } = {}) {
  const { palette, sectionLabels } = design;
  const headerHtml = showHeader ? renderModuleHeaderSection(mod, design, displayIndex) : '';
  const claimsHtml = renderClaimsSection(mod.claims, design, sectionLabels.claims, {
    maxHighlightCards,
    moduleIndex: displayIndex,
  });
  const relatedHtml = renderRelatedClaimsSection(
    mod.relatedClaims,
    design,
    sectionLabels.relatedClaims
  );
  const reusableHtml = renderReusableTextsSection(
    mod.reusableTexts,
    design,
    sectionLabels.reusableTexts
  );
  const componentsHtml = renderComponentsSection(
    mod.chartComponents,
    mod.otherRows,
    mod.otherComponents.length,
    design,
    sectionLabels
  );

  if (!claimsHtml && !relatedHtml && !reusableHtml && !componentsHtml) return '';

  const hasGallery = mod.otherRows && mod.otherRows.length > 0;
  const tokens = getDesignTokens(design);
  return `
  <!-- MODULE:${escapeHtml(mod.moduleId)} -->
  <mj-wrapper css-class="card-shell module-shell" padding="0" background-color="${palette.cardBg}" border="1px solid ${palette.border}" border-radius="${tokens.cardRadius}">
    ${headerHtml}
    ${claimsHtml}
    ${relatedHtml}
    ${reusableHtml}
    ${componentsHtml}
    ${renderCardBottomPadding(hasGallery, palette)}
  </mj-wrapper>`;
}

/**
 * 5. FINAL CTA SECTION — Rendered strictly AFTER all module data and BEFORE compliance footer.
 */
export function renderCtaWrapper(design, ctaOptions = {}) {
  if (ctaOptions.enabled === false) return '';
  const { palette } = design;
  const tokens = getDesignTokens(design);
  const cta = {
    eyebrow: ctaOptions.eyebrow || design.cta.eyebrow,
    headline: ctaOptions.headline || design.cta.headline,
    description: ctaOptions.description || design.cta.description,
    buttonLabel: ctaOptions.label || ctaOptions.buttonLabel || design.cta.buttonLabel,
    secondaryNote:
      ctaOptions.secondaryNote !== undefined && ctaOptions.secondaryNote !== null
        ? ctaOptions.secondaryNote
        : design.cta.secondaryNote,
    url: ctaOptions.link || ctaOptions.url || 'https://www.gileadmedicalinformation.com/',
  };

  return `
  <!-- SECTION:cta -->
  <mj-wrapper css-class="card-shell cta-shell" padding="0" background-color="${palette.primaryDark}" border-radius="${tokens.cardRadius}">
    <mj-section padding="0" background-color="${palette.accent}">
      <mj-column width="100%" padding="0">
        <mj-spacer height="4px" padding="0" />
      </mj-column>
    </mj-section>
    <mj-section css-class="cta-gradient" padding="34px 32px 32px 32px" background-color="${palette.primaryDark}">
      <mj-column width="100%" padding="0">
        <mj-text align="center" padding="0 0 12px 0" font-family="${tokens.fontFamily}">
          <span style="display:inline-block;padding:4px 12px;border-radius:999px;background-color:rgba(255,255,255,0.14);border:1px solid rgba(255,255,255,0.28);color:#CCFBF1;font-size:10px;font-weight:700;letter-spacing:1.3px;text-transform:uppercase;">
            ${escapeHtml(cta.eyebrow)}
          </span>
        </mj-text>
        <mj-text align="center" padding="0 0 10px 0" font-family="${tokens.fontFamily}" font-size="23px" font-weight="800" line-height="1.25" letter-spacing="-0.3px" color="#FFFFFF">
          ${escapeHtml(cta.headline)}
        </mj-text>
        <mj-text align="center" padding="0 16px 22px 16px" font-family="${tokens.fontFamily}" font-size="14px" font-weight="400" line-height="1.55" color="#E2E8F0">
          ${escapeHtml(cta.description)}
        </mj-text>
        <mj-button
          href="${escapeHtml(cta.url)}"
          background-color="${palette.accent}"
          color="${getReadableTextColor(palette.accent, '#FFFFFF', '#0F172A')}"
          font-family="${tokens.fontFamily}"
          font-size="14.5px"
          font-weight="700"
          border-radius="${tokens.buttonRadius}"
          inner-padding="14px 34px"
          padding="0 0 14px 0"
          css-class="cta-button"
        >
          ${escapeHtml(cta.buttonLabel)} &rarr;
        </mj-button>
        ${
          cta.secondaryNote
            ? `<mj-text align="center" padding="0" font-family="${tokens.fontFamily}" font-size="11.5px" font-weight="400" line-height="1.4" color="#CBD5E1">${escapeHtml(cta.secondaryNote)}</mj-text>`
            : ''
        }
      </mj-column>
    </mj-section>
  </mj-wrapper>`;
}

/**
 * Optional Scientific Compliance Drawer (Abbreviations, Footnotes, References).
 */
export function renderComplianceWrapper(compliance, design) {
  if (!compliance) return '';
  const hasAbbrev = compliance.abbreviations?.length > 0;
  const hasFootnotes = compliance.footnotes?.length > 0;
  const hasRefs = compliance.references?.length > 0;
  if (!hasAbbrev && !hasFootnotes && !hasRefs) return '';

  const { palette, sectionLabels } = design;
  const tokens = getDesignTokens(design);
  const darkFooter = isDarkColor(palette.footerBg);
  const headingColor = darkFooter ? palette.accent : palette.primary;
  const bodyColor = darkFooter ? '#CBD5E1' : '#334155';
  const linkColor = darkFooter ? '#F1F5F9' : palette.primaryDark;
  const dividerColor = darkFooter ? 'rgba(255,255,255,0.12)' : palette.border;
  const blocks = [];

  if (hasAbbrev) {
    blocks.push(`
      <div style="margin-bottom:14px;">
        <div style="font-size:10px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${headingColor};margin-bottom:5px;">
          ${escapeHtml(sectionLabels.abbreviations)}
        </div>
        <div style="font-size:11px;line-height:1.55;color:${bodyColor};">
          ${escapeHtml(compliance.abbreviations.join(' '))}
        </div>
      </div>`);
  }

  if (hasFootnotes) {
    const footnoteItems = compliance.footnotes
      .map((fn) => `<span>${escapeHtml(fn).replace(/\s*\n\s*/g, ' ')}</span>`)
      .join(' &nbsp;');
    blocks.push(`
      <div style="margin-bottom:14px;padding-top:12px;border-top:1px solid ${dividerColor};font-size:10.5px;line-height:1.5;color:${bodyColor};">
        <span style="font-size:10px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${headingColor};margin-right:6px;">
          ${escapeHtml(sectionLabels.footnotes)}:
        </span>${footnoteItems}
      </div>`);
  }

  if (hasRefs) {
    const refItems = compliance.references
      .map((ref, idx) => {
        const text = escapeHtml(ref.name).replace(/\s*\n\s*/g, ' ');
        const linked = ref.url
          ? `<a href="${escapeHtml(ref.url)}" style="color:${linkColor};text-decoration:underline;">${text}</a>`
          : text;
        return `<span><strong>${idx + 1}.</strong> ${linked}</span>`;
      })
      .join(' &nbsp;');
    blocks.push(`
      <div style="padding-top:12px;border-top:1px solid ${dividerColor};font-size:10.5px;line-height:1.45;color:${bodyColor};">
        <span style="font-size:10px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${headingColor};margin-right:6px;">
          ${escapeHtml(sectionLabels.references)}:
        </span>${refItems}
      </div>`);
  }

  const borderAttr = darkFooter ? '' : ` border="1px solid ${palette.border}"`;
  return `
  <!-- SECTION:compliance -->
  <mj-wrapper css-class="card-shell compliance-shell" padding="0" background-color="${palette.footerBg}"${borderAttr} border-radius="${tokens.cardRadius}">
    <mj-section padding="22px 26px" background-color="${palette.footerBg}">
      <mj-column width="100%" padding="0">
        <mj-text padding="0" font-family="${tokens.fontFamily}">
          ${blocks.join('\n')}
        </mj-text>
      </mj-column>
    </mj-section>
  </mj-wrapper>`;
}

/**
 * Clean minimal legal & unsubscribe footer.
 */
export function renderLegalFooter(design, meta) {
  const { palette } = design;
  const tokens = getDesignTokens(design);
  const es = meta.isSpanish;
  const year = new Date().getFullYear();

  return `
  <!-- SECTION:footer -->
  <mj-section padding="18px 24px 32px 24px">
    <mj-column width="100%" padding="0">
      <mj-text align="center" font-family="${tokens.fontFamily}" font-size="11px" line-height="1.6" color="${palette.textMuted}">
        ${
          es
            ? `Información destinada a profesionales sanitarios${meta.countryName ? ` en ${escapeHtml(meta.countryName)}` : ''}.<br/>Preferencias de comunicación &nbsp;|&nbsp; Política de privacidad &nbsp;|&nbsp; Darse de baja`
            : `Scientific information intended for healthcare professionals${meta.countryName ? ` in ${escapeHtml(meta.countryName)}` : ''}.<br/>Communication Preferences &nbsp;|&nbsp; Privacy Statement &nbsp;|&nbsp; Unsubscribe`
        }
        <br/><span style="color:#94A3B8;">&copy; ${year} ${escapeHtml(meta.productName)}. ${es ? 'Todos los derechos reservados.' : 'All rights reserved.'}</span>
      </mj-text>
    </mj-column>
  </mj-section>`;
}
