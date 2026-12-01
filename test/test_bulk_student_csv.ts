import assert from 'assert';
import {
  sanitizeCsvCell,
  sanitizePhoneCell,
  parseBulkStudentCsvLine,
  isCsvHeaderRow,
  validateBulkStudentRows,
} from '../src/utils/bulkStudentCsv';

console.log('==========================================================================');
console.log('RUNNING BULK STUDENT CSV SANITIZATION & VALIDATION TESTS');
console.log('==========================================================================');

let passed = 0;

// 1. Formula injection & control character sanitization
{
  assert.strictEqual(sanitizeCsvCell("=cmd|'/C calc'!A0"), "cmd|'/C calc'!A0");
  assert.strictEqual(sanitizeCsvCell("+SUM(A1:A2)"), "SUM(A1:A2)");
  assert.strictEqual(sanitizeCsvCell("-1+1"), "1+1");
  assert.strictEqual(sanitizeCsvCell("@IMPORTXML()"), "IMPORTXML()");
  assert.strictEqual(sanitizeCsvCell("Priya\u0000 Patel\u0007"), "Priya  Patel");
  assert.strictEqual(sanitizeCsvCell("ROLL-101"), "ROLL-101"); // hyphen inside is preserved
  assert.strictEqual(sanitizePhoneCell("+91 98765-43210"), "+919876543210");
  console.log('✅ [PASS] CSV formula injection & control character sanitization');
  passed++;
}

// 2. Quoted CSV parsing & header row detection
{
  const header = parseBulkStudentCsvLine('Name, RollRef, Email, Phone, Months');
  assert.strictEqual(isCsvHeaderRow(header), true);

  const row = parseBulkStudentCsvLine('"Patel, Priya", ROLL-101, priya@example.com, 9876543210, 6');
  assert.strictEqual(isCsvHeaderRow(row), false);
  assert.deepStrictEqual(row, ['Patel, Priya', 'ROLL-101', 'priya@example.com', '9876543210', '6']);
  console.log('✅ [PASS] Quoted CSV parsing & header detection');
  passed++;
}

// 3. Independent case-insensitive duplicate roll & email validation
{
  const result = validateBulkStudentRows({
    instituteId: 'inst-1',
    validBatchIds: new Set(['batch-1']),
    defaultBatchId: 'batch-1',
    monthlyRate: 100,
    allMembers: [
      {
        instituteId: 'inst-1',
        status: 'active',
        enrollmentRef: 'ROLL-100',
        email: 'existing@inst1.com',
      },
      {
        instituteId: 'inst-2',
        status: 'active',
        email: 'other@inst2.com',
      },
    ],
    rows: [
      // Row 1: valid
      { name: 'Rohan', enrollmentRef: 'ROLL-101', email: 'rohan@test.com', phone: '9876543210', planDurationMonths: 6 },
      // Row 2: different roll, SAME email as Row 1 (must fail!)
      { name: 'Rohan Clone', enrollmentRef: 'ROLL-102', email: 'ROHAN@test.com', phone: '9876543211' },
      // Row 3: case-insensitive duplicate roll with Row 1 (must fail!)
      { name: 'Rohan Roll Dup', enrollmentRef: 'roll-101', email: 'other@test.com' },
      // Row 4: case-insensitive existing institute roll (must fail!)
      { name: 'Existing Roll', enrollmentRef: 'roll-100', email: 'unique4@test.com' },
      // Row 5: cross-institute email conflict (must fail!)
      { name: 'Other Inst', enrollmentRef: 'ROLL-105', email: 'other@inst2.com' },
    ],
  });

  assert.strictEqual(result[0].valid, true);
  assert.strictEqual(result[0].costInr, 600);

  assert.strictEqual(result[1].valid, false);
  assert.ok(result[1].errors.some((e) => e.includes('Duplicate Email')));

  assert.strictEqual(result[2].valid, false);
  assert.ok(result[2].errors.some((e) => e.includes('Duplicate Roll/Enrollment Ref')));

  assert.strictEqual(result[3].valid, false);
  assert.ok(result[3].errors.some((e) => e.includes('already enrolled in this institute')));

  assert.strictEqual(result[4].valid, false);
  assert.ok(result[4].errors.some((e) => e.includes('another institute')));

  console.log('✅ [PASS] Independent case-insensitive roll & email duplicate validation');
  passed++;
}

console.log(`\nTEST SUMMARY: ${passed} passed, 0 failed.`);
