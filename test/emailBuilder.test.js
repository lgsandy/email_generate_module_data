import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  generatePharmaEmail,
  normalizeModules,
  buildDefaultDesign,
  buildEmailMjml,
  auditEmailOutput,
} from '../src/index.js';
import { isChartClassification } from '../src/mjml/utils.js';

const sampleDataPath = path.resolve(process.cwd(), 'moduleDataTest.json');
const sampleModules = JSON.parse(await fs.readFile(sampleDataPath, 'utf8'));
const templatePath = path.resolve(process.cwd(), 'template.json');
const sampleTemplateAst = JSON.parse(await fs.readFile(templatePath, 'utf8'));

test('Condition A matches chart/graphic classifications case-insensitively', () => {
  assert.equal(isChartClassification('Data Chart'), true);
  assert.equal(isChartClassification('data graphic'), true);
  assert.equal(isChartClassification('PIE CHART'), true);
  assert.equal(isChartClassification('  Bar Chart  '), true);
  assert.equal(isChartClassification('Illustration'), false);
  assert.equal(isChartClassification('Icon'), false);
  assert.equal(isChartClassification('Data Infographic'), false);
});

test('Condition B grid layout handles 1, 2, 3, 4, 5, and 10 items', () => {
  const makeComponents = (n) =>
    Array.from({ length: n }, (_, i) => ({
      componentId: `c-${i}`,
      componentUrl: `https://example.com/img-${i}.png`,
      classification: 'Illustration',
      title: `Hidden Title ${i}`,
    }));

  for (const [count, expectedRows] of [
    [1, [1]],
    [2, [2]],
    [3, [3]],
    [4, [3, 1]],
    [5, [3, 2]],
    [10, [3, 3, 3, 1]],
  ]) {
    const norm = normalizeModules([
      { moduleId: `m-${count}`, moduleName: `Test ${count}`, components: makeComponents(count) },
    ]);
    const rowLengths = norm.modules[0].otherRows.map((r) => r.items.length);
    assert.deepEqual(rowLengths, expectedRows, `Expected rows ${expectedRows} for ${count} items`);
  }
});

test('Strict order: claims -> relatedClaims -> reusableTexts -> components -> cta', async () => {
  const synthetic = [
    {
      moduleId: 'syn-1',
      moduleName: 'Synthetic Module',
      productName: 'DemoRx',
      languageName: 'English',
      claims: [
        { claimId: 'cl-1', matchText: 'Primary claim <85% threshold & high efficacy.' },
      ],
      relatedClaims: [
        { claimId: 'rc-1', matchText: 'Related supporting claim text.' },
      ],
      reusableTexts: [
        { reusableTextId: 'rt-1', matchText: 'Reusable approved copy block.' },
      ],
      components: [
        {
          componentId: 'comp-other-1',
          componentUrl: 'https://example.com/icon1.png',
          classification: 'Icon',
          title: 'MUST_NOT_APPEAR_ICON_TITLE',
        },
        {
          componentId: 'comp-chart-1',
          componentUrl: 'https://example.com/chart1.png',
          classification: 'bar chart',
          title: 'MUST_APPEAR_CHART_TITLE',
        },
        {
          componentId: 'comp-other-2',
          componentUrl: 'https://example.com/icon2.png',
          classification: 'Illustration',
          title: 'MUST_NOT_APPEAR_ILLUST_TITLE',
        },
      ],
    },
  ];

  const result = await generatePharmaEmail(synthetic, {
    useAI: false,
    validationLevel: 'strict',
    cta: {
      url: 'https://example.org/resources',
      buttonLabel: 'Open Resources',
    },
  });

  assert.equal(result.auditReport.passed, true, JSON.stringify(result.auditReport.errors));
  assert.equal(result.mjmlErrors.length, 0);

  const idxClaims = result.mjml.indexOf('<!-- SECTION:claims -->');
  const idxRelated = result.mjml.indexOf('<!-- SECTION:relatedClaims -->');
  const idxReusable = result.mjml.indexOf('<!-- SECTION:reusableTexts -->');
  const idxComponents = result.mjml.indexOf('<!-- SECTION:components -->');
  const idxCta = result.mjml.indexOf('<!-- SECTION:cta -->');

  assert.ok(idxClaims > 0 && idxClaims < idxRelated);
  assert.ok(idxRelated < idxReusable);
  assert.ok(idxReusable < idxComponents);
  assert.ok(idxComponents < idxCta);

  // Condition A title appears, Condition B titles never appear in gallery HTML
  assert.ok(result.html.includes('MUST_APPEAR_CHART_TITLE'));
  assert.ok(!result.html.includes('MUST_NOT_APPEAR_ICON_TITLE'));
  assert.ok(!result.html.includes('MUST_NOT_APPEAR_ILLUST_TITLE'));

  // Escaping preserved visible characters
  assert.ok(result.html.includes('&lt;85%'));
  assert.ok(result.html.includes('threshold &amp; high efficacy.'));

  // Custom CTA applied
  assert.ok(result.html.includes('https://example.org/resources'));
  assert.ok(result.html.includes('Open Resources'));
});

test('CTA can be disabled via options.cta.enabled = false', async () => {
  const result = await generatePharmaEmail(sampleModules.slice(0, 1), {
    useAI: false,
    cta: { enabled: false },
  });
  assert.equal(result.mjml.includes('<!-- SECTION:cta -->'), false);
  assert.equal(result.auditReport.passed, true);
});

test('Full moduleDataTest.json compiles cleanly and passes audit in offline per-module mode', async () => {
  const result = await generatePharmaEmail(sampleModules, {
    useAI: false,
    mode: 'per-module',
    validationLevel: 'strict',
  });

  assert.equal(result.mjmlErrors.length, 0, JSON.stringify(result.mjmlErrors));
  assert.equal(result.auditReport.passed, true, JSON.stringify(result.auditReport.errors));
  assert.equal(result.auditReport.summary.modules, sampleModules.length);
  const expectedCharts = sampleModules.reduce(
    (s, m) => s + (m.components || []).filter((c) => isChartClassification(c.classification)).length,
    0
  );
  const expectedOther = sampleModules.reduce(
    (s, m) => s + (m.components || []).filter((c) => !isChartClassification(c.classification)).length,
    0
  );
  assert.equal(result.auditReport.summary.conditionACharts, expectedCharts);
  assert.equal(result.auditReport.summary.conditionBOther, expectedOther);
});

test('Merged mode works and passes audit', async () => {
  const norm = normalizeModules(sampleModules, { mode: 'merged' });
  const design = buildDefaultDesign(norm);
  const { mjml, html, mjmlErrors } = buildEmailMjml(norm, design, { mode: 'merged', validationLevel: 'strict' });
  const report = auditEmailOutput({ mjml, html, mjmlErrors, normalized: norm, options: { mode: 'merged' } });

  assert.equal(mjmlErrors.length, 0);
  assert.equal(report.passed, true, JSON.stringify(report.errors));
});

test('Missing optional arrays handled gracefully', async () => {
  const minimal = [
    {
      moduleId: 'min-1',
      moduleName: 'Minimal',
      claims: [{ claimId: 'c1', matchText: 'Single approved claim.' }],
    },
  ];
  const result = await generatePharmaEmail(minimal, { useAI: false });
  assert.equal(result.auditReport.passed, true);
});

test('Template mode injects after {{customText(60)}}, appends citations with <sup>, hides moduleName & extra content', async () => {
  const result = await generatePharmaEmail(sampleModules, {
    useAI: false,
    templateAst: sampleTemplateAst,
  });

  assert.equal(result.auditReport.passed, true, JSON.stringify(result.auditReport.errors));
  assert.ok(result.templateAst, 'Expected updated templateAst JSON to be returned');

  // Anchor placement check
  const idxSalutation = result.html.indexOf('{{customText(60)}}');
  const idxFirstClaim = result.html.indexOf('data-eb-section="claims"');
  const idxClosing = result.html.indexOf('userName}}');
  assert.ok(idxSalutation > 0 && idxSalutation < idxFirstClaim);
  assert.ok(idxFirstClaim < idxClosing);

  // Module names and codes MUST NOT appear
  for (const forbidden of ['Module13', 'Module 37', 'Module40', 'Module12', 'Module37', 'CM-002071', 'BI_Module_325']) {
    assert.equal(result.html.includes(forbidden), false, `Found forbidden module name/code: ${forbidden}`);
  }

  // Zero extra standalone chrome
  assert.equal(result.mjml.includes('<!-- SECTION:hero -->'), false);
  assert.equal(result.mjml.includes('<!-- SECTION:cta -->'), false);
  assert.equal(result.mjml.includes('<!-- SECTION:compliance -->'), false);

  // Citations & superscripts present and deduplicated
  assert.ok(result.citations.footnotes.length > 0);
  assert.ok(result.citations.glossary.length > 0);
  assert.ok(result.citations.references.length > 0);
  assert.ok(result.html.includes('data-cite="footnote"'));
  assert.ok(result.html.includes('data-cite="glossary"'));
  assert.ok(result.html.includes('data-cite="reference"'));

  // Quote-wrapped duplicate footnote deduplicates cleanly (tested deterministically)
  const dedupeTest = await generatePharmaEmail(
    [
      {
        moduleId: 'm-dedupe',
        moduleName: 'DedupeMod',
        claims: [
          { claimId: 'd1', matchText: 'Claim one.', footnotes: 'Same footnote text.' },
          { claimId: 'd2', matchText: 'Claim two.', footnotes: '"Same footnote text."' },
        ],
      },
    ],
    { useAI: false, templateAst: sampleTemplateAst }
  );
  assert.equal(dedupeTest.citations.footnotes.length, 1);
  assert.deepEqual(
    dedupeTest.citations.byClaimId.get('d1')?.footnoteIds,
    dedupeTest.citations.byClaimId.get('d2')?.footnoteIds
  );

  // Existing template.json prefixes retained in merged AST
  const sections = result.templateAst.children[1].children[0].children;
  const fnSection = sections.find((s) => s.attributes?.sectionName === 'Footnotes');
  const glSection = sections.find((s) => s.attributes?.sectionName === 'Glossary');
  const refSection = sections.find((s) => s.attributes?.sectionName === 'References');
  assert.ok(fnSection.children[0].children[0].content.includes('Footnotes:'));
  assert.ok(glSection.children[0].children[0].content.includes('Abbreviations:'));
  assert.ok(refSection.children[0].children[0].content.includes('References:'));
});

test('Template mode supports claim.glossary field alongside claim.abbreviation', async () => {
  const syn = [
    {
      moduleId: 'm-g',
      moduleName: 'HiddenMod',
      claims: [
        {
          claimId: 'cg-1',
          matchText: 'Synthetic claim text.',
          footnotes: 'Synthetic footnote.',
          abbreviation: 'AB: alpha beta.',
          glossary: 'GL: gamma lambda.',
          references: [{ documentName: 'Ref One 2026', documentUrl: 'https://example.com/ref1' }],
        },
      ],
    },
  ];

  const result = await generatePharmaEmail(syn, {
    useAI: false,
    templateAst: sampleTemplateAst,
  });

  assert.equal(result.auditReport.passed, true, JSON.stringify(result.auditReport.errors));
  assert.equal(result.citations.glossary.length, 2);
  assert.ok(result.html.includes('AB: alpha beta'));
  assert.ok(result.html.includes('GL: gamma lambda'));
  assert.equal(result.html.includes('HiddenMod'), false);
});

test('Unified flow applies brandDesign tokens and cta { label, link } in standalone mode', async () => {
  const brandDesign = {
    palette: {
      primary: '#1D4ED8',
      primaryDark: '#1E3A8A',
      accent: '#C2410C',
      accentSoft: '#FFEDD5',
      cardBg: '#FFFFFF',
      border: '#CBD5E1',
      footerBg: '#0F172A',
    },
    typography: {
      fontFamily: "'Inter', Arial, sans-serif",
      baseFontSize: '15px',
    },
    radius: {
      card: '8px',
      button: '4px',
      image: '6px',
    },
    componentStyles: {
      highlightCardVariant: 'top-rule-card',
    },
  };

  const result = await generatePharmaEmail(sampleModules.slice(0, 1), {
    useAI: false,
    validationLevel: 'strict',
    brandDesign,
    cta: {
      label: 'Visit Brand Hub',
      link: 'https://brand.example.com/hub',
    },
  });

  assert.equal(result.auditReport.passed, true, JSON.stringify(result.auditReport.errors));
  assert.equal(result.mjmlErrors.length, 0);
  assert.equal(result.design.palette.primary, '#1D4ED8');
  assert.equal(result.design.palette.accent, '#C2410C');
  assert.ok(result.html.includes('#1D4ED8'));
  assert.ok(result.html.includes('#C2410C'));
  assert.ok(result.html.includes('Inter'));
  assert.ok(result.mjml.includes('border-radius="4px"'));
  assert.ok(result.mjml.includes('border-radius="8px"'));
  assert.ok(result.html.includes('https://brand.example.com/hub'));
  assert.ok(result.html.includes('Visit Brand Hub'));
});

test('Unified flow applies brandDesign tokens, cta { label, link }, and template path in template mode', async () => {
  const brandDesign = {
    palette: {
      primary: '#4C1D95',
      primaryDark: '#2E1065',
      accent: '#7C3AED',
      accentSoft: '#EDE9FE',
      footerBg: '#1E1B4B',
    },
    typography: {
      fontFamily: "'Roboto', Arial, sans-serif",
    },
    radius: {
      button: '6px',
      image: '8px',
    },
    citations: {
      footnoteColor: '#2563EB',
      glossaryColor: '#059669',
      referenceColor: '#6D28D9',
    },
  };

  const result = await generatePharmaEmail(sampleModules, {
    useAI: false,
    brandDesign,
    template: 'template.json',
    cta: {
      label: 'Access Clinical Portal',
      link: 'https://portal.example.org/clinical',
      headline: 'Explore full clinical data',
    },
  });

  assert.equal(result.auditReport.passed, true, JSON.stringify(result.auditReport.errors));
  assert.ok(result.templateAst);

  // Brand tokens applied across template-mode content, superscripts, and CTA
  assert.ok(result.html.includes('#7C3AED'));
  assert.ok(result.html.includes('#1E1B4B'));
  assert.ok(result.html.includes('Roboto'));
  assert.ok(result.html.includes('color:#2563EB'));
  assert.ok(result.html.includes('color:#059669'));
  assert.ok(result.html.includes('color:#6D28D9'));
  assert.ok(result.mjml.includes('border-radius="6px"'));

  // CTA rendered after injected modules and before closing userName}} / Footnotes
  const idxClaims = result.html.indexOf('data-eb-section="claims"');
  const idxCta = result.html.indexOf('data-eb-section="cta"');
  const idxClosing = result.html.indexOf('userName}}');
  assert.ok(idxClaims > 0 && idxClaims < idxCta);
  assert.ok(idxCta < idxClosing);
  assert.ok(result.html.includes('Access Clinical Portal'));
  assert.ok(result.html.includes('https://portal.example.org/clinical'));
  assert.ok(result.html.includes('Explore full clinical data'));
  assert.equal(result.auditReport.checks.find((c) => c.name === 'template_cta_valid')?.passed, true);
});

test('Invalid brandDesign color token throws descriptive validation error', async () => {
  await assert.rejects(
    () =>
      generatePharmaEmail(sampleModules.slice(0, 1), {
        useAI: false,
        brandDesign: {
          palette: {
            accent: 'not-a-hex',
          },
        },
      }),
    /Invalid brandDesign tokens/
  );
});

test('Template mode supports button-only CTA and respects cta.enabled = false', async () => {
  const withButton = await generatePharmaEmail(sampleModules.slice(0, 1), {
    useAI: false,
    template: sampleTemplateAst,
    cta: {
      label: 'Read More',
      link: 'https://example.com/more',
    },
  });
  assert.equal(withButton.auditReport.passed, true, JSON.stringify(withButton.auditReport.errors));
  assert.ok(withButton.html.includes('Read More'));
  assert.ok(withButton.html.includes('https://example.com/more'));

  const disabled = await generatePharmaEmail(sampleModules.slice(0, 1), {
    useAI: false,
    template: sampleTemplateAst,
    cta: {
      enabled: false,
      label: 'Should Not Render',
      link: 'https://example.com/hidden',
    },
  });
  assert.equal(disabled.auditReport.passed, true, JSON.stringify(disabled.auditReport.errors));
  assert.equal(disabled.html.includes('Should Not Render'), false);
  assert.equal(disabled.mjml.includes('data-eb-section="cta"'), false);
});

test('Footnotes, Abbreviations/Glossary, and References render inline without forced new lines', async () => {
  const result = await generatePharmaEmail(sampleModules, {
    useAI: false,
    template: 'template.json',
  });

  assert.equal(result.auditReport.passed, true, JSON.stringify(result.auditReport.errors));

  // No block-level <div> wrappers for individual citation rows
  assert.equal(result.html.includes('<div data-eb-cite-row='), false);
  assert.ok(result.html.includes('<span data-eb-cite-row="footnote"'));
  assert.ok(result.html.includes('<span data-eb-cite-row="glossary"'));
  assert.ok(result.html.includes('<span data-eb-cite-row="reference"'));

  // Inline inside the existing template.json prefix div (not forced onto a new line after label)
  const sections = result.templateAst.children[1].children[0].children;
  for (const name of ['Footnotes', 'Glossary', 'References']) {
    const content = sections.find((s) => s.attributes?.sectionName === name).children[0].children[0].content;
    assert.ok(!content.includes('</div>\n<span'), `${name} should start inline inside the prefix div`);
    assert.ok(!content.includes('<br/>'), `${name} should not contain forced <br/> line breaks`);
  }
});
