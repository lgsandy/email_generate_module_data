import { createAzure } from '@ai-sdk/azure';
import { generateObject } from 'ai';
import { z } from 'zod';
import { resolveAzureConfig } from '../config.js';
import { applyBrandDesignToDesign, resolveBrandDesign } from '../brandDesign.js';
import { mergeDesign } from '../mjml/utils.js';

const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const DesignSchema = z.object({
  preheader: z.string().describe('Email preview preheader text, ~10-16 words'),
  heroEyebrow: z.string().describe('Short uppercase hero pill eyebrow label, 2-5 words'),
  heroHeadline: z.string().describe('Bold hero headline, concise 6-12 words'),
  heroSubtitle: z.string().describe('Supporting hero subtitle, 1 sentence'),
  sectionLabels: z.object({
    claims: z.string(),
    relatedClaims: z.string(),
    reusableTexts: z.string(),
    charts: z.string(),
    gallery: z.string(),
    footnotes: z.string(),
    abbreviations: z.string(),
    references: z.string(),
  }),
  palette: z.object({
    canvasBg: HexColorSchema,
    cardBg: HexColorSchema,
    primary: HexColorSchema,
    primaryDark: HexColorSchema,
    accent: HexColorSchema,
    accentSoft: HexColorSchema,
    textPrimary: HexColorSchema,
    textMuted: HexColorSchema,
    border: HexColorSchema,
    calloutBg: HexColorSchema,
    footerBg: HexColorSchema,
  }),
  claimStyles: z.array(
    z.object({
      claimId: z.string(),
      variant: z.enum(['stat-callout', 'highlight-card', 'clean-item']),
    })
  ),
  reusableTextStyles: z.array(
    z.object({
      reusableTextId: z.string(),
      variant: z.enum(['cta-banner', 'question-card', 'soft-note']),
    })
  ),
  cta: z.object({
    eyebrow: z.string().describe('Short uppercase CTA badge label, 2-5 words'),
    headline: z.string().describe('Actionable CTA headline, concise'),
    description: z.string().describe('1-2 sentence supporting description'),
    buttonLabel: z.string().describe('Punchy CTA button text, 2-4 words'),
    secondaryNote: z.string().describe('Short neutral audience/context note under button'),
  }),
});

/**
 * Curated, high-contrast, modern clinical pharma fallback theme (used when AI is disabled or unavailable).
 */
export function buildDefaultDesign(normalized) {
  const { meta, merged } = normalized;
  const es = meta.isSpanish;
  const product = meta.productName || 'Biktarvy';

  const claimStyles = [];
  for (const mod of normalized.modules) {
    let usedCard = false;
    for (const c of mod.claims) {
      if (!usedCard && c.hasQuant && c.mustUse) {
        claimStyles.push({ claimId: c.id, variant: 'stat-callout' });
        usedCard = true;
      } else {
        claimStyles.push({ claimId: c.id, variant: 'clean-item' });
      }
    }
  }

  const reusableTextStyles = merged.reusableTexts.map((r) => {
    const txt = r.matchText.trim();
    const isQuestion = txt.startsWith('¿') || txt.endsWith('?');
    const isAction = /solicita|acceso|descubre|descarga|request|learn|explore|access/i.test(txt);
    return {
      reusableTextId: r.id,
      variant: isAction ? 'cta-banner' : isQuestion ? 'question-card' : 'soft-note',
    };
  });

  return {
    preheader: es
      ? `Evidencia clínica actualizada de ${product}: adherencia, eficacia virológica y recursos médicos.`
      : `Updated clinical evidence for ${product}: efficacy, adherence insights, and medical resources.`,
    heroEyebrow: es
      ? `${product.toUpperCase()} · INFORMACIÓN CIENTÍFICA`
      : `${product.toUpperCase()} · CLINICAL UPDATE`,
    heroHeadline: es
      ? `Evidencia clave para potenciar el éxito terapéutico`
      : `Key Evidence to Support Long-Term Outcomes`,
    heroSubtitle: es
      ? `Resumen visual de datos sobre adherencia, barrera a la resistencia y acompañamiento del paciente${meta.countryName ? ` (${meta.countryName})` : ''}.`
      : `A curated visual summary of efficacy, adherence insights, and patient-centered evidence${meta.countryName ? ` (${meta.countryName})` : ''}.`,
    sectionLabels: es
      ? {
          claims: 'Mensajes clave',
          relatedClaims: 'Evidencia relacionada',
          reusableTexts: 'Información y preguntas clave',
          charts: 'Gráficos y datos clínicos',
          gallery: 'Recursos visuales',
          footnotes: 'Notas al pie',
          abbreviations: 'Abreviaturas',
          references: 'Referencias bibliográficas',
        }
      : {
          claims: 'Key Claims',
          relatedClaims: 'Related Claims',
          reusableTexts: 'Key Messages & Prompts',
          charts: 'Clinical Data Charts',
          gallery: 'Visual Highlights',
          footnotes: 'Footnotes',
          abbreviations: 'Abbreviations',
          references: 'References',
        },
    palette: {
      canvasBg: '#EEF3F8',
      cardBg: '#FFFFFF',
      primary: '#0F4C5C',
      primaryDark: '#0A2540',
      accent: '#0EA5A4',
      accentSoft: '#E6F7F7',
      textPrimary: '#1E293B',
      textMuted: '#64748B',
      border: '#DCE5EE',
      calloutBg: '#F0F9FF',
      footerBg: '#0F172A',
    },
    claimStyles,
    reusableTextStyles,
    cta: es
      ? {
          eyebrow: 'RECURSOS Y SOPORTE MÉDICO',
          headline: `¿Desea profundizar en la evidencia de ${product}?`,
          description:
            'Acceda a materiales científicos completos, guías actualizadas y soporte directo del equipo de información médica.',
          buttonLabel: 'Explorar recursos médicos',
          secondaryNote: 'Disponible para profesionales sanitarios · Contenido actualizado',
        }
      : {
          eyebrow: 'MEDICAL RESOURCES & SUPPORT',
          headline: `Ready to explore more ${product} clinical evidence?`,
          description:
            'Access full scientific materials, updated clinical guidance, and direct support from our medical information team.',
          buttonLabel: 'Explore Medical Resources',
          secondaryNote: 'For healthcare professionals · Up-to-date scientific content',
        },
  };
}

/**
 * Use Azure OpenAI via Vercel AI SDK (`ai` + `@ai-sdk/azure`) to generate
 * modern pharma email design tokens, localized framing labels, and final CTA copy.
 * Regulated `matchText`, `title`, and `componentUrl` strings are NEVER generated or edited by the LLM.
 */
export async function generateDesignTokens(normalized, options = {}) {
  const brandDesign = options.brandDesign?.hasPaletteOverrides !== undefined
    ? options.brandDesign
    : resolveBrandDesign(options.brandDesign);

  const finalizeDesign = (base) =>
    mergeDesign(applyBrandDesignToDesign(base, brandDesign), options.themeOverrides);

  const fallback = buildDefaultDesign(normalized);
  const warnings = [];

  if (options.useAI === false) {
    return {
      design: finalizeDesign(fallback),
      source: 'fallback-offline',
      warnings,
    };
  }

  const azureConfig = resolveAzureConfig(options.azure);
  if (!azureConfig.ready) {
    warnings.push(
      `Azure OpenAI credentials incomplete (${azureConfig.missing.join(', ')}); using curated default design.`
    );
    return {
      design: finalizeDesign(fallback),
      source: 'fallback-missing-env',
      warnings,
    };
  }

  try {
    const providerOptions = {
      apiKey: azureConfig.apiKey,
      ...(azureConfig.baseURL
        ? { baseURL: azureConfig.baseURL }
        : { resourceName: azureConfig.resourceName }),
      ...(azureConfig.apiVersion ? { apiVersion: azureConfig.apiVersion } : {}),
    };

    const azure = createAzure(providerOptions);

    // Send only concise structural context & styling cues — never ask model to echo back full claims.
    const claimCatalog = normalized.merged.claims.map((c) => ({
      claimId: c.id,
      mustUse: c.mustUse,
      hasQuant: c.hasQuant,
      topic: c.topicName,
      charLength: c.matchText.length,
      preview: c.matchText.slice(0, 70),
    }));

    const reusableCatalog = normalized.merged.reusableTexts.map((r) => ({
      reusableTextId: r.id,
      mustUse: r.mustUse,
      isQuestion: r.matchText.trim().startsWith('¿') || r.matchText.trim().endsWith('?'),
      preview: r.matchText.slice(0, 70),
    }));

    const templateMode = Boolean(options.templateAst || options.template);
    const brandPalettePrompt = brandDesign?.hasPaletteOverrides
      ? `- BRAND LOCKED PALETTE: Honor these exact brand colors and choose harmonious WCAG-AA colors for any unspecified keys: ${JSON.stringify(brandDesign.palette)}.`
      : null;

    const systemPrompt = [
      'You are an award-winning pharmaceutical email creative director designing a modern, executive-grade, eye-catching HTML/MJML email.',
      'STRICT RULES:',
      templateMode
        ? '- TEMPLATE MODE: This content will be embedded INSIDE an existing corporate white-canvas email template (after salutation). Focus strictly on refined visual palette (#FFFFFF cardBg, crisp deep primary/primaryDark, high-contrast accent) and claimStyles/reusableTextStyles variants. Keep hero/cta fields minimal/neutral placeholders.'
        : `- Write ALL user-facing framing copy (preheader, heroEyebrow, heroHeadline, heroSubtitle, sectionLabels, cta) in ${normalized.meta.languageName}. For Spanish pharma, translate "Claims" as "Mensajes clave" or "Evidencia clave" (never "Reclamaciones").`,
      brandPalettePrompt,
      '- Do NOT fabricate statistics, clinical efficacy claims, safety statements, or URLs.',
      '- Choose a cohesive, refined, WCAG-AA high-contrast healthcare color palette: deep trustworthy primaryDark + primary, crisp rich accent (dark enough for white button text, e.g. teal #0D9488 or sapphire #0284C7), soft cool canvasBg (#EEF3F8-style), pure white cardBg, dark legible textPrimary, and a dark slate footerBg (e.g. #0F172A or #1E293B). Avoid neon or overly muddy palettes.',
      '- For claimStyles, be VERY SELECTIVE (editorial restraint): assign "stat-callout" to AT MOST 1 most impactful headline metric per module (never box consecutive or similar claims like multiple "0 Resistencias" rows). Assign "clean-item" to almost all other claims (75–90%) so the few highlighted callouts truly stand out.',
      '- For reusableTextStyles, pick "cta-banner" for access/action requests, "question-card" for reflective clinical questions, and "soft-note" otherwise.',
      '- Make the final cta copy welcoming, trustworthy, modern, and clearly actionable (short punchy buttonLabel). Keep secondaryNote purely informational/neutral (e.g. audience/update context, not promotional claims).',
    ]
      .filter(Boolean)
      .join('\n');

    const userPrompt = JSON.stringify(
      {
        productName: normalized.meta.productName,
        countryName: normalized.meta.countryName,
        languageName: normalized.meta.languageName,
        audiences: normalized.meta.audiences,
        topics: normalized.meta.topics,
        communicationObjectives: normalized.meta.communicationObjectives,
        counts: normalized.meta.counts,
        claimCatalog,
        reusableCatalog,
      },
      null,
      2
    );

    const { object } = await generateObject({
      model: azure(azureConfig.deploymentName),
      schema: DesignSchema,
      system: systemPrompt,
      prompt: userPrompt,
      temperature: 0.4,
    });

    // Ensure every claim/reusableText has a style entry even if the model omits an ID.
    const claimStyleMap = new Map(fallback.claimStyles.map((s) => [s.claimId, s.variant]));
    for (const s of object.claimStyles || []) {
      if (claimStyleMap.has(s.claimId)) claimStyleMap.set(s.claimId, s.variant);
    }

    const reusableStyleMap = new Map(
      fallback.reusableTextStyles.map((s) => [s.reusableTextId, s.variant])
    );
    for (const s of object.reusableTextStyles || []) {
      if (reusableStyleMap.has(s.reusableTextId)) reusableStyleMap.set(s.reusableTextId, s.variant);
    }

    const mergedWithAi = {
      ...object,
      claimStyles: [...claimStyleMap.entries()].map(([claimId, variant]) => ({ claimId, variant })),
      reusableTextStyles: [...reusableStyleMap.entries()].map(([reusableTextId, variant]) => ({
        reusableTextId,
        variant,
      })),
    };

    return {
      design: finalizeDesign(mergedWithAi),
      source: 'azure-openai',
      warnings,
    };
  } catch (err) {
    warnings.push(`Azure OpenAI design generation failed (${err.message}); using curated default design.`);
    return {
      design: finalizeDesign(fallback),
      source: 'fallback-error',
      warnings,
    };
  }
}
