import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadDefaultSimplifiedChineseParser } from 'budoux';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const serverRequire = createRequire(
  new URL('../server/package.json', import.meta.url)
);

test('Chinese text and Linkedom HTML parsing survive parser dependency upgrades', () => {
  const text = '让中文标题在词组边界自然换行';
  const parser = loadDefaultSimplifiedChineseParser();
  assert.equal(parser.parse(text).join(''), text);
  assert.ok(parser.parse(text).length > 1);
  // BudouX also ships a CommonJS entry. Exercise the transitive parser there
  // because the patched htmlparser2 is ESM-only on the pinned Node runtime.
  const budouxRequire = createRequire(require.resolve('budoux'));
  const { parseHTML } = budouxRequire('linkedom');
  const { document } = parseHTML(
    '<html><body><article id="entry"><h1>标题&amp;正文</h1><p>内容</p></article></body></html>'
  );
  assert.equal(
    document.querySelector('article#entry h1').textContent,
    '标题&正文'
  );
  assert.equal(document.querySelectorAll('article p').length, 1);
});

test('server document extraction still parses HTML and article text', () => {
  const { JSDOM } = serverRequire('jsdom');
  const { Readability } = serverRequire('@mozilla/readability');
  const text = '一段用于阅读测试的明确正文内容。';
  const dom = new JSDOM(
    '<html><head><title>测试文章</title></head><body><article><h1>测试文章</h1><p>' +
      text.repeat(25) +
      '</p></article></body></html>',
    { url: 'https://example.test' }
  );
  try {
    const article = new Readability(dom.window.document).parse();
    assert.equal(article.title, '测试文章');
    assert.match(article.textContent, /一段用于阅读测试/);
  } finally {
    dom.window.close();
  }
});

test('Sharp still loads its native runtime and produces an image', async () => {
  const png = await sharp({
    create: { width: 3, height: 2, channels: 3, background: '#7eafa0' }
  })
    .png()
    .toBuffer();
  const metadata = await sharp(png).metadata();
  assert.equal(metadata.width, 3);
  assert.equal(metadata.height, 2);
  assert.equal(metadata.format, 'png');
});
