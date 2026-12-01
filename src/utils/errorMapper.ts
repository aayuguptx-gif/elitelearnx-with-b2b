/**
 * Centralized B2C Error Classification & User Message Mapping
 *
 * Maps technical, network, and AI errors to safe, user-friendly messages
 * with consistent internal error codes.
 */

export type ErrorCode =
  | "AI_QUOTA"
  | "AI_AUTH"
  | "GENERATION_TIMEOUT"
  | "AI_RESPONSE_INVALID"
  | "TRANSCRIPT_FAILURE"
  | "AUTH_SESSION"
  | "NETWORK_FAILURE"
  | "INTERNAL_ERROR"
  | "OUT_OF_CREDITS"
  | string;

export const STANDARD_ERROR_MESSAGES: Record<string, string> = {
  AI_QUOTA: "AI quota temporarily reached. Please try again shortly.",
  AI_AUTH: "AI authentication issue. Please try again later.",
  GENERATION_TIMEOUT: "Generation timed out. Please try again.",
  AI_RESPONSE_INVALID: "AI response could not be processed. Please try again.",
  TRANSCRIPT_FAILURE: "Could not extract the video transcript. Please check the video and try again.",
  AUTH_SESSION: "Your session has expired. Please log in again.",
  NETWORK_FAILURE: "Network error. Please check your connection and try again.",
  INTERNAL_ERROR: "Something went wrong. Please try again."
};

export interface ClassifiedErrorResult {
  errorCode: ErrorCode;
  error: string; // Exact user-facing message
  statusCode: number;
  rawDetails?: string;
}

const DB_ERROR_PATTERN =
  /\b(22p02|22p05|23502|23503|23505|23514|42p01|42p17|42501|pgrst\d+)\b/i;

function mapDatabaseErrorMessage(rawCode: string, lowerMsg: string): string | null {
  const codeMatch = rawCode || (lowerMsg.match(DB_ERROR_PATTERN)?.[1] || '').toUpperCase();
  if (
    codeMatch === '23505' ||
    lowerMsg.includes('duplicate key value') ||
    lowerMsg.includes('violates unique constraint')
  ) {
    return 'This record already exists. Please use a unique value.';
  }
  if (
    codeMatch === '23503' ||
    lowerMsg.includes('violates foreign key constraint') ||
    lowerMsg.includes('violates foreign key')
  ) {
    return 'This item is linked to other records and cannot be modified or deleted right now.';
  }
  if (
    codeMatch === '42501' ||
    codeMatch === '42P17' ||
    lowerMsg.includes('infinite recursion detected in policy') ||
    lowerMsg.includes('row-level security policy')
  ) {
    return 'Permission check failed for this action. Please refresh the page or sign in again.';
  }
  if (codeMatch === '23502' || lowerMsg.includes('violates not-null constraint')) {
    return 'A required field is missing. Please fill in all required details and try again.';
  }
  if (
    codeMatch === '22P02' ||
    codeMatch === '22P05' ||
    codeMatch === '23514' ||
    codeMatch === '42P01' ||
    codeMatch.startsWith('PGRST') ||
    lowerMsg.includes('violates check constraint') ||
    lowerMsg.includes('invalid input syntax for type') ||
    lowerMsg.includes('unsupported unicode escape')
  ) {
    return 'A data validation issue occurred. Please refresh and try again.';
  }
  return null;
}

/**
 * Classifies any error (backend error, caught exception, network failure, or API response)
 * into a standardized error code and safe user-facing message.
 */
export function classifyError(err: any, httpStatus?: number): ClassifiedErrorResult {
  if (!err) {
    return {
      errorCode: "INTERNAL_ERROR",
      error: STANDARD_ERROR_MESSAGES.INTERNAL_ERROR,
      statusCode: httpStatus || 500
    };
  }

  // Extract properties
  const status = httpStatus || err.status || err.statusCode || err.response?.status;
  const rawCode = String(err.errorCode || err.code || err.error?.code || "").toUpperCase();
  const rawMsg = typeof err === "string" 
    ? err 
    : String(err.message || err.error?.message || err.error || err.statusText || "");
  const lowerMsg = rawMsg.toLowerCase();

  // Explicit check for API route not found (server restart needed)
  if (rawCode === "API_ROUTE_NOT_FOUND" || lowerMsg.includes("api route not found")) {
    return {
      errorCode: "INTERNAL_ERROR",
      error: "Backend route updating. Please restart dev server (npm run dev) in terminal to reload backend routes.",
      statusCode: 404,
      rawDetails: rawMsg
    };
  }

  // Explicit check for OUT_OF_CREDITS / Credit limit
  if (rawCode === "OUT_OF_CREDITS" || lowerMsg.includes("out of credits") || lowerMsg.includes("credits remaining") || (lowerMsg.includes("need") && lowerMsg.includes("credits"))) {
    return {
      errorCode: "OUT_OF_CREDITS",
      error: rawMsg || "You do not have enough credits to complete this action.",
      statusCode: status || 403,
      rawDetails: rawMsg
    };
  }

  // Check 1: HTTP 429 / AI quota
  if (
    status === 429 ||
    rawCode === "AI_QUOTA" ||
    rawCode === "RESOURCE_EXHAUSTED" ||
    rawCode === "RATE_LIMIT_EXCEEDED" ||
    lowerMsg.includes("429") ||
    lowerMsg.includes("quota") ||
    lowerMsg.includes("rate limit") ||
    lowerMsg.includes("resource_exhausted") ||
    lowerMsg.includes("resourceexhausted") ||
    lowerMsg.includes("too many requests")
  ) {
    return {
      errorCode: "AI_QUOTA",
      error: STANDARD_ERROR_MESSAGES.AI_QUOTA,
      statusCode: 429,
      rawDetails: rawMsg
    };
  }

  // Check 2: HTTP 403 / AI authentication
  if (
    (status === 403 && !lowerMsg.includes("credit")) ||
    rawCode === "AI_AUTH" ||
    rawCode === "UNAUTHORIZED_AI" ||
    lowerMsg.includes("api_key_invalid") ||
    lowerMsg.includes("invalid_api_key") ||
    lowerMsg.includes("invalid api key") ||
    lowerMsg.includes("api key not valid") ||
    lowerMsg.includes("permission_denied") ||
    lowerMsg.includes("permissiondenied")
  ) {
    return {
      errorCode: "AI_AUTH",
      error: STANDARD_ERROR_MESSAGES.AI_AUTH,
      statusCode: 403,
      rawDetails: rawMsg
    };
  }

  // Check 3: HTTP 401 / expired or invalid session
  if (
    status === 401 ||
    rawCode === "AUTH_SESSION" ||
    lowerMsg.includes("session token expired") ||
    lowerMsg.includes("unauthorized session") ||
    lowerMsg.includes("session expired") ||
    lowerMsg.includes("jwt expired") ||
    lowerMsg.includes("token expired") ||
    lowerMsg.includes("log in again")
  ) {
    return {
      errorCode: "AUTH_SESSION",
      error: STANDARD_ERROR_MESSAGES.AUTH_SESSION,
      statusCode: 401,
      rawDetails: rawMsg
    };
  }

  // Check 4: Generation timeout
  if (
    status === 408 ||
    status === 504 ||
    rawCode === "GENERATION_TIMEOUT" ||
    rawCode === "ETIMEDOUT" ||
    lowerMsg.includes("timeout") ||
    lowerMsg.includes("timed out") ||
    lowerMsg.includes("aborted") ||
    lowerMsg.includes("deadline_exceeded") ||
    lowerMsg.includes("deadlineexceeded") ||
    lowerMsg.includes("active process halted")
  ) {
    return {
      errorCode: "GENERATION_TIMEOUT",
      error: STANDARD_ERROR_MESSAGES.GENERATION_TIMEOUT,
      statusCode: 504,
      rawDetails: rawMsg
    };
  }

  // Check 5: Transcript extraction failure
  if (
    rawCode === "TRANSCRIPT_FAILURE" ||
    rawCode === "TRANSCRIPT_EXTRACTION_FAILED" ||
    lowerMsg.includes("transcript") ||
    lowerMsg.includes("subtitle") ||
    lowerMsg.includes("could not extract") ||
    lowerMsg.includes("no transcript available")
  ) {
    return {
      errorCode: "TRANSCRIPT_FAILURE",
      error: STANDARD_ERROR_MESSAGES.TRANSCRIPT_FAILURE,
      statusCode: 400,
      rawDetails: rawMsg
    };
  }

  // Check 6: Invalid/malformed/truncated AI response
  if (
    rawCode === "AI_RESPONSE_INVALID" ||
    rawCode === "INVALID_JSON_RESPONSE" ||
    lowerMsg.includes("json.parse") ||
    lowerMsg.includes("failed to parse") ||
    lowerMsg.includes("invalid json") ||
    lowerMsg.includes("malformed") ||
    lowerMsg.includes("empty response") ||
    lowerMsg.includes("truncated") ||
    lowerMsg.includes("unable to parse")
  ) {
    return {
      errorCode: "AI_RESPONSE_INVALID",
      error: STANDARD_ERROR_MESSAGES.AI_RESPONSE_INVALID,
      statusCode: 502,
      rawDetails: rawMsg
    };
  }

  // Check 7: Network/fetch failure
  if (
    rawCode === "NETWORK_FAILURE" ||
    rawCode === "FETCH_ERROR" ||
    lowerMsg.includes("fetch failed") ||
    lowerMsg.includes("networkerror") ||
    lowerMsg.includes("network error") ||
    lowerMsg.includes("failed to fetch") ||
    lowerMsg.includes("econnrefused") ||
    lowerMsg.includes("net::err")
  ) {
    return {
      errorCode: "NETWORK_FAILURE",
      error: STANDARD_ERROR_MESSAGES.NETWORK_FAILURE,
      statusCode: 503,
      rawDetails: rawMsg
    };
  }

  // Check 8: Database / PostgreSQL / Supabase internal constraint or syntax codes
  const friendlyDbMsg = mapDatabaseErrorMessage(rawCode, lowerMsg);
  if (friendlyDbMsg) {
    return {
      errorCode: "INTERNAL_ERROR",
      error: friendlyDbMsg,
      statusCode: status || 400,
      rawDetails: rawMsg
    };
  }

  // Check 9: Preserve clean user-facing validation or content-extraction messages
  if (
    rawMsg &&
    rawMsg.length >= 15 &&
    rawMsg.length <= 260 &&
    (
      lowerMsg.includes("please enter") ||
      lowerMsg.includes("please provide") ||
      lowerMsg.includes("we couldn't extract") ||
      lowerMsg.includes("exceeds maximum limit") ||
      lowerMsg.includes("maximum supported length") ||
      lowerMsg.includes("subtitles or closed captions") ||
      lowerMsg.includes("invalid or gibberish") ||
      lowerMsg.includes("invalid youtube url")
    )
  ) {
    return {
      errorCode: "VALIDATION_ERROR",
      error: rawMsg,
      statusCode: status && status >= 400 && status < 500 ? status : 400,
      rawDetails: rawMsg
    };
  }

  // If already has a clean mapped errorCode matching standard
  if (rawCode && STANDARD_ERROR_MESSAGES[rawCode]) {
    return {
      errorCode: rawCode,
      error: STANDARD_ERROR_MESSAGES[rawCode],
      statusCode: status || 500,
      rawDetails: rawMsg
    };
  }

  // Default: Unknown/unclassified server failure
  return {
    errorCode: "INTERNAL_ERROR",
    error: STANDARD_ERROR_MESSAGES.INTERNAL_ERROR,
    statusCode: status || 500,
    rawDetails: rawMsg
  };
}

/**
 * Extracts a user-facing error message string from an API response JSON or Error object.
 */
export function getErrorMessage(err: any): string {
  const sanitizeDbMsg = (msg: string): string => {
    const mapped = mapDatabaseErrorMessage('', msg.toLowerCase());
    return mapped || msg;
  };

  if (typeof err === "string") {
    return sanitizeDbMsg(err);
  }
  if (err && typeof err === "object") {
    if (err.error && typeof err.error === "string" && err.error.trim().length > 0) {
      if (err.error !== "Something went wrong. Please try again.") {
        return sanitizeDbMsg(err.error);
      }
    }
    if (err.message && typeof err.message === "string" && err.message.trim().length > 0) {
      if (err.message !== "Something went wrong. Please try again.") {
        return sanitizeDbMsg(err.message);
      }
    }
    if (err.errorCode && STANDARD_ERROR_MESSAGES[err.errorCode]) {
      return STANDARD_ERROR_MESSAGES[err.errorCode];
    }
  }
  return STANDARD_ERROR_MESSAGES.INTERNAL_ERROR;
}
