import type { Request, Response, NextFunction } from 'express';

export interface FieldValidationRule {
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  maxItems?: number;
  enumValues?: readonly string[];
}

export type BodyValidationSchema = Record<string, FieldValidationRule>;

/**
 * Validates expected fields on `req.body` synchronously while preserving extra optional fields
 * so existing frontend clients stay 100% compatible.
 */
export function validateBodySync(req: Request, res: Response, schema: BodyValidationSchema): boolean {
  const body = req.body;
  const hasRequiredFields = Object.values(schema).some(rule => rule.required);

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    if (hasRequiredFields) {
      res.status(400).json({
        success: false,
        error: 'Invalid request body: expected a JSON object.'
      });
      return false;
    }
    return true;
  }

  for (const [field, rule] of Object.entries(schema)) {
    const value = (body as Record<string, unknown>)[field];
    if (value === undefined || value === null) {
      if (rule.required) {
        res.status(400).json({
          success: false,
          error: `Missing required field: ${field}.`
        });
        return false;
      }
      continue;
    }

    if (rule.type === 'array') {
      if (!Array.isArray(value)) {
        res.status(400).json({
          success: false,
          error: `Invalid field type for ${field}: expected an array.`
        });
        return false;
      }
      if (typeof rule.maxItems === 'number' && value.length > rule.maxItems) {
        res.status(400).json({
          success: false,
          error: `Field ${field} exceeds maximum allowed items (${rule.maxItems}).`
        });
        return false;
      }
      continue;
    }

    if (rule.type === 'object') {
      if (typeof value !== 'object' || Array.isArray(value)) {
        res.status(400).json({
          success: false,
          error: `Invalid field type for ${field}: expected an object.`
        });
        return false;
      }
      continue;
    }

    if (typeof value !== rule.type) {
      res.status(400).json({
        success: false,
        error: `Invalid field type for ${field}: expected ${rule.type}.`
      });
      return false;
    }

    if (rule.type === 'number' && !Number.isFinite(value as number)) {
      res.status(400).json({
        success: false,
        error: `Invalid number value for ${field}.`
      });
      return false;
    }

    if (rule.type === 'string') {
      const str = value as string;
      if (typeof rule.minLength === 'number' && str.trim().length < rule.minLength) {
        res.status(400).json({
          success: false,
          error: `Field ${field} must be at least ${rule.minLength} character(s).`
        });
        return false;
      }
      if (typeof rule.maxLength === 'number' && str.length > rule.maxLength) {
        res.status(400).json({
          success: false,
          error: `Field ${field} exceeds maximum length (${rule.maxLength}).`
        });
        return false;
      }
      if (rule.enumValues && !rule.enumValues.includes(str)) {
        res.status(400).json({
          success: false,
          error: `Invalid value for ${field}.`
        });
        return false;
      }
    }
  }

  return true;
}

export function validateBody(schema: BodyValidationSchema) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (validateBodySync(req, res, schema)) {
      return next();
    }
  };
}

export const loginBodySchema: BodyValidationSchema = {
  email: { type: 'string', maxLength: 200 },
  password: { type: 'string', maxLength: 256 }
};

export const instituteLoginBodySchema: BodyValidationSchema = {
  loginIdOrEmail: { type: 'string', maxLength: 200 },
  email: { type: 'string', maxLength: 200 },
  password: { type: 'string', maxLength: 256 }
};

export const registerBodySchema: BodyValidationSchema = {
  email: { type: 'string', required: true, minLength: 3, maxLength: 200 },
  password: { type: 'string', required: true, minLength: 1, maxLength: 256 },
  name: { type: 'string', maxLength: 160 }
};

export const assignmentCreateBodySchema: BodyValidationSchema = {
  masterContentId: { type: 'string', required: true, minLength: 1, maxLength: 160 },
  batchIds: { type: 'array', maxItems: 200 },
  studentUserIds: { type: 'array', maxItems: 2000 },
  instructions: { type: 'string', maxLength: 5000 }
};

export const studentActivityBodySchema: BodyValidationSchema = {
  assignmentId: { type: 'string', required: true, minLength: 1, maxLength: 160 },
  personalNotes: { type: 'string', maxLength: 50000 }
};

export const notificationPreviewBodySchema: BodyValidationSchema = {
  eventType: {
    type: 'string',
    enumValues: ['daily_digest', 'absent_alert', 'test_report', 'monthly_pdf'] as const
  },
  channel: {
    type: 'string',
    enumValues: ['email', 'whatsapp', 'both'] as const
  },
  recipient: { type: 'string', maxLength: 200 },
  email: { type: 'string', maxLength: 200 },
  phone: { type: 'string', maxLength: 40 },
  month: { type: 'string', maxLength: 20 }
};

export const instituteSettingsBodySchema: BodyValidationSchema = {
  name: { type: 'string', maxLength: 200 },
  tagline: { type: 'string', maxLength: 300 },
  logoUrl: { type: 'string', maxLength: 2000000 },
  primaryColor: { type: 'string', maxLength: 40 },
  secondaryColor: { type: 'string', maxLength: 40 },
  defaultStudentPassword: { type: 'string', maxLength: 256 },
  defaultTeacherPassword: { type: 'string', maxLength: 256 },
  featureFlags: { type: 'object' }
};

export const notificationSettingsBodySchema: BodyValidationSchema = {
  enabled: { type: 'boolean' },
  fallbackToEmail: { type: 'boolean' },
  emailSenderName: { type: 'string', maxLength: 160 },
  replyToEmail: { type: 'string', maxLength: 200 },
  whatsappByok: { type: 'object' },
  dailyDigest: { type: 'object' },
  instantAbsent: { type: 'object' },
  testReport: { type: 'object' },
  monthlyReportPdf: { type: 'object' }
};

export const validateLoginBody = validateBody(loginBodySchema);
export const validateInstituteLoginBody = validateBody(instituteLoginBodySchema);
export const validateRegisterBody = validateBody(registerBodySchema);
export const validateAssignmentCreateBody = validateBody(assignmentCreateBodySchema);
export const validateStudentActivityBody = validateBody(studentActivityBodySchema);
export const validateNotificationPreviewBody = validateBody(notificationPreviewBodySchema);
