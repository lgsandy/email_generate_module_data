import {
  mergeOptions,
  resolveTemplateInput,
  shouldRenderTemplateCta,
  DEFAULT_OPTIONS,
  CHART_CLASSIFICATIONS,
} from './config.js';
import {
  BrandDesignSchema,
  resolveBrandDesign,
  resolveBrandDesignInput,
  applyBrandDesignToDesign,
} from './brandDesign.js';
import { normalizeModules } from './normalizer.js';
import { buildCitations } from './citations.js';
import { generateDesignTokens, buildDefaultDesign, DesignSchema } from './ai/designDirector.js';
import { buildEmailMjml, injectSectionsIntoTemplateAst } from './mjml/builder.js';
import { buildTemplatedEmail, buildCtaAstSection } from './mjml/templateInjector.js';
import { auditEmailOutput } from './validator.js';

/**
 * Unified entry point: generate a modern, MLR-safe pharma MJML & HTML email
 * from an array of content modules with optional:
 *  - `brandDesign`: structured token object or JSON file path (colors, typography, radii, citation colors)
 *  - `cta`: `{ enabled, label, link, ... }` (also accepts legacy `buttonLabel` / `url`)
 *  - `template`: optional MJML JSON AST object or JSON file path (also accepts legacy `templateAst`)
 *
 * @param {Array<object>} rawModules Array of pharma module objects (e.g. moduleDataTest.json)
 * @param {object} [options] Optional unified configuration
 */
export async function generatePharmaEmail(rawModules, options = {}) {
  const baseOpts = mergeOptions(options);
  const [resolvedBrandDesign, resolvedTemplateAst] = await Promise.all([
    resolveBrandDesignInput(baseOpts.brandDesign),
    resolveTemplateInput(baseOpts.template),
  ]);

  const opts = {
    ...baseOpts,
    brandDesign: resolvedBrandDesign,
    template: resolvedTemplateAst,
    templateAst: resolvedTemplateAst,
  };

  const normalized = normalizeModules(rawModules, opts);
  const { design, source: designSource, warnings } = await generateDesignTokens(normalized, opts);

  if (opts.templateAst) {
    const citations = buildCitations(normalized, {
      superscriptMode: opts.superscriptMode,
      colors: design.citations,
    });
    const { templateAst, mjml, html, mjmlErrors } = buildTemplatedEmail(
      opts.templateAst,
      normalized,
      citations,
      design,
      opts
    );
    const auditReport = auditEmailOutput({
      mjml,
      html,
      mjmlErrors,
      normalized,
      citations,
      options: opts,
    });

    return {
      templateAst,
      mjml,
      html,
      design,
      designSource,
      normalized,
      citations,
      auditReport,
      warnings,
      mjmlErrors,
    };
  }

  const { mjml, html, mjmlErrors } = buildEmailMjml(normalized, design, opts);
  const auditReport = auditEmailOutput({ mjml, html, mjmlErrors, normalized, options: opts });

  return {
    mjml,
    html,
    design,
    designSource,
    normalized,
    auditReport,
    warnings,
    mjmlErrors,
  };
}

export {
  DEFAULT_OPTIONS,
  CHART_CLASSIFICATIONS,
  BrandDesignSchema,
  DesignSchema,
  resolveBrandDesign,
  resolveBrandDesignInput,
  applyBrandDesignToDesign,
  resolveTemplateInput,
  shouldRenderTemplateCta,
  normalizeModules,
  buildCitations,
  generateDesignTokens,
  buildDefaultDesign,
  buildEmailMjml,
  buildTemplatedEmail,
  buildCtaAstSection,
  injectSectionsIntoTemplateAst,
  auditEmailOutput,
};
