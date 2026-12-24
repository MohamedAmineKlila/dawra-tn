/**
 * md_to_pdf.mjs — Markdown → print-quality PDF.
 *
 * Renders the source with `marked` (GFM tables), embeds local images as
 * data URIs, styles it on the project's design system (navy/teal,
 * Bahnschrift / Segoe UI / Cascadia Mono), then prints it to PDF with
 * headless system Edge via Playwright — the same pipeline the app
 * screenshots use.
 *
 *   node md_to_pdf.mjs --input ../docs/REPORT.md [--output ../docs/REPORT.pdf]
 *
 * Note: the bundled md-to-pdf skill script (pdfkit) has no table or
 * inline-markup support, which this report needs — hence this script.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { marked } from 'marked';
import { chromium } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  let input = '';
  let output = '';
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--input' || a === '-i') input = argv[++i];
    else if (a === '--output' || a === '-o') output = argv[++i];
  }
  if (!input) {
    console.error('Missing --input');
    process.exit(1);
  }
  input = path.resolve(input);
  if (!output) output = input.replace(/\.md$/i, '.pdf');
  output = path.resolve(output);
  return { input, output };
}

const { input, output } = parseArgs(process.argv.slice(2));
let md = fs.readFileSync(input, 'utf8');
const baseDir = path.dirname(input);

/* ── 1 · embed local images as data URIs ─────────────────────────────── */
md = md.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, src) => {
  if (/^(https?:|data:)/i.test(src)) return m;
  const file = path.resolve(baseDir, decodeURIComponent(src));
  if (!fs.existsSync(file)) {
    console.warn(`  ! image not found, left as-is: ${src}`);
    return m;
  }
  const ext = path.extname(file).slice(1).toLowerCase();
  const mime = ext === 'jpg' ? 'jpeg' : ext;
  return `![${alt}](data:image/${mime};base64,${fs.readFileSync(file).toString('base64')})`;
});

/* ── 2 · markdown → HTML, split into page sections at every h2 ───────── */
let body = marked.parse(md, { gfm: true, breaks: false });

/* marked emits plain <p><img></p> — wrap each image with its caption in
   a real <figure> so the layout CSS (sizing, break-inside, caption)
   actually applies. */
body = body.replace(
  /<p><img([^>]*)><\/p>\s*<p><strong>(Figure[^]*?)<\/strong>([^]*?)<\/p>/g,
  '<figure><img$1><figcaption><strong>$2</strong>$3</figcaption></figure>',
);
body = body.replace(/<p><img([^>]*)><\/p>/g, '<figure><img$1></figure>');
body = body.replace(/<!-- gallery -->([\s\S]*?)<!-- \/gallery -->/,
                    (_, inner) => `<div class="gallery">${inner}</div>`);

const parts = body.split(/(?=<h2[\s>])/);
const cover = parts[0];
const sections = parts
  .slice(1)
  .map((s) => `<section class="sect">${s}</section>`)
  .join('\n');

/* ── 3 · document shell ──────────────────────────────────────────────── */
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>DAWRA TN — Project Report</title>
<style>
  @page { size: A4; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: 'Segoe UI', 'Segoe UI Variable', Tahoma, sans-serif;
    font-size: 9pt; line-height: 1.42; color: #23303f;
    -webkit-font-smoothing: antialiased;
  }
  .cover { break-after: page; }

  h1 {
    font-family: 'Bahnschrift SemiBold Condensed', 'Bahnschrift', sans-serif;
    font-size: 31pt; line-height: 1.04; color: #0B2545;
    margin: 40mm 0 3mm 0; letter-spacing: .2px;
  }
  h1 + p { font-size: 12pt; color: #0ea5a4; margin: 0 0 7mm 0; }
  h2 {
    font-family: 'Bahnschrift SemiBold Condensed', 'Bahnschrift', sans-serif;
    font-size: 16pt; color: #0B2545; margin: 6mm 0 2.5mm 0;
    padding-bottom: 1.5mm; border-bottom: 2px solid #0ea5a4;
    break-after: avoid;
  }
  h3 {
    font-family: 'Bahnschrift', 'Segoe UI Semibold', sans-serif;
    font-size: 11.5pt; color: #0B2545; margin: 4mm 0 1.2mm 0;
    break-after: avoid;
  }
  p { margin: 0 0 2.2mm 0; }
  strong { color: #0B2545; }
  a { color: #0ea5a4; text-decoration: none; word-break: break-all; }
  ul, ol { margin: 0 0 2.5mm 0; padding-left: 6mm; }
  li { margin-bottom: 1mm; }
  li::marker { color: #0ea5a4; }
  hr { border: none; border-top: 1px solid #dfe5ec; margin: 5mm 0; }

  blockquote {
    margin: 2.5mm 0 3.5mm 0; padding: 2.5mm 3.5mm;
    background: #f2f7f7; border-left: 3px solid #0ea5a4;
    color: #33465c; font-size: 8.8pt; break-inside: avoid;
  }
  blockquote p { margin: 0; }

  code {
    font-family: 'Cascadia Mono', Consolas, monospace;
    font-size: 8.2pt; background: #eef2f6; color: #0B2545;
    padding: .3mm 1mm; border-radius: 2px;
  }
  pre {
    background: #0B2545; color: #d9e2ee; padding: 3mm 3.5mm;
    border-radius: 3px; overflow: hidden; break-inside: avoid;
  }
  pre code { background: none; color: inherit; font-size: 7.6pt; line-height: 1.38; padding: 0; }

  table {
    width: 100%; border-collapse: collapse; margin: 2mm 0 3mm 0;
    font-size: 8.1pt; break-inside: auto;
  }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th {
    background: #0B2545; color: #fff; text-align: left;
    font-family: 'Bahnschrift', 'Segoe UI Semibold', sans-serif;
    font-weight: 600; padding: 1.3mm 2mm; letter-spacing: .2px;
  }
  td { padding: 1.1mm 2mm; border-bottom: 1px solid #e4eaef; vertical-align: top; }
  tbody tr:nth-child(even) td { background: #f6f8fa; }
  td code { background: none; padding: 0; }

  img { max-width: 100%; }
  figure { margin: 3mm 0 3.5mm 0; break-inside: avoid; }
  figure img {
    max-width: 100%; max-height: 76mm; width: auto; height: auto;
    display: block; margin: 0 auto;
    border: 1px solid #dfe5ec; border-radius: 3px;
  }
  figcaption, figure + p {
    font-family: 'Cascadia Mono', Consolas, monospace;
    font-size: 7.4pt; color: #7c8aa0; margin-top: 1.4mm;
    letter-spacing: .3px;
  }
  .gallery {
    display: grid; grid-template-columns: 1fr 1fr; gap: 3.5mm 3mm;
    margin: 3mm 0 4mm 0;
  }
  .gallery figure { margin: 0; break-inside: avoid; }
  .gallery figure img {
    width: 100%; max-height: 42mm; height: auto; margin: 0;
  }
  .gallery figcaption {
    font-size: 7pt; margin-top: 1.2mm; line-height: 1.3;
  }

  .sect > h2:first-child { margin-top: 0; }
</style>
</head>
<body>
${cover}
${sections}
</body>
</html>`;

/* ── 4 · print to PDF with headless Edge ─────────────────────────────── */
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'load', timeout: 60000 });
  await page.emulateMedia({ media: 'print' });
  await page.pdf({
    path: output,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: `
      <div style="width:100%;padding:0 16mm;font-family:'Segoe UI',sans-serif;
                  font-size:7.5px;color:#7c8aa0;display:flex;justify-content:space-between;">
        <span>DAWRA TN · Project Report · v1.0 · 23 December 2026</span>
        <span>page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
      </div>`,
    margin: { top: '15mm', bottom: '14mm', left: '16mm', right: '16mm' },
  });
} finally {
  await browser.close();
}

const kb = Math.round(fs.statSync(output).size / 1024);
console.log(`SAVED ${output}  (${kb} KB)`);
