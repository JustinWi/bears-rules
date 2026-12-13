import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// The team's iPads run iOS 15.8 (Safari 15). A missing canvas method threw mid-frame there and froze the
// flag-pull screen (ctx.roundRect, Safari 16). Each entry is something Safari 15 lacks that would throw,
// drop a whole rule, or break layout. Features from Safari 15.4 or older (Object.hasOwn, .at, dvh, :has) are fine.
const app = new URL('../app/', import.meta.url);
const read = path => readFileSync(new URL(path, app), 'utf8');
const files = dir => readdirSync(new URL(dir, app)).filter(name => /\.(js|css)$/.test(name)).map(name => dir + name);
const stripComments = (src, css) => {
  const noBlocks = src.replace(/\/\*[\s\S]*?\*\//g, '');
  return css ? noBlocks : noBlocks.replace(/(^|\s)\/\/.*$/gm, '$1');
};

const JS = [
  ['canvas roundRect (Safari 16)', /\.roundRect\s*\(/],
  ['OffscreenCanvas (Safari 16.4)', /\bOffscreenCanvas\b/],
  ['regex lookbehind (Safari 16.4)', /\(\?<[=!]/],
  ['class static block (Safari 16.4)', /\bstatic\s*\{/],
  ['change-array-by-copy (Safari 16)', /\.(toSorted|toReversed|toSpliced)\s*\(/],
  ['Array.fromAsync (Safari 16.4)', /\bArray\.fromAsync\b/],
  ['AbortSignal.timeout/any (Safari 16/17.4)', /\bAbortSignal\.(timeout|any)\b/],
  ['groupBy (Safari 17.4)', /\b(Object|Map)\.groupBy\b/],
  ['Promise.withResolvers (Safari 17.4)', /\bPromise\.withResolvers\b/],
  ['Set methods (Safari 17)', /\.(union|intersection|symmetricDifference|isSubsetOf|isSupersetOf|isDisjointFrom)\s*\(/],
  ['popover (Safari 17)', /\b(showPopover|hidePopover|togglePopover|popover=)/],
  ['requestIdleCallback (not in Safari)', /\brequestIdleCallback\b/],
  ['screen.orientation (Safari 16.4)', /\bscreen\.orientation\b/],
];
const CSS = [
  ['@container (Safari 16)', /@container\b/],
  ['CSS nesting (Safari 16.5)', /(^|[{;])\s*&/m],
  ['color-mix() (Safari 16.2)', /\bcolor-mix\(/],
  ['@property (Safari 16.4)', /@property\b/],
  ['@scope / @starting-style (Safari 17.4+)', /@(scope|starting-style)\b/],
  ['subgrid (Safari 16)', /\bsubgrid\b/],
  ['linear() easing (Safari 17.2)', /\blinear\(/],
  ['scroll/anchor positioning (Safari 26)', /\b(animation-timeline|anchor-name|position-anchor)\b/],
];

test('app code avoids features iOS 15 Safari lacks', () => {
  const found = [];
  for (const path of [...files('js/'), 'config.js']) {
    const src = stripComments(read(path), false);
    for (const [name, pattern] of JS) if (pattern.test(src)) found.push(`${path}: ${name}`);
  }
  for (const path of files('css/')) {
    const src = stripComments(read(path), true);
    for (const [name, pattern] of CSS) if (pattern.test(src)) found.push(`${path}: ${name}`);
  }
  if (/type=["']importmap/.test(read('index.html'))) found.push('index.html: import map (Safari 16.4)');
  assert.deepEqual(found, []);
});

// Container query units (cqw, cqh...) need Safari 16; on Safari 15 the whole declaration is dropped.
// Every rule that uses them must be rebuilt inside the `@supports not (height:1cqh)` fallback.
test('container query units have an iOS 15 fallback', () => {
  for (const path of files('css/')) {
    let src = stripComments(read(path), true);
    const start = src.indexOf('@supports not (height:1cqh)');
    let fallback = '';
    if (start >= 0) {
      let depth = 0, end = src.indexOf('{', start);
      for (; end < src.length; end++) {
        if (src[end] === '{') depth++;
        else if (src[end] === '}' && --depth === 0) break;
      }
      fallback = src.slice(start, end + 1);
      src = src.slice(0, start) + src.slice(end + 1);
    }
    const missing = [];
    for (const [, selector] of src.matchAll(/([^{}]+)\{[^{}]*\d(?:cq[whib]|cqmin|cqmax)\b[^{}]*\}/g)) {
      if (!fallback.includes(selector.trim() + ' {')) missing.push(selector.trim());
    }
    assert.deepEqual(missing, [], `${path}: add these to the @supports not (height:1cqh) block`);
  }
});
