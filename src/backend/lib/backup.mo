import Principal "mo:core/Principal";
import Map "mo:core/Map";
import List "mo:core/List";
import Blob "mo:core/Blob";
import Text "mo:core/Text";
import Nat "mo:core/Nat";
import Int "mo:core/Int";
import Nat32 "mo:core/Nat32";
import Time "mo:core/Time";
import Storage "mo:caffeineai-object-storage/Storage";
import AccessControl "mo:caffeineai-authorization/access-control";
import UserTypes "../types/users";
import PostTypes "../types/posts";
import CategoryTypes "../types/categories";
import RibTicklerTypes "../types/ribtickler";
import SettingsTypes "../types/settings";
import AboutTypes "../types/about";
import ContributorTypes "../types/contributors";
import MessageTypes "../types/messages";
import Common "../types/common";
import BackupTypes "../types/backup";
import ContributorsLib "./contributors";

// Backup & Restore domain logic.
//
// `buildDocument` snapshots the complete app content into the typed
// `BackupDocument` the admin export query returns.
//
// The restore commit path is STREAMING and BOUNDED. The staged upload is held
// as a list of 256 KiB chunks; the parser reads UTF-8 characters directly from
// those chunks through a cursor, so the whole file is never concatenated into
// one Blob, never decoded to one Text, and never expanded to one [Char] array.
// The JSON parser is iterative (an explicit heap stack, no recursion), so no
// input nesting can overflow the canister call stack. The top-level document is
// scanned field by field: each known section array is parsed one element at a
// time and each element is committed immediately, so no single message
// materializes the whole dataset.
//
// Large base64 image fields are decoded INCREMENTALLY from the byte stream: a
// base64 string is never materialized as a Text or a [Char] array. The decoder
// reads base64 characters straight from the chunk cursor and emits decoded
// bytes into a bounded List<Nat8>, so a multi-megabyte image field costs one
// pass over its bytes instead of a Text plus a full [Char] copy plus a byte
// list. This is what keeps a multi-megabyte restore inside the canister's
// single-message stack and heap limits.
module {
  // ---------------------------------------------------------------------------
  // Export
  // ---------------------------------------------------------------------------

  public func buildDocument(
    users : Map.Map<Principal, UserTypes.User>,
    posts : Map.Map<Nat, PostTypes.Post>,
    comments : Map.Map<Nat, PostTypes.Comment>,
    postVotes : Map.Map<(Nat, Principal), Int>,
    commentVotes : Map.Map<(Nat, Principal), Int>,
    categories : Map.Map<CategoryTypes.CategoryKey, CategoryTypes.Category>,
    tagStore : CategoryTypes.TagStore,
    ribticklers : List.List<RibTicklerTypes.RibTickler>,
    pinnedPosts : Map.Map<Principal, Nat>,
    aboutDocument : { var value : List.List<AboutTypes.AboutNode> },
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    settings : SettingsTypes.Settings,
    conversations : Map.Map<Nat, MessageTypes.Conversation>,
    messages : Map.Map<Nat, MessageTypes.Message>,
  ) : BackupTypes.BackupDocument {
    {
      version = BackupTypes.FORMAT_VERSION;
      exportedAt = Time.now();
      users = users.values().toArray().map(toUserRecord);
      posts = posts.values().toArray().map(toPostRecord);
      comments = comments.values().toArray().map(toCommentRecord);
      postVotes = postVotes.entries().toArray().map(
        func ((targetId, voter), vote) { { targetId; voter; vote } }
      );
      commentVotes = commentVotes.entries().toArray().map(
        func ((targetId, voter), vote) { { targetId; voter; vote } }
      );
      categories = categories.values().toArray().map(
        func (c) {
          {
            name = c.name;
            parent = c.parent;
            createdAt = c.createdAt;
            tags = toTagRecords(tagStore.get(c.name) ?? []);
          };
        }
      );
      ribticklers = ribticklers.toArray().map(
        func (r) { { id = r.id; image = r.image; createdAt = r.createdAt } }
      );
      pinnedPosts = pinnedPosts.entries().toArray().map(
        func ((author, postId)) { { author; postId } }
      );
      about = [toAboutRecord(aboutDocument.value.toArray())];
      contributors = contributors.values().toArray().map(
        func (c) { { principal = c.principal; addedAt = c.addedAt } }
      );
      settings = ?{ siteName = settings.siteName; defaultSort = settings.defaultSort; maxPostLength = settings.maxPostLength };
      conversations = conversations.values().toArray().map(
        func (c) { { id = c.id; participants = c.participants; createdAt = c.createdAt; lastMessageAt = c.lastMessageAt } }
      );
      messages = messages.values().toArray().map(
        func (m) { { id = m.id; conversationId = m.conversationId; sender = m.sender; recipient = m.recipient; body = m.body; createdAt = m.createdAt } }
      );
    };
  };

  func toUserRecord(u : UserTypes.User) : BackupTypes.UserRecord {
    { id = u.id; username = u.username; avatar = u.avatar; joinDate = u.joinDate; klout = u.klout; status = u.status; description = u.description };
  };

  // The backup format stores a post's images as a flat list of blobs (the
  // pre-caption shape), so the export drops each image's caption and position
  // and keeps only its blob. This preserves the existing on-disk format.
  func toPostRecord(p : PostTypes.Post) : BackupTypes.PostRecord {
    { id = p.id; author = p.author; title = p.title; body = p.body; link = p.link; category = p.category; tagIds = p.tagIds; images = p.images.map(func img = img.blob); createdAt = p.createdAt; updatedAt = p.updatedAt; status = p.status; score = p.score; commentCount = p.commentCount };
  };

  // Maps a category's stored tags to their export records. The tag store keeps
  // tags in display order; the export preserves that order.
  func toTagRecords(tags : [CategoryTypes.Tag]) : [BackupTypes.TagRecord] {
    tags.map(func (t) { { id = t.id; name = t.name; createdAt = t.createdAt } });
  };

  func toCommentRecord(c : PostTypes.Comment) : BackupTypes.CommentRecord {
    { id = c.id; author = c.author; postId = c.postId; parentId = c.parentId; body = c.body; image = c.image; createdAt = c.createdAt; score = c.score };
  };

  // Serializes the whole About document into ONE `AboutRecord` with
  // `kind = "document"` and the JSON-encoded `[AboutNode]` document in `nodes`.
  // The legacy per-block fields are empty. The image blob field is named `blob`
  // (deliberately NOT image/images/avatar) so the restore parser's blob-field
  // heuristic never base64-decodes it; in a version-2 record the image blobs
  // live inside the JSON-encoded `nodes` document, so `blob` stays empty.
  func toAboutRecord(nodes : [AboutTypes.AboutNode]) : BackupTypes.AboutRecord {
    {
      kind = "document";
      nodes = encodeNodes(nodes);
      position = 0;
      elements = "";
      blob = "";
      caption = null;
      alt = null;
      videoId = "";
      title = null;
    };
  };

  // JSON-encodes the `[AboutNode]` document into a compact string. The encoding
  // is a small, self-contained JSON writer (no external JSON library) so the
  // export stays a plain Text field the restore path can parse back with the
  // same streaming parser.
  func encodeNodes(nodes : [AboutTypes.AboutNode]) : Text {
    let parts = List.empty<Text>();
    for (node in nodes.values()) {
      parts.add(encodeNode(node));
    };
    "[" # parts.toArray().values().join(",") # "]";
  };

  func encodeNode(node : AboutTypes.AboutNode) : Text {
    switch (node) {
      case (#paragraph(spans)) {
        "{\"kind\":\"paragraph\",\"spans\":" # encodeSpans(spans) # "}";
      };
      case (#heading(h)) {
        "{\"kind\":\"heading\",\"level\":" # h.level.toText() # ",\"spans\":" # encodeSpans(h.spans) # "}";
      };
      case (#bullets(items)) {
        let rows = List.empty<Text>();
        for (spans in items.values()) {
          rows.add(encodeSpans(spans));
        };
        "{\"kind\":\"bullets\",\"items\":[" # rows.toArray().values().join(",") # "]}";
      };
      case (#image(img)) {
        let caption = switch (img.caption) {
          case (?c) { "\"" # escapeJson(c) # "\"" };
          case null { "null" };
        };
        let alt = switch (img.alt) {
          case (?a) { "\"" # escapeJson(a) # "\"" };
          case null { "null" };
        };
        "{\"kind\":\"image\",\"blob\":\"" # base64Encode(img.blob) # "\",\"caption\":" # caption # ",\"alt\":" # alt # "}";
      };
      case (#video(vid)) {
        let title = switch (vid.title) {
          case (?t) { "\"" # escapeJson(t) # "\"" };
          case null { "null" };
        };
        "{\"kind\":\"video\",\"videoId\":\"" # escapeJson(vid.videoId) # "\",\"title\":" # title # "}";
      };
    };
  };

  func encodeSpans(spans : [AboutTypes.InlineSpan]) : Text {
    let parts = List.empty<Text>();
    for (span in spans.values()) {
      parts.add(encodeSpan(span));
    };
    "[" # parts.toArray().values().join(",") # "]";
  };

  func encodeSpan(span : AboutTypes.InlineSpan) : Text {
    let link = switch (span.link) {
      case (?url) { "\"" # escapeJson(url) # "\"" };
      case null { "null" };
    };
    "{\"text\":\"" # escapeJson(span.text) # "\",\"bold\":" # boolText(span.bold) # ",\"italic\":" # boolText(span.italic) # ",\"link\":" # link # "}";
  };

  func boolText(b : Bool) : Text {
    if (b) { "true" } else { "false" };
  };

  // Escapes a Text for embedding inside a JSON string literal.
  func escapeJson(s : Text) : Text {
    let out = List.empty<Char>();
    for (ch in s.chars()) {
      if (ch == '\"') { out.add('\\'); out.add('\"') }
      else if (ch == '\\') { out.add('\\'); out.add('\\') }
      else if (ch == '\n') { out.add('\\'); out.add('n') }
      else if (ch == '\r') { out.add('\\'); out.add('r') }
      else if (ch == '\t') { out.add('\\'); out.add('t') }
      else if (ch == '\u{0008}') { out.add('\\'); out.add('b') }
      else if (ch == '\u{000C}') { out.add('\\'); out.add('f') }
      else if (ch.toNat32() < 0x20) {
        // Other control characters: emit a \u00XX escape.
        let code = ch.toNat32();
        out.add('\\');
        out.add('u');
        out.add('0');
        out.add('0');
        out.add(hexChar((code / 16) % 16));
        out.add(hexChar(code % 16));
      } else {
        out.add(ch);
      };
    };
    Text.fromIter(out.values());
  };

  func hexChar(n : Nat32) : Char {
    if (n < 10) { (n + 48).toChar() } else { (n - 10 + 97).toChar() };
  };

  // Standard base64 encoding (with padding) of a Blob.
  func base64Encode(blob : Blob) : Text {
    let bytes = blob.toArray();
    let out = List.empty<Char>();
    let n = bytes.size();
    var i = 0;
    while (i + 2 < n) {
      let b0 = bytes[i].toNat32();
      let b1 = bytes[i + 1].toNat32();
      let b2 = bytes[i + 2].toNat32();
      let triple = (b0 << 16) | (b1 << 8) | b2;
      out.add(base64Char((triple >> 18) & 0x3F));
      out.add(base64Char((triple >> 12) & 0x3F));
      out.add(base64Char((triple >> 6) & 0x3F));
      out.add(base64Char(triple & 0x3F));
      i += 3;
    };
    let rem = n - i;
    if (rem == 1) {
      let b0 = bytes[i].toNat32();
      let triple = b0 << 16;
      out.add(base64Char((triple >> 18) & 0x3F));
      out.add(base64Char((triple >> 12) & 0x3F));
      out.add('=');
      out.add('=');
    } else if (rem == 2) {
      let b0 = bytes[i].toNat32();
      let b1 = bytes[i + 1].toNat32();
      let triple = (b0 << 16) | (b1 << 8);
      out.add(base64Char((triple >> 18) & 0x3F));
      out.add(base64Char((triple >> 12) & 0x3F));
      out.add(base64Char((triple >> 6) & 0x3F));
      out.add('=');
    };
    Text.fromIter(out.values());
  };

  func base64Char(v : Nat32) : Char {
    if (v < 26) { (v + 65).toChar() } // A-Z
    else if (v < 52) { (v - 26 + 97).toChar() } // a-z
    else if (v < 62) { (v - 52 + 48).toChar() } // 0-9
    else if (v == 62) { '+' }
    else { '/' };
  };

  // ---------------------------------------------------------------------------
  // JSON value tree
  // ---------------------------------------------------------------------------

  // A parsed JSON value. `#blob` carries a base64 string that was decoded
  // incrementally from the byte stream, so a large image field never becomes a
  // Text or a [Char] array. Every other string is a `#str`.
  public type Json = {
    #null_;
    #bool : Bool;
    #num : Int;
    #str : Text;
    #blob : Blob;
    #arr : [Json];
    #obj : [(Text, Json)];
  };

  // Maximum nesting depth the parser will descend into. The parser is iterative
  // (an explicit heap stack), so this bound is a resource guard, not a stack
  // guard: input nested deeper is rejected as malformed instead of being
  // materialized. A valid backup document nests only a few levels.
  let MAX_JSON_DEPTH : Nat = 64;

  // ---------------------------------------------------------------------------
  // Streaming byte reader over the staged chunks
  // ---------------------------------------------------------------------------

  // A cursor over the staged upload. It holds at most one chunk's byte array at
  // a time, so the whole file is never materialized.
  type Reader = {
    chunks : List.List<Blob>;
    var ci : Nat; // index of the current chunk
    var off : Nat; // next unread byte within the current chunk
    var cur : [Nat8]; // the current chunk's bytes
    var curSize : Nat;
    var started : Bool; // whether the first chunk has been loaded
  };

  func newReader(chunks : List.List<Blob>) : Reader {
    { chunks; var ci = 0; var off = 0; var cur = []; var curSize = 0; var started = false };
  };

  // Loads the first chunk on first use, then advances across chunks until a
  // byte is available. Returns false at end of input.
  func ensureByte(r : Reader) : Bool {
    if (not r.started) {
      r.started := true;
      switch (r.chunks.get(0)) {
        case (?b) { r.cur := b.toArray(); r.curSize := r.cur.size(); r.off := 0 };
        case null { r.curSize := 0 };
      };
    };
    while (r.off >= r.curSize) {
      if (r.ci + 1 >= r.chunks.size()) { return false };
      r.ci += 1;
      switch (r.chunks.get(r.ci)) {
        case (?b) { r.cur := b.toArray(); r.curSize := r.cur.size(); r.off := 0 };
        case null { return false };
      };
    };
    true;
  };

  func peekByte(r : Reader) : ?Nat8 {
    if (ensureByte(r)) { ?r.cur[r.off] } else { null };
  };

  func readByte(r : Reader) : ?Nat8 {
    if (ensureByte(r)) {
      let b = r.cur[r.off];
      r.off += 1;
      ?b;
    } else {
      null;
    };
  };

  // Reads one Unicode scalar value from the UTF-8 byte stream. A malformed
  // sequence yields the replacement character rather than aborting.
  func readChar(r : Reader) : ?Char {
    switch (readByte(r)) {
      case null { null };
      case (?b0) {
        if (b0 < 0x80) {
          ?b0.toNat32().toChar();
        } else if (b0 >= 0xC0 and b0 < 0xE0) {
          readContinuation(r, b0, 1, 0x1F);
        } else if (b0 >= 0xE0 and b0 < 0xF0) {
          readContinuation(r, b0, 2, 0x0F);
        } else if (b0 >= 0xF0 and b0 < 0xF8) {
          readContinuation(r, b0, 3, 0x07);
        } else {
          ?'\u{FFFD}';
        };
      };
    };
  };

  // Reads `count` UTF-8 continuation bytes and combines them with the lead
  // byte's low `mask` bits. A missing or malformed continuation yields the
  // replacement character.
  func readContinuation(r : Reader, b0 : Nat8, count : Nat, mask : Nat32) : ?Char {
    var cp : Nat32 = (b0.toNat32()) & mask;
    var i = 0;
    while (i < count) {
      switch (readByte(r)) {
        case null { return ?'\u{FFFD}' };
        case (?b) {
          if (b < 0x80 or b >= 0xC0) { return ?'\u{FFFD}' };
          cp := (cp << 6) | (b.toNat32() & 0x3F);
          i += 1;
        };
      };
    };
    ?cp.toChar();
  };

  func skipWs(r : Reader) {
    var go = true;
    while (go) {
      switch (peekByte(r)) {
        case (?b) {
          if (b == 0x20 or b == 0x09 or b == 0x0A or b == 0x0D) {
            ignore readByte(r);
          } else {
            go := false;
          };
        };
        case null { go := false };
      };
    };
  };

  // ---------------------------------------------------------------------------
  // Iterative JSON parser
  // ---------------------------------------------------------------------------

  type ObjFrame = { var fields : List.List<(Text, Json)>; var key : ?Text; var expectComma : Bool };
  // `blobElems` marks an array whose string elements are base64 blob fields
  // (the `images` array). Its elements are decoded incrementally to `#blob`
  // instead of being materialized as Text.
  type ArrFrame = { var items : List.List<Json>; var expectComma : Bool; var blobElems : Bool };
  type Frame = { #obj : ObjFrame; #arr : ArrFrame };

  // The object keys whose string value is a base64-encoded blob. A string for
  // one of these keys is decoded straight from the byte stream into a `#blob`,
  // so a multi-megabyte image field never becomes a Text or a [Char] array.
  // `images` is an array of base64 strings, so its elements are decoded the
  // same way (the array frame carries the blob-element flag).
  func isBlobField(name : Text) : Bool {
    name == "avatar" or name == "image" or name == "images";
  };

  // Delivers a completed value to the enclosing container, or returns it as the
  // root result when the stack is empty.
  func deliver(stack : List.List<Frame>, value : Json) : ?Json {
    if (stack.size() == 0) { return ?value };
    let top = stack.at(stack.size() - 1);
    switch (top) {
      case (#obj(f)) {
        let k = f.key ?? "";
        f.fields.add((k, value));
        f.key := null;
        f.expectComma := true;
      };
      case (#arr(f)) {
        f.items.add(value);
        f.expectComma := true;
      };
    };
    null;
  };

  // Pops the top container, builds its Json value, and delivers it to its
  // parent (or returns it as the root result).
  func closeTop(stack : List.List<Frame>) : ?Json {
    let top = stack.at(stack.size() - 1);
    let value = switch (top) {
      case (#obj(f)) { #obj(f.fields.toArray()) };
      case (#arr(f)) { #arr(f.items.toArray()) };
    };
    ignore stack.removeLast();
    deliver(stack, value);
  };

  // Parses one JSON value from the reader. Iterative: an explicit stack of
  // container frames replaces recursion, so no input nesting can overflow the
  // call stack. Returns null on malformed input or when the depth bound is
  // exceeded.
  func parseValue(r : Reader) : ?Json {
    let stack = List.empty<Frame>();
    var result : ?Json = null;
    var done = false;
    var bad = false;

    while (not done and not bad) {
      skipWs(r);
      if (stack.size() == 0) {
        // Expecting the root value.
        switch (parseAtomOrOpen(r, stack, false)) {
          case (#value(v)) { result := ?v; done := true };
          case (#opened) {};
          case (#bad) { bad := true };
        };
      } else {
        let top = stack.at(stack.size() - 1);
        switch (top) {
          case (#obj(f)) {
            if (f.key == null) {
              // Expecting a key, a comma, or the closing brace.
              switch (peekByte(r)) {
                case (?b) {
                  if (b == 0x7D) { // '}'
                    ignore readByte(r);
                    switch (closeTop(stack)) {
                      case (?v) { result := ?v; done := true };
                      case null {};
                    };
                  } else if (b == 0x2C) { // ','
                    ignore readByte(r);
                    if (not parseKey(r, f)) { bad := true };
                  } else {
                    if (not parseKey(r, f)) { bad := true };
                  };
                };
                case null { bad := true };
              };
            } else {
              // Expecting the value for the pending key. A blob field's string
              // value is decoded incrementally to `#blob`.
              let blobExpected = switch (f.key) {
                case (?k) { isBlobField(k) };
                case null { false };
              };
              switch (parseAtomOrOpen(r, stack, blobExpected)) {
                case (#value(v)) {
                  let k = f.key ?? "";
                  f.fields.add((k, v));
                  f.key := null;
                  f.expectComma := true;
                };
                case (#opened) {};
                case (#bad) { bad := true };
              };
            };
          };
          case (#arr(f)) {
            switch (peekByte(r)) {
              case (?b) {
                if (b == 0x5D) { // ']'
                  ignore readByte(r);
                  switch (closeTop(stack)) {
                    case (?v) { result := ?v; done := true };
                    case null {};
                  };
                } else if (b == 0x2C) { // ','
                  ignore readByte(r);
                  // Whitespace may separate the comma from the next element
                  // (the exported document is pretty-printed). The object
                  // branch gets this for free because parseKey skips it; the
                  // array branch must skip it explicitly, or an array of
                  // scalars/strings — such as `images` — is rejected as
                  // malformed the moment a newline follows a comma.
                  skipWs(r);
                  switch (parseAtomOrOpen(r, stack, f.blobElems)) {
                    case (#value(v)) { f.items.add(v); f.expectComma := true };
                    case (#opened) {};
                    case (#bad) { bad := true };
                  };
                } else {
                  switch (parseAtomOrOpen(r, stack, f.blobElems)) {
                    case (#value(v)) { f.items.add(v); f.expectComma := true };
                    case (#opened) {};
                    case (#bad) { bad := true };
                  };
                };
              };
              case null { bad := true };
            };
          };
        };
      };
    };

    if (bad) { null } else { result };
  };

  type Step = { #value : Json; #opened; #bad };

  // Reads one token: a scalar value, or opens a container frame on the stack.
  // `blobExpected` is true when the value being read is a base64 blob field
  // (a blob object key, or an element of the `images` array): a string is then
  // decoded incrementally to `#blob` instead of being materialized as Text.
  func parseAtomOrOpen(r : Reader, stack : List.List<Frame>, blobExpected : Bool) : Step {
    switch (peekByte(r)) {
      case null { #bad };
      case (?b) {
        if (b == 0x7B) { // '{'
          ignore readByte(r);
          if (stack.size() >= MAX_JSON_DEPTH) { return #bad };
          let frame : ObjFrame = { var fields = List.empty(); var key = null; var expectComma = false };
          stack.add(#obj(frame));
          #opened;
        } else if (b == 0x5B) { // '['
          ignore readByte(r);
          if (stack.size() >= MAX_JSON_DEPTH) { return #bad };
          // An `images` array holds base64 blob strings; mark it so its
          // elements are decoded incrementally rather than materialized.
          stack.add(#arr({ var items = List.empty<Json>(); var expectComma = false; var blobElems = blobExpected }));
          #opened;
        } else if (b == 0x22) { // '"'
          if (blobExpected) {
            // A malformed base64 blob is tolerated as an absent value, matching
            // the old tolerant `base64Decode` behavior; the cursor is left
            // aligned past the closing quote either way.
            switch (parseBase64Blob(r)) {
              case (?blob) { #value(#blob(blob)) };
              case null { #value(#null_) };
            };
          } else {
            switch (parseString(r)) {
              case (?s) { #value(#str(s)) };
              case null { #bad };
            };
          };
        } else if (b == 0x74 or b == 0x66) { // 't' / 'f'
          parseBool(r);
        } else if (b == 0x6E) { // 'n'
          parseNull(r);
        } else {
          switch (parseNumber(r)) {
            case (?n) { #value(#num(n)) };
            case null { #bad };
          };
        };
      };
    };
  };

  // Reads a quoted object key and the following colon into `f.key`.
  func parseKey(r : Reader, f : ObjFrame) : Bool {
    skipWs(r);
    switch (peekByte(r)) {
      case (?b) {
        if (b != 0x22) { return false };
        switch (parseString(r)) {
          case (?k) {
            skipWs(r);
            switch (peekByte(r)) {
              case (?c) {
                if (c != 0x3A) { return false }; // ':'
                ignore readByte(r);
                f.key := ?k;
                true;
              };
              case null { false };
            };
          };
          case null { false };
        };
      };
      case null { false };
    };
  };

  func parseString(r : Reader) : ?Text {
    ignore readByte(r); // consume opening quote
    let buf = List.empty<Char>();
    var done = false;
    var bad = false;
    while (not done and not bad) {
      switch (readChar(r)) {
        case null { bad := true };
        case (?ch) {
          if (ch == '\"') {
            done := true;
          } else if (ch == '\\') {
            switch (readChar(r)) {
              case null { bad := true };
              case (?esc) {
                if (esc == 'n') { buf.add('\n') }
                else if (esc == 't') { buf.add('\t') }
                else if (esc == 'r') { buf.add('\r') }
                else if (esc == 'b') { buf.add('\u{0008}') }
                else if (esc == 'f') { buf.add('\u{000C}') }
                else if (esc == 'u') {
                  // Decode a \uXXXX escape. Surrogate pairs are combined; a
                  // lone surrogate is emitted as the replacement character.
                  let hi = parseHex4(r);
                  if (hi >= 0xD800 and hi <= 0xDBFF) {
                    // Look for a following \uXXXX low surrogate.
                    switch (peekByte(r)) {
                      case (?b) {
                        if (b == 0x5C) { // '\'
                          ignore readByte(r);
                          switch (peekByte(r)) {
                            case (?u) {
                              if (u == 0x75) { // 'u'
                                ignore readByte(r);
                                let lo = parseHex4(r);
                                if (lo >= 0xDC00 and lo <= 0xDFFF) {
                                  let cp = 0x10000 + (hi - 0xD800) * 0x400 + (lo - 0xDC00);
                                  buf.add(cp.toChar());
                                } else {
                                  buf.add('\u{FFFD}');
                                };
                              } else {
                                buf.add('\u{FFFD}');
                              };
                            };
                            case null { buf.add('\u{FFFD}') };
                          };
                        } else {
                          buf.add('\u{FFFD}');
                        };
                      };
                      case null { buf.add('\u{FFFD}') };
                    };
                  } else if (hi >= 0xDC00 and hi <= 0xDFFF) {
                    buf.add('\u{FFFD}');
                  } else {
                    buf.add(hi.toChar());
                  };
                }
                else { buf.add(esc) };
              };
            };
          } else {
            buf.add(ch);
          };
        };
      };
    };
    if (bad) { null } else { ?Text.fromIter(buf.values()) };
  };

  // Reads exactly four hex digits and returns the code point. On malformed
  // input it consumes what it can and returns 0.
  func parseHex4(r : Reader) : Nat32 {
    var value : Nat32 = 0;
    var i = 0;
    while (i < 4) {
      switch (readChar(r)) {
        case null { i := 4 };
        case (?ch) {
          let d = hexDigit(ch);
          if (d == 0xFFFFFFFF) { i := 4 } else {
            value := value * 16 + d;
            i += 1;
          };
        };
      };
    };
    value;
  };

  // Returns the hex value of a digit, or 0xFFFFFFFF for a non-hex character.
  func hexDigit(ch : Char) : Nat32 {
    let code = ch.toNat32();
    if (code >= 48 and code <= 57) { return code - 48 };
    if (code >= 97 and code <= 102) { return code - 87 };
    if (code >= 65 and code <= 70) { return code - 55 };
    0xFFFFFFFF;
  };

  func parseBool(r : Reader) : Step {
    switch (peekByte(r)) {
      case (?b) {
        if (b == 0x74) { // 't'
          var i = 0;
          while (i < 4) { ignore readByte(r); i += 1 };
          #value(#bool(true));
        } else {
          var i = 0;
          while (i < 5) { ignore readByte(r); i += 1 };
          #value(#bool(false));
        };
      };
      case null { #bad };
    };
  };

  func parseNull(r : Reader) : Step {
    var i = 0;
    while (i < 4) { ignore readByte(r); i += 1 };
    #value(#null_);
  };

  func parseNumber(r : Reader) : ?Int {
    var negative = false;
    switch (peekByte(r)) {
      case (?b) { if (b == 0x2D) { negative := true; ignore readByte(r) } };
      case null { return null };
    };
    var intPart : Int = 0;
    var sawDigit = false;
    var go = true;
    while (go) {
      switch (peekByte(r)) {
        case (?b) {
          if (b >= 0x30 and b <= 0x39) {
            intPart := intPart * 10 + (b.toNat32() - 48).toNat().toInt();
            ignore readByte(r);
            sawDigit := true;
          } else {
            go := false;
          };
        };
        case null { go := false };
      };
    };
    if (not sawDigit) { return null };
    // Fractional and exponent parts are consumed but discarded: every numeric
    // field in the backup document is an integer (ids, timestamps, scores).
    switch (peekByte(r)) {
      case (?b) {
        if (b == 0x2E) { // '.'
          ignore readByte(r);
          var f = true;
          while (f) {
            switch (peekByte(r)) {
              case (?d) { if (d >= 0x30 and d <= 0x39) { ignore readByte(r) } else { f := false } };
              case null { f := false };
            };
          };
        };
      };
      case null {};
    };
    switch (peekByte(r)) {
      case (?b) {
        if (b == 0x65 or b == 0x45) { // 'e' / 'E'
          ignore readByte(r);
          switch (peekByte(r)) {
            case (?s) { if (s == 0x2B or s == 0x2D) { ignore readByte(r) } };
            case null {};
          };
          var e = true;
          while (e) {
            switch (peekByte(r)) {
              case (?d) { if (d >= 0x30 and d <= 0x39) { ignore readByte(r) } else { e := false } };
              case null { e := false };
            };
          };
        };
      };
      case null {};
    };
    ?(if (negative) { -intPart } else { intPart });
  };

  // Iteratively skips one JSON value without building it. Used for unknown
  // top-level fields so an unrecognized section is never materialized. The
  // same MAX_JSON_DEPTH bound the parser enforces applies here: a value nested
  // past the bound is rejected as malformed rather than skipped, so a deeply
  // nested unknown field cannot be silently discarded and reported as an empty
  // backup.
  func skipValue(r : Reader) : Bool {
    skipWs(r);
    switch (peekByte(r)) {
      case null { false };
      case (?b) {
        if (b == 0x7B or b == 0x5B) { // '{' or '['
          var depth = 0;
          var inString = false;
          var escaped = false;
          var go = true;
          while (go) {
            switch (readByte(r)) {
              case null { return false };
              case (?c) {
                if (inString) {
                  if (escaped) { escaped := false }
                  else if (c == 0x5C) { escaped := true }
                  else if (c == 0x22) { inString := false };
                } else if (c == 0x22) {
                  inString := true;
                } else if (c == 0x7B or c == 0x5B) {
                  depth += 1;
                  if (depth > MAX_JSON_DEPTH) { return false };
                } else if (c == 0x7D or c == 0x5D) {
                  depth -= 1;
                  if (depth == 0) { go := false };
                };
              };
            };
          };
          true;
        } else if (b == 0x22) { // '"'
          switch (parseString(r)) {
            case (?_) { true };
            case null { false };
          };
        } else {
          // A scalar: consume until a structural delimiter or whitespace.
          var go = true;
          while (go) {
            switch (peekByte(r)) {
              case (?c) {
                if (c == 0x2C or c == 0x7D or c == 0x5D or c == 0x20 or c == 0x09 or c == 0x0A or c == 0x0D) {
                  go := false;
                } else {
                  ignore readByte(r);
                };
              };
              case null { go := false };
            };
          };
          true;
        };
      };
    };
  };

  // ---------------------------------------------------------------------------
  // Streaming base64 decode
  // ---------------------------------------------------------------------------

  // Decodes a base64 string directly from the byte stream into a Blob, without
  // ever materializing the string as a Text or a [Char] array. The opening
  // quote is consumed here; the closing quote is consumed before returning.
  //
  // The decoder reads one base64 character at a time from the chunk cursor and
  // accumulates decoded bytes into a List<Nat8>. Padding (`=`) ends the data;
  // any character outside the base64 alphabet is malformed. On malformed input
  // the rest of the string is still consumed so the cursor stays aligned, and
  // null is returned; the caller treats that as an absent value, matching the
  // tolerant behavior of the old `base64Decode` path. This is the path that
  // keeps a multi-megabyte image field from expanding to a Text plus a full
  // [Char] copy in a single message.
  func parseBase64Blob(r : Reader) : ?Blob {
    ignore readByte(r); // consume opening quote
    let out = List.empty<Nat8>();
    var acc : Nat = 0;
    var bits = 0;
    var done = false;
    var bad = false;
    while (not done) {
      switch (readByte(r)) {
        case null { done := true; bad := true };
        case (?b) {
          if (b == 0x22) { // closing quote
            done := true;
          } else if (b == 0x3D) { // '=' padding: consume to the closing quote
            var pad = true;
            while (pad) {
              switch (readByte(r)) {
                case null { bad := true; pad := false };
                case (?p) {
                  if (p == 0x22) { done := true; pad := false }
                  else if (p == 0x3D) { /* another pad byte */ }
                  else { bad := true; pad := false };
                };
              };
            };
          } else {
            let v = base64ByteValue(b);
            if (v < 0) {
              bad := true;
            } else {
              acc := acc * 64 + v.toNat();
              bits += 6;
              if (bits >= 8) {
                bits -= 8;
                let byte = (acc / pow2(bits)) % 256;
                out.add(byte.toNat8());
                // Keep `acc` bounded: only the low `bits` bits are still
                // pending, so mask off everything already emitted. Without
                // this, `acc` would grow into a multi-megabyte bignum over a
                // large image field.
                acc := acc % pow2(bits);
              };
            };
          };
        };
      };
    };
    if (bad) { null } else { ?out.toArray().toBlob() };
  };

  // The base64 value of a byte, or -1 when it is not a base64 character.
  func base64ByteValue(b : Nat8) : Int {
    if (b >= 65 and b <= 90) { return (b.toNat32() - 65).toNat().toInt() }; // A-Z
    if (b >= 97 and b <= 122) { return (b.toNat32() - 97 + 26).toNat().toInt() }; // a-z
    if (b >= 48 and b <= 57) { return (b.toNat32() - 48 + 52).toNat().toInt() }; // 0-9
    if (b == 0x2B) { return 62 }; // '+'
    if (b == 0x2F) { return 63 }; // '/'
    -1;
  };

  // ---------------------------------------------------------------------------
  // Tolerant field extraction
  // ---------------------------------------------------------------------------

  // Looks up a field in an object, ignoring unknown fields. Returns null when
  // the field is absent or the value is not an object.
  func field(obj : Json, name : Text) : ?Json {
    switch (obj) {
      case (#obj(fields)) {
        switch (fields.find(func ((k, _)) = k == name)) {
          case (?(_, v)) { ?v };
          case null { null };
        };
      };
      case (_) { null };
    };
  };

  func asText(j : Json) : ?Text {
    switch (j) { case (#str(s)) { ?s }; case (_) { null } };
  };

  // Accepts a JSON number or a numeric string, so a hand-edited file that
  // quotes an id still restores.
  func asInt(j : Json) : ?Int {
    switch (j) {
      case (#num(i)) { ?i };
      case (#str(s)) { s.toInt() };
      case (_) { null };
    };
  };

  func asNat(j : Json) : ?Nat {
    switch (asInt(j)) {
      case (?i) { if (i < 0) { null } else { ?i.toNat() } };
      case null { null };
    };
  };

  func asArray(j : Json) : ?[Json] {
    switch (j) { case (#arr(a)) { ?a }; case (_) { null } };
  };

  func asPrincipal(j : Json) : ?Principal {
    switch (asText(j)) {
      case (?s) { parsePrincipal(s) };
      case null { null };
    };
  };

  // Parses a principal text form without trapping. `Principal.fromText` traps
  // on malformed input and a trap cannot be caught, so the text is validated
  // against the base32 alphabet and length bounds first; only a plausible
  // principal reaches `fromText`.
  func parsePrincipal(s : Text) : ?Principal {
    let chars = s.toArray();
    let n = chars.size();
    if (n == 0 or n > 63) { return null };
    var i = 0;
    while (i < n) {
      let ch = chars[i];
      if (ch == '-') {
        // Group separator: must not be first, last, or doubled.
        if (i == 0 or i + 1 >= n or chars[i + 1] == '-') { return null };
      } else if (not isBase32(ch)) {
        return null;
      };
      i += 1;
    };
    ?Principal.fromText(s);
  };

  func isBase32(ch : Char) : Bool {
    let code = ch.toNat32();
    (code >= 97 and code <= 122) or (code >= 50 and code <= 55);
  };

  // A blob field: either a base64 string decoded incrementally to `#blob`, or
  // an already-decoded `#blob` value. Returns null when the value is neither.
  func asBlob(j : Json) : ?Blob {
    switch (j) {
      case (#blob(b)) { ?b };
      case (#str(s)) { base64Decode(s) };
      case (_) { null };
    };
  };

  func asUserStatus(j : Json) : ?BackupTypes.UserStatus {
    switch (asText(j)) {
      case (?s) {
        if (s == "active") { ?#active }
        else if (s == "suspended") { ?#suspended }
        else if (s == "banned") { ?#banned }
        else { null };
      };
      case null { null };
    };
  };

  func asPostStatus(j : Json) : ?BackupTypes.PostStatus {
    switch (asText(j)) {
      case (?s) {
        if (s == "draft") { ?#draft }
        else if (s == "published") { ?#published }
        else { null };
      };
      case null { null };
    };
  };

  func asSortMode(j : Json) : ?Common.SortMode {
    switch (asText(j)) {
      case (?s) {
        if (s == "hot") { ?#hot }
        else if (s == "new") { ?#new }
        else if (s == "top") { ?#top }
        else { null };
      };
      case null { null };
    };
  };

  // ---------------------------------------------------------------------------
  // Record extraction (tolerant: unknown fields ignored, missing optionals
  // tolerated, records with a missing required field are skipped)
  // ---------------------------------------------------------------------------

  func extractUser(j : Json) : ?BackupTypes.UserRecord {
    let id = switch (field(j, "id").chain(asPrincipal)) { case (?v) { v }; case null { return null } };
    let username = switch (field(j, "username").chain(asText)) { case (?v) { v }; case null { return null } };
    let joinDate = switch (field(j, "joinDate").chain(asInt)) { case (?v) { v }; case null { return null } };
    let klout = field(j, "klout").chain(asInt) ?? 0;
    let status = field(j, "status").chain(asUserStatus) ?? #active;
    let avatar = field(j, "avatar").chain(asBlob);
    // `description` is optional: an older file without it restores empty.
    let description = field(j, "description").chain(asText) ?? "";
    ?{ id; username; avatar; joinDate; klout; status; description };
  };

  func extractPost(j : Json) : ?BackupTypes.PostRecord {
    let id = switch (field(j, "id").chain(asNat)) { case (?v) { v }; case null { return null } };
    let author = switch (field(j, "author").chain(asPrincipal)) { case (?v) { v }; case null { return null } };
    let title = field(j, "title").chain(asText) ?? "";
    let body = field(j, "body").chain(asText) ?? "";
    let link = field(j, "link").chain(asText);
    let category = field(j, "category").chain(asText) ?? "";
    // `tagIds` is optional: an older file without it restores the post
    // untagged. A malformed entry is dropped rather than failing the restore.
    let tagIds = extractNatArray(field(j, "tagIds"));
    let images = extractBlobArray(field(j, "images"));
    let createdAt = field(j, "createdAt").chain(asInt) ?? 0;
    let updatedAt = field(j, "updatedAt").chain(asInt) ?? createdAt;
    let status = field(j, "status").chain(asPostStatus) ?? #published;
    let score = field(j, "score").chain(asInt) ?? 0;
    let commentCount = field(j, "commentCount").chain(asNat) ?? 0;
    ?{ id; author; title; body; link; category; tagIds; images; createdAt; updatedAt; status; score; commentCount };
  };

  func extractComment(j : Json) : ?BackupTypes.CommentRecord {
    let id = switch (field(j, "id").chain(asNat)) { case (?v) { v }; case null { return null } };
    let postId = switch (field(j, "postId").chain(asNat)) { case (?v) { v }; case null { return null } };
    let parentId = field(j, "parentId").chain(asNat);
    let author = switch (field(j, "author").chain(asPrincipal)) { case (?v) { v }; case null { return null } };
    let body = field(j, "body").chain(asText) ?? "";
    let image = field(j, "image").chain(asBlob);
    let createdAt = field(j, "createdAt").chain(asInt) ?? 0;
    let score = field(j, "score").chain(asInt) ?? 0;
    ?{ id; postId; parentId; author; body; image; createdAt; score };
  };

  func extractVote(j : Json) : ?BackupTypes.VoteRecord {
    let targetId = switch (field(j, "targetId").chain(asNat)) { case (?v) { v }; case null { return null } };
    let voter = switch (field(j, "voter").chain(asPrincipal)) { case (?v) { v }; case null { return null } };
    let vote = switch (field(j, "vote").chain(asInt)) { case (?v) { v }; case null { return null } };
    ?{ targetId; voter; vote };
  };

  func extractCategory(j : Json) : ?BackupTypes.CategoryRecord {
    let name = switch (field(j, "name").chain(asText)) { case (?v) { v }; case null { return null } };
    let parent = field(j, "parent").chain(asText);
    let createdAt = field(j, "createdAt").chain(asInt) ?? 0;
    // `tags` is optional: an older file without it restores the category with
    // no tags. A malformed tag entry is dropped rather than failing the restore.
    let tags = extractTagArray(field(j, "tags"));
    ?{ name; parent; createdAt; tags };
  };

  // Extracts a JSON array of tag records, dropping any element without a valid
  // `id` or `name`. `createdAt` defaults to 0 when absent.
  func extractTagArray(j : ?Json) : [BackupTypes.TagRecord] {
    switch (j.chain(asArray)) {
      case (?items) {
        let out = List.empty<BackupTypes.TagRecord>();
        for (item in items.values()) {
          switch (extractTag(item)) {
            case (?t) { out.add(t) };
            case null {};
          };
        };
        out.toArray();
      };
      case null { [] };
    };
  };

  func extractTag(j : Json) : ?BackupTypes.TagRecord {
    let id = switch (field(j, "id").chain(asNat)) { case (?v) { v }; case null { return null } };
    let name = switch (field(j, "name").chain(asText)) { case (?v) { v }; case null { return null } };
    let createdAt = field(j, "createdAt").chain(asInt) ?? 0;
    ?{ id; name; createdAt };
  };

  // Extracts a JSON array of non-negative integers, dropping any element that is
  // not a valid Nat. Used for a post's `tagIds`.
  func extractNatArray(j : ?Json) : [Nat] {
    switch (j.chain(asArray)) {
      case (?items) {
        let out = List.empty<Nat>();
        for (item in items.values()) {
          switch (asNat(item)) {
            case (?n) { out.add(n) };
            case null {};
          };
        };
        out.toArray();
      };
      case null { [] };
    };
  };

  func extractRibTickler(j : Json) : ?BackupTypes.RibTicklerRecord {
    let id = switch (field(j, "id").chain(asNat)) { case (?v) { v }; case null { return null } };
    let image = switch (field(j, "image").chain(asBlob)) { case (?v) { v }; case null { return null } };
    let createdAt = field(j, "createdAt").chain(asInt) ?? 0;
    ?{ id; image; createdAt };
  };

  func extractPinnedPost(j : Json) : ?BackupTypes.PinnedPostRecord {
    let author = switch (field(j, "author").chain(asPrincipal)) { case (?v) { v }; case null { return null } };
    let postId = switch (field(j, "postId").chain(asNat)) { case (?v) { v }; case null { return null } };
    ?{ author; postId };
  };

  // Extracts one direct-message conversation. A record without a valid `id` or
  // with fewer than two valid participants is skipped (returns null) rather
  // than aborting the restore; timestamps default to 0 when absent.
  func extractConversation(j : Json) : ?BackupTypes.ConversationRecord {
    let id = switch (field(j, "id").chain(asNat)) { case (?v) { v }; case null { return null } };
    let participants = extractPrincipalArray(field(j, "participants"));
    if (participants.size() < 2) { return null };
    let createdAt = field(j, "createdAt").chain(asInt) ?? 0;
    let lastMessageAt = field(j, "lastMessageAt").chain(asInt) ?? createdAt;
    ?{ id; participants; createdAt; lastMessageAt };
  };

  // Extracts one direct message. A record without a valid `id`, `conversationId`,
  // `sender` or `recipient` is skipped (returns null) rather than aborting the
  // restore. `body` is plain Text; it is deliberately not named
  // image/images/avatar, so the parser's blob-field heuristic never decodes it.
  func extractMessage(j : Json) : ?BackupTypes.MessageRecord {
    let id = switch (field(j, "id").chain(asNat)) { case (?v) { v }; case null { return null } };
    let conversationId = switch (field(j, "conversationId").chain(asNat)) { case (?v) { v }; case null { return null } };
    let sender = switch (field(j, "sender").chain(asPrincipal)) { case (?v) { v }; case null { return null } };
    let recipient = switch (field(j, "recipient").chain(asPrincipal)) { case (?v) { v }; case null { return null } };
    let body = field(j, "body").chain(asText) ?? "";
    let createdAt = field(j, "createdAt").chain(asInt) ?? 0;
    ?{ id; conversationId; sender; recipient; body; createdAt };
  };

  // Extracts a JSON array of principal text forms, dropping any element that is
  // not a valid principal.
  func extractPrincipalArray(j : ?Json) : [Principal] {
    switch (j.chain(asArray)) {
      case (?items) {
        let out = List.empty<Principal>();
        for (item in items.values()) {
          switch (asPrincipal(item)) {
            case (?p) { out.add(p) };
            case null {};
          };
        };
        out.toArray();
      };
      case null { [] };
    };
  };

  // Extracts one contributor record. A record without a valid `principal` is
  // skipped (returns null) rather than aborting the restore; `addedAt` defaults
  // to 0 when absent.
  func extractContributor(j : Json) : ?BackupTypes.ContributorRecord {
    let principal = switch (field(j, "principal").chain(asPrincipal)) { case (?v) { v }; case null { return null } };
    let addedAt = field(j, "addedAt").chain(asInt) ?? 0;
    ?{ principal; addedAt };
  };

  // Extracts one About block record. The block kind is a text tag; a record
  // with an unknown kind or a missing required payload is skipped (returns
  // null) rather than aborting the restore. The image `blob` field is decoded
  // EXPLICITLY here (it is deliberately not named image/images/avatar, so the
  // parser's blob-field heuristic never touched it and it arrives as a plain
  // base64 `#str`).
  func extractAbout(j : Json) : ?BackupTypes.AboutRecord {
    let kind = switch (field(j, "kind").chain(asText)) { case (?v) { v }; case null { return null } };
    let nodes = field(j, "nodes").chain(asText) ?? "";
    let position = field(j, "position").chain(asNat) ?? 0;
    let elements = field(j, "elements").chain(asText) ?? "";
    let blob = field(j, "blob").chain(asText) ?? "";
    let caption = field(j, "caption").chain(asText);
    let alt = field(j, "alt").chain(asText);
    let videoId = field(j, "videoId").chain(asText) ?? "";
    let title = field(j, "title").chain(asText);
    ?{ kind; nodes; position; elements; blob; caption; alt; videoId; title };
  };

  // A version-1 legacy text block's element. The current About model has no
  // such type (it is one continuous document), so it is defined locally for the
  // restore conversion path only.
  type LegacyTextElement = {
    #paragraph : [AboutTypes.InlineSpan];
    #heading : { level : Nat; spans : [AboutTypes.InlineSpan] };
    #bullets : [[AboutTypes.InlineSpan]];
  };

  // Converts one extracted About record into document nodes, or null when the
  // record is not usable. A version-2 `kind = "document"` record decodes its
  // `nodes` JSON into the document. A version-1 legacy block (`kind` of
  // "text"/"image"/"video") is converted into the matching node(s) so an old
  // file restores into the new document model without data loss.
  func aboutRecordToNodes(r : BackupTypes.AboutRecord) : ?[AboutTypes.AboutNode] {
    if (r.kind == "document") {
      decodeNodes(r.nodes);
    } else if (r.kind == "text") {
      switch (decodeTextElements(r.elements)) {
        case (?elements) {
          let out = List.empty<AboutTypes.AboutNode>();
          for (element in elements.values()) {
            switch (element) {
              case (#paragraph(spans)) { out.add(#paragraph(spans)) };
              case (#heading(h)) { out.add(#heading({ level = h.level; spans = h.spans })) };
              case (#bullets(items)) { out.add(#bullets(items)) };
            };
          };
          ?out.toArray();
        };
        case null { null };
      };
    } else if (r.kind == "image") {
      switch (base64Decode(r.blob)) {
        case (?blob) {
          if (blob.size() == 0) { null } else {
            ?[#image({ blob; caption = r.caption; alt = r.alt })];
          };
        };
        case null { null };
      };
    } else if (r.kind == "video") {
      if (r.videoId.size() == 0) { null } else {
        ?[#video({ videoId = r.videoId; title = r.title })];
      };
    } else {
      null;
    };
  };

  // Parses a version-2 record's JSON-encoded `[AboutNode]` document back into
  // typed nodes. Uses the same streaming parser; a malformed payload yields null
  // so the record is skipped rather than aborting the restore.
  func decodeNodes(encoded : Text) : ?[AboutTypes.AboutNode] {
    if (encoded.size() == 0) { return ?[] };
    let chunks = List.empty<Blob>();
    chunks.add(encoded.encodeUtf8());
    let r = newReader(chunks);
    switch (parseValue(r)) {
      case (?json) {
        switch (asArray(json)) {
          case (?items) {
            let out = List.empty<AboutTypes.AboutNode>();
            for (item in items.values()) {
              switch (decodeNode(item)) {
                case (?node) { out.add(node) };
                case null {};
              };
            };
            ?out.toArray();
          };
          case null { null };
        };
      };
      case null { null };
    };
  };

  func decodeNode(j : Json) : ?AboutTypes.AboutNode {
    let kind = switch (field(j, "kind").chain(asText)) { case (?v) { v }; case null { return null } };
    if (kind == "paragraph") {
      switch (decodeSpans(field(j, "spans"))) {
        case (?spans) { ?#paragraph(spans) };
        case null { null };
      };
    } else if (kind == "heading") {
      let level = switch (field(j, "level").chain(asNat)) { case (?v) { v }; case null { return null } };
      switch (decodeSpans(field(j, "spans"))) {
        case (?spans) { ?#heading({ level; spans }) };
        case null { null };
      };
    } else if (kind == "bullets") {
      switch (field(j, "items").chain(asArray)) {
        case (?rows) {
          let out = List.empty<[AboutTypes.InlineSpan]>();
          for (row in rows.values()) {
            switch (decodeSpans(?row)) {
              case (?spans) { out.add(spans) };
              case null {};
            };
          };
          ?#bullets(out.toArray());
        };
        case null { null };
      };
    } else if (kind == "image") {
      switch (field(j, "blob").chain(asBlob)) {
        case (?blob) {
          if (blob.size() == 0) { null } else {
            ?#image({ blob; caption = field(j, "caption").chain(asText); alt = field(j, "alt").chain(asText) });
          };
        };
        case null { null };
      };
    } else if (kind == "video") {
      switch (field(j, "videoId").chain(asText)) {
        case (?videoId) {
          if (videoId.size() == 0) { null } else {
            ?#video({ videoId; title = field(j, "title").chain(asText) });
          };
        };
        case null { null };
      };
    } else {
      null;
    };
  };

  // Parses a legacy text block's JSON-encoded `[TextElement]` array back into
  // typed elements. Uses the same streaming parser; a malformed payload yields
  // null so the block is skipped rather than aborting the restore.
  func decodeTextElements(encoded : Text) : ?[LegacyTextElement] {
    if (encoded.size() == 0) { return ?[] };
    let chunks = List.empty<Blob>();
    chunks.add(encoded.encodeUtf8());
    let r = newReader(chunks);
    switch (parseValue(r)) {
      case (?json) {
        switch (asArray(json)) {
          case (?items) {
            let out = List.empty<LegacyTextElement>();
            for (item in items.values()) {
              switch (decodeTextElement(item)) {
                case (?el) { out.add(el) };
                case null {};
              };
            };
            ?out.toArray();
          };
          case null { null };
        };
      };
      case null { null };
    };
  };

  func decodeTextElement(j : Json) : ?LegacyTextElement {
    let kind = switch (field(j, "kind").chain(asText)) { case (?v) { v }; case null { return null } };
    if (kind == "paragraph") {
      switch (decodeSpans(field(j, "spans"))) {
        case (?spans) { ?#paragraph(spans) };
        case null { null };
      };
    } else if (kind == "heading") {
      let level = switch (field(j, "level").chain(asNat)) { case (?v) { v }; case null { return null } };
      switch (decodeSpans(field(j, "spans"))) {
        case (?spans) { ?#heading({ level; spans }) };
        case null { null };
      };
    } else if (kind == "bullets") {
      switch (field(j, "items").chain(asArray)) {
        case (?rows) {
          let out = List.empty<[AboutTypes.InlineSpan]>();
          for (row in rows.values()) {
            switch (decodeSpans(?row)) {
              case (?spans) { out.add(spans) };
              case null {};
            };
          };
          ?#bullets(out.toArray());
        };
        case null { null };
      };
    } else {
      null;
    };
  };

  func decodeSpans(j : ?Json) : ?[AboutTypes.InlineSpan] {
    switch (j.chain(asArray)) {
      case (?items) {
        let out = List.empty<AboutTypes.InlineSpan>();
        for (item in items.values()) {
          switch (decodeSpan(item)) {
            case (?span) { out.add(span) };
            case null {};
          };
        };
        ?out.toArray();
      };
      case null { null };
    };
  };

  func decodeSpan(j : Json) : ?AboutTypes.InlineSpan {
    let text = field(j, "text").chain(asText) ?? "";
    let bold = switch (field(j, "bold")) { case (?#bool(b)) { b }; case (_) { false } };
    let italic = switch (field(j, "italic")) { case (?#bool(b)) { b }; case (_) { false } };
    let link = field(j, "link").chain(asText);
    ?{ text; bold; italic; link };
  };

  func extractSettings(j : Json) : ?BackupTypes.SettingsRecord {
    switch (j) {
      case (#null_) { null };
      case (_) {
        let siteName = field(j, "siteName").chain(asText) ?? "";
        let defaultSort = field(j, "defaultSort").chain(asSortMode) ?? #hot;
        let maxPostLength = field(j, "maxPostLength").chain(asNat) ?? 0;
        ?{ siteName; defaultSort; maxPostLength };
      };
    };
  };

  func extractBlobArray(j : ?Json) : [Storage.ExternalBlob] {
    switch (j) {
      case (?v) {
        switch (asArray(v)) {
          case (?items) {
            let out = List.empty<Storage.ExternalBlob>();
            for (item in items.values()) {
              switch (asBlob(item)) {
                case (?b) { out.add(b) };
                case null {};
              };
            };
            out.toArray();
          };
          case null { [] };
        };
      };
      case null { [] };
    };
  };

  // ---------------------------------------------------------------------------
  // Top-level document scan
  // ---------------------------------------------------------------------------

  // The known top-level section names. A field with one of these names whose
  // value is an array is streamed element by element; every other field is
  // skipped without being materialized.
  func isSection(name : Text) : Bool {
    name == "users" or name == "posts" or name == "comments"
      or name == "postVotes" or name == "commentVotes" or name == "categories"
      or name == "ribticklers" or name == "pinnedPosts" or name == "about"
      or name == "contributors" or name == "conversations" or name == "messages";
  };

  // The per-element callback. `section` is the top-level field name; `element`
  // is one parsed array element.
  type ElementSink = (Text, Json) -> ();

  // Whether an element of the named section extracts to a record. Used by the
  // validation pass to count only records that will actually be written.
  func extracts(section : Text, element : Json) : Bool {
    if (section == "users") { switch (extractUser(element)) { case (?_) true; case null false } }
    else if (section == "posts") { switch (extractPost(element)) { case (?_) true; case null false } }
    else if (section == "comments") { switch (extractComment(element)) { case (?_) true; case null false } }
    else if (section == "postVotes") { switch (extractVote(element)) { case (?_) true; case null false } }
    else if (section == "commentVotes") { switch (extractVote(element)) { case (?_) true; case null false } }
    else if (section == "categories") { switch (extractCategory(element)) { case (?_) true; case null false } }
    else if (section == "ribticklers") { switch (extractRibTickler(element)) { case (?_) true; case null false } }
    else if (section == "pinnedPosts") { switch (extractPinnedPost(element)) { case (?_) true; case null false } }
    else if (section == "about") { switch (extractAbout(element)) { case (?_) true; case null false } }
    else if (section == "contributors") { switch (extractContributor(element)) { case (?_) true; case null false } }
    else if (section == "conversations") { switch (extractConversation(element)) { case (?_) true; case null false } }
    else if (section == "messages") { switch (extractMessage(element)) { case (?_) true; case null false } }
    else { false };
  };

  // Streams the top-level JSON object. For each known section array, parses one
  // element at a time and hands it to `onElement`; `settings` is handed to
  // `onSettings`; `version` is handed to `onVersion`; every other field is
  // skipped. Returns false on malformed input or when the depth bound is
  // exceeded. No section array is ever materialized as a whole.
  func scanTopLevel(
    chunks : List.List<Blob>,
    onElement : ElementSink,
    onSettings : (?BackupTypes.SettingsRecord) -> (),
    onVersion : (Nat) -> (),
  ) : Bool {
    let r = newReader(chunks);
    skipWs(r);
    switch (peekByte(r)) {
      case (?b) {
        if (b != 0x7B) { return false }; // must be a top-level object
        ignore readByte(r);
      };
      case null { return false };
    };

    var first = true;
    var done = false;
    var bad = false;
    while (not done and not bad) {
      skipWs(r);
      switch (peekByte(r)) {
        case null { bad := true };
        case (?b) {
          if (b == 0x7D) { // '}'
            ignore readByte(r);
            done := true;
          } else {
            if (not first) {
              if (b != 0x2C) { bad := true } else { ignore readByte(r) };
            };
            if (not bad) {
              skipWs(r);
              switch (peekByte(r)) {
                case (?q) {
                  if (q != 0x22) { bad := true } else {
                    switch (parseString(r)) {
                      case null { bad := true };
                      case (?name) {
                        skipWs(r);
                        switch (peekByte(r)) {
                          case (?c) {
                            if (c != 0x3A) { bad := true } else {
                              ignore readByte(r);
                              if (isSection(name)) {
                                if (not scanSection(r, name, onElement)) { bad := true };
                              } else if (name == "settings") {
                                skipWs(r);
                                switch (peekByte(r)) {
                                  case (?s) {
                                    if (s == 0x6E) { // 'n' -> null
                                      ignore parseNull(r);
                                      onSettings(null);
                                    } else {
                                      switch (parseValue(r)) {
                                        case (?v) { onSettings(extractSettings(v)) };
                                        case null { bad := true };
                                      };
                                    };
                                  };
                                  case null { bad := true };
                                };
                              } else if (name == "version") {
                                switch (parseValue(r)) {
                                  case (?v) {
                                    switch (asNat(v)) {
                                      case (?n) { onVersion(n) };
                                      case null {};
                                    };
                                  };
                                  case null { bad := true };
                                };
                              } else {
                                if (not skipValue(r)) { bad := true };
                              };
                            };
                          };
                          case null { bad := true };
                        };
                      };
                    };
                  };
                };
                case null { bad := true };
              };
            };
            first := false;
          };
        };
      };
    };

    if (bad) { return false };
    // Trailing whitespace is allowed; any other trailing content is malformed.
    skipWs(r);
    switch (peekByte(r)) {
      case null { true };
      case (?_) { false };
    };
  };

  // Streams one section array: `[`, then elements separated by commas, then
  // `]`. Each element is parsed and handed to `onElement` immediately, so the
  // array is never materialized as a whole.
  func scanSection(r : Reader, name : Text, onElement : ElementSink) : Bool {
    skipWs(r);
    switch (peekByte(r)) {
      case (?b) {
        if (b != 0x5B) { return false }; // '['
        ignore readByte(r);
      };
      case null { return false };
    };
    var first = true;
    var done = false;
    var bad = false;
    while (not done and not bad) {
      skipWs(r);
      switch (peekByte(r)) {
        case null { bad := true };
        case (?b) {
          if (b == 0x5D) { // ']'
            ignore readByte(r);
            done := true;
          } else {
            if (not first) {
              if (b != 0x2C) { bad := true } else { ignore readByte(r) };
            };
            if (not bad) {
              switch (parseValue(r)) {
                case (?v) { onElement(name, v) };
                case null { bad := true };
              };
            };
            first := false;
          };
        };
      };
    };
    not bad;
  };

  // ---------------------------------------------------------------------------
  // Commit
  // ---------------------------------------------------------------------------

  // Parses the staged chunks and writes every record in bounded batches. On any
  // failure the current content is left unchanged: the whole document is
  // validated (structure, version, non-emptiness) BEFORE any state is mutated,
  // and the commit pass writes one record at a time so no single message
  // materializes the whole dataset.
  public func parseAndCommit(
    chunks : List.List<Blob>,
    users : Map.Map<Principal, UserTypes.User>,
    posts : Map.Map<Nat, PostTypes.Post>,
    comments : Map.Map<Nat, PostTypes.Comment>,
    postVotes : Map.Map<(Nat, Principal), Int>,
    commentVotes : Map.Map<(Nat, Principal), Int>,
    categories : Map.Map<CategoryTypes.CategoryKey, CategoryTypes.Category>,
    tagStore : CategoryTypes.TagStore,
    ribticklers : List.List<RibTicklerTypes.RibTickler>,
    pinnedPosts : Map.Map<Principal, Nat>,
    aboutDocument : { var value : List.List<AboutTypes.AboutNode> },
    contributors : Map.Map<Principal, ContributorTypes.Contributor>,
    accessControlState : AccessControl.AccessControlState,
    settings : { var value : SettingsTypes.Settings },
    nextPostId : { var next : Nat },
    nextCommentId : { var next : Nat },
    nextRibTicklerId : { var next : Nat },
    nextTagId : { var next : Nat },
    conversations : Map.Map<Nat, MessageTypes.Conversation>,
    messages : Map.Map<Nat, MessageTypes.Message>,
    conversationByPair : Map.Map<(Principal, Principal), Nat>,
    nextConversationId : { var next : Nat },
    nextMessageId : { var next : Nat },
  ) : BackupTypes.RestoreResult {
    // Pass 1: validate the document and count its records without mutating.
    // Only records that extract successfully are counted, matching the old
    // behavior where a record missing a required field was skipped rather than
    // counted.
    var version : ?Nat = null;
    var total = 0;
    var settingsPresent = false;
    let counted = scanTopLevel(
      chunks,
      func (section, element) {
        if (extracts(section, element)) { total += 1 };
      },
      func (s) { settingsPresent := s != null },
      func (v) { version := ?v },
    );
    if (not counted) {
      return #err(#invalidJson("file is not valid JSON"));
    };
    // Version check: a missing version is tolerated (treated as the current
    // format); a present version below MIN_SUPPORTED_VERSION or above
    // FORMAT_VERSION is rejected. Version 1 (legacy block list) is accepted and
    // converted to a document on restore.
    switch (version) {
      case (?v) {
        if (v < BackupTypes.MIN_SUPPORTED_VERSION or v > BackupTypes.FORMAT_VERSION) {
          return #err(#unsupportedVersion({ found = v; supported = BackupTypes.FORMAT_VERSION; minSupported = BackupTypes.MIN_SUPPORTED_VERSION }));
        };
      };
      case null {};
    };
    if (total == 0 and not settingsPresent) {
      return #err(#emptyBackup);
    };

    // Pass 2: commit. Each element is extracted and written as it is parsed.
    var userCount = 0;
    var postCount = 0;
    var commentCount = 0;
    var postVoteCount = 0;
    var commentVoteCount = 0;
    var categoryCount = 0;
    var ribTicklerCount = 0;
    var contributorCount = 0;
    var conversationCount = 0;
    var messageCount = 0;
    var maxPostId = 0;
    var maxCommentId = 0;
    var maxRibTicklerId = 0;
    var maxTagId = 0;
    var maxConversationId = 0;
    var maxMessageId = 0;
    var settingsWritten = false;
    // About nodes are collected with their position and written in order after
    // the scan, so the restored document is sorted by `position` regardless of
    // the order the records appear in the file. A version-2 document record
    // carries the whole document in one record; a version-1 file carries one
    // record per legacy block, each converted to node(s).
    let aboutStaged = List.empty<(Nat, AboutTypes.AboutNode)>();
    // The contributor list is replaced wholesale by the file's entries, so it is
    // cleared before the scan and re-synced into the role map afterwards.
    contributors.clear();
    // The tag store is rebuilt from the file's category records. It is cleared
    // before the scan; each category's `tags` array repopulates it. A post's
    // `tagIds` are staged here and applied after the scan, because a post may
    // appear before its category in the file and its tag ids must be validated
    // against the category's restored tags.
    tagStore.clear();
    let postTagStaging = List.empty<(Nat, Text, [Nat])>();

    let committed = scanTopLevel(
      chunks,
      func (section, element) {
        if (section == "users") {
          switch (extractUser(element)) {
            case (?r) {
              users.add(r.id, { id = r.id; username = r.username; avatar = r.avatar; joinDate = r.joinDate; klout = r.klout; status = r.status; description = r.description });
              userCount += 1;
            };
            case null {};
          };
        } else if (section == "posts") {
          switch (extractPost(element)) {
            case (?r) {
              // The post is written untagged for now; its tag ids are staged
              // and applied after the scan, once every category's tags are
              // known, so a foreign or unknown tag id is dropped rather than
              // failing the restore.
              posts.add(r.id, { id = r.id; author = r.author; title = r.title; body = r.body; link = r.link; category = r.category; tagIds = []; images = toPostImages(r.images); createdAt = r.createdAt; updatedAt = r.updatedAt; status = r.status; score = r.score; commentCount = r.commentCount });
              postTagStaging.add((r.id, r.category, r.tagIds));
              if (r.id > maxPostId) { maxPostId := r.id };
              postCount += 1;
            };
            case null {};
          };
        } else if (section == "comments") {
          switch (extractComment(element)) {
            case (?r) {
              comments.add(r.id, { id = r.id; postId = r.postId; parentId = r.parentId; author = r.author; body = r.body; image = r.image; createdAt = r.createdAt; score = r.score });
              if (r.id > maxCommentId) { maxCommentId := r.id };
              commentCount += 1;
            };
            case null {};
          };
        } else if (section == "postVotes") {
          switch (extractVote(element)) {
            case (?r) { postVotes.add((r.targetId, r.voter), r.vote); postVoteCount += 1 };
            case null {};
          };
        } else if (section == "commentVotes") {
          switch (extractVote(element)) {
            case (?r) { commentVotes.add((r.targetId, r.voter), r.vote); commentVoteCount += 1 };
            case null {};
          };
        } else if (section == "categories") {
          switch (extractCategory(element)) {
            case (?r) {
              categories.add((r.parent ?? "", r.name), { name = r.name; parent = r.parent; createdAt = r.createdAt });
              // Rebuild this category's tags from the file. A tag id is
              // app-wide unique; the max id advances the tag-id counter so a
              // later tag creation never collides with a restored id.
              let restoredTags = r.tags.map(
                func (t) {
                  if (t.id > maxTagId) { maxTagId := t.id };
                  { id = t.id; name = t.name; createdAt = t.createdAt };
                }
              );
              tagStore.add(r.name, restoredTags);
              categoryCount += 1;
            };
            case null {};
          };
        } else if (section == "ribticklers") {
          switch (extractRibTickler(element)) {
            case (?r) {
              ribticklers.add({ id = r.id; image = r.image; createdAt = r.createdAt });
              if (r.id > maxRibTicklerId) { maxRibTicklerId := r.id };
              ribTicklerCount += 1;
            };
            case null {};
          };
        } else if (section == "pinnedPosts") {
          // Pinned-post references are restored alongside the other content,
          // but the restore summary keeps its pre-pin shape, so the count is
          // not reported.
          switch (extractPinnedPost(element)) {
            case (?r) { pinnedPosts.add(r.author, r.postId) };
            case null {};
          };
        } else if (section == "about") {
          switch (extractAbout(element)) {
            case (?r) {
              switch (aboutRecordToNodes(r)) {
                case (?nodes) {
                  // Each node keeps the record's position as its sort key; a
                  // legacy text block that expands to several nodes keeps them
                  // in order because the sort is stable.
                  for (node in nodes.values()) {
                    aboutStaged.add((r.position, node));
                  };
                };
                case null {};
              };
            };
            case null {};
          };
        } else if (section == "contributors") {
          switch (extractContributor(element)) {
            case (?r) {
              contributors.add(r.principal, { principal = r.principal; addedAt = r.addedAt });
              contributorCount += 1;
            };
            case null {};
          };
        } else if (section == "conversations") {
          switch (extractConversation(element)) {
            case (?r) {
              // De-duplicate by id: a repeated id overwrites the earlier record.
              conversations.add(r.id, { id = r.id; participants = r.participants; createdAt = r.createdAt; lastMessageAt = r.lastMessageAt });
              // Rebuild the pair index from the conversation's two participants
              // in canonical order, so a pair maps to exactly one thread.
              if (r.participants.size() >= 2) {
                let a = r.participants[0];
                let b = r.participants[1];
                let key = if (Principal.compare(a, b) == #less) { (a, b) } else { (b, a) };
                conversationByPair.add(key, r.id);
              };
              if (r.id > maxConversationId) { maxConversationId := r.id };
              conversationCount += 1;
            };
            case null {};
          };
        } else if (section == "messages") {
          switch (extractMessage(element)) {
            case (?r) {
              messages.add(r.id, { id = r.id; conversationId = r.conversationId; sender = r.sender; recipient = r.recipient; body = r.body; createdAt = r.createdAt });
              if (r.id > maxMessageId) { maxMessageId := r.id };
              messageCount += 1;
            };
            case null {};
          };
        };
      },
      func (s) {
        switch (s) {
          case (?r) {
            settings.value := { siteName = r.siteName; defaultSort = r.defaultSort; maxPostLength = r.maxPostLength };
            settingsWritten := true;
          };
          case null {};
        };
      },
      func (_v) {},
    );
    if (not committed) {
      // The document validated in pass 1, so a pass-2 failure is a malformed
      // document that slipped through; report it as invalid JSON.
      return #err(#invalidJson("file is not valid JSON"));
    };

    // Advance the id counters past every restored record so newly created
    // content never collides with a restored id.
    advanceCounter(nextPostId, maxPostId);
    advanceCounter(nextCommentId, maxCommentId);
    advanceCounter(nextRibTicklerId, maxRibTicklerId);
    advanceCounter(nextTagId, maxTagId);
    advanceCounter(nextConversationId, maxConversationId);
    advanceCounter(nextMessageId, maxMessageId);

    // Apply each post's staged tag ids now that every category's tags are
    // known. A tag id that does not belong to the post's category is dropped
    // (the post restores untagged for that id) rather than failing the restore.
    for ((postId, category, tagIds) in postTagStaging.values()) {
      switch (posts.get(postId)) {
        case (?post) {
          let categoryTags = tagStore.get(category) ?? [];
          let valid = tagIds.filter(
            func (tagId) { categoryTags.any(func (t) = t.id == tagId) }
          );
          posts.add(postId, { post with tagIds = valid });
        };
        case null {};
      };
    };

    // Write the About nodes in `position` order. A stable sort keeps the file
    // order for equal positions. The stored document is replaced wholesale, so
    // a restore sets the About page to exactly the file's content.
    let sortedAbout = aboutStaged.toArray().sort(
      func (a, b) = Nat.compare(a.0, b.0)
    );
    aboutDocument.value.clear();
    for ((_, node) in sortedAbout.values()) {
      aboutDocument.value.add(node);
    };

    // Re-sync the role map from the restored contributor list: each restored
    // contributor holds #admin, and any principal that is neither a canonical
    // admin nor a listed contributor loses #admin.
    ContributorsLib.syncRoleMap(contributors, accessControlState);

    #ok({
      users = userCount;
      posts = postCount;
      comments = commentCount;
      postVotes = postVoteCount;
      commentVotes = commentVoteCount;
      categories = categoryCount;
      ribticklers = ribTicklerCount;
      settings = settingsWritten;
      about = aboutDocument.value.size();
      contributors = contributorCount;
      conversations = conversationCount;
      messages = messageCount;
    });
  };

  // The backup format stores a post's images as a flat list of blobs, so a
  // restored image gets an empty caption and its list index as its position.
  func toPostImages(blobs : [Storage.ExternalBlob]) : [PostTypes.PostImage] {
    var position = 0;
    blobs.map(
      func(blob) {
        let image : PostTypes.PostImage = { blob; caption = null; position };
        position += 1;
        image;
      }
    );
  };

  // Advances a monotonic counter so it is strictly greater than the largest
  // restored id. A counter already past that value is left untouched.
  func advanceCounter(counter : { var next : Nat }, maxId : Nat) {
    if (counter.next <= maxId) {
      counter.next := maxId + 1;
    };
  };

  // ---------------------------------------------------------------------------
  // Base64
  // ---------------------------------------------------------------------------

  // Decodes a standard base64 string (with optional padding) into a Blob.
  // Returns null on malformed input. Used for the `avatar`, `images`, and
  // `image` fields when a value arrives as an already-materialized `#str`
  // (for example a small field parsed through the generic string path). Large
  // image fields are decoded incrementally by `parseBase64Blob` and never reach
  // this function.
  public func base64Decode(s : Text) : ?Blob {
    let chars = s.toArray();
    let n = chars.size();
    let out = List.empty<Nat8>();
    var acc : Nat = 0;
    var bits = 0;
    var i = 0;
    while (i < n) {
      let ch = chars[i];
      if (ch == '=') {
        i := n;
      } else {
        let v = base64Value(ch);
        if (v < 0) {
          return null;
        } else {
          acc := acc * 64 + v.toNat();
          bits += 6;
          if (bits >= 8) {
            bits -= 8;
            let byte = (acc / pow2(bits)) % 256;
            out.add(byte.toNat8());
            // Keep `acc` bounded to the still-pending low bits.
            acc := acc % pow2(bits);
          };
          i += 1;
        };
      };
    };
    ?out.toArray().toBlob();
  };

  func pow2(exp : Nat) : Nat {
    var r = 1;
    var i = 0;
    while (i < exp) { r := r * 2; i += 1 };
    r;
  };

  func base64Value(ch : Char) : Int {
    let code = ch.toNat32();
    if (code >= 65 and code <= 90) { return (code - 65).toNat().toInt() }; // A-Z
    if (code >= 97 and code <= 122) { return (code - 97 + 26).toNat().toInt() }; // a-z
    if (code >= 48 and code <= 57) { return (code - 48 + 52).toNat().toInt() }; // 0-9
    if (ch == '+') { return 62 };
    if (ch == '/') { return 63 };
    -1;
  };
};
