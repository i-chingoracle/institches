import Storage "mo:caffeineai-object-storage/Storage";

// About page domain types.
//
// The About page is ONE continuous rich-text document: an ordered sequence of
// document nodes. Each node is exactly one of:
//   - a paragraph (`#paragraph`), a heading (`#heading`), or a bulleted list
//     (`#bullets`), each carrying safe structured inline spans (never raw
//     HTML), so the frontend renders `<strong>`/`<em>`/`<a>` from typed data
//     without dangerouslySetInnerHTML;
//   - an inline image (`#image`), an object-storage reference plus optional
//     caption/alt text, placed at its position among the text — never raw
//     bytes, because the public read reply is bounded by the 3 MB canister
//     reply limit;
//   - a YouTube video embed (`#video`), the validated video id plus an optional
//     title, placed at its position among the text and played inline on the
//     public page.
//
// The whole document is replaced atomically by the admin-only save endpoint.
module {
  // ---------------------------------------------------------------------------
  // Inline content: a safe, structured inline model
  // ---------------------------------------------------------------------------
  //
  // Supported inline formatting (exactly this, nothing else):
  //   - bold, italic (flags on a span)
  //   - http/https links (a span carrying a validated URL)
  //
  // Inline content is a flat list of spans; a span is plain text or a link.
  // Bold/italic are flags on a span, so the frontend renders formatting from
  // typed data and never parses or injects HTML.

  // One inline span. `text` is the literal text; `bold`/`italic` are style
  // flags; `link` is an optional validated http/https URL. A span with a link
  // renders as an anchor; a span without one renders as styled text.
  public type InlineSpan = {
    text : Text;
    bold : Bool;
    italic : Bool;
    link : ?Text;
  };

  // ---------------------------------------------------------------------------
  // Document nodes
  // ---------------------------------------------------------------------------

  // A heading node. `level` is 1..3; the save endpoint rejects any other level.
  public type HeadingNode = {
    level : Nat;
    spans : [InlineSpan];
  };

  // An inline image node: an object-storage reference plus optional caption and
  // alt text. The blob is referenced by hash, never inlined as bytes.
  public type ImageNode = {
    blob : Storage.ExternalBlob;
    caption : ?Text;
    alt : ?Text;
  };

  // A YouTube video embed node: the validated 11-character video id plus an
  // optional title shown above the player.
  public type VideoNode = {
    videoId : Text;
    title : ?Text;
  };

  // One node in the ordered About document. The variant tag is the node kind;
  // the ordered list of nodes is the page. Paragraphs, headings and bulleted
  // lists carry inline spans; images and videos are placed among them at their
  // saved position.
  public type AboutNode = {
    #paragraph : [InlineSpan];
    #heading : HeadingNode;
    #bullets : [[InlineSpan]];
    #image : ImageNode;
    #video : VideoNode;
  };

  // The complete About document: an ordered sequence of nodes. The whole
  // document is replaced atomically by the admin-only save endpoint.
  public type AboutDocument = [AboutNode];

  // ---------------------------------------------------------------------------
  // Validation limits and errors
  // ---------------------------------------------------------------------------

  // The maximum number of nodes a save may contain.
  public let MAX_NODES : Nat = 200;
  // The maximum length of a single inline span's text.
  public let MAX_SPAN_TEXT : Nat = 4000;
  // The maximum length of an image caption or alt text.
  public let MAX_CAPTION : Nat = 500;
  // The maximum length of a video title.
  public let MAX_VIDEO_TITLE : Nat = 200;
  // The maximum heading level (headings are 1..MAX_HEADING_LEVEL).
  public let MAX_HEADING_LEVEL : Nat = 3;

  // The specific reason a save was rejected. The frontend shows the matching
  // message; a generic error is never returned. A non-admin caller is refused
  // with a trap (mirroring requireBackupAdmin), not one of these variants.
  public type AboutSaveError = {
    #tooManyNodes : { count : Nat; max : Nat };
    #spanTooLong : { index : Nat; length : Nat; max : Nat };
    #captionTooLong : { index : Nat; length : Nat; max : Nat };
    #invalidLink : { index : Nat; url : Text };
    #invalidHeadingLevel : { index : Nat; level : Nat };
    #invalidVideoId : { index : Nat; videoId : Text };
    #emptyImageBlob : { index : Nat };
  };

  // The result of a save. `#ok` carries the stored node count; `#err` carries
  // the specific rejection reason.
  public type AboutSaveResult = {
    #ok : { count : Nat };
    #err : AboutSaveError;
  };
};
