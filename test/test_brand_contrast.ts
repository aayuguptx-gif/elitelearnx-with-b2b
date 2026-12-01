import assert from 'assert';
import {
  getContrastRatio,
  ensureAccessibleAccentColor,
  getContrastTextColor,
} from '../src/utils/brandTheme';

console.log('==========================================================================');
console.log('RUNNING DARK/LIGHT MODE BRAND CONTRAST CONSISTENCY TESTS');
console.log('==========================================================================');

let passed = 0;

// 1. Dark mode contrast: deep violet & dark slate must be lifted to >= 4.6:1 on #1E1E1E
{
  const darkSurface = '#1E1E1E';
  for (const raw of ['#7C4DEF', '#6337D6', '#27272A', '#1D4ED8', '#0F766E']) {
    const adjusted = ensureAccessibleAccentColor(raw, 'dark');
    const ratio = getContrastRatio(adjusted, darkSurface);
    assert.ok(ratio >= 4.5, `Expected ${raw} -> ${adjusted} to have >=4.5:1 on dark, got ${ratio.toFixed(2)}`);
  }
  console.log('✅ [PASS] Deep violet & dark brand presets meet WCAG AA (>=4.5:1) in dark mode');
  passed++;
}

// 2. Light mode contrast: bright cyan/amber must be darkened to >= 4.5:1 on #FFFFFF
{
  const lightSurface = '#FFFFFF';
  for (const raw of ['#06B6D4', '#F59E0B', '#D97706']) {
    const adjusted = ensureAccessibleAccentColor(raw, 'light');
    const ratio = getContrastRatio(adjusted, lightSurface);
    assert.ok(ratio >= 4.5, `Expected ${raw} -> ${adjusted} to have >=4.5:1 on light, got ${ratio.toFixed(2)}`);
  }
  console.log('✅ [PASS] Bright brand accents meet WCAG AA (>=4.5:1) in light mode');
  passed++;
}

// 3. Button text contrast helper
{
  assert.strictEqual(getContrastTextColor('#7C4DEF'), '#FFFFFF');
  assert.strictEqual(getContrastTextColor('#FDE047'), '#09090B');
  console.log('✅ [PASS] Button foreground contrast text selection verified');
  passed++;
}

console.log(`\nTEST SUMMARY: ${passed} passed, 0 failed.`);
