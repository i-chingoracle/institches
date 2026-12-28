import type { AboutDraftNode, Span } from "@/lib/about";
import { youtubeEmbedUrl } from "@/lib/about";
import type { ReactNode } from "react";

/**
 * Render the About page rich-text document. Shared by the public `/about` page
 * and the admin editor's live preview so both show exactly the same output.
 * Every node is rendered from the structured span model as React elements —
 * never `dangerouslySetInnerHTML` — so text is always escaped and links are
 * real, safe anchors.
 */

/** Only http/https links are rendered as anchors; anything else is plain text. */
function safeHref(link: string | undefined): string | null {
  if (!link) return null;
  const value = link.trim();
  return /^https?:\/\//i.test(value) ? value : null;
}

/** Render one inline span, wrapping it in bold/italic/link as needed. */
function renderSpan(span: Span, key: string): ReactNode {
  let node: ReactNode = span.text;
  if (span.italic) node = <em>{node}</em>;
  if (span.bold) node = <strong>{node}</strong>;
  const href = safeHref(span.link);
  if (href) {
    node = (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {node}
      </a>
    );
  }
  return <span key={key}>{node}</span>;
}

function renderSpans(spans: Span[], keyPrefix: string): ReactNode[] {
  return spans.map((span, index) => renderSpan(span, `${keyPrefix}-${index}`));
}

function renderNode(node: AboutDraftNode): ReactNode {
  switch (node.kind) {
    case "paragraph":
      return <p key={node.id}>{renderSpans(node.spans, node.id)}</p>;
    case "heading": {
      const Tag = node.level === 3 ? "h3" : "h2";
      return <Tag key={node.id}>{renderSpans(node.spans, node.id)}</Tag>;
    }
    case "bullets":
      return (
        <ul key={node.id}>
          {node.items.map((item, index) => {
            const itemKey = `${node.id}-li-${index}`;
            return <li key={itemKey}>{renderSpans(item, itemKey)}</li>;
          })}
        </ul>
      );
    case "image": {
      if (!node.blob) return null;
      const src = node.preview ?? node.blob.directURL;
      const caption = node.caption?.trim();
      return (
        <figure key={node.id}>
          <img
            src={src}
            alt={node.alt?.trim() || caption || "About page image"}
            loading="lazy"
          />
          {caption ? <figcaption>{caption}</figcaption> : null}
        </figure>
      );
    }
    case "video": {
      if (!node.videoId) return null;
      const title = node.title?.trim();
      return (
        <figure key={node.id}>
          <div className="about-embed">
            <iframe
              src={youtubeEmbedUrl(node.videoId)}
              title={title || "YouTube video"}
              loading="lazy"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          </div>
          {title ? <figcaption>{title}</figcaption> : null}
        </figure>
      );
    }
  }
}

export default function AboutBlocks({ nodes }: { nodes: AboutDraftNode[] }) {
  return (
    <div className="about-prose" data-ocid="about.document">
      {nodes.map((node) => renderNode(node))}
    </div>
  );
}
