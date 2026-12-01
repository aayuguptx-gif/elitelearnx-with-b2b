/**
 * Sanitization & Server-Side Validation for Bulk Student CSV Imports (Issue #13)
 *
 * - Prevents CSV formula injection (=, +, -, @ prefixes) and strips control characters
 * - Parses quoted CSV cells safely
 * - Enforces case-insensitive duplicate checks independently for Roll/Enrollment Ref
 *   and Email within the uploaded batch AND against existing institute/cross-institute records
 */

export interface BulkStudentRawRow {
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  enrollmentRef?: unknown;
  batchId?: unknown;
  planDurationMonths?: unknown;
}

export interface BulkStudentExistingMember {
  instituteId: string;
  status?: string;
  role?: string;
  enrollmentRef?: string;
  email?: string;
}

export interface BulkStudentPreviewItem {
  rowNumber: number;
  name: string;
  email: string;
  phone: string;
  enrollmentRef: string;
  batchId: string;
  planDurationMonths: 3 | 6 | 9 | 12;
  costInr: number;
  valid: boolean;
  errors: string[];
}

const VALID_PLAN_DURATIONS = new Set([3, 6, 9, 12]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function sanitizeCsvCell(value: unknown, maxLen = 160): string {
  const cleaned = String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim();
  // Neutralize spreadsheet formula-injection prefixes (=, +, -, @)
  const safe = cleaned.replace(/^[=+\-@]+/, '').trim();
  return safe.slice(0, maxLen);
}

export function sanitizePhoneCell(value: unknown): string {
  const raw = String(value ?? '').replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!raw) return '';
  const hasPlus = raw.startsWith('+');
  const digits = raw.replace(/\D/g, '').slice(0, 15);
  if (!digits) return '';
  return hasPlus ? `+${digits}` : digits;
}

export function parseBulkStudentCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function isCsvHeaderRow(cells: string[]): boolean {
  if (cells.length === 0) return false;
  const first = cells[0].toLowerCase().replace(/[^a-z]/g, '');
  const second = (cells[1] || '').toLowerCase().replace(/[^a-z]/g, '');
  return (
    (first === 'name' || first === 'studentname' || first === 'fullname') &&
    (second === '' || second.includes('roll') || second.includes('ref') || second.includes('email'))
  );
}

export function validateBulkStudentRows(params: {
  rows: BulkStudentRawRow[];
  instituteId: string;
  allMembers: BulkStudentExistingMember[];
  validBatchIds: Set<string>;
  defaultBatchId?: string;
  defaultPlanDurationMonths?: number;
  monthlyRate: number;
}): BulkStudentPreviewItem[] {
  const {
    rows,
    instituteId,
    allMembers,
    validBatchIds,
    defaultBatchId = '',
    defaultPlanDurationMonths = 3,
    monthlyRate,
  } = params;

  const existingInInst = allMembers.filter(
    (m) => m.instituteId === instituteId && m.status !== 'deleted'
  );
  const existingOtherInstEmails = new Set(
    allMembers
      .filter((m) => m.instituteId !== instituteId && m.status !== 'deleted' && m.email)
      .map((m) => String(m.email).trim().toLowerCase())
  );
  const existingRefsInInst = new Set(
    existingInInst
      .filter((m) => m.enrollmentRef)
      .map((m) => String(m.enrollmentRef).trim().toLowerCase())
  );
  const existingEmailsInInst = new Set(
    existingInInst
      .filter((m) => m.email)
      .map((m) => String(m.email).trim().toLowerCase())
  );

  const seenRefsInCsv = new Set<string>();
  const seenEmailsInCsv = new Set<string>();
  const seenAnonymousNamesInCsv = new Set<string>();

  return rows.map((row, idx) => {
    const name = sanitizeCsvCell(row.name, 120);
    const email = sanitizeCsvCell(row.email, 160).toLowerCase();
    const enrollmentRef = sanitizeCsvCell(row.enrollmentRef, 64);
    const phone = sanitizePhoneCell(row.phone);
    const rowBatchId = String(row.batchId || defaultBatchId || '').trim();
    const rawDuration = Number(row.planDurationMonths);
    const fallbackDuration = VALID_PLAN_DURATIONS.has(Number(defaultPlanDurationMonths))
      ? Number(defaultPlanDurationMonths)
      : 3;
    const duration = (VALID_PLAN_DURATIONS.has(rawDuration)
      ? rawDuration
      : fallbackDuration) as 3 | 6 | 9 | 12;

    const errors: string[] = [];
    if (!name) errors.push('Missing student name');
    if (email && !EMAIL_REGEX.test(email)) {
      errors.push('Invalid email format');
    }
    if (phone && phone.replace(/\D/g, '').length < 7) {
      errors.push('Invalid phone number (minimum 7 digits)');
    }

    if (!rowBatchId) {
      errors.push('Batch selection is compulsory. Please select a batch.');
    } else if (!validBatchIds.has(rowBatchId)) {
      errors.push('Assigned batch does not exist or is archived in this institute.');
    }

    const normRef = enrollmentRef.toLowerCase();
    if (normRef) {
      if (seenRefsInCsv.has(normRef)) {
        errors.push(`Duplicate Roll/Enrollment Ref "${enrollmentRef}" inside uploaded list`);
      }
      seenRefsInCsv.add(normRef);
    }

    if (email) {
      if (seenEmailsInCsv.has(email)) {
        errors.push(`Duplicate Email "${email}" inside uploaded list`);
      }
      seenEmailsInCsv.add(email);
    }

    if (!normRef && !email && name) {
      const anonKey = name.toLowerCase();
      if (seenAnonymousNamesInCsv.has(anonKey)) {
        errors.push(`Duplicate student name "${name}" without Roll Ref or Email`);
      }
      seenAnonymousNamesInCsv.add(anonKey);
    }

    if (normRef && existingRefsInInst.has(normRef)) {
      errors.push(`Roll/Enrollment Ref "${enrollmentRef}" is already enrolled in this institute`);
    }
    if (email && existingEmailsInInst.has(email)) {
      errors.push(`Email "${email}" is already enrolled in this institute`);
    }
    if (email && existingOtherInstEmails.has(email)) {
      errors.push('Email is already registered with another institute');
    }

    const costInr = errors.length === 0 ? monthlyRate * duration : 0;

    return {
      rowNumber: idx + 1,
      name,
      email,
      phone,
      enrollmentRef,
      batchId: rowBatchId,
      planDurationMonths: duration,
      costInr,
      valid: errors.length === 0,
      errors,
    };
  });
}
