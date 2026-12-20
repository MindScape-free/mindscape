#!/usr/bin/env node
/**
 * WCAG 2.2 AA Contrast Verification Script for MindScape
 *
 * Resolves HSL design tokens and aliases from `src/app/globals.css` and validates key
 * foreground/background, button, semantic, and UI-component pairs against:
 *   - Normal text: >= 4.5:1
 *   - Large text & UI components (borders, focus rings): >= 3.0:1
 *
 * Usage: node scripts/contrast-check.mjs
 * Exit:  0 = all checks pass, 1 = one or more contrast failures
 */

import fs from 'node:fs';
import path from 'node:path';

const GLOBALS_CSS_PATH = path.resolve(process.cwd(), 'src/app/globals.css');

/**
 * Convert HSL (h in [0, 360], s in [0, 100], l in [0, 100]) to sRGB [0..255].
 */
function hslToRgb(h, s, l) {
  const hue = ((h % 360) + 360) % 360;
  const sat = s / 100;
  const light = l / 100;

  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;

  let rPrime = 0;
  let gPrime = 0;
  let bPrime = 0;

  if (hue < 60) {
    rPrime = c; gPrime = x; bPrime = 0;
  } else if (hue < 120) {
    rPrime = x; gPrime = c; bPrime = 0;
  } else if (hue < 180) {
    rPrime = 0; gPrime = c; bPrime = x;
  } else if (hue < 240) {
    rPrime = 0; gPrime = x; bPrime = c;
  } else if (hue < 300) {
    rPrime = x; gPrime = 0; bPrime = c;
  } else {
    rPrime = c; gPrime = 0; bPrime = x;
  }

  return [
    Math.round((rPrime + m) * 255),
    Math.round((gPrime + m) * 255),
    Math.round((bPrime + m) * 255),
  ];
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean;
  const num = Number.parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

function alphaComposite(fgRgb, bgRgb, alpha) {
  return [
    Math.round(fgRgb[0] * alpha + bgRgb[0] * (1 - alpha)),
    Math.round(fgRgb[1] * alpha + bgRgb[1] * (1 - alpha)),
    Math.round(fgRgb[2] * alpha + bgRgb[2] * (1 - alpha)),
  ];
}

/**
 * WCAG 2.2 relative luminance (https://www.w3.org/TR/WCAG22/#dfn-relative-luminance)
 */
function relativeLuminance([r, g, b]) {
  const linearize = (channel) => {
    const sRGB = channel / 255;
    return sRGB <= 0.04045 ? sRGB / 12.92 : ((sRGB + 0.055) / 1.055) ** 2.4;
  };
  const R = linearize(r);
  const G = linearize(g);
  const B = linearize(b);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

function contrastRatio(rgbA, rgbB) {
  const lumA = relativeLuminance(rgbA);
  const lumB = relativeLuminance(rgbB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Parse CSS custom properties with `H S% L%` format from globals.css.
 */
function parseCssTokens(cssContent) {
  const definitions = new Map();
  for (const [, name, alias, h, s, l] of cssContent.matchAll(
    /--([a-z0-9-]+)\s*:\s*(?:var\(--([a-z0-9-]+)\)|([0-9.]+)\s+([0-9.]+)%\s+([0-9.]+)%);/gi
  )) {
    definitions.set(name, alias ?? hslToRgb(Number(h), Number(s), Number(l)));
  }

  function resolve(name, seen = new Set()) {
    if (seen.has(name)) throw new Error(`Circular CSS color alias: --${name}`);
    const value = definitions.get(name);
    if (!value) throw new Error(`Missing CSS color alias target: --${name}`);
    seen.add(name);
    return typeof value === 'string' ? resolve(value, seen) : value;
  }

  return Object.fromEntries([...definitions.keys()].map(name => [name, resolve(name)]));
}

function main() {
  if (!fs.existsSync(GLOBALS_CSS_PATH)) {
    console.error(`✖ Could not find ${GLOBALS_CSS_PATH}`);
    process.exit(1);
  }

  const css = fs.readFileSync(GLOBALS_CSS_PATH, 'utf8');
  const tokens = parseCssTokens(css);

  const requireToken = (name) => {
    if (!tokens[name]) {
      throw new Error(`Missing CSS token --${name} in src/app/globals.css`);
    }
    return tokens[name];
  };

  // Tailwind palette colors referenced across components & DESIGN_SYSTEM.md
  const palette = {
    'white': hexToRgb('#ffffff'),
    'zinc-100': hexToRgb('#f4f4f5'),
    'zinc-300': hexToRgb('#d4d4d8'),
    'zinc-400': hexToRgb('#a1a1aa'),
    'zinc-500': hexToRgb('#71717a'),
    'violet-300': hexToRgb('#c4b5fd'),
    'violet-400': hexToRgb('#a78bfa'),
    'emerald-400': hexToRgb('#34d399'),
    'amber-400': hexToRgb('#fbbf24'),
    'rose-400': hexToRgb('#fb7185'),
    'sky-400': hexToRgb('#38bdf8'),
    'red-400': hexToRgb('#f87171'),
    'clay-card-top': alphaComposite(requireToken('card'), requireToken('background'), 0.76),
    'clay-card-bottom': alphaComposite(requireToken('background'), requireToken('background'), 0.72),
    'glass-surface': alphaComposite(requireToken('card'), requireToken('background'), 0.94),
    'glass-border-11': alphaComposite([255, 255, 255], requireToken('background'), 0.11),
  };

  const resolve = (key) => (tokens[key] ? tokens[key] : palette[key]);

  // Pairs: [label, fgKey, bgKey, minRatio, kind]
  const checks = [
    // Core design system tokens (normal text >= 4.5)
    ['foreground on background', 'foreground', 'background', 4.5, 'normal text'],
    ['card-foreground on card', 'card-foreground', 'card', 4.5, 'normal text'],
    ['popover-foreground on popover', 'popover-foreground', 'popover', 4.5, 'normal text'],
    ['secondary-foreground on secondary', 'secondary-foreground', 'secondary', 4.5, 'normal text'],
    ['muted-foreground on background', 'muted-foreground', 'background', 4.5, 'normal text'],
    ['muted-foreground on card', 'muted-foreground', 'card', 4.5, 'normal text'],
    ['muted-foreground on muted', 'muted-foreground', 'muted', 4.5, 'normal text'],
    ['muted-foreground on popover', 'muted-foreground', 'popover', 4.5, 'normal text'],
    ['sidebar-foreground on sidebar-background', 'sidebar-foreground', 'sidebar-background', 4.5, 'normal text'],
    ['sidebar-accent-foreground on sidebar-accent', 'sidebar-accent-foreground', 'sidebar-accent', 4.5, 'normal text'],

    // Interactive button & badge pairs (normal text >= 4.5)
    ['primary-foreground on primary', 'primary-foreground', 'primary', 4.5, 'button text'],
    ['primary-foreground on primary-dark', 'primary-foreground', 'primary-dark', 4.5, 'button text'],
    ['accent-foreground on accent', 'accent-foreground', 'accent', 4.5, 'button/accent text'],
    ['destructive-foreground on destructive', 'destructive-foreground', 'destructive', 4.5, 'button text'],
    ['accent text on background (links)', 'accent', 'background', 4.5, 'link text'],
    ['accent text on card', 'accent', 'card', 4.5, 'link text'],
    ['violet-300 on card', 'violet-300', 'card', 4.5, 'link/badge text'],
    ['primary UI indicator on background', 'primary', 'background', 3.0, 'UI/large >= 3:1'],
    ['primary UI indicator on card', 'primary', 'card', 3.0, 'UI/large >= 3:1'],

    // Glass & card surfaces used across components
    ['foreground on clay-card-top', 'foreground', 'clay-card-top', 4.5, 'normal text'],
    ['muted-foreground on clay-card-top', 'muted-foreground', 'clay-card-top', 4.5, 'normal text'],
    ['foreground on glass-surface', 'foreground', 'glass-surface', 4.5, 'normal text'],
    ['muted-foreground on glass-surface', 'muted-foreground', 'glass-surface', 4.5, 'normal text'],

    // Semantic / status text on card
    ['emerald-400 on card', 'emerald-400', 'card', 4.5, 'status text'],
    ['amber-400 on card', 'amber-400', 'card', 4.5, 'status text'],
    ['violet-400 on card', 'violet-400', 'card', 4.5, 'status text'],
    ['rose-400 on card', 'rose-400', 'card', 4.5, 'status text'],
    ['sky-400 on card', 'sky-400', 'card', 4.5, 'status text'],
    ['red-400 on card', 'red-400', 'card', 4.5, 'status text'],
    ['zinc-400 on glass-surface', 'zinc-400', 'glass-surface', 4.5, 'secondary text'],

    // UI components & focus indicators (>= 3.0)
    ['ring (focus outline) on background', 'ring', 'background', 3.0, 'UI/focus >= 3:1'],
    ['ring (focus outline) on card', 'ring', 'card', 3.0, 'UI/focus >= 3:1'],
    ['ring (focus outline) on secondary', 'ring', 'secondary', 3.0, 'UI/focus >= 3:1'],
    ['input boundary on card', 'input', 'card', 3.0, 'UI/field >= 3:1'],
    ['input boundary on secondary', 'input', 'secondary', 3.0, 'UI/field >= 3:1'],
    ['chart-1 on card', 'chart-1', 'card', 3.0, 'UI/chart >= 3:1'],
    ['chart-2 on card', 'chart-2', 'card', 3.0, 'UI/chart >= 3:1'],
    ['chart-3 on card', 'chart-3', 'card', 3.0, 'UI/chart >= 3:1'],
    ['chart-4 on card', 'chart-4', 'card', 3.0, 'UI/chart >= 3:1'],
    ['chart-5 on card', 'chart-5', 'card', 3.0, 'UI/chart >= 3:1'],
  ];

  console.log('MindScape WCAG 2.2 AA Contrast Report');
  console.log('=====================================');

  let failures = 0;
  for (const [label, fgKey, bgKey, minRatio, kind] of checks) {
    const fg = resolve(fgKey);
    const bg = resolve(bgKey);
    const ratio = contrastRatio(fg, bg);
    const pass = ratio >= minRatio;
    if (!pass) failures++;
    const status = pass ? 'PASS' : 'FAIL';
    console.log(
      `${pass ? '✔' : '✖'} [${status}] ${label.padEnd(44)} ${ratio.toFixed(2)}:1 (min ${minRatio.toFixed(1)}:1, ${kind}) [${rgbToHex(fg)} on ${rgbToHex(bg)}]`,
    );
  }

  console.log('=====================================');
  if (failures > 0) {
    console.error(`Contrast check FAILED: ${failures} pair(s) below WCAG 2.2 AA threshold.`);
    process.exit(1);
  } else {
    console.log(`All ${checks.length} contrast pairs passed WCAG 2.2 AA.`);
    process.exit(0);
  }
}

main();
