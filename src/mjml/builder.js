import mjml2html from 'mjml';
import json2mjmlPkg from 'json2mjml';
import { mergeOptions } from '../config.js';

const json2mjml = typeof json2mjmlPkg === 'function' ? json2mjmlPkg : json2mjmlPkg.default;
import { escapeHtml } from './utils.js';
import {
  renderCardGap,
  renderComplianceWrapper,
  renderCtaWrapper,
  renderHeroWrapper,
  renderLegalFooter,
  renderModuleCard,
} from './components.js';

const FONT_STACK = "'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Helvetica, Arial, sans-serif";

/**
 * Build the complete MJML document string and compile to responsive HTML.
 */
export function buildEmailMjml(normalized, design, options = {}) {
  const opts = mergeOptions(options);
  const { palette } = design;
  const fontStack = design.typography?.fontFamily || FONT_STACK;
  const baseFontSize = design.typography?.baseFontSize || '14px';
  const cardRadius = design.radius?.card || '16px';
  const imageRadius = design.radius?.image || '12px';

  const moduleWrappers = [];
  if (opts.mode === 'merged') {
    const mergedMod = {
      moduleId: 'merged',
      moduleName: normalized.meta.productName || 'Clinical Overview',
      moduleDamName: null,
      topicName: normalized.meta.topics[0] || null,
      audienceName: normalized.meta.audienceName || null,
      ...normalized.merged,
    };
    const rendered = renderModuleCard(mergedMod, design, {
      showHeader: false,
      displayIndex: 0,
      maxHighlightCards: opts.maxHighlightCardsPerModule,
    });
    if (rendered) moduleWrappers.push(rendered);
  } else {
    normalized.modules.forEach((mod, idx) => {
      const rendered = renderModuleCard(mod, design, {
        showHeader: opts.includeModuleHeaders,
        displayIndex: idx,
        maxHighlightCards: opts.maxHighlightCardsPerModule,
      });
      if (rendered) moduleWrappers.push(rendered);
    });
  }

  const bodyBlocks = [
    renderHeroWrapper(design, normalized.meta),
    ...moduleWrappers.flatMap((block) => [renderCardGap('18px'), block]),
  ];

  // Final CTA section strictly after all module data.
  const ctaBlock = renderCtaWrapper(design, opts.cta);
  if (ctaBlock) {
    bodyBlocks.push(renderCardGap('20px'), ctaBlock);
  }

  // Optional scientific compliance drawer (abbreviations, footnotes, references).
  if (opts.includeComplianceFooter) {
    const complianceBlock = renderComplianceWrapper(normalized.compliance, design);
    if (complianceBlock) {
      bodyBlocks.push(renderCardGap('18px'), complianceBlock);
    }
  }

  if (opts.includeLegalFooter) {
    bodyBlocks.push(renderLegalFooter(design, normalized.meta));
  }

  const mjml = `<mjml lang="${normalized.meta.isSpanish ? 'es' : 'en'}">
  <mj-head>
    <mj-title>${escapeHtml(design.heroHeadline)}</mj-title>
    <mj-preview>${escapeHtml(design.preheader)}</mj-preview>
    <mj-attributes>
      <mj-all font-family="${fontStack}" />
      <mj-text padding="0" color="${palette.textPrimary}" font-size="${baseFontSize}" line-height="1.5" />
    </mj-attributes>
    <mj-style inline="inline">
      .card-shell { border-radius: ${cardRadius}; overflow: hidden; }
      .chart-img img { border-radius: 0 0 ${imageRadius} ${imageRadius} !important; }
    </mj-style>
    <mj-style>
      body {
        margin: 0 !important;
        padding: 0 !important;
        background-color: ${palette.canvasBg} !important;
        -webkit-font-smoothing: antialiased;
      }
      .card-shell > table {
        border-radius: ${cardRadius} !important;
        overflow: hidden !important;
        box-shadow: 0 10px 30px rgba(15, 23, 42, 0.06) !important;
      }
      .hero-gradient > table {
        background: linear-gradient(135deg, ${palette.primaryDark} 0%, ${palette.primary} 68%, ${palette.accent} 100%) !important;
      }
      .cta-gradient > table {
        background: linear-gradient(135deg, ${palette.primaryDark} 0%, ${palette.primary} 100%) !important;
      }
      .cta-button a:hover {
        opacity: 0.92 !important;
      }
      a { color: ${palette.accent}; }
      @media only screen and (max-width: 480px) {
        .card-shell > table {
          border-radius: 12px !important;
        }
        .mobile-pad {
          padding-left: 16px !important;
          padding-right: 16px !important;
        }
      }
    </mj-style>
  </mj-head>
  <mj-body background-color="${palette.canvasBg}" width="${opts.maxWidth}">
    <mj-section padding="0">
      <mj-column width="100%" padding="0">
        <mj-spacer height="22px" padding="0" />
      </mj-column>
    </mj-section>
    ${bodyBlocks.join('\n')}
  </mj-body>
</mjml>`;

  const compiled = mjml2html(mjml, {
    validationLevel: opts.validationLevel || 'soft',
    keepComments: true,
    beautify: false,
  });

  return {
    mjml,
    html: compiled.html,
    mjmlErrors: compiled.errors || [],
  };
}

/**
 * Optional adapter to splice generated MJML sections into an existing MJML JSON AST
 * (such as template.json with sectionName="Footnotes" / "Glossary" / "References").
 */
export function injectSectionsIntoTemplateAst(templateAst, mjmlRawSectionsHtml, options = {}) {
  const cloned = structuredClone(templateAst);
  const body = cloned.children?.find((c) => c.tagName === 'mj-body');
  const wrapper = body?.children?.find((c) => c.tagName === 'mj-wrapper') || body;
  if (!wrapper || !Array.isArray(wrapper.children)) {
    throw new Error('Invalid template AST: missing mj-body or mj-wrapper.');
  }

  const targetSectionName = options.insertBeforeSectionName || 'Footnotes';
  const insertIdx = wrapper.children.findIndex(
    (s) => s.attributes?.sectionName === targetSectionName
  );

  const rawNode = {
    tagName: 'mj-raw',
    attributes: {},
    content: mjmlRawSectionsHtml,
  };

  if (insertIdx >= 0) {
    wrapper.children.splice(insertIdx, 0, rawNode);
  } else {
    wrapper.children.push(rawNode);
  }

  return json2mjml(cloned);
}
