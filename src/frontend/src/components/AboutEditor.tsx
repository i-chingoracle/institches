import AboutBlocks from "@/components/AboutBlocks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  aboutSaveErrorMessage,
  createNodeId,
  documentFromBackend,
  documentToBackend,
  emptyDocument,
  parseYouTubeId,
} from "@/lib/about";
import type { AboutDraftNode, Span } from "@/lib/about";
import { useGetAboutDocument, useSaveAboutDocument } from "@/lib/api";
import { fileToExternalBlob, isImageFile } from "@/lib/upload";
import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  Loader2,
  Save,
  Trash2,
  Youtube,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ReactQuill from "react-quill-new";
import "react-quill-new/dist/quill.snow.css";

/**
 * Admin-only About page editor.
 *
 * The About page is ONE continuous rich-text document. The Quill surface holds
 * every text node (paragraphs, headings, bulleted lists, bold/italic, links) in
 * order; inline images and YouTube videos are separate ordered nodes placed
 * among the text. The ordered `AboutDraftNode[]` is the source of truth: the
 * Quill HTML is parsed back into text nodes on every edit, and the media nodes
 * are spliced in at the cursor position. The live preview renders the true
 * final order.
 */

type Feedback = { kind: "success" | "error"; text: string } | null;

/** Where a newly added image/video node is inserted in the document. */
type InsertAnchor = { textIndex: number; after: boolean };

const EMPTY_SPAN: Span = { text: "", bold: false, italic: false };

const TOOLBAR = [
  ["bold", "italic"],
  [{ header: [2, 3, false] }],
  [{ list: "bullet" }],
  ["link"],
];

const QUILL_FORMATS = [
  "bold",
  "italic",
  "header",
  "list",
  "link",
  "bullet",
  "indent",
];

const QUILL_MODULES = {
  toolbar: TOOLBAR,
  history: { delay: 400, maxStack: 100, userOnly: true },
};

/* ------------------------------------------------------------------ */
/* HTML <-> text nodes                                                 */
/* ------------------------------------------------------------------ */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeHref(link: string | undefined): string | null {
  if (!link) return null;
  const value = link.trim();
  return /^https?:\/\//i.test(value) ? value : null;
}

function spansToHtml(spans: Span[]): string {
  return spans
    .map((span) => {
      let html = escapeHtml(span.text);
      if (span.italic) html = `<em>${html}</em>`;
      if (span.bold) html = `<strong>${html}</strong>`;
      const href = safeHref(span.link);
      if (href) html = `<a href="${escapeHtml(href)}">${html}</a>`;
      return html;
    })
    .join("");
}

function nodeToHtml(node: AboutDraftNode): string {
  switch (node.kind) {
    case "paragraph":
      return `<p>${spansToHtml(node.spans)}</p>`;
    case "heading":
      return `<h${node.level}>${spansToHtml(node.spans)}</h${node.level}>`;
    case "bullets":
      return `<ul>${node.items
        .map((item) => `<li>${spansToHtml(item)}</li>`)
        .join("")}</ul>`;
    default:
      return "";
  }
}

function textNodesToHtml(nodes: AboutDraftNode[]): string {
  const html = nodes.map(nodeToHtml).join("");
  return html.trim() === "" ? "<p><br></p>" : html;
}

/** Read the inline spans of one element, keeping bold/italic/link runs. */
function spansFromElement(element: Element): Span[] {
  const spans: Span[] = [];
  const walk = (node: Node, bold: boolean, italic: boolean, link?: string) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? "";
      if (text.length > 0) spans.push({ text, bold, italic, link });
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    const nextBold = bold || tag === "strong" || tag === "b";
    const nextItalic = italic || tag === "em" || tag === "i";
    const href = tag === "a" ? safeHref(el.getAttribute("href") ?? "") : null;
    const nextLink = href ?? link;
    for (const child of Array.from(el.childNodes)) {
      walk(child, nextBold, nextItalic, nextLink);
    }
  };
  for (const child of Array.from(element.childNodes)) {
    walk(child, false, false, undefined);
  }
  return spans.length > 0 ? spans : [{ ...EMPTY_SPAN }];
}

function isBlankSpans(spans: Span[]): boolean {
  return spans.every((span) => span.text.trim() === "");
}

/** Parse Quill's semantic HTML back into the ordered text nodes. */
function htmlToTextNodes(html: string): AboutDraftNode[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const nodes: AboutDraftNode[] = [];
  const push = (node: AboutDraftNode) => {
    if (node.kind === "bullets") {
      const items = node.items.filter((item) => !isBlankSpans(item));
      if (items.length > 0) nodes.push({ ...node, items });
      return;
    }
    if (node.kind === "paragraph" || node.kind === "heading") {
      if (!isBlankSpans(node.spans)) nodes.push(node);
    }
  };
  for (const el of Array.from(doc.body.children)) {
    const tag = el.tagName.toLowerCase();
    if (tag === "h2" || tag === "h3") {
      push({
        id: createNodeId(),
        kind: "heading",
        level: tag === "h3" ? 3 : 2,
        spans: spansFromElement(el),
      });
    } else if (tag === "ul" || tag === "ol") {
      push({
        id: createNodeId(),
        kind: "bullets",
        items: Array.from(el.querySelectorAll(":scope > li")).map((li) =>
          spansFromElement(li),
        ),
      });
    } else if (tag === "p" || tag === "div") {
      push({
        id: createNodeId(),
        kind: "paragraph",
        spans: spansFromElement(el),
      });
    }
  }
  return nodes;
}

/* ------------------------------------------------------------------ */
/* Document helpers                                                    */
/* ------------------------------------------------------------------ */

function isTextNode(node: AboutDraftNode): boolean {
  return (
    node.kind === "paragraph" ||
    node.kind === "heading" ||
    node.kind === "bullets"
  );
}

/** The text nodes in order, with their index in the full document. */
function textNodesWithIndex(
  nodes: AboutDraftNode[],
): { node: AboutDraftNode; index: number }[] {
  return nodes
    .map((node, index) => ({ node, index }))
    .filter(({ node }) => isTextNode(node));
}

/** Insert `node` at the anchor's text position, or at the end. */
function insertAtAnchor(
  nodes: AboutDraftNode[],
  node: AboutDraftNode,
  anchor: InsertAnchor | null,
): AboutDraftNode[] {
  const textNodes = textNodesWithIndex(nodes);
  if (!anchor || textNodes.length === 0) return [...nodes, node];
  const clamped = Math.min(Math.max(anchor.textIndex, 0), textNodes.length - 1);
  const target = textNodes[clamped].index;
  const at = anchor.after ? target + 1 : target;
  return [...nodes.slice(0, at), node, ...nodes.slice(at)];
}

function moveNode(
  nodes: AboutDraftNode[],
  id: string,
  direction: -1 | 1,
): AboutDraftNode[] {
  const index = nodes.findIndex((node) => node.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= nodes.length) return nodes;
  const next = [...nodes];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function mediaLabel(node: AboutDraftNode): string {
  if (node.kind === "image") return "Image";
  if (node.kind === "video") return "YouTube video";
  return "Text";
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export default function AboutEditor() {
  const { data, isLoading, isError, refetch } = useGetAboutDocument();
  const saveAbout = useSaveAboutDocument();

  const [nodes, setNodes] = useState<AboutDraftNode[]>(emptyDocument);
  const [html, setHtml] = useState("");
  const [anchor, setAnchor] = useState<InsertAnchor | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [videoUrl, setVideoUrl] = useState("");
  const [videoTitle, setVideoTitle] = useState("");
  const [videoError, setVideoError] = useState<string | null>(null);

  const initialized = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const quillRef = useRef<ReactQuill>(null);

  // Seed the draft from the saved document once, when the query first resolves.
  useEffect(() => {
    if (!initialized.current && data) {
      const seeded =
        data.length > 0 ? documentFromBackend(data) : emptyDocument();
      setNodes(seeded);
      setHtml(textNodesToHtml(seeded));
      initialized.current = true;
    }
  }, [data]);

  /** Remember where the cursor is so media lands in the right place. */
  const captureAnchor = () => {
    const editor = quillRef.current?.getEditor();
    if (!editor) return;
    const selection = editor.getSelection();
    if (!selection) return;
    const textNodes = textNodesWithIndex(nodes);
    if (textNodes.length === 0) {
      setAnchor(null);
      return;
    }
    const before = editor.getText(0, selection.index);
    const newlines = (before.match(/\n/g) ?? []).length;
    const after = selection.index > 0 && before.endsWith("\n");
    const textIndex = Math.min(
      Math.max(after ? newlines - 1 : newlines, 0),
      textNodes.length - 1,
    );
    setAnchor({ textIndex, after });
  };

  const handleChange = (value: string) => {
    setHtml(value);
    const textNodes = htmlToTextNodes(value);
    setNodes((current) => {
      const media = current.filter((node) => !isTextNode(node));
      return [...textNodes, ...media];
    });
  };

  const addMedia = (node: AboutDraftNode) => {
    setNodes((current) => insertAtAnchor(current, node, anchor));
  };

  const handleImagePicked = async (file: File | null) => {
    if (!file) return;
    if (!isImageFile(file)) {
      setFeedback({ kind: "error", text: "Please choose an image file." });
      return;
    }
    setFeedback(null);
    setUploading(true);
    setUploadProgress(0);
    try {
      const blob = await fileToExternalBlob(file, (pct) =>
        setUploadProgress(pct),
      );
      const node: AboutDraftNode = {
        id: createNodeId(),
        kind: "image",
        blob,
        preview: blob.directURL,
      };
      addMedia(node);
    } catch {
      setFeedback({
        kind: "error",
        text: "Could not upload the image. Please try again.",
      });
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleAddVideo = () => {
    const videoId = parseYouTubeId(videoUrl);
    if (!videoId) {
      setVideoError("That doesn't look like a valid YouTube link or id.");
      return;
    }
    setVideoError(null);
    const title = videoTitle.trim();
    const node: AboutDraftNode = {
      id: createNodeId(),
      kind: "video",
      videoId,
      title: title ? title : undefined,
    };
    addMedia(node);
    setVideoUrl("");
    setVideoTitle("");
  };

  const handleSave = () => {
    setFeedback(null);
    saveAbout.mutate(documentToBackend(nodes), {
      onSuccess: (result) => {
        if (result.__kind__ === "ok") {
          setFeedback({
            kind: "success",
            text: `About page saved (${result.ok.count.toString()} items).`,
          });
        } else {
          setFeedback({
            kind: "error",
            text: aboutSaveErrorMessage(result.err),
          });
        }
      },
      onError: (error) => {
        setFeedback({
          kind: "error",
          text:
            error instanceof Error && error.message
              ? error.message
              : "Could not save the About page.",
        });
      },
    });
  };

  if (isLoading) {
    return (
      <p
        data-ocid="admin.about.loading_state"
        className="text-muted-foreground"
      >
        Loading About content…
      </p>
    );
  }

  if (isError) {
    return (
      <div data-ocid="admin.about.error_state" className="space-y-3">
        <p className="text-destructive">Couldn't load the About content.</p>
        <Button type="button" variant="outline" onClick={() => void refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  const mediaNodes = nodes.filter((node) => !isTextNode(node));
  const busy = saveAbout.isPending || uploading;

  return (
    <div className="space-y-6">
      {feedback ? (
        <p
          data-ocid={
            feedback.kind === "success"
              ? "admin.about.success_state"
              : "admin.about.error_state"
          }
          className={`rounded-lg border px-3 py-2 text-sm ${
            feedback.kind === "success"
              ? "border-primary/30 bg-primary/5 text-primary"
              : "border-destructive/30 bg-destructive/5 text-destructive"
          }`}
        >
          {feedback.text}
        </p>
      ) : null}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label htmlFor="about-rich-editor">About page content</Label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              data-ocid="admin.about.image_input"
              onChange={(e) =>
                void handleImagePicked(e.target.files?.[0] ?? null)
              }
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-ocid="admin.about.add_image_button"
              disabled={uploading}
              onClick={() => {
                captureAnchor();
                fileInputRef.current?.click();
              }}
            >
              {uploading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <ImagePlus className="size-4" />
              )}
              Insert image
            </Button>
          </div>
        </div>

        <div
          data-ocid="admin.about.editor"
          className="about-editor overflow-hidden p-0 [&_.ql-container]:border-0 [&_.ql-editor]:min-h-[20rem] [&_.ql-editor]:font-body [&_.ql-editor]:text-base [&_.ql-toolbar]:border-0 [&_.ql-toolbar]:border-b [&_.ql-toolbar]:border-border [&_.ql-toolbar]:bg-muted/40"
        >
          <ReactQuill
            ref={quillRef}
            id="about-rich-editor"
            theme="snow"
            value={html}
            onChange={handleChange}
            onChangeSelection={captureAnchor}
            modules={QUILL_MODULES}
            formats={QUILL_FORMATS}
            placeholder="Write the About page — headings, paragraphs, lists, links and inline images."
          />
        </div>

        {uploading ? (
          <div
            data-ocid="admin.about.upload_progress"
            className="space-y-1"
            aria-live="polite"
          >
            <Progress value={uploadProgress} />
            <p className="text-xs text-muted-foreground">
              Uploading image… {uploadProgress}%
            </p>
          </div>
        ) : null}
      </div>

      <div className="rounded-xl border bg-muted/30 p-4">
        <h3 className="mb-3 font-display text-base font-semibold">
          Add a YouTube video
        </h3>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <Label htmlFor="about-video-url">YouTube link or video id</Label>
            <Input
              id="about-video-url"
              data-ocid="admin.about.video_input"
              value={videoUrl}
              placeholder="https://youtu.be/… or video id"
              onChange={(e) => {
                setVideoUrl(e.target.value);
                setVideoError(null);
              }}
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="about-video-title">Title (optional)</Label>
            <Input
              id="about-video-title"
              data-ocid="admin.about.video_title_input"
              value={videoTitle}
              placeholder="e.g. Our story"
              onChange={(e) => setVideoTitle(e.target.value)}
              className="mt-1"
            />
          </div>
          <Button
            type="button"
            data-ocid="admin.about.add_video_button"
            onClick={handleAddVideo}
            disabled={!videoUrl.trim()}
          >
            <Youtube className="size-4" /> Add video
          </Button>
        </div>
        {videoError ? (
          <p
            data-ocid="admin.about.video_error"
            className="mt-2 text-sm text-destructive"
          >
            {videoError}
          </p>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">
            Videos are placed after the paragraph where your cursor was.
          </p>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="font-display text-base font-semibold">
          Images &amp; videos in the page
        </h3>
        {mediaNodes.length === 0 ? (
          <p
            data-ocid="admin.about.media_empty_state"
            className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground"
          >
            No images or videos yet. Insert an image or add a YouTube video to
            place it among the text.
          </p>
        ) : (
          <ol data-ocid="admin.about.media_list" className="space-y-2">
            {mediaNodes.map((node, index) => (
              <li
                key={node.id}
                data-ocid={`admin.about.media.${index + 1}`}
                className="flex items-center gap-3 rounded-lg border bg-background p-3"
              >
                {node.kind === "image" && node.blob ? (
                  <img
                    src={node.preview ?? node.blob.directURL}
                    alt={node.alt?.trim() || "About image"}
                    className="h-14 w-20 shrink-0 rounded-md border object-cover"
                  />
                ) : (
                  <span className="flex h-14 w-20 shrink-0 items-center justify-center rounded-md border bg-muted text-muted-foreground">
                    <Youtube className="size-5" />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{mediaLabel(node)}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {node.kind === "video"
                      ? node.title?.trim() || node.videoId || "No video yet"
                      : node.kind === "image"
                        ? node.caption?.trim() || "Inline image"
                        : ""}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Move up"
                    data-ocid={`admin.about.media_move_up_button.${index + 1}`}
                    disabled={index === 0}
                    onClick={() =>
                      setNodes((current) => moveNode(current, node.id, -1))
                    }
                  >
                    <ArrowUp className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Move down"
                    data-ocid={`admin.about.media_move_down_button.${index + 1}`}
                    disabled={index === mediaNodes.length - 1}
                    onClick={() =>
                      setNodes((current) => moveNode(current, node.id, 1))
                    }
                  >
                    <ArrowDown className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Remove"
                    data-ocid={`admin.about.media_remove_button.${index + 1}`}
                    className="text-destructive"
                    onClick={() =>
                      setNodes((current) =>
                        current.filter((item) => item.id !== node.id),
                      )
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="flex justify-end">
        <Button
          type="button"
          data-ocid="admin.about.save_button"
          onClick={handleSave}
          disabled={busy}
        >
          {saveAbout.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Save className="size-4" />
          )}
          Save About page
        </Button>
      </div>

      <div className="rounded-xl border bg-card p-4">
        <h3 className="mb-3 font-display text-lg font-semibold">
          Live preview
        </h3>
        <div data-ocid="admin.about.preview" className="max-w-none">
          <AboutBlocks nodes={nodes} />
        </div>
      </div>
    </div>
  );
}
