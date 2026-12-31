import { mergeOptions } from './config.js';
import { chunkArray, getColumnWidthPercent, hasQuantitativeData, isChartClassification } from './mjml/utils.js';

function isAllowedByMlr(item, onlyAvailableForUse) {
  if (!onlyAvailableForUse) return true;
  const status = String(item?.mlrStatus ?? '').trim().toLowerCase();
  return !status || status === 'available for use';
}

function getClaimKey(claim) {
  return claim?.claimId || claim?.id || claim?.claimDamId || claim?.claimName || claim?.matchText;
}

function getReusableKey(item) {
  return item?.reusableTextId || item?.id || item?.reusableTextDamId || item?.reusableTextName || item?.matchText;
}

function getComponentKey(comp) {
  return comp?.componentId || comp?.componentDamId || comp?.componentDocNumber || comp?.componentUrl;
}

/**
 * Normalize raw claim objects into a clean consistent shape without altering matchText.
 */
function mapClaim(raw, source, moduleMeta) {
  return {
    id: getClaimKey(raw),
    claimName: raw.claimName ?? null,
    claimDamId: raw.claimDamId ?? null,
    matchText: String(raw.matchText),
    mustUse: Boolean(raw.mustUse),
    mlrStatus: raw.mlrStatus ?? null,
    topicName: raw.topicName ?? null,
    subtopicName: raw.subtopicName ?? null,
    footnotes: raw.footnotes ?? null,
    abbreviation: raw.abbreviation ?? null,
    glossary: raw.glossary ?? null,
    references: Array.isArray(raw.references) ? raw.references : [],
    hasQuant: hasQuantitativeData(raw.matchText),
    source,
    moduleId: moduleMeta.moduleId,
    moduleName: moduleMeta.moduleName,
  };
}

function mapReusableText(raw, moduleMeta) {
  return {
    id: getReusableKey(raw),
    reusableTextName: raw.reusableTextName ?? null,
    reusableTextDamId: raw.reusableTextDamId ?? null,
    matchText: String(raw.matchText),
    mustUse: Boolean(raw.mustUse),
    mlrStatus: raw.mlrStatus ?? null,
    topicName: raw.topicName ?? null,
    subtopicName: raw.subtopicName ?? null,
    moduleId: moduleMeta.moduleId,
    moduleName: moduleMeta.moduleName,
  };
}

function mapComponent(raw, allowedChartClasses, moduleMeta) {
  const isChart = isChartClassification(raw.classification, allowedChartClasses);
  return {
    id: getComponentKey(raw),
    componentDocNumber: raw.componentDocNumber ?? null,
    componentDamId: raw.componentDamId ?? null,
    componentUrl: String(raw.componentUrl),
    classification: raw.classification ?? 'Unknown',
    subType: raw.subType ?? null,
    title: raw.title ? String(raw.title).trim() : null,
    componentName: raw.componentName ?? null,
    mustUse: Boolean(raw.mustUse),
    mlrStatus: raw.mlrStatus ?? null,
    isChart,
    condition: isChart ? 'A' : 'B',
    moduleId: moduleMeta.moduleId,
    moduleName: moduleMeta.moduleName,
  };
}

/**
 * Partition components into Condition A (charts) and Condition B (all others),
 * and build responsive grid rows for Condition B.
 *
 * Layout rules for Condition B:
 * - length === 1: 1-column centered
 * - length === 2: 2 equal columns
 * - length === 3: 3 equal columns
 * - length >= 4: max 3 columns per row, wrapping remaining items onto next row
 */
function partitionComponents(components, maxColumnsPerRow = 3) {
  const chartComponents = components.filter((c) => c.isChart);
  const otherComponents = components.filter((c) => !c.isChart);
  const totalOther = otherComponents.length;

  let otherRows = [];
  if (totalOther === 1) {
    otherRows = [{ items: otherComponents, columns: 1, colWidthPercent: '100%', centeredSingle: true }];
  } else if (totalOther === 2) {
    otherRows = [{ items: otherComponents, columns: 2, colWidthPercent: '50%', centeredSingle: false }];
  } else if (totalOther === 3) {
    otherRows = [{ items: otherComponents, columns: 3, colWidthPercent: '33.3333%', centeredSingle: false }];
  } else if (totalOther >= 4) {
    const chunks = chunkArray(otherComponents, maxColumnsPerRow);
    otherRows = chunks.map((items) => ({
      items,
      columns: items.length,
      // Keep columns aligned to the 3-column grid rhythm when wrapping (e.g., 3 + 1 or 3 + 2).
      colWidthPercent: items.length === 1 ? '44%' : getColumnWidthPercent(items.length === 2 ? 2 : maxColumnsPerRow),
      gridColumns: maxColumnsPerRow,
      isPartialRow: items.length < maxColumnsPerRow,
      centeredSingle: items.length === 1,
    }));
  }

  return { chartComponents, otherComponents, otherRows };
}

/**
 * Collect deduplicated scientific footnotes, abbreviations, and references from claims.
 */
function collectCompliance(allClaims) {
  const footnoteSet = new Set();
  const abbrevSet = new Set();
  const refMap = new Map();

  for (const claim of allClaims) {
    if (claim.footnotes) {
      const clean = String(claim.footnotes).trim();
      if (clean) footnoteSet.add(clean);
    }
    if (claim.abbreviation) {
      const clean = String(claim.abbreviation).trim();
      if (clean) abbrevSet.add(clean);
    }
    for (const ref of claim.references || []) {
      const name = String(ref?.documentName ?? '').replace(/\s+/g, ' ').trim();
      if (!name) continue;
      if (!refMap.has(name)) {
        refMap.set(name, {
          name,
          url: ref?.documentUrl || null,
        });
      }
    }
  }

  return {
    footnotes: [...footnoteSet],
    abbreviations: [...abbrevSet],
    references: [...refMap.values()],
  };
}

/**
 * Normalize a single module record.
 */
function normalizeSingleModule(rawMod, index, opts) {
  const moduleMeta = {
    moduleId: rawMod.moduleId ?? `module-${index}`,
    moduleName: String(rawMod.moduleName ?? `Module ${index + 1}`).trim(),
    moduleDamName: rawMod.moduleDamName ?? null,
    nextUniqueModuleCode: rawMod.nextUniqueModuleCode ?? null,
    productName: rawMod.productName ?? null,
    countryName: rawMod.countryName ?? null,
    languageName: rawMod.languageName ?? null,
    topicName: rawMod.topicName ?? null,
    subtopicName: rawMod.subtopicName ?? null,
    audienceName: rawMod.audienceName ?? null,
    communicationObjectives: rawMod.communicationObjectives
      ? String(rawMod.communicationObjectives).trim()
      : null,
    mlrStatus: rawMod.mlrStatus ?? null,
    creativeAgencyName: rawMod.creativeAgencyName ?? null,
  };

  // 1. Claims
  const claims = [];
  const claimIdsInClaims = new Set();
  for (const rawClaim of Array.isArray(rawMod.claims) ? rawMod.claims : []) {
    if (!rawClaim?.matchText) continue;
    if (!isAllowedByMlr(rawClaim, opts.onlyAvailableForUse)) continue;
    const mapped = mapClaim(rawClaim, 'claims', moduleMeta);
    claims.push(mapped);
    claimIdsInClaims.add(mapped.id);
  }

  // 2. Related Claims (supports top-level, claims[*].relatedClaims, and components[*].relatedClaims)
  const rawRelatedSources = [];
  if (Array.isArray(rawMod.relatedClaims)) {
    for (const rc of rawMod.relatedClaims) rawRelatedSources.push({ rc, source: 'module.relatedClaims' });
  }
  for (const rawClaim of Array.isArray(rawMod.claims) ? rawMod.claims : []) {
    for (const rc of Array.isArray(rawClaim.relatedClaims) ? rawClaim.relatedClaims : []) {
      rawRelatedSources.push({ rc, source: 'claims.relatedClaims' });
    }
  }
  for (const rawComp of Array.isArray(rawMod.components) ? rawMod.components : []) {
    for (const rc of Array.isArray(rawComp.relatedClaims) ? rawComp.relatedClaims : []) {
      rawRelatedSources.push({ rc, source: 'components.relatedClaims' });
    }
  }

  const relatedClaims = [];
  const seenRelated = new Set();
  for (const { rc, source } of rawRelatedSources) {
    if (!rc?.matchText) continue;
    if (!isAllowedByMlr(rc, opts.onlyAvailableForUse)) continue;
    const mapped = mapClaim(rc, source, moduleMeta);
    if (opts.deduplicateRelatedClaims && (claimIdsInClaims.has(mapped.id) || seenRelated.has(mapped.id))) {
      continue;
    }
    seenRelated.add(mapped.id);
    relatedClaims.push(mapped);
  }

  // 3. Reusable Texts
  const reusableTexts = [];
  for (const rawRt of Array.isArray(rawMod.reusableTexts) ? rawMod.reusableTexts : []) {
    if (!rawRt?.matchText) continue;
    if (!isAllowedByMlr(rawRt, opts.onlyAvailableForUse)) continue;
    reusableTexts.push(mapReusableText(rawRt, moduleMeta));
  }

  // 4. Components
  const components = [];
  for (const rawComp of Array.isArray(rawMod.components) ? rawMod.components : []) {
    if (!rawComp?.componentUrl) continue;
    if (!isAllowedByMlr(rawComp, opts.onlyAvailableForUse)) continue;
    components.push(mapComponent(rawComp, opts.chartClassifications, moduleMeta));
  }

  const { chartComponents, otherComponents, otherRows } = partitionComponents(
    components,
    opts.maxColumnsPerRow
  );

  return {
    ...moduleMeta,
    index,
    claims,
    relatedClaims,
    reusableTexts,
    components,
    chartComponents,
    otherComponents,
    otherRows,
  };
}

function dedupeBy(items, keyFn) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = keyFn(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/**
 * Normalize an array of raw pharma content modules into a deterministic render model.
 */
export function normalizeModules(rawModules, options = {}) {
  if (!Array.isArray(rawModules)) {
    throw new TypeError('Input modules must be an array.');
  }

  const opts = mergeOptions(options);
  const modules = rawModules.map((mod, idx) => normalizeSingleModule(mod, idx, opts));

  const allClaims = modules.flatMap((m) => m.claims);
  const allRelatedClaims = modules.flatMap((m) => m.relatedClaims);
  const allReusableTexts = modules.flatMap((m) => m.reusableTexts);
  const allComponents = modules.flatMap((m) => m.components);

  const mergedClaims = dedupeBy(allClaims, (c) => c.id);
  const mergedClaimIds = new Set(mergedClaims.map((c) => c.id));
  const mergedRelatedClaims = dedupeBy(
    opts.deduplicateRelatedClaims
      ? allRelatedClaims.filter((rc) => !mergedClaimIds.has(rc.id))
      : allRelatedClaims,
    (c) => c.id
  );
  const mergedReusableTexts = dedupeBy(allReusableTexts, (r) => r.id);
  const mergedComponents = dedupeBy(allComponents, (c) => c.componentUrl);
  const mergedPartition = partitionComponents(mergedComponents, opts.maxColumnsPerRow);

  const products = [...new Set(modules.map((m) => m.productName).filter(Boolean))];
  const countries = [...new Set(modules.map((m) => m.countryName).filter(Boolean))];
  const languages = [...new Set(modules.map((m) => m.languageName).filter(Boolean))];
  const audiences = [...new Set(modules.map((m) => m.audienceName).filter(Boolean))];
  const topics = [...new Set(modules.map((m) => m.topicName).filter(Boolean))];
  const objectives = [...new Set(modules.map((m) => m.communicationObjectives).filter(Boolean))];

  const meta = {
    moduleCount: modules.length,
    productName: products[0] || 'Healthcare Update',
    products,
    countryName: countries[0] || '',
    countries,
    languageName: languages[0] || 'English',
    languages,
    audienceName: audiences[0] || 'Healthcare Professionals',
    audiences,
    topics,
    communicationObjectives: objectives,
    counts: {
      claims: allClaims.length,
      relatedClaims: allRelatedClaims.length,
      reusableTexts: allReusableTexts.length,
      components: allComponents.length,
      charts: allComponents.filter((c) => c.isChart).length,
      otherVisuals: allComponents.filter((c) => !c.isChart).length,
    },
    isSpanish: languages.some((l) => l.toLowerCase().includes('span') || l.toLowerCase().includes('espa')),
  };

  return {
    mode: opts.mode,
    modules,
    merged: {
      claims: mergedClaims,
      relatedClaims: mergedRelatedClaims,
      reusableTexts: mergedReusableTexts,
      components: mergedComponents,
      ...mergedPartition,
    },
    compliance: collectCompliance([...allClaims, ...allRelatedClaims]),
    meta,
  };
}
