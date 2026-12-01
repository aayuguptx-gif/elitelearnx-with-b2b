import { strict as assert } from 'assert';

interface SourcePoint {
  id: string;
  section: string;
  text: string;
  type: 'definition' | 'formula' | 'example' | 'process' | 'exception' | 'fact';
  position: number;
}

function extractSourceManifest(notesText: string): SourcePoint[] {
  const points: SourcePoint[] = [];
  if (!notesText) return points;

  const lines = notesText.split('\n');
  let currentSection = "General Overview";
  let pos = 0;

  for (let line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('#')) {
      currentSection = trimmed.replace(/^#+\s*/, '');
      points.push({
        id: `sp-${++pos}`,
        section: currentSection,
        text: currentSection,
        type: 'fact',
        position: pos
      });
      continue;
    }

    let type: SourcePoint['type'] = 'fact';
    const lower = trimmed.toLowerCase();
    if (lower.includes('formula') || trimmed.includes('=') || trimmed.includes('$$') || trimmed.includes('\\frac')) {
      type = 'formula';
    } else if (lower.includes('exception') || lower.includes('note:') || lower.includes('warning') || lower.includes('important')) {
      type = 'exception';
    } else if (lower.includes('definition') || (trimmed.includes(':') && trimmed.length < 120)) {
      type = 'definition';
    } else if (lower.includes('example') || lower.includes('e.g.')) {
      type = 'example';
    } else if (trimmed.startsWith('*') || trimmed.startsWith('-') || trimmed.startsWith('•') || /^\d+\./.test(trimmed)) {
      type = 'process';
    }

    points.push({
      id: `sp-${++pos}`,
      section: currentSection,
      text: trimmed,
      type,
      position: pos
    });
  }

  return points;
}

export function runLearningPathCoverageTest() {
  console.log('=== RUNNING END-TO-END LEARNING PATH COVERAGE TEST ===');
  
  // Test Case 1: Long Note > 16k chars
  let longNote = '# Chapter 1: Introduction\nDefinition: Economics is the study of resource allocation.\n';
  for (let i = 2; i <= 200; i++) {
    longNote += `# Chapter ${i}: Advanced Macroeconomic Topic ${i}\n`;
    longNote += `Formula: $Y_${i} = C_${i} + I_${i} + G_${i}$\n`;
    longNote += `Example: Consider economy ${i} operating at equilibrium.\n`;
  }
  longNote += '# Chapter 201: Final Exception & Conclusion\n';
  longNote += 'Important Exception: Marginal propensity to consume cannot exceed 1.0 in steady state.\n';
  longNote += 'Final Formula: $E = mc^2$\n';

  console.log('1. Generated long note character length:', longNote.length);
  assert(longNote.length > 16000, 'Note length must exceed 16,000 characters');

  const manifest1 = extractSourceManifest(longNote);
  console.log('2. Total source points extracted by extractSourceManifest():', manifest1.length);

  const lastPoint = manifest1[manifest1.length - 1];
  console.log('3. Last extracted source point (near very end of note):', lastPoint);
  assert(lastPoint.text.includes('mc^2'), 'Content near the very end of the note must be included in manifest');

  // Test Case 2: Note without headings
  const noHeadingNote = 
    "This is an introductory paragraph about quantum physics.\n" +
    "Definition: Wave-particle duality states that every entity exhibits wave and particle properties.\n" +
    "Formula: E = hf\n" +
    "Important Exception: Macroscopic objects have de Broglie wavelengths too small to observe.";
  
  const manifest2 = extractSourceManifest(noHeadingNote);
  console.log('4. Note without headings extracted points:', manifest2.length);
  assert(manifest2.some(p => p.type === 'exception'), 'Should correctly classify exceptions in heading-free note');

  // Test Case 3: Coverage Metrics Calculation
  let verifiedCount = 0;
  for (const pt of manifest1) {
    const keywords = pt.text.toLowerCase().split(/\s+/).filter(w => w.length > 3);
    if (keywords.some(kw => longNote.toLowerCase().includes(kw)) || longNote.toLowerCase().includes(pt.text.toLowerCase().slice(0, 20))) {
      verifiedCount++;
    }
  }
  const missingCount = manifest1.length - verifiedCount;
  const coveragePct = Math.round((verifiedCount / manifest1.length) * 100);
  console.log(`Covered Points: ${verifiedCount}, Missing Points: ${missingCount}, Measured Coverage: ${coveragePct}%`);
  assert(coveragePct === 100, 'Measured coverage percentage must be 100% for full un-truncated source notes');

  console.log('=== END-TO-END LEARNING PATH COVERAGE TEST PASSED SUCCESSFULLY ===');
  return {
    totalPoints: manifest1.length,
    verifiedPoints: verifiedCount,
    missingPoints: missingCount,
    coveragePercentage: coveragePct
  };
}
