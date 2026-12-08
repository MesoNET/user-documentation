#!/usr/bin/env node
/**
 * Convertit la source Markdown des CGU Nova-Cloud en page HTML prête à
 * imprimer. Le PDF est ensuite produit par Chromium (voir
 * generate-cgu-nova-cloud.sh).
 *
 * Usage : node build-cgu-nova-cloud.mjs <source.md> <sortie.html>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { marked } from "marked";

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error("Usage : node build-cgu-nova-cloud.mjs <source.md> <sortie.html>");
  process.exit(1);
}

const body = marked.parse(readFileSync(input, "utf8"));

const html = `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <title>Conditions générales d'utilisation de Nova-Cloud</title>
    <style>
      @page {
        size: A4;
        margin: 22mm 20mm 24mm 20mm;
      }
      :root {
        --accent: #1f4e79;
        --text: #1c1c1c;
      }
      * {
        box-sizing: border-box;
      }
      body {
        margin: 0;
        color: var(--text);
        font-family: "DejaVu Sans", "Liberation Sans", Arial, sans-serif;
        font-size: 10.5pt;
        line-height: 1.5;
      }
      h1 {
        margin: 0 0 4mm;
        color: var(--accent);
        font-size: 21pt;
        line-height: 1.2;
      }
      h2 {
        margin: 8mm 0 3mm;
        padding-bottom: 1.5mm;
        border-bottom: 1px solid #c9d4df;
        color: var(--accent);
        font-size: 14pt;
        line-height: 1.25;
        break-after: avoid;
      }
      h3 {
        margin: 6mm 0 2mm;
        color: var(--accent);
        font-size: 11.5pt;
        break-after: avoid;
      }
      p {
        margin: 0 0 3mm;
      }
      ul {
        margin: 0 0 3mm;
        padding-left: 6mm;
      }
      li {
        margin-bottom: 1.2mm;
      }
      a {
        color: var(--accent);
        text-decoration: none;
        overflow-wrap: anywhere;
      }
      strong {
        font-weight: 700;
      }
      h1 + p {
        margin-bottom: 6mm;
        color: #444;
      }
    </style>
  </head>
  <body>
    <main>
${body}
    </main>
  </body>
</html>
`;

writeFileSync(output, html);
console.log(`HTML écrit : ${output}`);