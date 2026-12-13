#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const DITHER_POSTER = 'assets/collage/optimized/inspo-quote-collage-hero-v1.webp';
const DITHER_SHA256 = '2b478a05c1b5f584e78def6de9ba1648d45f3791bcbe123f874db118ab995b7a';

function readFile(rel) {
  return fs.readFileSync(path.join(ROOT, rel));
}

function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function webpDimensions(buf) {
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8 ') {
    return {
      width: buf.readUInt16LE(26) & 0x3fff,
      height: buf.readUInt16LE(28) & 0x3fff
    };
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1
    };
  }
  if (chunk === 'VP8X') {
    return {
      width: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)),
      height: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16))
    };
  }
  throw new Error(`Unsupported WebP header chunk: ${chunk}`);
}

function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,])\s*/g, '$1')
    .replace(/:\s+/g, ':')
    .replace(/;}/g, '}')
    .replace(/\band\(/g, 'and (')
    .trim();
}

function buildFaviconDataUri() {
  const svg = readText('assets/favicon-white-v2.svg');
  const pathMatch = svg.match(/<path[^>]*d="([^"]+)"/s);
  if (!pathMatch) throw new Error('Could not extract SVG path from assets/favicon-white-v2.svg');
  const d = pathMatch[1].replace(/\s+/g, ' ').trim();
  const compactSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1250 1250"><path fill="#fff" d="${d}"/></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(compactSvg);
}

function build() {
  const fontInHead = process.argv.includes('--font-in-head');

  const ditherBytes = readFile(DITHER_POSTER);
  const actualHash = crypto.createHash('sha256').update(ditherBytes).digest('hex');
  if (actualHash !== DITHER_SHA256) {
    throw new Error(`Dither poster checksum mismatch: expected ${DITHER_SHA256}, got ${actualHash}`);
  }

  let html = readText('src/index.html');
  const portfolioCssRaw = readText('portfolio.css');
  const siteJs = readText('site.js').trim();
  const portfolioJs = readText('portfolio.js').trim();

  // Extract @font-face from portfolio.css so we can inline the WOFF2 cleanly.
  const portfolioCssNoFont = portfolioCssRaw.replace(/@font-face\s*\{[^}]*\}/, '');
  const fontBase64 = readFile('assets/fonts/geist-latin.woff2').toString('base64');
  const fontCss = `@font-face{font-family:Geist;src:url("data:font/woff2;base64,${fontBase64}") format("woff2");font-weight:100 900;font-display:swap}`;

  // Merge base inline <style> + portfolio.css into a single render-ready inline <style>.
  const baseStyleMatch = html.match(/<style>([\s\S]*?)<\/style>/);
  if (!baseStyleMatch) throw new Error('Missing base <style> block in src/index.html');
  const combinedCss = minifyCss(baseStyleMatch[1] + '\n' + portfolioCssNoFont);
  const headCss = fontInHead ? fontCss + combinedCss : combinedCss;

  html = html.replace(/<style>[\s\S]*?<\/style>\s*<link rel="stylesheet" href="portfolio\.css" \/>/, `<style>${headCss}</style>`);

  // Inline favicon + header brand mark SVG (0 extra HTTP requests).
  const faviconUri = buildFaviconDataUri();
  html = html.replaceAll('href="assets/favicon-white-v2.svg"', `href="${faviconUri}"`);
  html = html.replaceAll('src="assets/favicon-white-v2.svg"', `src="${faviconUri}"`);

  // Collect and deduplicate all above-the-fold collage assets + shared signature.
  const assetsByPath = new Map();
  let nextId = 0;

  function registerAsset(relPath) {
    if (assetsByPath.has(relPath)) return assetsByPath.get(relPath);
    const buf = readFile(relPath);
    const dims = webpDimensions(buf);
    const entry = {
      id: String(nextId++),
      relPath,
      bytes: buf.length,
      width: dims.width,
      height: dims.height,
      base64: buf.toString('base64')
    };
    assetsByPath.set(relPath, entry);
    return entry;
  }

  // Replace img src="assets/collage/optimized/..." with data-h="<id>" + explicit width/height.
  html = html.replace(/<img\b([^>]*?)\bsrc="(assets\/collage\/optimized\/[^"]+\.webp)"([^>]*?)\/?>/g, (full, before, relPath, after) => {
    const asset = registerAsset(relPath);
    const attrs = before + after;
    const hasWidth = /\bwidth="/.test(attrs);
    const hasHeight = /\bheight="/.test(attrs);
    const dimAttrs = (hasWidth ? '' : ` width="${asset.width}"`) + (hasHeight ? '' : ` height="${asset.height}"`);
    const selfClose = full.endsWith('/>') ? ' />' : '>';
    return `<img${before}data-h="${asset.id}"${dimAttrs}${after}${selfClose}`;
  });

  // Replace video poster="assets/collage/optimized/..." with data-h="<id>".
  html = html.replace(/<video\b([^>]*?)\bposter="(assets\/collage\/optimized\/[^"]+\.webp)"([^>]*?)>/g, (full, before, relPath, after) => {
    const asset = registerAsset(relPath);
    return `<video${before}data-h="${asset.id}"${after}>`;
  });

  // Order embedded image chunks largest-first (LPT scheduling) so heavy WebP decodes run in parallel
  // while the smaller remaining chunks are still streaming over HTTP/2.
  const orderedAssets = [...assetsByPath.values()].sort((a, b) => b.bytes - a.bytes);

  const hydratorBootstrap =
    '<script>var __M=new Map;document.querySelectorAll("[data-h]").forEach(e=>{var k=e.dataset.h,a=__M.get(k);a?a.push(e):__M.set(k,[e]);});var __H=(k,d)=>{var u="data:image/webp;base64,"+d;(__M.get(k)||[]).forEach(e=>{if(e.tagName==="VIDEO")e.poster=u;else e.src=u;});};</script>';

  const assetChunks = orderedAssets
    .map(a => `<script>__H("${a.id}","${a.base64}");</script>`)
    .join('\n');

  const deferredFontBlock = fontInHead ? '' : `<style>${fontCss}</style>\n`;

  // Inline site.js immediately after fitStage() (before media payload so top chunk stays tiny).
  html = html.replace('<script src="site.js"></script>', `<script>\n${siteJs}\n</script>`);

  // Replace portfolio.js tag with deferred font (if not in head) + streamed hero media + inline portfolio.js.
  const tailPayload = `${deferredFontBlock}${hydratorBootstrap}\n${assetChunks}\n<script>\n${portfolioJs}\n</script>`;
  html = html.replace('<script src="portfolio.js"></script>', tailPayload);

  const outPath = path.join(ROOT, 'index.html');
  fs.writeFileSync(outPath, html, 'utf8');

  const splitIndex = html.indexOf(deferredFontBlock || hydratorBootstrap);
  const firstChunk = html.slice(0, splitIndex);
  const totalRaw = Buffer.byteLength(html, 'utf8');
  const totalGzip = zlib.gzipSync(html, { level: 6 }).length;
  const firstRaw = Buffer.byteLength(firstChunk, 'utf8');
  const firstGzip = zlib.gzipSync(firstChunk, { level: 6 }).length;

  console.log(JSON.stringify({
    fontInHead,
    embeddedHeroAssets: orderedAssets.length,
    firstChunkRawBytes: firstRaw,
    firstChunkGzipBytes: firstGzip,
    totalRawBytes: totalRaw,
    totalGzipBytes: totalGzip
  }, null, 2));
}

build();
