import Principal "mo:core/Principal";
import Map "mo:core/Map";
import List "mo:core/List";
import Blob "mo:core/Blob";
import AccessControl "mo:caffeineai-authorization/access-control";
import MixinAuthorization "mo:caffeineai-authorization/MixinAuthorization";
import MixinObjectStorage "mo:caffeineai-object-storage/Mixin";
import Expose "mo:caffeineai-oql/Expose";
import OQL "mo:caffeineai-oql";
import Entity "mo:caffeineai-oql/Entity";
import MapEntity "mo:caffeineai-oql/MapEntity";
import ListEntity "mo:caffeineai-oql/ListEntity";
import NatValue "mo:caffeineai-oql/NatValue";
import TextValue "mo:caffeineai-oql/TextValue";
import IntValue "mo:caffeineai-oql/IntValue";
import PrincipalValue "mo:caffeineai-oql/PrincipalValue";
import UserTypes "types/users";
import PostTypes "types/posts";
import CategoryTypes "types/categories";
import RibTicklerTypes "types/ribtickler";
import SettingsTypes "types/settings";
import AboutTypes "types/about";
import ContributorTypes "types/contributors";
import MessageTypes "types/messages";
import AdminLib "lib/admin";
import UsersApi "mixins/users-api";
import ProfileApi "mixins/profile-api";
import PostsApi "mixins/posts-api";
import DraftsApi "mixins/drafts-api";
import CategoriesApi "mixins/categories-api";
import RibTicklerApi "mixins/ribtickler-api";
import SettingsApi "mixins/settings-api";
import AdminApi "mixins/admin-api";
import BackupApi "mixins/backup-api";
import AboutApi "mixins/about-api";
import ContributorsApi "mixins/contributors-api";
import MessagesApi "mixins/messages-api";
import ApiDocMixin "mixins/api-doc";

 actor {
  let accessControlState : AccessControl.AccessControlState;
  // On every successful Internet Identity sign-in finish, the authenticated
  // caller is granted their role through AdminLib.registerCaller. This grants
  // #admin to a canonical admin principal on EVERY authenticated sign-in —
  // even when the user already has a profile or an existing #user role — not
  // only on the auto-registration path. The grant is idempotent and never
  // disturbs other users' roles, and only a canonical principal can ever be
  // granted #admin (adminAssigned stays true, so AccessControl.initialize never
  // grants admin to a first caller).
  include MixinAuthorization(
    accessControlState,
    ?(func (caller, _) { AdminLib.registerCaller(accessControlState, caller) }),
  );
  include MixinObjectStorage();

  let users : Map.Map<Principal, UserTypes.User>;
  let posts : Map.Map<Nat, PostTypes.Post>;
  let comments : Map.Map<Nat, PostTypes.Comment>;
  let postVotes : Map.Map<(Nat, Principal), Int>;
  let commentVotes : Map.Map<(Nat, Principal), Int>;
  // The pinned-post reference per author: at most one entry per principal, so
  // "one pinned post per user" is structural. Declared type-only; its initial
  // value comes from the pending migration.
  let pinnedPosts : Map.Map<Principal, Nat>;
  let categories : Map.Map<CategoryTypes.CategoryKey, CategoryTypes.Category>;
  // Category tags: a stable map keyed by top-level category name, holding that
  // category's tags. Declared type-only; its initial value comes from the
  // pending migration (20261203_000000.mo), which converts each existing
  // sub-category into a tag under its former parent.
  let tagStore : CategoryTypes.TagStore;
  let ribticklers : List.List<RibTicklerTypes.RibTickler>;
  // The ordered About rich-text document. Declared type-only; its initial value
  // comes from the pending migration (20261129_180000.mo), which converts the
  // old block list into document nodes.
  let aboutDocument : { var value : List.List<AboutTypes.AboutNode> };
  let settings : { var value : SettingsTypes.Settings };
  let nextPostId : { var next : Nat };
  let nextCommentId : { var next : Nat };
  let nextRibTicklerId : { var next : Nat };
  // Monotonic tag-id counter. Declared type-only; its initial value comes from
  // the pending migration (20261203_000000.mo).
  let nextTagId : { var next : Nat };
  let adminResetUsed : { var value : Bool };
  let adminClaimUsed : { var value : Bool };
  // Chunked restore staging state. Declared type-only; its initial value comes
  // from the pending migration (20261008_000000.mo).
  let restoreStaging : { var chunks : List.List<Blob>; var receivedBytes : Nat; var expectedBytes : Nat };
  // The contributor list: principals with full admin access identical to the
  // canonical admin. Declared type-only; its initial value (empty) comes from
  // the pending migration (20261129_200000.mo).
  let contributors : Map.Map<Principal, ContributorTypes.Contributor>;
  // Direct-messaging state. Declared type-only; initial values (all empty) come
  // from the pending migration (20261130_000000.mo). DMs are private to their
  // two participants, so these collections are never added to the public OQL
  // `Expose` surface; they are carried through the admin backup export/restore.
  let conversations : Map.Map<Nat, MessageTypes.Conversation>;
  let messages : Map.Map<Nat, MessageTypes.Message>;
  let conversationByPair : Map.Map<(Principal, Principal), Nat>;
  let nextConversationId : { var next : Nat };
  let nextMessageId : { var next : Nat };
  // Per-member, per-conversation unread state: keyed by (member, conversationId)
  // and holding the id of the newest message that member has seen in that
  // conversation. A message addressed to the member with a greater id is unread.
  // Declared type-only; its initial value (empty) comes from the pending
  // migration (20261201_000000.mo), so pre-existing messages never show as
  // unread. Like the other DM collections it is never added to the public OQL
  // `Expose` surface and is not part of the admin backup document.
  let conversationReads : Map.Map<(Principal, Nat), Nat>;

  include UsersApi(accessControlState, users);
  include ProfileApi(accessControlState, users);
  include PostsApi(accessControlState, users, posts, tagStore, comments, postVotes, commentVotes, pinnedPosts, nextPostId, nextCommentId, settings, contributors);
  include DraftsApi(accessControlState, users, posts, tagStore, nextPostId, settings, contributors);
  include CategoriesApi(categories, tagStore);
  include RibTicklerApi(ribticklers);
  include SettingsApi(settings);
  include AdminApi(accessControlState, adminResetUsed, adminClaimUsed, users, posts, comments, postVotes, commentVotes, categories, tagStore, ribticklers, settings, nextRibTicklerId, contributors);
  include BackupApi(accessControlState, users, posts, comments, postVotes, commentVotes, categories, tagStore, ribticklers, pinnedPosts, aboutDocument, contributors, settings, nextPostId, nextCommentId, nextRibTicklerId, nextTagId, conversations, messages, conversationByPair, nextConversationId, nextMessageId, restoreStaging);
  include AboutApi(accessControlState, aboutDocument, contributors);
  include ContributorsApi(accessControlState, contributors);
  include MessagesApi(conversations, messages, conversationByPair, conversationReads, nextConversationId, nextMessageId, users);
  include ApiDocMixin();

  transient let anyP = Principal.fromText("aaaaa-aa");

  func statusToText(s : UserTypes.UserStatus) : Text {
    switch (s) {
      case (#active) "active";
      case (#suspended) "suspended";
      case (#banned) "banned";
    };
  };

  include Expose({
    entities = [
      // Drafts are private to their author, so the OQL `post` entity iterates
      // only published posts. This keeps the public `execute` surface consistent
      // with the feed/category/search/profile filters: draft title/body never
      // appear here. The author reads their own drafts through `getMyDrafts`.
      OQL.Entity.manual<PostTypes.Post>("post", func () = posts.values().filter(func p = p.status == #published), "Post", "id")
        .sample({ id = 0; author = anyP; title = ""; body = ""; link = null; category = ""; tagIds = []; images = []; createdAt = 0; updatedAt = 0; status = #published; score = 0; commentCount = 0 })
        .payload("id", func p = p.id)
        .payload("author", func p = p.author)
        .payload("title", func p = p.title)
        .payload("body", func p = p.body)
        .payload("link", func p = p.link ?? "")
        .payload("category", func p = p.category)
        .payload("imageCount", func p = p.images.size())
        .payload("createdAt", func p = p.createdAt)
        .payload("updatedAt", func p = p.updatedAt)
        .payload("status", func p = switch (p.status) { case (#draft) "draft"; case (#published) "published" })
        .payload("score", func p = p.score)
        .payload("commentCount", func p = p.commentCount)
        .public_()
        .build(),
      comments.toEntityManual("comment", "Comment", "id")
        .sample({ id = 0; postId = 0; parentId = null; author = anyP; body = ""; image = null; createdAt = 0; score = 0 })
        .payload("id", func c = c.id)
        .payload("postId", func c = c.postId)
        .payload("parentId", func c = c.parentId ?? 0)
        .payload("author", func c = c.author)
        .payload("body", func c = c.body)
        .payload("hasImage", func c = c.image != null)
        .payload("createdAt", func c = c.createdAt)
        .payload("score", func c = c.score)
        .public_()
        .build(),
      users.toEntityManual("user", "User", "id")
        .sample({ id = anyP; username = ""; avatar = null; joinDate = 0; klout = 0; status = #active; description = "" })
        .payload("id", func u = u.id)
        .payload("username", func u = u.username)
        .payload("joinDate", func u = u.joinDate)
        .payload("klout", func u = u.klout)
        .payload("status", func u = statusToText(u.status))
        .public_()
        .build(),
      // The category store is keyed by the (parent, name) pair, so two
      // sub-categories may share a name under different parents. The entity's
      // primary key is therefore the composite `key` payload (parent + name),
      // which stays unique across the whole store; `name` alone is not unique.
      categories.toEntityManual("category", "Category", "key")
        .sample({ name = ""; parent = null; createdAt = 0 })
        .payload("key", func c = (c.parent ?? "") # ":" # c.name)
        .payload("name", func c = c.name)
        .payload("parent", func c = c.parent ?? "")
        .payload("createdAt", func c = c.createdAt)
        .public_()
        .build(),
      ribticklers.toEntityManual("ribtickler", "RibTickler", "id")
        .sample({ id = 0; image = Blob.empty(); createdAt = 0 })
        .payload("id", func r = r.id)
        .payload("createdAt", func r = r.createdAt)
        .public_()
        .build(),
      OQL.Entity.manual<SettingsTypes.Settings>("setting", func () = [settings.value].values(), "Settings", "siteName")
        .sample({ siteName = ""; defaultSort = #hot; maxPostLength = 0 })
        .payload("siteName", func s = s.siteName)
        .payload("defaultSort", func s = switch (s.defaultSort) { case (#hot) "hot"; case (#new) "new"; case (#top) "top" })
        .payload("maxPostLength", func s = s.maxPostLength)
        .controllerOnly()
        .build(),
      OQL.Entity.manual<((Nat, Principal), Int)>("postVote", func () = postVotes.entries(), "PostVote", "key")
        .sample(((0, anyP), 0))
        .payload("key", func ((k, _)) = k.0.toText() # ":" # k.1.toText())
        .payload("postId", func ((k, _)) = k.0)
        .payload("voter", func ((k, _)) = k.1)
        .payload("vote", func ((_, v)) = v)
        .controllerOnly()
        .build(),
      OQL.Entity.manual<((Nat, Principal), Int)>("commentVote", func () = commentVotes.entries(), "CommentVote", "key")
        .sample(((0, anyP), 0))
        .payload("key", func ((k, _)) = k.0.toText() # ":" # k.1.toText())
        .payload("commentId", func ((k, _)) = k.0)
        .payload("voter", func ((k, _)) = k.1)
        .payload("vote", func ((_, v)) = v)
        .controllerOnly()
        .build(),
      // The pinned-post store is keyed by author, so the primary key is the
      // author principal (one pin per author is structural). The pinned post is
      // shown on the author's public profile, so the entity is world-readable.
      OQL.Entity.manual<(Principal, Nat)>("pinnedPost", func () = pinnedPosts.entries(), "PinnedPost", "author")
        .sample((anyP, 0))
        .payload("author", func ((author, _)) = author)
        .payload("postId", func ((_, postId)) = postId)
        .public_()
        .build(),
    ];
  });
};
