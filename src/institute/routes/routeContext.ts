import type { Request, Response } from 'express';
import type { Institute, InstituteMember } from '../instituteTypes';

export interface AuthorizedInstituteContext {
  userId: string;
  userObj: any;
  institute: Institute;
  member: InstituteMember | null;
  effectiveRole: 'institute_admin' | 'teacher' | 'institute_student' | 'platform_admin';
}

export interface InstituteSubRouterContext {
  authorizeInstituteAccess: (
    req: Request,
    res: Response,
    instituteId: string,
    allowedRoles: string[]
  ) => Promise<AuthorizedInstituteContext | null>;
  genId: (prefix: string) => string;
  serverDb: any;
  sessions: Record<string, string>;
  awardUserXpAndStreak?: (...args: any[]) => Promise<any>;
}
