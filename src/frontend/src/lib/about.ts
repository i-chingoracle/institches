import type {
  AboutDocument,
  AboutNode,
  AboutSaveError,
  ExternalBlob,
  InlineSpan,
} from "@/lib/backend";

/**
 * About page helpers.
 *
 * The backend stores the About page as one continuous rich-text document: an
 * ordered `AboutNode[]` where each node is a paragraph, a heading, a bulleted
 * list, an inline image or a YouTube video. The editor works on a mutable draft
 * model (`AboutDraftNode`) that carries a stable id so reordering never
 * re-keys React nodes, then converts back to the backend contract on save.
 */

/** A single inline run of text with optional bold/italic/link formatting. */
export interface Span {
  text: string;
  bold: boolean;
  italic: boolean;
  link?: string;
}

/** A node in the editor's draft model, with a stable identity. */
export type AboutDraftNode =
  | { id: string; kind: "paragraph"; spans: Span[] }
  | { id: string; kind: "heading"; level: 2 | 3; spans: Span[] }
  | { id: string; kind: "bullets"; items: Span[][] }
  | {
      id: string;
      kind: "image";
      blob?: ExternalBlob;
      caption?: string;
      alt?: string;
      preview?: string;
    }
  | { id: string; kind: "video"; videoId: string; title?: string };

let draftCounter = 0;

/** Mint a stable identity for a draft node. */
export function createNodeId(): string {
  draftCounter += 1;
  return `about-node-${draftCounter}`;
}

/** A fresh, empty paragraph node. */
export function emptyParagraph(): AboutDraftNode {
  return {
    id: createNodeId(),
    kind: "paragraph",
    spans: [{ text: "", bold: false, italic: false }],
  };
}

/** A fresh paragraph node (alias kept for callers that build a document). */
export function createParagraphNode(): AboutDraftNode {
  return emptyParagraph();
}

/** A fresh heading node at the given level. */
export function createHeadingNode(level: 2 | 3 = 2): AboutDraftNode {
  return {
    id: createNodeId(),
    kind: "heading",
    level,
    spans: [{ text: "", bold: false, italic: false }],
  };
}

/** A fresh bulleted-list node with one empty item. */
export function createBulletsNode(): AboutDraftNode {
  return {
    id: createNodeId(),
    kind: "bullets",
    items: [[{ text: "", bold: false, italic: false }]],
  };
}

/** A fresh image node with no blob yet. */
export function createImageNode(): AboutDraftNode {
  return { id: createNodeId(), kind: "image" };
}

/** A fresh video node with no id yet. */
export function createVideoNode(): AboutDraftNode {
  return { id: createNodeId(), kind: "video", videoId: "" };
}

/** A fresh, empty document: one empty paragraph. */
export function emptyDocument(): AboutDraftNode[] {
  return [emptyParagraph()];
}

/* ------------------------------------------------------------------ */
/* Backend <-> draft conversion                                        */
/* ------------------------------------------------------------------ */

function spanFromBackend(span: InlineSpan): Span {
  return {
    text: span.text,
    bold: span.bold,
    italic: span.italic,
    link: span.link,
  };
}

function spanToBackend(span: Span): InlineSpan {
  const link = span.link?.trim();
  return {
    text: span.text,
    bold: span.bold,
    italic: span.italic,
    link: link ? link : undefined,
  };
}

function nodeFromBackend(node: AboutNode): AboutDraftNode {
  switch (node.__kind__) {
    case "paragraph":
      return {
        id: createNodeId(),
        kind: "paragraph",
        spans: node.paragraph.map(spanFromBackend),
      };
    case "heading":
      return {
        id: createNodeId(),
        kind: "heading",
        level: node.heading.level === 3n ? 3 : 2,
        spans: node.heading.spans.map(spanFromBackend),
      };
    case "bullets":
      return {
        id: createNodeId(),
        kind: "bullets",
        items: node.bullets.map((item) => item.map(spanFromBackend)),
      };
    case "image":
      return {
        id: createNodeId(),
        kind: "image",
        blob: node.image.blob,
        caption: node.image.caption,
        alt: node.image.alt,
      };
    case "video":
      return {
        id: createNodeId(),
        kind: "video",
        videoId: node.video.videoId,
        title: node.video.title,
      };
  }
}

/** Convert the saved backend document into the editor's draft model. */
export function documentFromBackend(nodes: AboutDocument): AboutDraftNode[] {
  return nodes.map(nodeFromBackend);
}

function nodeToBackend(node: AboutDraftNode): AboutNode | null {
  switch (node.kind) {
    case "paragraph":
      return {
        __kind__: "paragraph",
        paragraph: node.spans.map(spanToBackend),
      };
    case "heading":
      return {
        __kind__: "heading",
        heading: {
          level: BigInt(node.level),
          spans: node.spans.map(spanToBackend),
        },
      };
    case "bullets":
      return {
        __kind__: "bullets",
        bullets: node.items.map((item) => item.map(spanToBackend)),
      };
    case "image": {
      if (!node.blob) return null;
      const caption = node.caption?.trim();
      const alt = node.alt?.trim();
      return {
        __kind__: "image",
        image: {
          blob: node.blob,
          caption: caption ? caption : undefined,
          alt: alt ? alt : undefined,
        },
      };
    }
    case "video": {
      const videoId = node.videoId.trim();
      if (!videoId) return null;
      const title = node.title?.trim();
      return {
        __kind__: "video",
        video: { videoId, title: title ? title : undefined },
      };
    }
  }
}

/**
 * Convert the editor's draft nodes into the backend `AboutDocument`. Empty
 * paragraphs/headings/bullets are dropped so a blank line never reaches the
 * backend, and an image without a blob or a video without an id is skipped.
 */
export function documentToBackend(nodes: AboutDraftNode[]): AboutDocument {
  const result: AboutDocument = [];
  for (const node of nodes) {
    if (isNodeEmpty(node)) continue;
    const converted = nodeToBackend(node);
    if (converted) result.push(converted);
  }
  return result;
}

function isNodeEmpty(node: AboutDraftNode): boolean {
  switch (node.kind) {
    case "paragraph":
    case "heading":
      return node.spans.every((span) => span.text.trim() === "");
    case "bullets":
      return node.items.every((item) =>
        item.every((span) => span.text.trim() === ""),
      );
    case "image":
      return !node.blob;
    case "video":
      return node.videoId.trim() === "";
  }
}

/* ------------------------------------------------------------------ */
/* YouTube                                                             */
/* ------------------------------------------------------------------ */

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

/**
 * Normalise a YouTube URL or bare id into an 11-character video id. Accepts
 * `youtube.com/watch?v=…`, `youtu.be/…`, `youtube.com/embed/…`,
 * `youtube.com/shorts/…`, `youtube.com/live/…`, with or without a scheme, and a
 * bare id. Returns an empty string when the input cannot be resolved.
 */
export function parseYouTubeId(input: string): string {
  const value = input.trim();
  if (value === "") return "";
  if (YOUTUBE_ID.test(value)) return value;

  let url: URL;
  try {
    url = new URL(value.includes("://") ? value : `https://${value}`);
  } catch {
    return "";
  }
  const host = url.hostname.replace(/^www\./, "").replace(/^m\./, "");
  if (host === "youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
    return YOUTUBE_ID.test(id) ? id : "";
  }
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const v = url.searchParams.get("v");
    if (v && YOUTUBE_ID.test(v)) return v;
    const parts = url.pathname.split("/").filter(Boolean);
    if (
      parts.length >= 2 &&
      ["embed", "shorts", "v", "live"].includes(parts[0])
    ) {
      const id = parts[1];
      return YOUTUBE_ID.test(id) ? id : "";
    }
  }
  return "";
}

/** The embed URL for a YouTube video id. */
export function youtubeEmbedUrl(videoId: string): string {
  return `https://www.youtube.com/embed/${videoId}`;
}

/* ------------------------------------------------------------------ */
/* Save error messages                                                 */
/* ------------------------------------------------------------------ */

/** A user-facing message for a typed backend save rejection. */
export function aboutSaveErrorMessage(error: AboutSaveError): string {
  switch (error.__kind__) {
    case "emptyImageBlob":
      return `Item ${Number(error.emptyImageBlob.index) + 1} has no image. Upload an image or remove it.`;
    case "spanTooLong":
      return `Item ${Number(error.spanTooLong.index) + 1} has text that is too long (${error.spanTooLong.length.toString()} of ${error.spanTooLong.max.toString()} characters).`;
    case "invalidLink":
      return `Item ${Number(error.invalidLink.index) + 1} has an invalid link: ${error.invalidLink.url}. Links must start with http:// or https://.`;
    case "invalidVideoId":
      return `Item ${Number(error.invalidVideoId.index) + 1} has an invalid YouTube video id: ${error.invalidVideoId.videoId}.`;
    case "tooManyNodes":
      return `Too many items (${error.tooManyNodes.count.toString()} of ${error.tooManyNodes.max.toString()}). Remove some content and try again.`;
    case "invalidHeadingLevel":
      return `Item ${Number(error.invalidHeadingLevel.index) + 1} has an invalid heading level.`;
    case "captionTooLong":
      return `Item ${Number(error.captionTooLong.index) + 1} has a caption that is too long (${error.captionTooLong.length.toString()} of ${error.captionTooLong.max.toString()} characters).`;
  }
}
