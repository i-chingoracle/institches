import * as api from "@/lib/api";
import { createActor } from "@/lib/backend";
import type { UserProfile } from "@/lib/backend";
import { useActor, useInternetIdentity } from "@caffeineai/core-infrastructure";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

/**
 * Resolve a hook from `@/lib/api` lazily, at call time rather than at module
 * evaluation. `@/lib/api` imports `useAuth` from this module, so a top-level
 * destructure of the `api` namespace runs while `api` is still mid-evaluation
 * (a circular import) and reads `undefined`, which throws during bootstrap and
 * blanks the whole app. Reading the property inside the hook body runs after
 * both modules have finished evaluating.
 *
 * The read is also defensive: `useAuth` is consumed by tests that partially
 * mock `@/lib/api` with only the profile hooks, and Vitest's module mock throws
 * on any access to an undefined export, so the property read itself must be
 * guarded.
 */
function resolveApiHook<T>(name: string): T | undefined {
  try {
    return (api as unknown as Record<string, T | undefined>)[name];
  } catch {
    return undefined;
  }
}

/**
 * Resolve the caller-registration mutation hook defensively. `useAuth` is
 * consumed by tests that partially mock `@/lib/api` with only the profile
 * hooks; a missing export must not crash the whole auth seam. In the app the
 * real hook is always present.
 */
function useRegisterCaller(): { mutate: () => void } {
  const hook =
    resolveApiHook<() => { mutate: () => void }>("useRegisterCaller");
  if (hook) return hook();
  return { mutate: () => {} };
}

/**
 * Stable fallbacks used when a partially mocked `@/lib/api` omits a hook. They
 * are real hooks (they call `useQuery`/`useMutation` unconditionally) so the
 * selected hook is always invoked at the top level of `useAuth`, never
 * conditionally.
 */
function useMissingCallerProfile(): {
  data: UserProfile | null | undefined;
  isFetching: boolean;
} {
  const query = useQuery({
    queryKey: ["missingCallerProfile"],
    queryFn: async () => null,
    enabled: false,
  });
  return { data: query.data, isFetching: query.isFetching };
}

function useMissingSaveProfile(): {
  mutate: (profile: { username: string }) => void;
  isError: boolean;
} {
  return { mutate: () => {}, isError: false };
}

/**
 * Principals for which auto-registration has already been attempted in this
 * page session. Module-level so the registration fires once per sign-in no
 * matter how many components consume `useAuth`.
 */
const autoRegisteredPrincipals = new Set<string>();

/**
 * Principals for which the backend self-registration call has already been
 * made in this page session. Separate from `autoRegisteredPrincipals` so the
 * profile-creating effect and the role-registering effect never interfere.
 */
const registeredCallerPrincipals = new Set<string>();

/**
 * Number of failed auto-registration attempts per principal, used to back off
 * retries so a transient backend failure doesn't abandon the caller without a
 * profile for the rest of the session.
 */
const registrationAttempts = new Map<string, number>();

/**
 * Pending retry timers per principal so a retry is never scheduled twice for
 * the same caller.
 */
const registrationTimers = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Derive a readable default handle from a principal string, e.g.
 * "un4fu-tqaaa-aaaab-qaela-cai" -> "stitcher_un4fu". Used only to
 * auto-register a caller who has no profile yet.
 */
export function deriveDefaultUsername(principal: string): string {
  const segment = principal.split("-")[0] ?? principal;
  return `stitcher_${segment}`;
}

/**
 * Convenience wrapper around `useInternetIdentity` exposing the auth state and
 * actions used across the app (login, logout, identity, authenticated flag).
 */
export function useAuth() {
  const {
    identity,
    login,
    clear,
    isAuthenticated,
    isInitializing,
    isLoggingIn,
    isLoginError,
    loginError,
  } = useInternetIdentity();

  // Auto-register the signed-in caller. The backend only creates a User record
  // when saveCallerUserProfile is called; without a record getUserByUsername
  // returns null and /user/:username renders "User not found". Once the
  // caller's profile query settles with no profile, save a default profile
  // (handle derived from the principal, no avatar) so the record exists and the
  // profile page becomes reachable. Runs once per principal per page session.
  // Resolve the profile hooks lazily (see `resolveApiHook`): a top-level
  // destructure of the `api` namespace would run during the circular import
  // between this module and `@/lib/api` and read `undefined`. The selected
  // reference is stable across renders, so the hook is always called at the
  // top level.
  const useCallerProfile =
    resolveApiHook<
      () => { data: UserProfile | null | undefined; isFetching: boolean }
    >("useGetCallerUserProfile") ?? useMissingCallerProfile;
  const useSaveProfile =
    resolveApiHook<
      () => {
        mutate: (profile: { username: string }) => void;
        isError: boolean;
      }
    >("useSaveCallerUserProfile") ?? useMissingSaveProfile;
  const { data: profile, isFetching } = useCallerProfile();
  const saveProfile = useSaveProfile();
  const registerCaller = useRegisterCaller();
  // The principal whose auto-registration is currently in flight, so a failed
  // save can be retried for the right caller.
  const pendingPrincipalRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !identity) return;
    // Only auto-register once the profile query has settled. While the query is
    // fetching (including a background refetch after the actor binds to the
    // signed-in identity), `profile` can still hold a stale `null` from an
    // earlier anonymous lookup; firing then would overwrite a saved custom
    // username, since the backend's saveCallerUserProfile replaces the stored
    // name. `profile` is undefined while the query is pending and a User once
    // it settles; only a settled null means the caller genuinely has no record.
    if (isFetching) return;
    if (profile !== null) return;
    const principal = identity.getPrincipal().toString();
    if (autoRegisteredPrincipals.has(principal)) return;
    autoRegisteredPrincipals.add(principal);
    pendingPrincipalRef.current = principal;
    saveProfile.mutate({ username: deriveDefaultUsername(principal) });
  }, [isAuthenticated, identity, profile, isFetching, saveProfile]);

  // Retry a failed auto-registration later in the session. When the save
  // rejects, schedule a retry with exponential backoff (capped at 30s) so a
  // transient backend failure doesn't abandon the caller without a profile for
  // the rest of the session. The principal is captured at schedule time so the
  // retry always targets the caller whose save failed.
  useEffect(() => {
    if (!saveProfile.isError) return;
    const principal = pendingPrincipalRef.current;
    if (!principal) return;
    if (registrationTimers.has(principal)) return;
    const attempts = (registrationAttempts.get(principal) ?? 0) + 1;
    registrationAttempts.set(principal, attempts);
    const delay = Math.min(1000 * 2 ** (attempts - 1), 30_000);
    const timer = setTimeout(() => {
      registrationTimers.delete(principal);
      // Re-open the principal for registration so the next attempt can fire.
      autoRegisteredPrincipals.delete(principal);
      saveProfile.mutate({ username: deriveDefaultUsername(principal) });
    }, delay);
    registrationTimers.set(principal, timer);
  }, [saveProfile.isError, saveProfile]);

  // Register the signed-in caller with the backend on every sign-in. This is
  // deliberately NOT gated on `profile === null`: the backend's registerCaller
  // grants #admin to the hardcoded admin principal and #user to a caller with
  // no existing role, so an existing user who already has a saved profile must
  // still be registered — otherwise the site owner's account can be left
  // without #admin after signing in. It never touches the profile, so a saved
  // custom name or avatar is never overwritten. The backend method is
  // idempotent and the once-per-principal guard keeps it to one call per
  // sign-in per page session.
  useEffect(() => {
    if (!isAuthenticated || !identity) return;
    const principal = identity.getPrincipal().toString();
    if (registeredCallerPrincipals.has(principal)) return;
    registeredCallerPrincipals.add(principal);
    registerCaller.mutate();
  }, [isAuthenticated, identity, registerCaller]);

  return {
    identity,
    login,
    clear,
    isAuthenticated,
    isInitializing,
    isLoggingIn,
    isLoginError,
    loginError,
  };
}

/**
 * Whether the current caller is the admin. The backend determines admin status
 * (the first authenticated user becomes admin); the frontend gates the /admin
 * route and nav link on this value.
 */
export function useIsAdmin() {
  const { identity } = useAuth();
  const { actor, isFetching: actorFetching } = useActor(createActor);
  const principal = identity?.getPrincipal().toString() ?? "anonymous";
  const query = useQuery({
    // Key depends on the signed-in identity so the admin status is always
    // re-fetched for the current user instead of serving a stale cached value
    // from a previous (or anonymous) session.
    queryKey: ["isCallerAdmin", principal],
    queryFn: async () => {
      if (!actor) return false;
      return actor.isCallerAdmin();
    },
    // Gate on the actor being ready AND the rebinding window settling. `useActor`
    // keys the actor by the signed-in identity and returns null while it is being
    // (re)created after login, so this never runs with a stale actor.
    enabled: !!actor && !actorFetching,
    // Always re-check on mount and on window focus. After a data reset the
    // principal is unchanged but the backend role may have been re-granted, so a
    // cached `false` from before the reset must not hide the Admin link or the
    // admin-gated UI.
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  return {
    ...query,
    // Report the actor-rebinding window as loading/fetching. When the signed-in
    // identity changes, useActor recreates the actor under a new query key, so
    // `actor` is null and this query is disabled while `actorFetching` is true.
    // React Query's own `isLoading`/`isFetching` are false for a disabled query,
    // which would leave `data` at a stale false from the earlier anonymous
    // lookup — letting the /admin route and Admin nav link show a stale
    // non-admin state for a signed-in admin. Treating the rebinding window as
    // loading keeps consumers (AdminPage, NavBar) from acting on a stale role.
    isLoading: actorFetching || query.isLoading,
    isFetching: actorFetching || query.isFetching,
  };
}
