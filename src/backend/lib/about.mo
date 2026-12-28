import List "mo:core/List";
import Text "mo:core/Text";
import AboutTypes "../types/about";

// About page domain logic.
//
// The About page is ONE continuous rich-text document: an ordered sequence of
// `AboutNode`s. `getDocument` returns the stored document for the public read
// endpoint. `replaceDocument` validates a candidate document and, when valid,
// atomically replaces the stored one. Validation enforces: node count cap,
// span text length cap, caption/alt/title length caps, only http/https link
// targets, only well-formed YouTube ids, heading levels in 1..MAX_HEADING_LEVEL,
// and non-empty image blob references.
//
// Validation never traps on user input: every rejection is returned as a typed
// `AboutSaveError` variant, and the stored document is left untouched on a
// rejected save.
module {
  // Returns the stored ordered document.
  public func getDocument(aboutDocument : { var value : List.List<AboutTypes.AboutNode> }) : AboutTypes.AboutDocument {
    aboutDocument.value.toArray();
  };

  // Validates and atomically replaces the stored document. On a rejected save
  // the stored document is left unchanged and the specific reason is returned.
  public func replaceDocument(
    aboutDocument : { var value : List.List<AboutTypes.AboutNode> },
    nodes : AboutTypes.AboutDocument,
  ) : AboutTypes.AboutSaveResult {
    switch (validate(nodes)) {
      case (#err(e)) { #err(e) };
      case (#ok) {
        // Atomic replace: clear then re-add the validated nodes in order. The
        // whole document is validated above before any mutation, so a rejected
        // save never partially rewrites the stored document.
        aboutDocument.value.clear();
        for (node in nodes.values()) {
          aboutDocument.value.add(node);
        };
        #ok({ count = aboutDocument.value.size() });
      };
    };
  };

  // Validates the whole candidate document. Returns the first rejection reason,
  // or `#ok` when every node is valid.
  func validate(nodes : AboutTypes.AboutDocument) : { #ok; #err : AboutTypes.AboutSaveError } {
    if (nodes.size() > AboutTypes.MAX_NODES) {
      return #err(#tooManyNodes({ count = nodes.size(); max = AboutTypes.MAX_NODES }));
    };
    var i = 0;
    while (i < nodes.size()) {
      switch (validateNode(i, nodes[i])) {
        case (#err(e)) { return #err(e) };
        case (#ok) {};
      };
      i += 1;
    };
    #ok;
  };

  func validateNode(index : Nat, node : AboutTypes.AboutNode) : { #ok; #err : AboutTypes.AboutSaveError } {
    switch (node) {
      case (#paragraph(spans)) { validateSpans(index, spans) };
      case (#heading(h)) {
        if (h.level < 1 or h.level > AboutTypes.MAX_HEADING_LEVEL) {
          return #err(#invalidHeadingLevel({ index; level = h.level }));
        };
        validateSpans(index, h.spans);
      };
      case (#bullets(items)) {
        for (spans in items.values()) {
          switch (validateSpans(index, spans)) {
            case (#err(e)) { return #err(e) };
            case (#ok) {};
          };
        };
        #ok;
      };
      case (#image(img)) { validateImage(index, img) };
      case (#video(vid)) { validateVideo(index, vid) };
    };
  };

  func validateSpans(index : Nat, spans : [AboutTypes.InlineSpan]) : { #ok; #err : AboutTypes.AboutSaveError } {
    for (span in spans.values()) {
      let length = span.text.size();
      if (length > AboutTypes.MAX_SPAN_TEXT) {
        return #err(#spanTooLong({ index; length; max = AboutTypes.MAX_SPAN_TEXT }));
      };
      switch (span.link) {
        case (?url) {
          if (not isHttpUrl(url)) {
            return #err(#invalidLink({ index; url }));
          };
        };
        case null {};
      };
    };
    #ok;
  };

  func validateImage(index : Nat, img : AboutTypes.ImageNode) : { #ok; #err : AboutTypes.AboutSaveError } {
    if (img.blob.size() == 0) {
      return #err(#emptyImageBlob({ index }));
    };
    switch (img.caption) {
      case (?c) {
        let length = c.size();
        if (length > AboutTypes.MAX_CAPTION) {
          return #err(#captionTooLong({ index; length; max = AboutTypes.MAX_CAPTION }));
        };
      };
      case null {};
    };
    switch (img.alt) {
      case (?a) {
        let length = a.size();
        if (length > AboutTypes.MAX_CAPTION) {
          return #err(#captionTooLong({ index; length; max = AboutTypes.MAX_CAPTION }));
        };
      };
      case null {};
    };
    #ok;
  };

  func validateVideo(index : Nat, vid : AboutTypes.VideoNode) : { #ok; #err : AboutTypes.AboutSaveError } {
    if (not isYouTubeId(vid.videoId)) {
      return #err(#invalidVideoId({ index; videoId = vid.videoId }));
    };
    switch (vid.title) {
      case (?t) {
        let length = t.size();
        if (length > AboutTypes.MAX_VIDEO_TITLE) {
          return #err(#captionTooLong({ index; length; max = AboutTypes.MAX_VIDEO_TITLE }));
        };
      };
      case null {};
    };
    #ok;
  };

  // A link target must be an absolute http:// or https:// URL. The scheme is
  // matched case-insensitively; the remainder must be non-empty.
  func isHttpUrl(url : Text) : Bool {
    let lower = url.toLower();
    if (lower.startsWith(#text "https://")) {
      return url.size() > 8;
    };
    if (lower.startsWith(#text "http://")) {
      return url.size() > 7;
    };
    false;
  };

  // A YouTube video id is exactly 11 characters from the URL-safe id alphabet
  // (A-Z, a-z, 0-9, '-', '_').
  func isYouTubeId(id : Text) : Bool {
    let chars = id.toArray();
    if (chars.size() != 11) { return false };
    for (ch in chars.values()) {
      let code = ch.toNat32();
      let ok = (code >= 65 and code <= 90) // A-Z
        or (code >= 97 and code <= 122) // a-z
        or (code >= 48 and code <= 57) // 0-9
        or ch == '-' or ch == '_';
      if (not ok) { return false };
    };
    true;
  };
};
