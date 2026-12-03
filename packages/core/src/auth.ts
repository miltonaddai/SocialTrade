/**
 * Authentication contract. The app currently runs as a single demo user via
 * a demo provider; a real provider (sessions, OAuth, etc.) can implement this later.
 */
export interface SessionUser {
  id: number;
  handle: string;
  displayName: string;
  isDemo: boolean;
}

export interface AuthProvider {
  readonly name: string;
  /** Resolve the signed-in user for the current request, or null when signed out. */
  getCurrentUser(): Promise<SessionUser | null>;
  /** Like getCurrentUser but throws when signed out. */
  requireUser(): Promise<SessionUser>;
  signIn?(credentials: Record<string, string>): Promise<SessionUser>;
  signOut?(): Promise<void>;
}

export class NotSignedInError extends Error {
  constructor() {
    super("Not signed in");
    this.name = "NotSignedInError";
  }
}
