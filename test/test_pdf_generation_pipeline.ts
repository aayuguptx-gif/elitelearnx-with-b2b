import { isTextFile } from '../src/utils/sourceExtractor';
import { evaluateClientPdfBudget } from '../src/utils/safePdfExport';
import assert from 'assert';

console.log("==========================================================================");
console.log("RUNNING PDF GENERATION PIPELINE & RUNTIME RESILIENCY TESTS");
console.log("==========================================================================");

let testsPassed = 0;
let testsFailed = 0;

function runTest(name: string, fn: () => void | Promise<void>) {
  try {
    const res = fn();
    if (res && typeof res.then === 'function') {
      res.then(() => {
        console.log(`✅ [PASS] ${name}`);
        testsPassed++;
      }).catch((err) => {
        console.error(`❌ [FAIL] ${name}:`, err);
        testsFailed++;
      });
    } else {
      console.log(`✅ [PASS] ${name}`);
      testsPassed++;
    }
  } catch (err: any) {
    console.error(`❌ [FAIL] ${name}:`, err);
    testsFailed++;
  }
}

// 1. Test isTextFile classification (strictly restricted to .txt and .csv)
runTest("isTextFile strictly classifies only safe .txt/.csv files as text", () => {
  assert.strictEqual(isTextFile("notes.txt"), true);
  assert.strictEqual(isTextFile("table.csv", "text/csv"), true);
  assert.strictEqual(isTextFile("table.csv", "application/vnd.ms-excel"), true);

  assert.strictEqual(isTextFile("document.md"), false);
  assert.strictEqual(isTextFile("data.json"), false);
  assert.strictEqual(isTextFile("code.ts"), false);
  assert.strictEqual(isTextFile("payload.html"), false);
  assert.strictEqual(isTextFile("image.svg"), false);
  assert.strictEqual(isTextFile("- Marginal_Utility 2.pdf"), false);
  assert.strictEqual(isTextFile("lecture.mp4"), false);
  assert.strictEqual(isTextFile("recording.mp3"), false);
  assert.strictEqual(isTextFile("image.png"), false);
  assert.strictEqual(isTextFile("document.pdf", "application/pdf"), false);
});

// 2. Test Unicode null byte & control character sanitization
runTest("Unicode null byte and control character sanitization function", () => {
  // Re-create the sanitizer logic used in server.ts
  function sanitizeUnicodeText(text: string | null | undefined): string | null {
    if (text == null) return null;
    return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  }

  const inputWithNullByte = "Marginal Utility Analysis\u0000 and Demand Curve";
  const sanitized1 = sanitizeUnicodeText(inputWithNullByte);
  assert.strictEqual(sanitized1, "Marginal Utility Analysis and Demand Curve");

  const inputWithControlChars = "Line 1\nLine 2\tTabbed\u0007\u001FEnd";
  const sanitized2 = sanitizeUnicodeText(inputWithControlChars);
  assert.strictEqual(sanitized2, "Line 1\nLine 2\tTabbedEnd");

  assert.strictEqual(sanitizeUnicodeText(null), null);
  assert.strictEqual(sanitizeUnicodeText(undefined), null);
  assert.strictEqual(sanitizeUnicodeText("Clean Text"), "Clean Text");
});

// 3. Test window.fetch wrapper defineProperty safety
runTest("Object.defineProperty on window.fetch does not throw in strict mode", () => {
  const fakeWindow: any = { fetch: function original() {} };
  const wrapped = function replacement() {};

  try {
    Object.defineProperty(fakeWindow, 'fetch', {
      value: wrapped,
      writable: true,
      configurable: true
    });
  } catch (e) {
    fakeWindow.fetch = wrapped;
  }

  assert.strictEqual(fakeWindow.fetch, wrapped);
});

// 4. Test evaluateClientPdfBudget OOM guard for 30-page mobile / desktop documents
runTest("evaluateClientPdfBudget guards oversized DOMs and scales down on mobile", () => {
  const originalWindow = (globalThis as any).window;
  try {
    // Desktop viewport
    (globalThis as any).window = { innerWidth: 1280 };
    const shortDesktop = evaluateClientPdfBudget({ scrollHeight: 2100, offsetHeight: 2100 } as HTMLElement);
    assert.strictEqual(shortDesktop.allowClientRender, true);
    assert.strictEqual(shortDesktop.scale, 1.5);

    const hugeDesktop = evaluateClientPdfBudget({ scrollHeight: 25000, offsetHeight: 25000 } as HTMLElement);
    assert.strictEqual(hugeDesktop.allowClientRender, false);

    // Mobile viewport (<768px)
    (globalThis as any).window = { innerWidth: 390 };
    const mediumMobile = evaluateClientPdfBudget({ scrollHeight: 7000, offsetHeight: 7000 } as HTMLElement);
    assert.strictEqual(mediumMobile.allowClientRender, true);
    assert.strictEqual(mediumMobile.scale, 1.0);

    const thirtyPageMobile = evaluateClientPdfBudget({ scrollHeight: 31500, offsetHeight: 31500 } as HTMLElement);
    assert.strictEqual(thirtyPageMobile.allowClientRender, false);
    assert.strictEqual(thirtyPageMobile.estimatedPages, 30);
  } finally {
    if (originalWindow === undefined) {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = originalWindow;
    }
  }
});

// Summary report
setTimeout(() => {
  console.log("\n--------------------------------------------------------------------------");
  console.log(`TEST SUMMARY: ${testsPassed} passed, ${testsFailed} failed.`);
  console.log("--------------------------------------------------------------------------");
  if (testsFailed > 0) {
    process.exit(1);
  }
}, 500);
