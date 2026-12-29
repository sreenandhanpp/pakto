import 'express';

export interface AuthContext {
  userId: string;
  email: string;
  sessionId: string;
  deviceId?: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}
