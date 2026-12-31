import 'dotenv/config';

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
  cta: {
    enabled: true,
    url: 'https://www.gileadmedicalinformation.com/',
    // Optional overrides — when omitted, AI Design Director or default theme supplies localized copy.
    eyebrow: null,
    headline: null,
    description: null,
    buttonLabel: null,
    secondaryNote: null,
  },
  themeOverrides: null,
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
 * Merge caller options with DEFAULT_OPTIONS without mutating defaults.
 */
export function mergeOptions(options = {}) {
  return {
    ...DEFAULT_OPTIONS,
    ...options,
    cta: {
      ...DEFAULT_OPTIONS.cta,
      ...(options.cta || {}),
    },
    chartClassifications: options.chartClassifications
      ? options.chartClassifications.map((c) => String(c).trim().toLowerCase())
      : [...CHART_CLASSIFICATIONS],
  };
}
