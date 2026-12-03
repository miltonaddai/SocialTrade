import "server-only";
import { NotSignedInError, type AuthProvider, type SessionUser } from "@socialtrade/core";
import { getDemoUser } from "@socialtrade/db";
import { cache } from "react";

/**
 * Demo auth: every request acts as the single seeded demo user.
 * Swap this for a real AuthProvider (sessions, OAuth, ...) later; pages only
 * depend on the AuthProvider interface.
 */
class DemoAuthProvider implements AuthProvider {
  readonly name = "demo";

  async getCurrentUser(): Promise<SessionUser | null> {
    const u = await getDemoUser();
    return u ? { id: u.id, handle: u.handle, displayName: u.displayName, isDemo: true } : null;
  }

  async requireUser(): Promise<SessionUser> {
    const u = await this.getCurrentUser();
    if (!u) throw new NotSignedInError();
    return u;
  }
}

export const auth: AuthProvider = new DemoAuthProvider();

/** Request-scoped current user. */
export const currentUser = cache(() => auth.requireUser());
