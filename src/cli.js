import fs from 'node:fs/promises';
import path from 'node:path';
import { generatePharmaEmail } from './index.js';

function parseArgs(argv) {
  const args = {
    input: 'moduleDataTest.json',
    template: null,
    brandDesign: null,
    out: 'output',
    mode: 'per-module',
    useAI: true,
    onlyAvailableForUse: false,
    deduplicateRelatedClaims: true,
    includeComplianceFooter: true,
    superscriptMode: 'per-section',
    cta: { enabled: true },
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    switch (token) {
      case '--input':
      case '-i':
        args.input = argv[++i];
        break;
      case '--template':
      case '-t':
        args.template = argv[++i];
        break;
      case '--brand-design':
      case '-b':
        args.brandDesign = argv[++i];
        break;
      case '--out':
      case '-o':
        args.out = argv[++i];
        break;
      case '--mode':
        args.mode = argv[++i];
        break;
      case '--superscript-mode':
        args.superscriptMode = argv[++i];
        break;
      case '--no-ai':
        args.useAI = false;
        break;
      case '--only-available':
        args.onlyAvailableForUse = true;
        break;
      case '--keep-duplicate-related':
        args.deduplicateRelatedClaims = false;
        break;
      case '--no-compliance':
        args.includeComplianceFooter = false;
        break;
      case '--cta-link':
      case '--cta-url':
        args.cta.link = argv[++i];
        break;
      case '--cta-label':
        args.cta.label = argv[++i];
        break;
      case '--cta-headline':
        args.cta.headline = argv[++i];
        break;
      case '--cta-description':
        args.cta.description = argv[++i];
        break;
      case '--cta-template-mode':
        args.cta.templateMode = argv[++i];
        break;
      case '--no-cta':
        args.cta.enabled = false;
        break;
      default:
        throw new Error(`Unknown argument: ${token}`);
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const inputPath = path.resolve(process.cwd(), args.input);
  const outDir = path.resolve(process.cwd(), args.out);

  const rawJson = await fs.readFile(inputPath, 'utf8');
  const modules = JSON.parse(rawJson);

  console.log(`Loaded ${Array.isArray(modules) ? modules.length : 0} module(s) from ${inputPath}`);
  console.log(
    `Mode: ${args.template ? 'template-inject' : args.mode} | AI Design Director: ${args.useAI ? 'enabled (Azure OpenAI)' : 'disabled (offline)'}`
  );
  console.log(
    `Options: template=${args.template || 'none'} | brandDesign=${args.brandDesign || 'default'} | cta=${
      args.cta.enabled === false ? 'disabled' : args.cta.label || args.cta.link ? `${args.cta.label || '(auto)'} -> ${args.cta.link || '(default)'}` : 'auto'
    }`
  );

  const result = await generatePharmaEmail(modules, {
    mode: args.mode,
    useAI: args.useAI,
    onlyAvailableForUse: args.onlyAvailableForUse,
    deduplicateRelatedClaims: args.deduplicateRelatedClaims,
    includeComplianceFooter: args.includeComplianceFooter,
    superscriptMode: args.superscriptMode,
    brandDesign: args.brandDesign,
    cta: args.cta,
    template: args.template,
  });

  await fs.mkdir(outDir, { recursive: true });
  const writes = [
    fs.writeFile(path.join(outDir, 'email.mjml'), result.mjml, 'utf8'),
    fs.writeFile(path.join(outDir, 'email.html'), result.html, 'utf8'),
    fs.writeFile(path.join(outDir, 'design.json'), JSON.stringify(result.design, null, 2), 'utf8'),
    fs.writeFile(path.join(outDir, 'audit-report.json'), JSON.stringify(result.auditReport, null, 2), 'utf8'),
  ];
  if (result.templateAst) {
    writes.push(
      fs.writeFile(
        path.join(outDir, 'template-merged.json'),
        JSON.stringify(result.templateAst, null, 2),
        'utf8'
      )
    );
  }
  await Promise.all(writes);

  console.log(`Design source: ${result.designSource}`);
  if (result.warnings.length > 0) {
    console.warn('Warnings:');
    result.warnings.forEach((w) => console.warn('  -', w));
  }
  console.log('Audit summary:', JSON.stringify(result.auditReport.summary));
  console.log(`Audit passed: ${result.auditReport.passed}`);
  if (!result.auditReport.passed) {
    console.error('Audit errors:', result.auditReport.errors);
    process.exitCode = 1;
  }
  console.log(`Outputs written to ${outDir}`);
}

main().catch((err) => {
  console.error('Failed to generate email:', err);
  process.exit(1);
});
