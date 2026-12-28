# Project Guidance

## User Preferences

- Canonical admin principals are hardcoded in the backend; the admin grant is re-asserted on every upgrade via an appended Enhanced Migration entry.
- Security invariant: no first-login-as-admin; signing in never grants admin to a non-canonical principal.
- Drafts are private to their author: never surfaced in the feed, category pages, search, other users' profiles, or the public OQL surface.
- Do not weaken existing tests to make them pass.
- Do not change app behavior, routes, or admin structure.
- Each top-level category may have at most 6 direct sub-categories; the hierarchy stays two levels and sub-categories cannot have children.
- A full parent (6 sub-categories) is hidden or disabled in the admin parent pickers and the backend rejects a 7th with a clear reason.
- Existing two-level category data, posts, routes, admin structure and the backup/restore format stay unchanged; the limit applies only to new creates and moves.
- A sub-category name only needs to be unique among siblings under the same parent; the same sub-category name may exist under different parents.
- Top-level category names stay unique across all top-level categories.
- Runtime reproduction and diagnosis only, against the live canister
- Existing two-level category data, posts, routes, admin structure and the backup/restore format stay unchanged.
- Keep routes, admin structure, draft privacy and the backup/restore format unchanged.
- Do not regress the working pinning feature.
- The About page is reachable from the site navigation as an 'About' link at /about; existing routes stay unchanged.
- About page editing is admin-only, in a new section of the existing admin dashboard; everyone else can only read.
- Contributors must never be able to edit or delete content authored by a user with Admin access; the attempt is refused with a clear reason and the content stays unchanged.
- Keep admin sort toggles visually and behaviorally consistent with the existing ones.
- Tags replace sub-categories: each top-level category holds up to 6 admin-managed tags, and a post may carry zero or more of its category's tags.
- Tags on posts should be clickable links to a page of all posts carrying that tag, newest first.
- The Create post form should not offer tags in its drop-down.
- Tags must be static, always-visible selectable options on both the Create post and Edit post forms, independent of category selection.
- On the Edit post form, tag options follow the selected category, matching the Create Post form.
- Keep the existing site structure, routes and admin structure; restore missing controls rather than restructuring.
- Preserve existing behavior for members who already have a profile and for existing posts.
- Profile Description is plain text with line breaks preserved, optional, and shown under the member's name only when non-empty.
- Post image uploads allow up to 3 MB; comment image uploads stay at 2 MB.
- The header shows the word "beta" in smaller type beneath the In Stitches name.

## Accepted Requirements

- Troubleshoot and fix the blank preview panel so the app renders its home page in the draft preview.
- Repair the runtime env config whose values are literally 'undefined'.
- Add the missing public/.ic-assets.json hosting headers config.
- Do not regress existing behavior.
- Admin-only Backup & Restore section in the existing admin dashboard
- Manual export of all app content to a single downloadable .json file with an export timestamp
- Restore from an uploaded file with a confirmation step before overwriting
- On restore failure, leave current content unchanged and show the specific reason
- Chunked upload of 256 KiB chunks routed by real byte size
- Batched commit so no single message exceeds the canister instruction limit
- Tolerant parsing: ignore unknown fields, tolerate missing optional fields, de-duplicate repeated record IDs
- All data in stable variables surviving canister upgrades
- Do not change existing routes or admin structure beyond adding this section
- Repair the existing test suite so it passes.
- Add exactly one sub-category level to the existing Categories feature
- A category may optionally belong to a parent category, forming a two-level hierarchy
- Existing categories, posts, routes, admin structure, draft privacy, and the backup/restore format must keep working
- Do not change existing routes or admin structure
- Delete the existing post draft functionality entirely and rebuild it as one consistent implementation
- Post create and edit forms show a Publish/Draft toggle, seeded from the item's current status
- Draft posts are private to the author and never appear in the feed, category pages, search, other users' profiles, or the public data surface
- Published posts are public
- Comments keep their current behavior with no draft/publish toggle
- Migrate existing draft posts into the new model without losing or exposing them
- The toggle renders unconditionally for the author on every post edit surface, with no feature flags or hidden conditions
- Category validation must not block saving a draft; a draft may be saved with empty title, body, or category, while publishing still requires the required fields
- Keep the existing admin structure, routes, and security invariants unchanged
- Automated tests cover toggle rendering for the author, draft save persistence, draft hidden from all public surfaces, publish restoring visibility, and drafts surviving a canister upgrade
- Parent categories with sub-categories start collapsed by default
- A drop-down/disclosure option expands a parent to reveal its sub-categories
- Sub-category names only need to be unique among siblings under the same parent, so the same sub-category name may exist under different parents
- Crochet and Knitting can each exist as sub-categories under both Afghans and Clothing
- Keep the two-level hierarchy, the 6-sub-category cap, existing data, routes, admin structure, draft privacy and the backup/restore format unchanged
- Allow commenters to attach exactly one image to a comment (at most one image per comment) on the existing comment create flow
- Include comment images in the existing backup export and restore
- Allow a user to pin exactly one of their own posts to the top of their own profile page
- The pinned post appears first in the profile's post list; unpinning restores normal ordering
- Only the post's author may pin or unpin, and only one post per user may be pinned at a time
- Reproduce the admin Backup & Restore restore path trap (IC0502 stack overflow on commitRestore) against the live canister
- Reproduce and characterize the pinned-post feature symptom against the live canister
- Report findings only — no fix, redesign, or new feature
- Fix the admin Backup & Restore restore path so commitRestore no longer traps with IC0502 stack overflow
- The commit step must not process the whole dataset in one message; it must work in bounded batches
- Remove unbounded recursion or single-message materialization on the commit path, including Candid decoding of the Blob argument, large text.toArray()/decodeUtf8, or a recursive structure in the payload the parser does not guard
- Preserve the existing backup/restore format, routes, admin structure, draft privacy, and all existing behavior
- Do not change the restore payload shape or the RestoreSummary shape
- Restore the live deployment so the site loads again instead of serving 'not found'
- Address the still-broken admin Backup & Restore restore path
- Do not change routes, admin structure, or draft privacy
- The pinning feature is now working; do not regress it
- Restore the image editor (add/delete/reorder/caption) on the user-facing post edit surfaces: the post detail edit form, the feed post card inline edit form, and the owner's draft edit form on the profile page
- Fix the admin Backup & Restore restore path so a valid exported backup file is accepted and applied instead of failing with 'The file could not be parsed: file is not valid JSON. The restore was not applied.'
- Use the real exported backup file at .platform/attachments/in-stitches-backup-2026-10-31t19-06-39-779z-01a19395-a4a5-7497-815f-c8f7b58e7c28.json to reproduce and verify the restore end-to-end
- Keep routes, admin structure, draft privacy and the backup/restore format unchanged
- Do not regress the working pinning feature

## Verified Commands

- **typecheck**: `pnpm typecheck`
- **fix**: `pnpm fix`
- **build**: `mops build && pnpm build`

## Learnings

- useUpdatePost invalidates ['post'], which prefix-matches useGetPost's ['post', id], so the edited post refetches after save.
- tests/e2e/specs/*.json are the source of truth for e2e flows; generated tests/e2e/*.e2e.ts files are produced from them and must not be hand-edited.
- Backend validateTagIds keys tags by input.category verbatim, so the Edit post form must send the top-level category name (findCategoryGroup(...).parent.name), not a sub-category name.
- Sourcing Edit post tag options from useListTags(topLevel) with an allTags fallback makes them appear before allTags loads and for posts stored under a sub-category name.
- handleSaveEdit prunes tagIds to the selected category's tags before calling updatePost, so backend validateTagIds accepts the save.
- useGetCallerUserProfile must be principal-scoped; an unscoped query key served a stale null after a data reset and masked a newly created profile.
- useIsAdmin needs refetchOnMount:'always' so a cached false after a data reset does not hide the Admin link and admin-gated UI.
- useCreatePost invalidates the feed queries on success so a published post appears without a manual reload.
- InStitches has no dedicated profile-creation form historically; profile creation lives as a card on UserProfilePage for a signed-in caller with no profile, submitting via useSaveCallerProfile.
- useGetCallerUserProfile must read identity via useInternetIdentity, never useAuth: useAuth calls useGetCallerUserProfile, so the reverse call recurses forever and overflows the stack on every page that mounts the feed.
- Stitcher display names are shortened only on user-facing surfaces via formatStitcherName in src/frontend/src/lib/format.ts (STITCHER_NAME_MAX = 15, slice(0,15) + '…', gated on the 'stitcher_' prefix so member-chosen names are never truncated); link params and API calls keep the raw username.
- AdminPage.tsx renders the raw @{user.username} with no formatStitcherName import; the Admin area must stay untruncated.
- The local browser tester signs in as a non-canonical principal, so the Admin link is hidden and /admin shows Access Denied; never write an e2e flow that opens the Admin area, and never grant admin to the tester.
- Edit form category change must unconditionally clear the selected tag ids; pruning against the all-tags map left a stale tag when that map was absent or stale.
- Before updatePost, prune tag ids against the currently selected category's tags so the backend validateTagIds never receives a foreign tag.
- Backend validateTagIds (src/backend/lib/categories.mo) traps 'Tag does not belong to this category'; the fix for that error belongs in the frontend form, not the backend.
- Profile description is stored as `User.description : Text` (empty = none) and `UserProfile.description : ?Text`; `saveCallerProfile` refuses more than 500 characters with `ProfileError #descriptionTooLong` and never truncates.
- Every User record literal (lib/users.mo createUser/updateProfile/setStatus/adjustKlout, lib/backup.mo restore, migrations) must carry a new User field or `mops build` breaks; backup export/restore must tolerate a missing field.
- After a backend type change run `pnpm bindgen` before frontend typecheck; never hand-edit src/frontend/src/backend.d.ts.
- The profile page shows an owner-only "Edit profile" button; e2e flows must open the profile page before checking for it, and a second persona's own profile page also shows its own Edit profile button.
- Edit profile panel order is Display name, Profile Description, Profile photo, then a standalone Save/Cancel row, with the Posts/Comments tabs below; handlers and data-ocid values unchanged.
- Local e2e recorder checks after a Sign in step can fail on nav-bar text even when the signed-in screen shows it; prefer checking a value the flow itself types or creates after the step that submits it.
- Image size limits live in src/frontend/src/lib/upload.ts (MAX_POST_IMAGE_BYTES 3 MB, MAX_COMMENT_IMAGE_BYTES 2 MB, isValidPostImageFile, isValidCommentImageFile) and src/backend/lib/posts.mo (validatePostImageSize 3 MB for createPost/updatePost, validateCommentImageSize 2 MB for addComment).
- A programmatic input.click() on a display:none file input is refused by browsers; render the file input sr-only and activate it through a label so a real user gesture opens the native chooser.
- Backend verification commands: mops install, mops check --fix, mops build, pnpm bindgen. Frontend: pnpm typecheck, pnpm fix.
