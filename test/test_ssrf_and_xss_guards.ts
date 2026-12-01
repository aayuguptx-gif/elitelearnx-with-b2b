import assert from 'node:assert/strict';
import { isPrivateOrReservedIp, validatePublicHttpUrl } from '../src/utils/urlSecurity';
import { renderMathInText } from '../src/utils/mathRenderer';

let passed = 0;
let failed = 0;

async function runTest(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`✅ ${name}`);
    passed += 1;
  } catch (err: any) {
    console.error(`❌ ${name}:`, err?.message || err);
    failed += 1;
  }
}

(async () => {
  await runTest('isPrivateOrReservedIp blocks loopback, LAN, link-local metadata, and IPv6 ULA', () => {
    assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
    assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
    assert.equal(isPrivateOrReservedIp('172.16.0.1'), true);
    assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
    assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
    assert.equal(isPrivateOrReservedIp('::1'), true);
    assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
    assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
    assert.equal(isPrivateOrReservedIp('1.1.1.1'), false);
  });

  await runTest('validatePublicHttpUrl rejects non-HTTP schemes, localhost, and cloud metadata', async () => {
    await assert.rejects(() => validatePublicHttpUrl('file:///etc/passwd'));
    await assert.rejects(() => validatePublicHttpUrl('http://localhost:3000/api/plans'));
    await assert.rejects(() => validatePublicHttpUrl('http://127.0.0.1:3000/'));
    await assert.rejects(() => validatePublicHttpUrl('http://169.254.169.254/latest/meta-data/'));
    await assert.rejects(() => validatePublicHttpUrl('http://metadata.google.internal/'));
    const ok = await validatePublicHttpUrl('https://1.1.1.1/docs');
    assert.equal(ok.hostname, '1.1.1.1');
  });

  await runTest('renderMathInText escapes raw HTML/XSS while still rendering KaTeX math', () => {
    const out = renderMathInText('Formula $x^2 + y^2$ <img src=x onerror=alert(1)> <script>evil()</script>');
    assert.ok(out.includes('class="katex"'), 'Expected KaTeX output');
    assert.equal(out.includes('<img'), false, 'Raw <img> tag must be escaped');
    assert.equal(out.includes('<script>'), false, 'Raw <script> tag must be escaped');
    assert.ok(out.includes('&lt;img src=x onerror=alert(1)&gt;'));
  });

  console.log(`\nSSRF & XSS guard suite: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
})();
