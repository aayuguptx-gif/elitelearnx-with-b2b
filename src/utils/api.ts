import { classifyError } from "./errorMapper";

/**
 * Shared API response parser that ensures robust JSON validation,
 * handles non-JSON responses gracefully, and maps specific error codes
 * to user-friendly messages.
 */
export async function parseApiResponse(response: Response): Promise<any> {
  const contentType = response.headers.get("content-type") || "";

  if (!response.ok) {
    if (!contentType.includes("application/json")) {
      let text = "";
      try {
        text = await response.text();
      } catch (e) {
        // ignore
      }
      const classified = classifyError(text || response.statusText, response.status);
      return {
        success: false,
        error: classified.error,
        errorCode: classified.errorCode,
        details: classified.rawDetails
      };
    }
  }

  if (!contentType.includes("application/json")) {
    try {
      const text = await response.text();
      console.error("[parseApiResponse] Expected JSON, got", contentType, text.substring(0, 500));
      const classified = classifyError(text, response.status);
      return {
        success: false,
        error: classified.error,
        errorCode: classified.errorCode,
        details: classified.rawDetails
      };
    } catch (e) {
      console.error("[parseApiResponse] Failed to read response text:", e);
      const classified = classifyError(e, response.status);
      return {
        success: false,
        error: classified.error,
        errorCode: classified.errorCode
      };
    }
  }

  try {
    const data = await response.json();

    if (data && (data.success === false || data.error || !response.ok)) {
      const errObj = data.error || data;
      const classified = classifyError(errObj, response.status);
      data.errorCode = data.errorCode || classified.errorCode;
      data.error = data.error || classified.error;
      if (typeof data.error === "object" && data.error.message) {
        data.error = classified.error;
      }
    }

    return data;
  } catch (err) {
    console.error("[parseApiResponse] JSON parsing failed:", err);
    const classified = classifyError(err, response.status);
    return {
      success: false,
      error: classified.error,
      errorCode: classified.errorCode
    };
  }
}

if (typeof window !== "undefined") {
  (window as any).parseApiResponse = parseApiResponse;
}

