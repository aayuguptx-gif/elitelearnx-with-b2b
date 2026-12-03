import type { ParentNotificationSettings } from '../instituteTypes';

export function normalizeIndianWhatsAppPhone(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return null;

  // Strip leading 00 if formatted like 0091...
  const trimmed = digits.startsWith('00') ? digits.slice(2) : digits;

  // 10-digit Indian mobile number starting with 6-9 -> prefix 91
  if (trimmed.length === 10 && /^[6-9]\d{9}$/.test(trimmed)) {
    return `91${trimmed}`;
  }
  // 11-digit with leading 0 (e.g. 09876543210)
  if (trimmed.length === 11 && trimmed.startsWith('0') && /^0[6-9]\d{9}$/.test(trimmed)) {
    return `91${trimmed.slice(1)}`;
  }
  // Standard international E.164 digits without '+' (11..15 digits)
  if (trimmed.length >= 11 && trimmed.length <= 15) {
    return trimmed;
  }
  return null;
}

export function resolveWhatsAppCredentials(settings?: ParentNotificationSettings): {
  configured: boolean;
  phoneNumberId: string;
  accessToken: string;
  source: 'byok' | 'platform_env' | 'none';
} {
  const byokPhoneId = String(settings?.whatsappByok?.phoneNumberId || '').trim();
  const byokToken = String(settings?.whatsappByok?.accessToken || '').trim();
  if (byokPhoneId && byokToken) {
    return { configured: true, phoneNumberId: byokPhoneId, accessToken: byokToken, source: 'byok' };
  }

  const envPhoneId = String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const envToken = String(process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  if (envPhoneId && envToken) {
    return { configured: true, phoneNumberId: envPhoneId, accessToken: envToken, source: 'platform_env' };
  }

  return { configured: false, phoneNumberId: '', accessToken: '', source: 'none' };
}

export interface SendWhatsAppParams {
  toPhoneRaw: string;
  bodyText: string;
  templateName?: string;
  templateLanguage?: string;
  templateBodyParams?: string[];
  documentUrl?: string | null;
  documentFilename?: string;
  settings?: ParentNotificationSettings;
}

export interface SendWhatsAppResult {
  ok: boolean;
  simulated?: boolean;
  recipient?: string;
  messageId?: string;
  error?: string;
}

export async function sendParentWhatsApp(params: SendWhatsAppParams): Promise<SendWhatsAppResult> {
  const normalizedPhone = normalizeIndianWhatsAppPhone(params.toPhoneRaw);
  if (!normalizedPhone) {
    return { ok: false, error: 'Invalid or missing parent WhatsApp mobile number.' };
  }

  const creds = resolveWhatsAppCredentials(params.settings);
  if (!creds.configured) {
    return {
      ok: true,
      simulated: true,
      recipient: normalizedPhone,
      messageId: `sim-wa-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    };
  }

  const templateName = String(params.templateName || '').trim();
  const languageCode = String(params.templateLanguage || params.settings?.whatsappByok?.languageCode || 'en').trim() || 'en';

  const body: Record<string, any> = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: normalizedPhone,
  };

  if (templateName) {
    const components: any[] = [];
    if (params.documentUrl) {
      components.push({
        type: 'header',
        parameters: [
          {
            type: 'document',
            document: {
              link: params.documentUrl,
              filename: params.documentFilename || 'Monthly_Report.pdf',
            },
          },
        ],
      });
    }
    if (Array.isArray(params.templateBodyParams) && params.templateBodyParams.length > 0) {
      components.push({
        type: 'body',
        parameters: params.templateBodyParams.map(val => ({
          type: 'text',
          text: String(val || '-').slice(0, 1024),
        })),
      });
    }
    body.type = 'template';
    body.template = {
      name: templateName,
      language: { code: languageCode },
      ...(components.length > 0 ? { components } : {}),
    };
  } else if (params.documentUrl) {
    body.type = 'document';
    body.document = {
      link: params.documentUrl,
      filename: params.documentFilename || 'Monthly_Report.pdf',
      caption: params.bodyText.slice(0, 1024),
    };
  } else {
    body.type = 'text';
    body.text = {
      preview_url: false,
      body: params.bodyText.slice(0, 4096),
    };
  }

  try {
    const resp = await fetch(`https://graph.facebook.com/v21.0/${creds.phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        ok: false,
        recipient: normalizedPhone,
        error: data?.error?.message || `WhatsApp Cloud API HTTP ${resp.status}`,
      };
    }
    const msgId = data?.messages?.[0]?.id || `wa-${Date.now()}`;
    return {
      ok: true,
      simulated: false,
      recipient: normalizedPhone,
      messageId: msgId,
    };
  } catch (err: any) {
    return {
      ok: false,
      recipient: normalizedPhone,
      error: err?.message || 'WhatsApp request failed.',
    };
  }
}
