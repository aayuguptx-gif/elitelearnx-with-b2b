import { config } from "dotenv";
config();

// We test the key configuration matrix logic directly
function resolveKeys(primaryEnv?: string, backupEnv?: string) {
  const primaryKey = primaryEnv;
  const backupKey = backupEnv;

  const keysToTry: { key: string; isBackup: boolean }[] = [];
  if (primaryKey && primaryKey.trim().length > 0) {
    keysToTry.push({ key: primaryKey.trim(), isBackup: false });
  }
  if (backupKey && backupKey.trim().length > 0 && backupKey.trim() !== primaryKey?.trim()) {
    keysToTry.push({ key: backupKey.trim(), isBackup: true });
  }

  return keysToTry;
}

async function runTests() {
  console.log("=== TRANSCRIPT API KEY CONFIGURATION MATRIX TESTS ===");

  // Test 1: Both keys present
  console.log("\n[Test 1] Both keys present:");
  const keys1 = resolveKeys("prim_12345678", "back_87654321");
  console.log("Keys resolved:", keys1);
  if (keys1.length === 2 && keys1[0].key === "prim_12345678" && keys1[1].key === "back_87654321") {
    console.log("✓ Test 1 Passed");
  } else {
    throw new Error("Test 1 Failed");
  }

  // Test 2: Primary only, backup missing
  console.log("\n[Test 2] Primary only, backup missing:");
  const keys2 = resolveKeys("prim_12345678", "");
  console.log("Keys resolved:", keys2);
  if (keys2.length === 1 && keys2[0].key === "prim_12345678" && !keys2[0].isBackup) {
    console.log("✓ Test 2 Passed");
  } else {
    throw new Error("Test 2 Failed");
  }

  // Test 3: Primary missing, backup configured
  console.log("\n[Test 3] Primary missing, backup configured:");
  const keys3 = resolveKeys("", "back_87654321");
  console.log("Keys resolved:", keys3);
  if (keys3.length === 1 && keys3[0].key === "back_87654321" && keys3[0].isBackup) {
    console.log("✓ Test 3 Passed");
  } else {
    throw new Error("Test 3 Failed");
  }

  // Test 4: Neither present
  console.log("\n[Test 4] Neither present:");
  const keys4 = resolveKeys(undefined, undefined);
  console.log("Keys resolved length:", keys4.length);
  if (keys4.length === 0) {
    console.log("✓ Test 4 Passed (Correctly empty, will throw configuration error)");
  } else {
    throw new Error("Test 4 Failed");
  }

  console.log("\n=== ALL TRANSCRIPT CONFIG MATRIX TESTS PASSED SUCCESSFULLY ===\n");
}

runTests().catch(err => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
