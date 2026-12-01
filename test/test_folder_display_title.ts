import { formatFolderDisplayTitle } from '../src/utils/validation';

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
console.log("ELITELEARNX: WEAK TOPICS FOLDER DISPLAY TITLE REGRESSION TEST SUITE");
console.log("================================================================================");

// Test 1: Standard note title with noteId
runTest("1. Formats valid note title with short noteId suffix", () => {
  const result = formatFolderDisplayTitle("Demand Forecasting", "2271a7de-4266-4e13-a39b-caceb2491639", "Economics");
  assert(result === "Demand Forecasting · 2271a7de", `Expected 'Demand Forecasting · 2271a7de', got '${result}'`);
});

// Test 2: Raw note-UUID key as title -> retrieves parentConcept or falls back to Untitled Note
runTest("2. Rejects raw 'note-UUID' title and uses parentConcept or 'Untitled Note'", () => {
  const res1 = formatFolderDisplayTitle("note-2271a7de-4266-4e13-a39b-caceb2491639", "2271a7de-4266-4e13-a39b-caceb2491639", "Microeconomics");
  assert(res1 === "Microeconomics · 2271a7de", `Expected 'Microeconomics · 2271a7de', got '${res1}'`);

  const res2 = formatFolderDisplayTitle("note-2271a7de-4266-4e13-a39b-caceb2491639", "2271a7de-4266-4e13-a39b-caceb2491639", null);
  assert(res2 === "Untitled Note · 2271a7de", `Expected 'Untitled Note · 2271a7de', got '${res2}'`);
});

// Test 3: Raw standalone UUID title -> falls back cleanly
runTest("3. Rejects raw UUID string title and formats fallback with short noteId suffix", () => {
  const res = formatFolderDisplayTitle("2271a7de-4266-4e13-a39b-caceb2491639", "2271a7de-4266-4e13-a39b-caceb2491639", null);
  assert(res === "Untitled Note · 2271a7de", `Expected 'Untitled Note · 2271a7de', got '${res}'`);
});

// Test 4: Two notes with identical titles produce distinct folder labels via ID suffix
runTest("4. Two notes with identical titles produce distinct display labels", () => {
  const label1 = formatFolderDisplayTitle("Demand Forecasting", "2271a7de-4266-4e13-a39b-caceb2491639", null);
  const label2 = formatFolderDisplayTitle("Demand Forecasting", "8f31b2a0-1122-3344-5566-778899aabbcc", null);

  assert(label1 === "Demand Forecasting · 2271a7de", `Expected 'Demand Forecasting · 2271a7de', got '${label1}'`);
  assert(label2 === "Demand Forecasting · 8f31b2a0", `Expected 'Demand Forecasting · 8f31b2a0', got '${label2}'`);
  assert(label1 !== label2, "Folder labels for different notes with identical titles must be distinct");
});

// Test 5: Standalone topic without noteId
runTest("5. Formats standalone topic without noteId cleanly", () => {
  const res = formatFolderDisplayTitle("Organic Chemistry Quiz", null, null);
  assert(res === "Organic Chemistry Quiz", `Expected 'Organic Chemistry Quiz', got '${res}'`);
});

console.log("================================================================================");
console.log("ALL FOLDER DISPLAY TITLE TESTS PASSED PERFECTLY!");
console.log("================================================================================");
