import { mergeOptions, DEFAULT_OPTIONS, CHART_CLASSIFICATIONS } from './config.js';
import { normalizeModules } from './normalizer.js';
import { buildCitations } from './citations.js';
import { generateDesignTokens, buildDefaultDesign, DesignSchema } from './ai/designDirector.js';
import { buildEmailMjml, injectSectionsIntoTemplateAst } from './mjml/builder.js';
import { buildTemplatedEmail } from './mjml/templateInjector.js';
import { auditEmailOutput } from './validator.js';

/**
 * Reusable main entry point: generate a modern, MLR-safe pharma MJML & HTML email
 * from an array of content modules using Vercel AI SDK (`@ai-sdk/azure`).
 *
 * When `options.templateAst` is provided (e.g. template.json), injects native MJML AST nodes
 * immediately after `{{customText(60)}}` with zero moduleName / extra chrome and appends
 * deduplicated numbered Footnotes, Abbreviations/Glossary, and References with matching
 * `<sup>` superscripts on claims.
 *
 * @param {Array<object>} rawModules Array of pharma module objects (e.g. moduleDataTest.json)
 * @param {object} [options] Optional configuration overrides
 */
export async function generatePharmaEmail(rawModules, options = {}) {
  const opts = mergeOptions(options);
  const normalized = normalizeModules(rawModules, opts);
  const { design, source: designSource, warnings } = await generateDesignTokens(normalized, opts);

  if (opts.templateAst) {
    const citations = buildCitations(normalized, { superscriptMode: opts.superscriptMode });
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
  DesignSchema,
  normalizeModules,
  buildCitations,
  generateDesignTokens,
  buildDefaultDesign,
  buildEmailMjml,
  buildTemplatedEmail,
  injectSectionsIntoTemplateAst,
  auditEmailOutput,
};
