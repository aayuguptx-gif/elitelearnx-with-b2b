export interface ScheduledTimeParseResult {
  isValid: boolean;
  timestampMs: number;
  isoString: string;
  error?: string;
  parsedDate?: string;
  parsedTime?: string;
}

/**
 * Robustly parses and validates a scheduled date and time combination.
 * Handles:
 * - Date formats: YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY, with or without spaces around separators (e.g. '04 / 11 / 2026').
 * - Time formats: 12-hour with AM/PM (e.g. '12:30 PM', '12 : 30 PM'), 24-hour (e.g. '12:30', '14:00').
 * - Validates future time and <= 10 days ahead window.
 * - Prevents UTC date shifting by constructing in local time before ISO serialization.
 */
export function parseScheduledDateTime(
  dateInput?: string | null,
  timeInput?: string | null,
  referenceNowMs: number = Date.now()
): ScheduledTimeParseResult {
  const cleanDate = (dateInput || '').trim();
  const cleanTime = (timeInput || '').trim();

  if (!cleanDate || !cleanTime) {
    return {
      isValid: false,
      timestampMs: 0,
      isoString: '',
      error: 'Please specify both date and start time for the scheduled room.'
    };
  }

  // Parse time component
  let hours = -1;
  let minutes = -1;

  // Match 12-hour: "12:30 PM", "12 : 30 PM", "9:15 am", "09 : 00 AM"
  const time12Match = cleanTime.match(/^(\d{1,2})\s*:\s*(\d{2})(?:\s*:\s*\d{2})?\s*(AM|PM)$/i);
  // Match 24-hour: "12:30", "14:45", "09:00"
  const time24Match = cleanTime.match(/^(\d{1,2})\s*:\s*(\d{2})(?:\s*:\s*\d{2})?$/);

  if (time12Match) {
    let h = parseInt(time12Match[1], 10);
    const m = parseInt(time12Match[2], 10);
    const ampm = time12Match[3].toUpperCase();
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    hours = h;
    minutes = m;
  } else if (time24Match) {
    hours = parseInt(time24Match[1], 10);
    minutes = parseInt(time24Match[2], 10);
  } else {
    const dummy = new Date(`2000-01-01 ${cleanTime}`);
    if (!isNaN(dummy.getTime())) {
      hours = dummy.getHours();
      minutes = dummy.getMinutes();
    } else {
      return {
        isValid: false,
        timestampMs: 0,
        isoString: '',
        error: 'Invalid time format. Please enter time like 12:30 PM or 14:00.'
      };
    }
  }

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return {
      isValid: false,
      timestampMs: 0,
      isoString: '',
      error: 'Time values must be valid (00:00 to 23:59).'
    };
  }

  // Parse date component
  let year = 0;
  let month = 0; // 1-12
  let day = 0;

  // Format YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = cleanDate.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  // Format DD/MM/YYYY or MM/DD/YYYY (with optional spaces: e.g. "04 / 11 / 2026")
  const slashMatch = cleanDate.match(/^(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4})$/);

  if (isoMatch) {
    year = parseInt(isoMatch[1], 10);
    month = parseInt(isoMatch[2], 10);
    day = parseInt(isoMatch[3], 10);
  } else if (slashMatch) {
    const first = parseInt(slashMatch[1], 10);
    const second = parseInt(slashMatch[2], 10);
    year = parseInt(slashMatch[3], 10);

    if (first > 12) {
      day = first;
      month = second;
    } else if (second > 12) {
      month = first;
      day = second;
    } else {
      // Disambiguation between DD/MM and MM/DD:
      // Compare both candidates against window [now, now + 10 days]
      const candA = new Date(year, second - 1, first, hours, minutes); // DD/MM (first is day, second is month)
      const candB = new Date(year, first - 1, second, hours, minutes); // MM/DD (first is month, second is day)
      const tenDaysMs = 10 * 24 * 60 * 60 * 1000;

      const aInWindow = candA.getTime() > referenceNowMs && candA.getTime() <= referenceNowMs + tenDaysMs;
      const bInWindow = candB.getTime() > referenceNowMs && candB.getTime() <= referenceNowMs + tenDaysMs;

      if (aInWindow && !bInWindow) {
        day = first;
        month = second;
      } else if (bInWindow && !aInWindow) {
        month = first;
        day = second;
      } else {
        // Default to DD/MM/YYYY
        day = first;
        month = second;
      }
    }
  } else {
    const parsed = new Date(cleanDate);
    if (!isNaN(parsed.getTime())) {
      year = parsed.getFullYear();
      month = parsed.getMonth() + 1;
      day = parsed.getDate();
    } else {
      return {
        isValid: false,
        timestampMs: 0,
        isoString: '',
        error: 'Invalid date format. Please use YYYY-MM-DD or DD/MM/YYYY.'
      };
    }
  }

  // Construct target Date in LOCAL TIME
  const scheduledDateObj = new Date(year, month - 1, day, hours, minutes, 0, 0);
  const schedMs = scheduledDateObj.getTime();
  const tenDaysMs = 10 * 24 * 60 * 60 * 1000;

  if (isNaN(schedMs)) {
    return {
      isValid: false,
      timestampMs: 0,
      isoString: '',
      error: 'Invalid date or time values.'
    };
  }

  if (schedMs <= referenceNowMs) {
    return {
      isValid: false,
      timestampMs: schedMs,
      isoString: '',
      error: 'Scheduled start time must be in the future.'
    };
  }

  if (schedMs > referenceNowMs + tenDaysMs) {
    return {
      isValid: false,
      timestampMs: schedMs,
      isoString: '',
      error: 'Quiz rooms can be scheduled up to a maximum of 10 days in advance.'
    };
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  const normalizedDate = `${year}-${pad(month)}-${pad(day)}`;
  const normalizedTime = `${pad(hours)}:${pad(minutes)}`;

  return {
    isValid: true,
    timestampMs: schedMs,
    isoString: scheduledDateObj.toISOString(),
    parsedDate: normalizedDate,
    parsedTime: normalizedTime
  };
}

/**
 * Returns formatted default scheduled date (tomorrow) in YYYY-MM-DD local format
 */
export function getDefaultScheduledDate(offsetDays: number = 1): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Returns formatted default scheduled time (e.g. '12:00' or 1 hour from now)
 */
export function getDefaultScheduledTime(): string {
  const d = new Date();
  d.setHours(d.getHours() + 1);
  d.setMinutes(0);
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}
