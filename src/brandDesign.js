import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { HIGHLIGHT_CARD_VARIANTS } from './mjml/designBlocks.js';

const HexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Color tokens must be 6-digit hex strings (e.g. "#0F4C5C").');

export const DEFAULT_FONT_STACK =
  "'Segoe UI', -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Helvetica, Arial, sans-serif";

export const DEFAULT_TYPOGRAPHY = Object.freeze({
  fontFamily: DEFAULT_FONT_STACK,
  baseFontSize: '14px',
  headingWeight: '700',
});

export const DEFAULT_RADIUS = Object.freeze({
  card: '16px',
  button: '999px',
  image: '10px',
});

export const DEFAULT_CITATION_COLORS = Object.freeze({
  footnoteColor: '#0284C7',
  glossaryColor: '#0D9488',
  referenceColor: '#475569',
});

export const BrandDesignSchema = z
  .object({
    palette: z
      .object({
        canvasBg: HexColorSchema.optional(),
        cardBg: HexColorSchema.optional(),
        primary: HexColorSchema.optional(),
        primaryDark: HexColorSchema.optional(),
        accent: HexColorSchema.optional(),
        accentSoft: HexColorSchema.optional(),
        textPrimary: HexColorSchema.optional(),
        textMuted: HexColorSchema.optional(),
        border: HexColorSchema.optional(),
        calloutBg: HexColorSchema.optional(),
        footerBg: HexColorSchema.optional(),
      })
      .strict()
      .optional(),
    typography: z
      .object({
        fontFamily: z.string().min(1).optional(),
        baseFontSize: z.string().min(1).optional(),
        headingWeight: z.union([z.string().min(1), z.number()]).transform((v) => String(v)).optional(),
      })
      .strict()
      .optional(),
    radius: z
      .object({
        card: z.string().min(1).optional(),
        button: z.string().min(1).optional(),
        image: z.string().min(1).optional(),
      })
      .strict()
      .optional(),
    citations: z
      .object({
        footnoteColor: HexColorSchema.optional(),
        glossaryColor: HexColorSchema.optional(),
        referenceColor: HexColorSchema.optional(),
      })
      .strict()
      .optional(),
    componentStyles: z
      .object({
        highlightCardVariant: z.enum(HIGHLIGHT_CARD_VARIANTS).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

/**
 * Validate and normalize a brandDesign token object synchronously.
 * Returns null when input is null/undefined.
 */
export function resolveBrandDesign(input) {
  if (input === null || input === undefined) {
    return null;
  }

  const parsed = BrandDesignSchema.safeParse(input);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'brandDesign'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid brandDesign tokens: ${details}`);
  }

  const data = parsed.data;
  const paletteOverrides = data.palette ? { ...data.palette } : {};

  return {
    palette: paletteOverrides,
    hasPaletteOverrides: Object.keys(paletteOverrides).length > 0,
    typography: {
      ...DEFAULT_TYPOGRAPHY,
      ...(data.typography || {}),
    },
    radius: {
      ...DEFAULT_RADIUS,
      ...(data.radius || {}),
    },
    citations: {
      ...DEFAULT_CITATION_COLORS,
      ...(data.citations || {}),
    },
    componentStyles: {
      highlightCardVariant: data.componentStyles?.highlightCardVariant ?? null,
    },
  };
}

/**
 * Load and validate brandDesign tokens from either an object or a JSON file path.
 */
export async function resolveBrandDesignInput(input) {
  if (input === null || input === undefined) {
    return null;
  }
  if (typeof input === 'string') {
    const filePath = path.resolve(process.cwd(), input);
    const raw = await fs.readFile(filePath, 'utf8');
    return resolveBrandDesign(JSON.parse(raw));
  }
  if (typeof input === 'object' && !Array.isArray(input)) {
    return resolveBrandDesign(input);
  }
  throw new TypeError('options.brandDesign must be a token object or a path to a JSON file.');
}

/**
 * Apply normalized brandDesign tokens authoritatively onto a design object.
 */
export function applyBrandDesignToDesign(baseDesign, brandDesign) {
  if (!baseDesign) return baseDesign;
  const normalizedBrand = brandDesign
    ? {
        palette: brandDesign.palette || {},
        typography: {
          ...DEFAULT_TYPOGRAPHY,
          ...(brandDesign.typography || {}),
        },
        radius: {
          ...DEFAULT_RADIUS,
          ...(brandDesign.radius || {}),
        },
        citations: {
          ...DEFAULT_CITATION_COLORS,
          ...(brandDesign.citations || {}),
        },
        componentStyles: {
          highlightCardVariant: brandDesign.componentStyles?.highlightCardVariant ?? null,
        },
      }
    : {
        palette: {},
        typography: { ...DEFAULT_TYPOGRAPHY },
        radius: { ...DEFAULT_RADIUS },
        citations: { ...DEFAULT_CITATION_COLORS },
        componentStyles: { highlightCardVariant: null },
      };

  return {
    ...baseDesign,
    palette: {
      ...baseDesign.palette,
      ...normalizedBrand.palette,
    },
    typography: {
      ...(baseDesign.typography || DEFAULT_TYPOGRAPHY),
      ...normalizedBrand.typography,
    },
    radius: {
      ...(baseDesign.radius || DEFAULT_RADIUS),
      ...normalizedBrand.radius,
    },
    citations: {
      ...(baseDesign.citations || DEFAULT_CITATION_COLORS),
      ...normalizedBrand.citations,
    },
    componentStyles: {
      ...(baseDesign.componentStyles || { highlightCardVariant: null }),
      ...normalizedBrand.componentStyles,
    },
  };
}
