import type { Request, Response, NextFunction } from 'express';
import type { Permission, UserAccount, UserRole } from '../../src/types/auth.ts';

export interface AuthContext {
  tokenHash: string;
  user: UserAccount;
  effectiveRole: UserRole;
  impersonatorId: string | null;
  isAdminPreview: boolean;
}

export interface AuthedRequest extends Request {
  auth?: AuthContext;
}

export type RequireAuthMiddleware = (
  req: AuthedRequest,
  res: Response,
  next: NextFunction
) => void;

export type RequirePermissionMiddleware = (
  permission: Permission
) => (req: AuthedRequest, res: Response, next: NextFunction) => void;
