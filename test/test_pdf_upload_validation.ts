import { validateNoteInput, validateStudyMaterial, cleanTitleFromFilename, validateDocumentContent } from '../src/utils/validation';

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`[PASS] ${name}`);
  } catch (err: any) {
    console.error(`[FAIL] ${name}`);
    console.error(`       ${err.message || err}`);
    process.exit(1);
  }
}

function assert(condition: boolean, msg: string) {
  if (!condition) throw new Error(msg);
}

console.log("================================================================================");
console.log("ELITELEARNX: PDF UPLOAD & INPUT VALIDATION REGRESSION TEST SUITE");
console.log("================================================================================");

// Scenario 1: Filename sanitization
runTest("1. Filename sanitization handles leading hyphens, underscores, and extensions", () => {
  assert(cleanTitleFromFilename("- Marginal_Utility 2.pdf") === "Marginal Utility 2", `Expected 'Marginal Utility 2', got '${cleanTitleFromFilename("- Marginal_Utility 2.pdf")}'`);
  assert(cleanTitleFromFilename("_lecture-notes_ch3.docx") === "lecture notes ch3", `Expected 'lecture notes ch3', got '${cleanTitleFromFilename("_lecture-notes_ch3.docx")}'`);
  assert(cleanTitleFromFilename("  [2026] Organic_Chemistry.pdf  ") === "2026 Organic Chemistry", `Expected '2026 Organic Chemistry', got '${cleanTitleFromFilename("  [2026] Organic_Chemistry.pdf  ")}'`);
});

// Scenario 2: Valid educational PDF content without typed topic
runTest("2. Valid PDF content without typed topic passes validation", () => {
  const extractedPdfText = `
Marginal Utility Theory and Consumer Equilibrium
--------------------------------------------------
Table 1: Consumer Equilibrium Schedule
Units | Total Utility (TU) | Marginal Utility (MU)
1     | 10                 | 10
2     | 18                 | 8
3     | 24                 | 6
4     | 28                 | 4
5     | 30                 | 2
6     | 30                 | 0
7     | 28                 | -2

Equilibrium Condition: MUx / Px = MUy / Py = MUm
Assumptions:
1. Rationality: Consumer aims to maximize total utility.
2. Cardinal Measurement: Utility can be expressed in numbers (utils).
3. Constant Marginal Utility of Money: MUm remains constant.
`;

  const res = validateStudyMaterial({
    sourceType: 'pdf',
    extractedText: extractedPdfText,
    topicOrText: null,
    filename: "- Marginal_Utility 2.pdf"
  });

  assert(res.isValid === true, `Expected valid PDF, got error: ${res.reason}`);
});

// Scenario 3: Valid PDF + optional accompanying text
runTest("3. Valid PDF with optional accompanying text passes validation", () => {
  const extractedPdfText = "Photosynthesis is the process by which green plants and certain other organisms transform light energy into chemical energy.";
  const optionalPrompt = "Please focus on Light-Dependent Reactions and Calvin Cycle.";

  const res = validateStudyMaterial({
    sourceType: 'pdf',
    extractedText: extractedPdfText,
    topicOrText: optionalPrompt,
    filename: "Photosynthesis_Lecture.pdf"
  });

  assert(res.isValid === true, `Expected valid PDF + prompt, got error: ${res.reason}`);
});

// Scenario 4: Random typed gibberish text without file
runTest("4. Typed gibberish text without file is rejected with topic error", () => {
  const res = validateNoteInput("hjhh asdfghjkl zxcvbnm");
  assert(res.isValid === false, "Expected gibberish topic to be rejected");
  assert(
    res.reason?.includes("invalid or gibberish") || res.reason?.includes("valid study topic"),
    `Unexpected rejection reason: ${res.reason}`
  );
});

// Scenario 5: Empty / unreadable PDF content
runTest("5. Empty or unreadable PDF produces specific file extraction error", () => {
  const res = validateStudyMaterial({
    sourceType: 'pdf',
    extractedText: "   ",
    topicOrText: null,
    filename: "empty_scan.pdf"
  });

  assert(res.isValid === false, "Expected empty PDF to be rejected");
  assert(
    res.reason === "We couldn't extract enough readable text from this file. Please ensure the file contains readable text or paste text directly.",
    `Expected file extraction error reason, got: ${res.reason}`
  );
});

// Scenario 6: Pure random consonant mash PDF content
runTest("6. PDF containing pure random consonant mash is rejected as invalid text", () => {
  const consonantMash = "bcdfghjklpqrstvwxyz " .repeat(20); // 400 chars of zero vowels
  const res = validateStudyMaterial({
    sourceType: 'pdf',
    extractedText: consonantMash,
    topicOrText: null,
    filename: "corrupted_text.pdf"
  });

  assert(res.isValid === false, "Expected consonant mash PDF to be rejected");
  assert(
    res.reason?.includes("unreadable text") || res.reason?.includes("readable text"),
    `Unexpected rejection reason: ${res.reason}`
  );
});

// Scenario 7: Backwards compatibility test for validateNoteInput
runTest("7. Legacy validateNoteInput calls continue working for standard topics", () => {
  const validTopic = validateNoteInput("Quantum Mechanics");
  assert(validTopic.isValid === true, "Expected Quantum Mechanics to be valid");

  const invalidTopic = validateNoteInput("[Insert topic]");
  assert(invalidTopic.isValid === false, "Expected placeholder to be invalid");
});

console.log("================================================================================");
console.log("ALL PDF UPLOAD & INPUT VALIDATION TESTS PASSED PERFECTLY!");
console.log("================================================================================");
