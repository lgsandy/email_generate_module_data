import { generatePharmaEmail } from './index.js';
import data from "../moduleDataTest.json" with { type: 'json' };;
import templateDta from "../template.json" with { type: 'json' };;
import { writeFile } from 'node:fs/promises';

async function main() {

    try {
        const { mjml, html, design, auditReport } = await generatePharmaEmail(data, {
            mode: 'per-module', // or 'merged'
            useAI: true,
            onlyAvailableForUse: false,
            deduplicateRelatedClaims: true,
            includeComplianceFooter: true,
            brandDesign: {
                palette: {
                    primary: '#0F4C5C',
                    primaryDark: '#0A2540',
                    accent: '#0EA5A4',
                    accentSoft: '#E6F7F7',
                    footerBg: '#0F172A',
                },
                typography: {
                    fontFamily: "'Segoe UI', Helvetica, Arial, sans-serif",
                    baseFontSize: '14px',
                },
                radius: {
                    card: '16px',
                    button: '999px',
                    image: '10px',
                },
                citations: {
                    footnoteColor: '#0284C7',
                    glossaryColor: '#0D9488',
                    referenceColor: '#475569',
                },
                // componentStyles: { highlightCardVariant: 'accent-stripe' }, 'accent-stripe' | 'dark-spotlight' | 'top-rule-card' | 'minimal-quote'
                // componentStyles: { highlightCardVariant: 'minimal-quote' }
            },
            cta: {
                enabled: true,
                label: 'Explore Medical Resources',
                link: 'https://your-portal.example/resources',
                // Optional overrides:
                // headline: '...',
                // description: '...',
                // eyebrow: '...',
                // secondaryNote: '...',
                // templateMode: 'when-provided', // 'when-provided' | 'always' | 'never'
            },
            // Omit `template` for standalone mode, or pass a file path / parsed MJML JSON AST object:
            template: templateDta,
        });
        console.log(html);
        await writeFile('generated_email.html', html, 'utf8');
        console.log('index.html has been saved!',auditReport);
    } catch (err) {
        console.error('Error:', err);
    }

}
main().then().catch()