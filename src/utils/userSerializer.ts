const SENSITIVE_USER_KEYS = new Set([
  'passwordHash',
  'password_hash',
  'password',
  'salt',
  'refreshToken',
  'refresh_token',
  'accessToken',
  'access_token',
  'resetToken',
  'reset_token',
  'passwordResetToken',
  'password_reset_token',
  'secret',
  'apiKey',
  'api_key',
  'serviceRoleKey',
  'service_role_key',
]);

function stripSensitiveFieldsIterative<T>(input: T): T {
  if (input === null || input === undefined || typeof input !== 'object') {
    return input;
  }

  const cloneRoot: any = Array.isArray(input) ? [] : {};
  const stack: Array<{ src: any; dst: any }> = [{ src: input, dst: cloneRoot }];
  const seen = new WeakMap<object, any>();
  seen.set(input as object, cloneRoot);

  while (stack.length > 0) {
    const { src, dst } = stack.pop()!;

    if (Array.isArray(src)) {
      for (let i = 0; i < src.length; i++) {
        const val = src[i];
        if (val !== null && typeof val === 'object') {
          if (val instanceof Date) {
            dst[i] = new Date(val.getTime());
            continue;
          }
          if (seen.has(val)) {
            dst[i] = seen.get(val);
            continue;
          }
          const child = Array.isArray(val) ? [] : {};
          seen.set(val, child);
          dst[i] = child;
          stack.push({ src: val, dst: child });
        } else {
          dst[i] = val;
        }
      }
      continue;
    }

    for (const key of Object.keys(src)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        continue;
      }
      if (SENSITIVE_USER_KEYS.has(key)) {
        continue;
      }
      const val = src[key];
      if (val !== null && typeof val === 'object') {
        if (val instanceof Date) {
          dst[key] = new Date(val.getTime());
          continue;
        }
        if (seen.has(val)) {
          dst[key] = seen.get(val);
          continue;
        }
        const child = Array.isArray(val) ? [] : {};
        seen.set(val, child);
        dst[key] = child;
        stack.push({ src: val, dst: child });
      } else {
        dst[key] = val;
      }
    }
  }

  return cloneRoot as T;
}

/**
 * Centralized safe serializer for client-facing user objects.
 * Removes passwordHash and internal authentication secrets recursively
 * while preserving all legitimate profile, plan, gamification, and B2B fields.
 */
export function sanitizeUserForClient<T extends Record<string, any> | null | undefined>(user: T): T {
  if (!user || typeof user !== 'object') {
    return user;
  }
  return stripSensitiveFieldsIterative(user);
}

export function sanitizeUsersForClient<T extends Record<string, any>>(users: T[]): T[] {
  if (!Array.isArray(users)) return [];
  return users.map((u) => sanitizeUserForClient(u));
}
