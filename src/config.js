import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Classifications (case-insensitive) that trigger Condition A:
 * Single-column layout with `components.title` rendered directly above `components.componentUrl`.
 */
export const CHART_CLASSIFICATIONS = Object.freeze([
  'data chart',
  'data graphic',
  'pie chart',
  'bar chart',
]);

/**
 * Default reusable generator options.
 * All defaults preserve MLR accuracy and follow the strict ordering contract.
 */
export const DEFAULT_OPTIONS = Object.freeze({
  mode: 'per-module', // 'per-module' | 'merged'
  useAI: true,
  onlyAvailableForUse: false,
  deduplicateRelatedClaims: true,
  includeComplianceFooter: true,
  includeModuleHeaders: true,
  includeLegalFooter: true,
  chartClassifications: CHART_CLASSIFICATIONS,
  maxColumnsPerRow: 3,
  maxHighlightCardsPerModule: 1,
  maxWidth: '640px',
  brandDesign: null,
  cta: {
    enabled: true,
    label: null,
    link: null,
    url: 'https://www.gileadmedicalinformation.com/',
    // Optional overrides — when omitted, AI Design Director or default theme supplies localized copy.
    eyebrow: null,
    headline: null,
    description: null,
    buttonLabel: null,
    secondaryNote: null,
    templateMode: 'when-provided', // 'when-provided' | 'always' | 'never'
    explicit: false,
  },
  themeOverrides: null,
  template: null,
  templateAst: null,
  insertAfterToken: '{{customText(60)}}',
  superscriptMode: 'per-section', // 'per-section' | 'alpha-glossary'
  polishTemplateFooter: true,
  azure: null,
});

/**
 * Resolve Azure OpenAI configuration from explicit overrides or environment variables.
 * Supports EITHER `AZURE_RESOURCE_NAME` OR `AZURE_BASE_URL` (matches .env conventions).
 */
export function resolveAzureConfig(overrides = {}) {
  const apiKey = overrides?.apiKey ?? process.env.AZURE_API_KEY;
  const deploymentName = overrides?.deploymentName ?? process.env.AZURE_DEPLOYMENT_NAME;
  const resourceName = overrides?.resourceName ?? process.env.AZURE_RESOURCE_NAME;
  const baseURL = overrides?.baseURL ?? process.env.AZURE_BASE_URL;
  const apiVersion = overrides?.apiVersion ?? process.env.AZURE_API_VERSION;

  const missing = [];
  if (!apiKey) missing.push('AZURE_API_KEY');
  if (!deploymentName) missing.push('AZURE_DEPLOYMENT_NAME');
  if (!resourceName && !baseURL) missing.push('AZURE_RESOURCE_NAME or AZURE_BASE_URL');

  return {
    ready: missing.length === 0,
    missing,
    apiKey,
    deploymentName,
    // Prefer baseURL when explicitly provided; avoid passing both to createAzure.
    ...(baseURL ? { baseURL } : { resourceName }),
    ...(apiVersion ? { apiVersion } : {}),
  };
}

/**
 * Determine whether a template option was passed and load/parse it when it is a JSON file path.
 */
export async function resolveTemplateInput(template) {
  if (template === null || template === undefined) {
    return null;
  }
  if (typeof template === 'string') {
    const templatePath = path.resolve(process.cwd(), template);
    const raw = await fs.readFile(templatePath, 'utf8');
    return JSON.parse(raw);
  }
  if (typeof template === 'object' && !Array.isArray(template)) {
    return template;
  }
  throw new TypeError('options.template must be a parsed MJML JSON AST object or a path to a JSON file.');
}

function hasNonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

/**
 * Merge caller options with DEFAULT_OPTIONS without mutating defaults.
 * Normalizes backward-compatible aliases:
 *  - cta.label <-> cta.buttonLabel
 *  - cta.link  <-> cta.url
 *  - template  <-> templateAst
 */
export function mergeOptions(options = {}) {
  const rawCta = options.cta || {};
  const explicitLabel = hasNonEmptyString(rawCta.label)
    ? rawCta.label.trim()
    : hasNonEmptyString(rawCta.buttonLabel)
      ? rawCta.buttonLabel.trim()
      : null;
  const explicitLink = hasNonEmptyString(rawCta.link)
    ? rawCta.link.trim()
    : hasNonEmptyString(rawCta.url)
      ? rawCta.url.trim()
      : null;

  const isExplicitCta =
    rawCta.explicit === true ||
    explicitLabel !== null ||
    explicitLink !== null ||
    hasNonEmptyString(rawCta.headline) ||
    hasNonEmptyString(rawCta.description) ||
    hasNonEmptyString(rawCta.eyebrow);

  const templateValue = options.template ?? options.templateAst ?? null;
  const resolvedTemplateAst =
    templateValue && typeof templateValue === 'object' && !Array.isArray(templateValue)
      ? templateValue
      : null;

  const resolvedLink = explicitLink || DEFAULT_OPTIONS.cta.url;

  return {
    ...DEFAULT_OPTIONS,
    ...options,
    template: templateValue,
    templateAst: resolvedTemplateAst,
    cta: {
      ...DEFAULT_OPTIONS.cta,
      ...rawCta,
      label: explicitLabel,
      buttonLabel: explicitLabel,
      link: resolvedLink,
      url: resolvedLink,
      explicit: isExplicitCta,
    },
    chartClassifications: options.chartClassifications
      ? options.chartClassifications.map((c) => String(c).trim().toLowerCase())
      : [...CHART_CLASSIFICATIONS],
  };
}

/**
 * Determine whether the CTA section should be rendered in template injection mode.
 */
export function shouldRenderTemplateCta(ctaOptions = {}) {
  if (ctaOptions.enabled === false) return false;
  const mode = ctaOptions.templateMode || 'when-provided';
  if (mode === 'never') return false;
  if (mode === 'always') return true;
  return Boolean(ctaOptions.explicit);
}
