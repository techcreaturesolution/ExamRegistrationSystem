import type { UserDoc } from '../models/User.js';

declare global {
  namespace Express {
    interface Request {
      /** Set by `requireAuth`; only read it on routes mounted behind that middleware. */
      user: UserDoc;
    }
  }
}

export {};
