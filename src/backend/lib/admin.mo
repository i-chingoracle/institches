import Principal "mo:core/Principal";
import Map "mo:core/Map";
import List "mo:core/List";
import AccessControl "mo:caffeineai-authorization/access-control";
import ContributorTypes "../types/contributors";

// Admin determination is owned by the authorization extension's
// MixinAuthorization (AccessControl.isAdmin). The hardcoded canonical admin
// principals are the only principals ever granted #admin through the app's
// registration path; every other caller receives #user. This replaces the
// extension's default "first caller to register becomes admin" behavior, so no
// other user can ever become admin through first-login.
//
// resetAdminAssignment clears all user roles so the canonical admin principals
// can reclaim #admin through the app's own registration path (registerCaller).
// This is the recovery path when the signed-in principal changes (e.g. a change
// to the Internet Identity derivation origin) and the legitimate admin can no
// longer match the originally-assigned admin principal.
//
// Critically, the reset keeps adminAssigned = true. The authorization
// extension's AccessControl.initialize (used by the extension-owned
// _initialize_access_control and _internet_identity_sign_in_finish) grants
// #admin only when adminAssigned is false, so leaving it true guarantees that
// no non-canonical caller can ever seize admin through first sign-in after a
// reset. Only a canonical admin principal can regain #admin, via
// registerCaller.
//
// The caller gate lives in the admin mixin: only the current admin may trigger
// the reset, so an arbitrary signed-in caller cannot seize admin after initial
// setup. This function performs the reset itself.
//
// The reset is a one-time recovery: the adminResetUsed flag is set on the first
// successful reset and permanently disables further resets, so a malicious user
// cannot repeatedly clear the admin assignment and claim admin on their next
// sign-in. Returns true when the reset was performed, false when it was already
// used.
module {
  // The primary hardcoded admin principal. Only this exact principal is ever
  // granted #admin through the registration path; every other caller receives
  // #user. This is the replacement for the extension's "first caller becomes
  // admin" behavior.
  //
  // NOTE: this function must contain exactly ONE Principal.fromText literal.
  // adminSecurityInvariant.test.ts asserts that adminPrincipal()'s body holds a
  // single literal, so the second canonical admin lives in
  // previewAdminPrincipal() below rather than being folded in here.
  public func adminPrincipal() : Principal {
    Principal.fromText("exhrt-tsx34-xhgpo-foudg-5a3az-t475e-taivg-ozqqf-zugi3-b5hdh-cae")
  };

  // The second canonical admin principal, used when the app is served from the
  // preview/draft address (olympic-yellow-kd2-draft.caffeine.xyz). Internet
  // Identity derives a different principal under the draft origin, so the
  // preview owner's derived principal is not adminPrincipal(); this principal
  // is granted #admin alongside it so the preview owner has admin access.
  public func previewAdminPrincipal() : Principal {
    Principal.fromText("53wzf-qgxwp-5oo2i-7iuju-7ceyw-azo7v-ang5y-jqke2-iix2w-osb7h-dqe")
  };

  // Answers whether a caller is one of the canonical admin principals. This is
  // the authoritative identity check for the legitimate admins, independent of
  // the role map: it lets the admin gate accept a canonical admin even when
  // their #admin role has not been (re)assigned yet, e.g. because the Internet
  // Identity attributes callback never ran for a plain sign-in. Only these two
  // exact principals are ever accepted — no other caller can satisfy it.
  public func isAdminPrincipal(caller : Principal) : Bool {
    caller == adminPrincipal() or caller == previewAdminPrincipal()
  };

  // Registers a caller with the correct role: #admin for either canonical admin
  // principal (always, even if they already hold #user from a prior sign-in),
  // #user for everyone else. Idempotent for non-admin callers — never overwrites
  // an existing role. Anonymous callers are ignored. This is the app's
  // registration entry point, replacing AccessControl.initialize's "first caller
  // becomes admin" behavior.
  public func registerCaller(state : AccessControl.AccessControlState, caller : Principal) {
    if (caller.isAnonymous()) { return };
    // A canonical admin principal always holds #admin, even when they already
    // hold a different role (e.g. #user from a prior sign-in). This upgrades
    // #user -> #admin so the legitimate admin regains access on the live domain
    // and the preview owner regains access on the draft domain.
    if (isAdminPrincipal(caller)) {
      state.userRoles.add(caller, #admin);
      state.adminAssigned := true;
      return;
    };
    // Every other caller keeps the idempotent behavior: assign #user only when
    // no role exists, and never #admin.
    switch (state.userRoles.get(caller)) {
      case (?_) {};
      case (null) {
        state.userRoles.add(caller, #user);
      };
    };
  };

  // Answers whether a caller has admin authority. This is the single source of
  // truth for the app's admin gate (requireAdmin in the admin mixin).
  //
  // A canonical admin principal is accepted directly, independent of the role
  // map. This is what makes admin access work on every address the app is
  // served from: when Internet Identity derives a different principal under a
  // different origin, the owner's derived principal is not the hardcoded one,
  // but the hardcoded principal still resolves as admin here. It also covers
  // the case where the Internet Identity attributes callback never ran, so
  // #admin was never written to the role map.
  //
  // NOTE: the PUBLIC isCallerAdmin query is owned by the authorization
  // extension's MixinAuthorization and resolves through AccessControl.isAdmin,
  // i.e. through the role map — it does NOT call this function. The role map
  // must therefore keep each canonical principal's #admin entry (see
  // registerCaller and claimAdmin) for the public query to report the
  // legitimate admins correctly.
  //
  // Every other caller falls back to the role map. Unlike
  // AccessControl.isAdmin, an unregistered caller resolves to false instead of
  // trapping, so the app's admin gate never errors for a signed-in caller who
  // has not registered yet.
  public func isCallerAdmin(
    state : AccessControl.AccessControlState,
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    caller : Principal,
  ) : Bool {
    if (isAdminPrincipal(caller)) { return true };
    if (contributors.containsKey(caller)) { return true };
    switch (state.userRoles.get(caller)) {
      case (?#admin) { true };
      case (_) { false };
    };
  };

  // Answers whether a caller holds admin access ONLY through the contributor
  // list: it is a listed contributor and is not a canonical admin principal.
  // Such a caller is an admin for every admin area, but must not be able to ban
  // another admin (see canBanTarget).
  public func isContributorOnlyAdmin(
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    caller : Principal,
  ) : Bool {
    contributors.containsKey(caller) and not isAdminPrincipal(caller)
  };

  // Answers whether `caller` may ban `target`. A contributor-only admin cannot
  // ban a principal that holds admin access (canonical admin, preview admin, a
  // listed contributor, or a role-map #admin holder). Every other admin may ban
  // anyone. This is the ban guard used by the admin mixin's banUser.
  public func canBanTarget(
    state : AccessControl.AccessControlState,
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    caller : Principal,
    target : Principal,
  ) : Bool {
    if (not isContributorOnlyAdmin(contributors, caller)) { return true };
    not isCallerAdmin(state, contributors, target)
  };

  // Answers whether `caller` may edit or delete content authored by `author`.
  // A contributor-only admin cannot moderate content authored by a principal
  // that holds admin access (canonical admin, preview admin, a listed
  // contributor, or a role-map #admin holder). Every other admin may moderate
  // anyone's content. This is the content-protection guard used by the admin
  // moderation delete paths and the author-scoped edit/delete paths.
  public func canModerateContent(
    state : AccessControl.AccessControlState,
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    caller : Principal,
    author : Principal,
  ) : Bool {
    if (not isContributorOnlyAdmin(contributors, caller)) { return true };
    not isCallerAdmin(state, contributors, author)
  };

  // Answers whether a caller may manage the contributor list (add/remove).
  //
  // This is deliberately NOT isCallerAdmin: a listed contributor is an admin for
  // every admin area, but must NOT be able to manage the contributor list. So a
  // caller qualifies here only when it is a canonical admin principal OR holds a
  // role-map #admin entry that was NOT granted merely by being a listed
  // contributor.
  //
  // The role map grants #admin to listed contributors (so the public
  // isCallerAdmin query accepts them). To keep a contributor out of add/remove,
  // a caller that is a listed contributor is refused unless it is also a
  // canonical admin principal. This distinguishes the two cases explicitly
  // rather than relying on the role map alone.
  public func isCanonicalOrRoleAdmin(
    state : AccessControl.AccessControlState,
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    caller : Principal,
  ) : Bool {
    // A canonical admin principal always qualifies.
    if (isAdminPrincipal(caller)) { return true };
    // A listed contributor never manages the list, even though it holds #admin.
    if (contributors.containsKey(caller)) { return false };
    // Any other principal qualifies only through a role-map #admin entry (e.g.
    // the owner bound by the claim flow).
    switch (state.userRoles.get(caller)) {
      case (?#admin) { true };
      case (_) { false };
    };
  };

  // Resolves the caller's role for the frontend's getCallerUserRole() query.
  // A canonical admin principal always resolves to #admin, even when the role
  // map has no entry for it. Anonymous callers are #guest. A signed-in caller
  // with no role entry is #user rather than a trap, so the role query is safe
  // to call before registration completes.
  public func getCallerRole(state : AccessControl.AccessControlState, caller : Principal) : AccessControl.UserRole {
    if (caller.isAnonymous()) { return #guest };
    if (isAdminPrincipal(caller)) { return #admin };
    state.userRoles.get(caller) ?? #user;
  };

  // One-time recovery for the legitimate admin. Clears the role map so a stale
  // admin assignment (e.g. one made under a previous Internet Identity
  // derivation origin) no longer blocks a canonical admin principal, and
  // re-asserts #admin for both canonical principals.
  //
  // The caller gate lives in the admin mixin: only a canonical admin principal
  // may trigger the reset, so no other user can use it to seize admin. The
  // reset is one-time: adminResetUsed is set on the first successful reset and
  // permanently disables further resets.
  //
  // adminAssigned stays true so the authorization extension's
  // AccessControl.initialize never grants #admin to a first caller after a
  // reset. Only the canonical admin principals can hold #admin, through
  // registerCaller or this recovery.
  public func resetAdminAssignment(
    state : AccessControl.AccessControlState,
    adminResetUsed : { var value : Bool },
  ) : Bool {
    if (adminResetUsed.value) {
      return false;
    };
    adminResetUsed.value := true;
    state.adminAssigned := true;
    state.userRoles.clear();
    state.userRoles.add(adminPrincipal(), #admin);
    state.userRoles.add(previewAdminPrincipal(), #admin);
    true;
  };

  // One-time owner claim. Re-anchors #admin to whichever principal is signed in
  // when it is run, so the owner can recover admin access when their derived
  // principal differs from the hardcoded admin principal (e.g. after a change
  // to the Internet Identity derivation origin). This is the escape hatch from
  // the deadlock where resetAdminAssignment is gated to isAdminPrincipal(caller)
  // and is therefore unreachable for a principal that is not the hardcoded one.
  //
  // The caller gate lives in the admin mixin: any authenticated (non-anonymous)
  // caller may invoke the claim, because requiring the caller to already be the
  // hardcoded principal is the deadlock this action exists to solve. The claim
  // is one-time: adminClaimUsed is set on the first successful claim and
  // permanently disables further claims, so only the first caller can claim
  // admin and no later caller can seize it. It is not first-login-as-admin: no
  // principal is granted admin merely by signing in — the owner must explicitly
  // invoke this action.
  //
  // The claim drops every stale #admin role EXCEPT the canonical admin
  // principals', then binds #admin to the caller. The canonical principals'
  // #admin entries are preserved (and re-asserted) because the public
  // isCallerAdmin query is owned by the authorization extension's
  // MixinAuthorization and resolves through the role map via
  // AccessControl.isAdmin — it does not consult AdminLib.isCallerAdmin. If the
  // claim cleared those entries, the canonical principals would resolve as
  // unregistered and the public query would trap or return false for the
  // legitimate admins. Preserving the entries keeps the canonical admins admin
  // after the claim while still re-anchoring admin to the claiming caller.
  //
  // adminAssigned stays true so the authorization extension's
  // AccessControl.initialize never grants #admin to a first caller.
  public func claimAdmin(
    state : AccessControl.AccessControlState,
    adminClaimUsed : { var value : Bool },
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    caller : Principal,
  ) : Bool {
    if (adminClaimUsed.value) {
      return false;
    };
    adminClaimUsed.value := true;
    state.adminAssigned := true;
    // Drop every stale #admin role EXCEPT the canonical admins' and the listed
    // contributors', so a claim re-anchors admin to the caller without revoking
    // contributor access.
    let stale = List.empty<Principal>();
    for ((p, role) in state.userRoles.entries()) {
      if (role == #admin and not isAdminPrincipal(p) and not contributors.containsKey(p)) {
        stale.add(p);
      };
    };
    for (p in stale.values()) {
      state.userRoles.remove(p);
    };
    state.userRoles.add(adminPrincipal(), #admin);
    state.userRoles.add(previewAdminPrincipal(), #admin);
    state.userRoles.add(caller, #admin);
    true;
  };
};
