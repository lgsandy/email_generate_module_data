import { shouldRenderTemplateCta } from './config.js';
import { decodeHtmlEntities, normalizeWhitespace } from './mjml/utils.js';

/**
 * Strip HTML tags to plain searchable text while decoding entities (e.g. "&lt;85%" -> "<85%").
 */
function htmlToPlainText(html) {
  return normalizeWhitespace(
    decodeHtmlEntities(
      String(html)
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<\/(td|tr|div|p|h\d)>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
    )
  );
}

/**
 * Check that every non-empty line of verbatim text appears in `plainHtml` in exact order.
 * Handles multiline claims cleanly formatted with visual bullets (&#8226;).
 */
function includesVerbatimInOrder(plainHtml, matchText) {
  const lines = String(matchText ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => normalizeWhitespace(l))
    .filter(Boolean);

  if (lines.length === 0) return true;
  if (lines.length === 1) return plainHtml.includes(lines[0]);

  let cursor = 0;
  for (const line of lines) {
    const idx = plainHtml.indexOf(line, cursor);
    if (idx < 0) return false;
    cursor = idx + line.length;
  }
  return true;
}

/**
 * Audit generated MJML & compiled HTML against every pharma content & layout rule.
 * Supports both standalone mode and template.json injection mode.
 */
export function auditEmailOutput({
  mjml,
  html,
  mjmlErrors = [],
  normalized,
  citations = null,
  options = {},
}) {
  const errors = [];
  const warnings = [];
  const checks = [];
  const templateMode = Boolean(options.templateAst);

  // 1. MJML compilation errors
  const mjmlOk = mjmlErrors.length === 0;
  checks.push({ name: 'mjml_compile_clean', passed: mjmlOk, detail: `${mjmlErrors.length} errors` });
  if (!mjmlOk) {
    errors.push(`MJML reported ${mjmlErrors.length} validation error(s).`);
  }

  const plainHtml = htmlToPlainText(html);
  const mode = normalized.mode || 'per-module';
  const expectedUnits =
    mode === 'merged'
      ? [{ moduleId: 'merged', moduleName: 'merged', ...normalized.merged }]
      : normalized.modules;

  // 2. Verbatim matchText checks (claims, relatedClaims, reusableTexts)
  let missingClaims = 0;
  let missingRelated = 0;
  let missingReusable = 0;

  for (const unit of expectedUnits) {
    for (const claim of unit.claims) {
      if (!includesVerbatimInOrder(plainHtml, claim.matchText)) {
        missingClaims++;
        errors.push(`Missing verbatim claim (${claim.claimName || claim.id}) in ${unit.moduleName}`);
      }
    }
    for (const rc of unit.relatedClaims) {
      if (!includesVerbatimInOrder(plainHtml, rc.matchText)) {
        missingRelated++;
        errors.push(`Missing verbatim relatedClaim (${rc.claimName || rc.id}) in ${unit.moduleName}`);
      }
    }
    for (const rt of unit.reusableTexts) {
      if (!includesVerbatimInOrder(plainHtml, rt.matchText)) {
        missingReusable++;
        errors.push(`Missing verbatim reusableText (${rt.reusableTextName || rt.id}) in ${unit.moduleName}`);
      }
    }
  }

  checks.push({ name: 'verbatim_claims', passed: missingClaims === 0, detail: `${missingClaims} missing` });
  checks.push({
    name: 'verbatim_related_claims',
    passed: missingRelated === 0,
    detail: `${missingRelated} missing`,
  });
  checks.push({
    name: 'verbatim_reusable_texts',
    passed: missingReusable === 0,
    detail: `${missingReusable} missing`,
  });

  // 3. Component image URL presence & Condition A title-above-image check
  let missingImages = 0;
  let chartTitleOrderFailures = 0;
  let conditionBTitleLeaks = 0;

  for (const unit of expectedUnits) {
    for (const comp of unit.chartComponents) {
      const urlIdx = html.indexOf(comp.componentUrl);
      if (urlIdx < 0) {
        missingImages++;
        errors.push(`Missing Condition A image URL (${comp.componentDocNumber || comp.id})`);
        continue;
      }
      if (comp.title) {
        const cleanTitle = normalizeWhitespace(comp.title);
        const beforeSlice = htmlToPlainText(html.slice(Math.max(0, urlIdx - 2500), urlIdx));
        if (!beforeSlice.includes(cleanTitle)) {
          chartTitleOrderFailures++;
          errors.push(`Condition A title not found directly above image: ${comp.componentDocNumber || comp.id}`);
        }
      }
    }

    for (const comp of unit.otherComponents) {
      if (!html.includes(comp.componentUrl)) {
        missingImages++;
        errors.push(`Missing Condition B image URL (${comp.componentDocNumber || comp.id})`);
      }
    }
  }

  // Verify no Condition B titles leak inside Condition B gallery markup (supports both standalone and template mode)
  const condBBlocks = templateMode
    ? [...mjml.matchAll(/<div data-eb-condition="B"[\s\S]*?<\/div>/g)].map((m) => m[0])
    : [...mjml.matchAll(/<!-- COMPONENT_CONDITION:B[\s\S]*?<\/mj-section>/g)].map((m) => m[0]);
  const condBText = htmlToPlainText(condBBlocks.join('\n'));
  const condATitles = new Set(
    expectedUnits.flatMap((u) => u.chartComponents.map((c) => normalizeWhitespace(c.title || '')))
  );

  for (const unit of expectedUnits) {
    for (const comp of unit.otherComponents) {
      if (!comp.title) continue;
      const t = normalizeWhitespace(comp.title);
      if (t.length >= 4 && !condATitles.has(t) && condBText.includes(t)) {
        conditionBTitleLeaks++;
        errors.push(`Condition B title leaked into gallery markup: "${t}"`);
      }
    }
  }

  checks.push({ name: 'component_images_present', passed: missingImages === 0, detail: `${missingImages} missing` });
  checks.push({
    name: 'condition_a_title_above_image',
    passed: chartTitleOrderFailures === 0,
    detail: `${chartTitleOrderFailures} failed`,
  });
  checks.push({
    name: 'condition_b_titles_hidden',
    passed: conditionBTitleLeaks === 0,
    detail: `${conditionBTitleLeaks} leaked`,
  });

  if (templateMode) {
    // 4T. Salutation anchor precedes injected content
    const anchorToken = options.insertAfterToken || '{{customText(60)}}';
    const anchorIdx = html.indexOf(anchorToken);
    const firstInjectedIdx = html.indexOf('data-eb-section="claims"');
    const anchorOk = anchorIdx >= 0 && (firstInjectedIdx < 0 || anchorIdx < firstInjectedIdx);
    checks.push({
      name: 'salutation_anchor_precedes_content',
      passed: anchorOk,
      detail: anchorOk ? `After ${anchorToken}` : 'Anchor ordering failed',
    });
    if (!anchorOk) {
      errors.push(`Injected content must appear after "${anchorToken}".`);
    }

    // 5T. No moduleName / moduleDamName leakage in rendered email
    const leakedNames = [];
    for (const mod of normalized.modules) {
      const candidates = [mod.moduleName, mod.moduleDamName, mod.nextUniqueModuleCode]
        .map((v) => String(v || '').trim())
        .filter((v) => v.length >= 4);
      for (const name of candidates) {
        if (plainHtml.includes(name)) {
          leakedNames.push(name);
        }
      }
    }
    const uniqueLeaks = [...new Set(leakedNames)];
    checks.push({
      name: 'no_module_name_leak',
      passed: uniqueLeaks.length === 0,
      detail: `${uniqueLeaks.length} leaked`,
    });
    if (uniqueLeaks.length > 0) {
      errors.push(`Module name/code leaked into email: ${uniqueLeaks.join(', ')}`);
    }

    // 6T. No extra standalone chrome (hero/cta/compliance wrapper)
    const noExtraChrome =
      !mjml.includes('<!-- SECTION:hero -->') &&
      !mjml.includes('<!-- SECTION:cta -->') &&
      !mjml.includes('<!-- SECTION:compliance -->');
    checks.push({
      name: 'no_extra_chrome',
      passed: noExtraChrome,
      detail: noExtraChrome ? 'clean' : 'extra standalone wrapper detected',
    });
    if (!noExtraChrome) {
      errors.push('Extra standalone hero, CTA, or compliance section detected in template mode.');
    }

    // 7T. Footnotes, Glossary/Abbreviations, References appended & superscript parity
    if (citations) {
      const fnPrefixOk = plainHtml.includes('Footnotes:') &&
        citations.footnotes.every((f) => plainHtml.includes(`${f.index}.`) && includesVerbatimInOrder(plainHtml, f.text));
      const glPrefixOk = plainHtml.includes('Abbreviations:') &&
        citations.glossary.every((g) => plainHtml.includes(`${g.label}.`) && plainHtml.includes(g.text));
      const refPrefixOk = plainHtml.includes('References:') &&
        citations.references.every((r) => plainHtml.includes(`${r.index}.`) && plainHtml.includes(r.name));

      checks.push({ name: 'footnotes_appended', passed: fnPrefixOk, detail: `${citations.footnotes.length} footnote(s)` });
      checks.push({ name: 'glossary_appended', passed: glPrefixOk, detail: `${citations.glossary.length} term(s)` });
      checks.push({ name: 'references_appended', passed: refPrefixOk, detail: `${citations.references.length} ref(s)` });

      if (!fnPrefixOk) errors.push('One or more footnotes missing from Footnotes section.');
      if (!glPrefixOk) errors.push('One or more abbreviations/glossary terms missing from Glossary section.');
      if (!refPrefixOk) errors.push('One or more references missing from References section.');

      // Verify every citation index referenced on a claim exists in its table and <sup> appears
      let supFailures = 0;
      const validFnIds = new Set(citations.footnotes.map((f) => f.index));
      const validGlIds = new Set(citations.glossary.map((g) => g.index));
      const validRefIds = new Set(citations.references.map((r) => r.index));
      for (const entry of citations.byClaimId.values()) {
        for (const id of entry.footnoteIds) if (!validFnIds.has(id)) supFailures++;
        for (const id of entry.glossaryIds) if (!validGlIds.has(id)) supFailures++;
        for (const id of entry.referenceIds) if (!validRefIds.has(id)) supFailures++;
      }
      if (citations.footnotes.length > 0 && !html.includes('data-cite="footnote"')) supFailures++;
      if (citations.glossary.length > 0 && !html.includes('data-cite="glossary"')) supFailures++;
      if (citations.references.length > 0 && !html.includes('data-cite="reference"')) supFailures++;

      checks.push({ name: 'superscript_parity', passed: supFailures === 0, detail: `${supFailures} issue(s)` });
      if (supFailures > 0) errors.push(`Superscript parity check failed (${supFailures} issue(s)).`);
    }

    // 8T. Strict ordering inside template mode using injected data-eb-* markers
    const markers = [...mjml.matchAll(/data-eb-(section|condition)="(claims|relatedClaims|reusableTexts|A|B)"/g)].map(
      (m) => m[2]
    );
    const rank = { claims: 1, relatedClaims: 2, reusableTexts: 3, A: 4, B: 5 };
    let orderFailures = 0;
    let prevRank = 0;
    for (const key of markers) {
      const r = rank[key];
      // Reset when a new module starts (back to claims after higher section)
      if (key === 'claims' && prevRank > 1) {
        prevRank = 1;
        continue;
      }
      if (r < prevRank) {
        orderFailures++;
        errors.push(`Out-of-order injected section: ${key}`);
      }
      prevRank = r;
    }
    checks.push({ name: 'strict_section_order', passed: orderFailures === 0, detail: `${orderFailures} violations` });

    // 9T. Optional unified CTA placement & content check in template mode
    if (shouldRenderTemplateCta(options.cta)) {
      const ctaMarkerIdx = mjml.indexOf('data-eb-section="cta"');
      const lastDataMarkerIdx = Math.max(
        ...[...mjml.matchAll(/data-eb-(section|condition)="(claims|relatedClaims|reusableTexts|A|B)"/g)].map(
          (m) => m.index ?? -1
        ),
        -1
      );
      const footnotesIdx = html.indexOf('Footnotes:');
      const htmlCtaIdx = html.indexOf('data-eb-section="cta"');
      const ctaLabel = options.cta?.label || options.cta?.buttonLabel || null;
      const ctaLink = options.cta?.link || options.cta?.url || null;

      const labelOk = !ctaLabel || plainHtml.includes(normalizeWhitespace(ctaLabel));
      const linkOk = !ctaLink || html.includes(ctaLink);
      const positionOk =
        ctaMarkerIdx >= 0 &&
        ctaMarkerIdx > lastDataMarkerIdx &&
        (footnotesIdx < 0 || (htmlCtaIdx >= 0 && htmlCtaIdx < footnotesIdx));

      const ctaOk = positionOk && labelOk && linkOk;
      checks.push({
        name: 'template_cta_valid',
        passed: ctaOk,
        detail: ctaOk ? 'CTA rendered after content with matching label/link' : `position=${positionOk} label=${labelOk} link=${linkOk}`,
      });
      if (!ctaOk) {
        errors.push(`Template CTA check failed (position=${positionOk}, label=${labelOk}, link=${linkOk}).`);
      }
    }
  } else {
    // 4S. Strict section order check per module using standalone MJML marker comments
    let orderFailures = 0;
    const moduleChunks = mjml.split(/<!-- MODULE:/).slice(1);
    for (const chunk of moduleChunks) {
      const indices = [
        { key: 'claims', idx: chunk.indexOf('<!-- SECTION:claims -->') },
        { key: 'relatedClaims', idx: chunk.indexOf('<!-- SECTION:relatedClaims -->') },
        { key: 'reusableTexts', idx: chunk.indexOf('<!-- SECTION:reusableTexts -->') },
        { key: 'components', idx: chunk.indexOf('<!-- SECTION:components -->') },
      ].filter((s) => s.idx >= 0);

      for (let i = 1; i < indices.length; i++) {
        if (indices[i].idx <= indices[i - 1].idx) {
          orderFailures++;
          errors.push(`Out-of-order section: ${indices[i].key} appeared before ${indices[i - 1].key}`);
        }
      }
    }
    checks.push({ name: 'strict_section_order', passed: orderFailures === 0, detail: `${orderFailures} violations` });

    // 5S. Final CTA placement check (after all modules, before compliance footer)
    const ctaEnabled = options.cta?.enabled !== false;
    if (ctaEnabled) {
      const ctaIdx = mjml.indexOf('<!-- SECTION:cta -->');
      const lastModuleIdx = mjml.lastIndexOf('<!-- MODULE:');
      const lastComponentIdx = mjml.lastIndexOf('<!-- SECTION:components -->');
      const lastClaimIdx = mjml.lastIndexOf('<!-- SECTION:claims -->');
      const complianceIdx = mjml.indexOf('<!-- SECTION:compliance -->');
      const lastDataIdx = Math.max(lastModuleIdx, lastComponentIdx, lastClaimIdx);

      const ctaPlacedCorrectly =
        ctaIdx >= 0 &&
        ctaIdx > lastDataIdx &&
        (complianceIdx < 0 || ctaIdx < complianceIdx);

      checks.push({
        name: 'cta_after_all_data',
        passed: ctaPlacedCorrectly,
        detail: ctaIdx >= 0 ? 'CTA present after all module data' : 'CTA missing',
      });
      if (!ctaPlacedCorrectly) {
        errors.push('CTA section is missing or not positioned after all module data and before compliance footer.');
      }

      const ctaLabel = options.cta?.label || options.cta?.buttonLabel || null;
      const ctaLink = options.cta?.link || options.cta?.url || null;
      if (ctaLabel && !plainHtml.includes(normalizeWhitespace(ctaLabel))) {
        errors.push(`CTA label missing from output: "${ctaLabel}"`);
      }
      if (ctaLink && !html.includes(ctaLink)) {
        errors.push(`CTA link missing from output: "${ctaLink}"`);
      }
    }
  }

  return {
    passed: errors.length === 0,
    summary: {
      mode: templateMode ? 'template-inject' : mode,
      modules: expectedUnits.length,
      claims: expectedUnits.reduce((s, u) => s + u.claims.length, 0),
      relatedClaims: expectedUnits.reduce((s, u) => s + u.relatedClaims.length, 0),
      reusableTexts: expectedUnits.reduce((s, u) => s + u.reusableTexts.length, 0),
      conditionACharts: expectedUnits.reduce((s, u) => s + u.chartComponents.length, 0),
      conditionBOther: expectedUnits.reduce((s, u) => s + u.otherComponents.length, 0),
      ...(citations
        ? {
            footnotes: citations.footnotes.length,
            glossary: citations.glossary.length,
            references: citations.references.length,
          }
        : {}),
    },
    checks,
    errors,
    warnings,
    mjmlErrors,
  };
}
