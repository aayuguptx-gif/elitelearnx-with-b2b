import {
  getFileExtension,
  validateSelectedFileClient,
  validateUploadMetadata,
} from './uploadAllowlist';

const CLOUD_UPLOAD_THRESHOLD_BYTES = 2.5 * 1024 * 1024;

async function uploadFileToSignedCloudStage(file: File, token?: string): Promise<string | null> {
  if (!file || file.size <= CLOUD_UPLOAD_THRESHOLD_BYTES) return null;
  const authToken = token || (typeof localStorage !== 'undefined' ? localStorage.getItem('token') || '' : '');
  if (!authToken) return null;

  try {
    const initRes = await fetch('/api/notes/upload-url', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`
      },
      body: JSON.stringify({
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        fileSizeBytes: file.size
      })
    });
    if (!initRes.ok) return null;
    const initData: any = await initRes.json().catch(() => null);
    if (!initData?.success || !initData?.uploadUrl || !initData?.storagePath) {
      return null;
    }

    const putRes = await fetch(initData.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': file.type || 'application/octet-stream'
      },
      body: file
    });
    if (!putRes.ok) return null;
    return String(initData.storagePath);
  } catch {
    return null;
  }
}

export type StudySourceType = 'youtube' | 'pdf' | 'text' | 'txt' | 'file' | 'record' | 'audio' | 'web_link';

export interface ExtractedSourceData {
  sourceType: StudySourceType;
  extractedText: string;
  title: string;
  youtubeUrl?: string; // only for youtube
  webUrl?: string; // only for web_link
  filename?: string;
  pageCount?: number;
}

/**
 * Validate YouTube URL
 */
export function validateYoutubeUrl(url: string): boolean {
  if (!url) return false;
  const regExp = /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|u\/\w\/|watch\?v=|watch\?.+&v=|live\/|shorts\/))([a-zA-Z0-9_-]{11})/i;
  const match = url.match(regExp);
  return !!(match && match[1].length === 11);
}

/**
 * Read TXT file content
 */
export function readTxtFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      resolve(e.target?.result as string || '');
    };
    reader.onerror = () => {
      reject(new Error('Failed to read the text file.'));
    };
    reader.readAsText(file, 'utf-8');
  });
}

/**
 * Upload PDF to extract text via existing /api/ai-teacher/upload-pdf
 */
export async function extractTextFromPdf(file: File, token: string): Promise<{ text: string; pageCount: number }> {
  const check = await validateSelectedFileClient(file);
  if (!check.ok) {
    throw new Error(check.error);
  }
  if (check.ext !== 'pdf') {
    throw new Error('Only valid PDF files are supported here.');
  }

  const validToken = token || (typeof localStorage !== 'undefined' ? localStorage.getItem('token') || '' : '');
  const stagedPath = await uploadFileToSignedCloudStage(file, validToken);
  if (stagedPath) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000);
    try {
      const response = await fetch('/api/ai-teacher/upload-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${validToken}`
        },
        body: JSON.stringify({
          storagePath: stagedPath,
          filename: file.name
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await response.json().catch(() => null);
        if (response.ok && data?.success) {
          return {
            text: data.text,
            pageCount: data.pageCount || 0
          };
        }
        if (response.status >= 400 && response.status < 500) {
          throw new Error(data?.error || 'Failed to parse PDF');
        }
      }
    } catch (stagedErr: any) {
      clearTimeout(timeoutId);
      if (stagedErr?.name === 'AbortError') {
        throw new Error('Request timed out while extracting PDF. Please try a smaller file or paste text directly.');
      }
      if (stagedErr instanceof Error && !stagedErr.message.includes('Cloud storage unavailable')) {
        throw stagedErr;
      }
    }
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000); // 45s timeout

      try {
        const base64 = (e.target?.result as string).split(',')[1];
        let response: Response;
        try {
          response = await fetch('/api/ai-teacher/upload-pdf', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
              base64,
              filename: file.name
            }),
            signal: controller.signal
          });
        } catch (primaryErr: any) {
          clearTimeout(timeoutId);
          // Attempt fallback route /api/notes/extract-file if upload-pdf fails
          try {
            const fallbackRes = await extractTextFromFile(file, token);
            if (fallbackRes.text) {
              return resolve({ text: fallbackRes.text, pageCount: 1 });
            }
          } catch (ign) {}
          throw primaryErr;
        }

        clearTimeout(timeoutId);

        const contentType = response.headers.get("content-type") || "";
        if (!contentType.includes("application/json") || !response.ok) {
          // Attempt fallback route /api/notes/extract-file
          try {
            const fallbackRes = await extractTextFromFile(file, token);
            if (fallbackRes.text) {
              return resolve({ text: fallbackRes.text, pageCount: 1 });
            }
          } catch (ign) {}
          throw new Error("Failed to extract text from PDF: service returned an unparseable response.");
        }

        const data = await response.json();
        if (data.success) {
          resolve({
            text: data.text,
            pageCount: data.pageCount || 0
          });
        } else {
          // Attempt fallback route
          try {
            const fallbackRes = await extractTextFromFile(file, token);
            if (fallbackRes.text) {
              return resolve({ text: fallbackRes.text, pageCount: 1 });
            }
          } catch (ign) {}
          throw new Error(data.error || 'Failed to parse PDF');
        }
      } catch (err: any) {
        reject(err);
      }
    };
    reader.onerror = () => {
      reject(new Error('Failed to read PDF file binary data.'));
    };
    reader.readAsDataURL(file);
  });
}

export function isTextFile(filename: string, mimeType?: string): boolean {
  const ext = getFileExtension(filename);
  if (ext !== 'txt' && ext !== 'csv') {
    return false;
  }
  const meta = validateUploadMetadata(filename, mimeType);
  return meta.ok;
}

/**
 * Extract text strictly from allowed study documents (.pdf, Excel, PowerPoint,
 * MS Office, Apple Pages, .txt, .csv) with client-side + server-side validation.
 */
export async function extractTextFromFile(file: File, token?: string): Promise<{ text: string; length: number }> {
  const validation = await validateSelectedFileClient(file);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  // 1. For validated plain text / CSV files, attempt instant client-side read first
  if (validation.ext === 'txt' || validation.ext === 'csv') {
    try {
      const clientText = await readTxtFile(file);
      if (clientText && clientText.trim().length >= 5) {
        return {
          text: clientText.trim(),
          length: clientText.trim().length
        };
      }
    } catch (e) {
      // Fall through to backend extraction if client read failed
    }
  }

  // 2. For large files (>2.5 MB), attempt direct binary signed cloud stage first to bypass edge body caps
  const validToken = token || (typeof localStorage !== 'undefined' ? localStorage.getItem('token') || '' : '');
  const requestId = 'req-' + Math.random().toString(36).substring(2, 9);
  const startTime = Date.now();
  console.log(`[UploadTrace] ID: ${requestId} | Operation: extractFile | File: ${file.name} | Size: ${file.size} bytes | Type: ${file.type || 'unknown'}`);

  const stagedPath = await uploadFileToSignedCloudStage(file, validToken);
  if (stagedPath) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000);
    try {
      const response = await fetch('/api/notes/extract-file', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${validToken}`
        },
        body: JSON.stringify({
          storagePath: stagedPath,
          filename: file.name,
          mimeType: file.type || 'application/octet-stream',
          requestId
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await response.json();
        if (response.ok && data.success) {
          return {
            text: data.text,
            length: data.textLength || data.text.length
          };
        }
        throw new Error(data.error || 'Server returned an error while extracting staged file.');
      }
    } catch (stagedErr: any) {
      clearTimeout(timeoutId);
      if (stagedErr?.name === 'AbortError') {
        throw new Error('Request timed out while extracting file. Please try a smaller file or paste text directly.');
      }
      if (stagedErr?.message && !stagedErr.message.includes('Cloud storage unavailable')) {
        throw stagedErr;
      }
    }
  }

  // 3. Fallback: Post validated base64 file to backend extraction service
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const rawResult = e.target?.result as string;
        const base64 = rawResult.includes(',') ? rawResult.split(',')[1] : rawResult;
        
        // Get user authorization token
        const validToken = token || localStorage.getItem('token') || '';

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 45000); // 45s extraction timeout

        let response: Response;
        try {
          response = await fetch('/api/notes/extract-file', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${validToken}`
            },
            body: JSON.stringify({
              base64,
              filename: file.name,
              mimeType: file.type || 'application/octet-stream',
              requestId
            }),
            signal: controller.signal
          });
        } catch (fetchErr: any) {
          clearTimeout(timeoutId);
          const elapsed = Date.now() - startTime;
          if (fetchErr.name === 'AbortError') {
            console.warn(`[UploadTrace] ID: ${requestId} | Timed out after ${elapsed}ms`);
            return reject(new Error('Request timed out while extracting file. Please try a smaller file or paste text directly.'));
          }
          console.warn(`[UploadTrace] ID: ${requestId} | Network request failed after ${elapsed}ms:`, fetchErr.message);
          
          // Attempt client fallback strictly for text files
          if (isTextFile(file.name, file.type)) {
            try {
              const fallbackText = await readTxtFile(file);
              if (fallbackText && fallbackText.trim().length >= 5) {
                console.log(`[UploadTrace] ID: ${requestId} | Client-side text fallback succeeded.`);
                return resolve({ text: fallbackText.trim(), length: fallbackText.trim().length });
              }
            } catch (ign) {}
          }

          return reject(new Error('Network request failed. Please check your connection and try again.'));
        }

        clearTimeout(timeoutId);
        const elapsed = Date.now() - startTime;
        const contentType = response.headers.get("content-type") || "";

        if (!contentType.includes("application/json")) {
          console.warn(`[UploadTrace] ID: ${requestId} | Non-JSON response received (Status: ${response.status}) in ${elapsed}ms`);
          if (isTextFile(file.name, file.type)) {
            try {
              const fallbackText = await readTxtFile(file);
              if (fallbackText && fallbackText.trim().length >= 10) {
                return resolve({ text: fallbackText.trim(), length: fallbackText.trim().length });
              }
            } catch (ign) {}
          }
          return reject(new Error('Unsupported or corrupted file / PDF could not be read. Please try another file or paste text directly.'));
        }

        const data = await response.json();
        if (!response.ok || !data.success) {
          console.warn(`[UploadTrace] ID: ${requestId} | Server extraction error (Status: ${response.status}):`, data.error);
          if (isTextFile(file.name, file.type)) {
            try {
              const fallbackText = await readTxtFile(file);
              if (fallbackText && fallbackText.trim().length >= 10) {
                return resolve({ text: fallbackText.trim(), length: fallbackText.trim().length });
              }
            } catch (ign) {}
          }
          return reject(new Error(data.error || 'Server returned an error while extracting file content.'));
        }

        console.log(`[UploadTrace] ID: ${requestId} | Success in ${elapsed}ms | Extracted characters: ${data.text?.length || 0}`);
        resolve({
          text: data.text,
          length: data.textLength || data.text.length
        });
      } catch (err: any) {
        console.error(`[UploadTrace] FileReader error:`, err);
        reject(new Error('PDF could not be read or is corrupted. Please try another file.'));
      }
    };
    reader.onerror = () => {
      reject(new Error('PDF could not be read. Please check the file and try again.'));
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Extract text from any webpage URL by posting to the backend extraction API
 */
export async function extractTextFromWeb(url: string, token?: string): Promise<{ text: string; title: string }> {
  const validToken = token || localStorage.getItem('token') || '';
  const response = await fetch('/api/notes/extract-web', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${validToken}`
    },
    body: JSON.stringify({ url })
  });

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error("We couldn't extract enough readable article text from this URL. Please extract the webpage content or paste the article text directly.");
  }

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error || "We couldn't extract enough readable article text from this URL. Please extract the webpage content or paste the article text directly.");
  }

  if (!data.text || typeof data.text !== 'string' || data.text.trim().length < 50) {
    throw new Error("We couldn't extract enough readable article text from this URL. Please extract the webpage content or paste the article text directly.");
  }

  return {
    text: data.text.trim(),
    title: data.title || ''
  };
}


