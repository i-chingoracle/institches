import type { BackupDocument } from "@/lib/backend";

/**
 * Backup & Restore client helpers.
 *
 * The backend export returns a typed `BackupDocument` whose fields include
 * `bigint` timestamps/ids and `ExternalBlob` images. JSON cannot represent
 * either, so the document is serialized with a replacer that renders bigints as
 * decimal strings and blobs as base64 strings — the exact shapes the backend's
 * tolerant parser accepts on restore (`asInt` accepts a numeric string,
 * `asBlob` decodes base64). Principals are already serialized to their text
 * form by the candid layer.
 */

/** Chunk size for the chunked upload path: 256 KiB, matching the backend. */
export const CHUNK_SIZE_BYTES = 262144;

/**
 * Files strictly larger than this use the chunked upload path. A file at or
 * below the threshold is still sent through the same chunk endpoints as a
 * single chunk, so the routing decision is made on the real byte size.
 */
export const CHUNK_THRESHOLD_BYTES = 262144;

/** The format version this client writes for new exports. */
export const BACKUP_FORMAT_VERSION = 2n;

/**
 * Every format version this client can restore. Version 1 stored one About
 * record per block; version 2 stores the whole About document in one record.
 * Older exports must keep restoring, so both are accepted.
 */
export const SUPPORTED_BACKUP_VERSIONS: readonly bigint[] = [1n, 2n];

/** True when the file must be split into multiple chunks. */
export function requiresChunkedUpload(byteLength: number): boolean {
  return byteLength > CHUNK_THRESHOLD_BYTES;
}

/**
 * Split a byte array into sequential chunks of at most `CHUNK_SIZE_BYTES`.
 * Always returns at least one chunk (an empty file yields a single empty
 * chunk) so the upload sequence is never empty.
 */
export function chunkBytes(bytes: Uint8Array): Uint8Array[] {
  if (bytes.byteLength === 0) return [bytes];
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_SIZE_BYTES) {
    chunks.push(bytes.subarray(offset, offset + CHUNK_SIZE_BYTES));
  }
  return chunks;
}

/** Encode a byte array as a standard base64 string. */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

/**
 * Resolve the raw bytes of an `ExternalBlob`-shaped value. The candid layer may
 * deliver a plain `Uint8Array` or an `ExternalBlob` instance with an async
 * `getBytes()`; both are handled so the export never drops an image.
 */
async function blobToBytes(value: unknown): Promise<Uint8Array | null> {
  if (value instanceof Uint8Array) return value;
  if (value && typeof value === "object") {
    const candidate = value as { getBytes?: () => Promise<Uint8Array> };
    if (typeof candidate.getBytes === "function") {
      try {
        return await candidate.getBytes();
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * The text form of a `Principal`, or null when the value is not one. The candid
 * layer decodes principal fields into `Principal` objects whose `toJSON()`
 * yields `{ __principal__: "..." }`; the backend's tolerant parser expects the
 * plain text form, so principals must be converted explicitly rather than left
 * to `JSON.stringify`.
 */
function principalToText(value: unknown): string | null {
  if (value && typeof value === "object") {
    const candidate = value as { toText?: () => string };
    if (typeof candidate.toText === "function") {
      try {
        return candidate.toText();
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Serialize the exported `BackupDocument` to the JSON text written to the
 * downloadable file. Blobs are converted to base64 asynchronously first, then
 * the whole document is stringified with a bigint replacer.
 */
export async function serializeBackupDocument(
  doc: BackupDocument,
): Promise<string> {
  async function convert(value: unknown): Promise<unknown> {
    if (value instanceof Uint8Array) {
      return bytesToBase64(value);
    }
    if (value && typeof value === "object" && "getBytes" in value) {
      const bytes = await blobToBytes(value);
      return bytes ? bytesToBase64(bytes) : null;
    }
    const principal = principalToText(value);
    if (principal !== null) {
      return principal;
    }
    if (Array.isArray(value)) {
      return Promise.all(value.map((item) => convert(item)));
    }
    if (value && typeof value === "object") {
      const entries = await Promise.all(
        Object.entries(value as Record<string, unknown>).map(
          async ([k, v]) => [k, await convert(v)] as const,
        ),
      );
      return Object.fromEntries(entries);
    }
    return value;
  }

  const converted = await convert(doc);
  return JSON.stringify(
    converted,
    (_key, value) => (typeof value === "bigint" ? value.toString() : value),
    2,
  );
}

/** Build the timestamped filename for a downloaded backup. */
export function backupFilename(exportedAt: bigint): string {
  const date = new Date(Number(exportedAt / 1_000_000n));
  const stamp = Number.isNaN(date.getTime())
    ? new Date().toISOString()
    : date.toISOString();
  return `in-stitches-backup-${stamp.replace(/[:.]/g, "-")}.json`;
}

/** Trigger a browser download of a text file. */
export function downloadTextFile(filename: string, text: string): void {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/**
 * Parse and validate an uploaded backup file. Returns the parsed document on
 * success, or a user-facing error message when the file is not a plausible
 * backup. This is a client-side pre-check only; the backend performs the
 * authoritative tolerant parse and returns the specific failure reason.
 */
export function parseBackupFile(text: string): {
  document: Record<string, unknown> | null;
  error: string | null;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { document: null, error: "That file is not valid JSON." };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      document: null,
      error: "That file is not a backup document.",
    };
  }
  const doc = parsed as Record<string, unknown>;
  const version = doc.version;
  if (version !== undefined) {
    const numeric =
      typeof version === "number"
        ? version
        : typeof version === "string"
          ? Number(version)
          : Number.NaN;
    const supported = SUPPORTED_BACKUP_VERSIONS.map((v) => Number(v));
    if (!Number.isFinite(numeric) || !supported.includes(numeric)) {
      return {
        document: null,
        error: `Unsupported backup version ${String(version)}. This app restores versions ${supported.join(" and ")}.`,
      };
    }
  }
  return { document: doc, error: null };
}

/** Count the records in each section of a parsed backup document. */
export interface BackupCounts {
  users: number;
  posts: number;
  comments: number;
  postVotes: number;
  commentVotes: number;
  categories: number;
  tags: number;
  ribticklers: number;
  about: number;
  contributors: number;
  conversations: number;
  messages: number;
  settings: boolean;
}

function sectionLength(doc: Record<string, unknown>, key: string): number {
  const value = doc[key];
  return Array.isArray(value) ? value.length : 0;
}

/**
 * Count the About nodes a parsed backup will restore. A version-2 backup stores
 * the whole document in one `kind: "document"` record whose `nodes` field is a
 * JSON-encoded `[AboutNode]` array, so the count is the number of nodes in that
 * document rather than the number of records. A version-1 backup stores one
 * record per block, so its record count is used as a fallback.
 */
function aboutNodeCount(doc: Record<string, unknown>): number {
  const about = doc.about;
  if (!Array.isArray(about)) return 0;
  let total = 0;
  for (const record of about) {
    if (!record || typeof record !== "object") continue;
    const entry = record as { kind?: unknown; nodes?: unknown };
    if (entry.kind === "document" && typeof entry.nodes === "string") {
      try {
        const parsed: unknown = JSON.parse(entry.nodes);
        if (Array.isArray(parsed)) {
          total += parsed.length;
          continue;
        }
      } catch {
        // A malformed nodes payload restores nothing; fall through to count 0.
      }
      continue;
    }
    total += 1;
  }
  return total;
}

/**
 * Count the tags a parsed backup will restore. Tags live inside each category
 * record's `tags` array, so the total is the sum across categories. An older
 * backup whose categories carry no `tags` field counts as 0 rather than
 * breaking the summary.
 */
function tagCount(doc: Record<string, unknown>): number {
  const categories = doc.categories;
  if (!Array.isArray(categories)) return 0;
  let total = 0;
  for (const record of categories) {
    if (!record || typeof record !== "object") continue;
    const tags = (record as { tags?: unknown }).tags;
    if (Array.isArray(tags)) total += tags.length;
  }
  return total;
}

/** Summarise what a parsed backup will restore, for the confirmation step. */
export function summarizeBackup(doc: Record<string, unknown>): BackupCounts {
  return {
    users: sectionLength(doc, "users"),
    posts: sectionLength(doc, "posts"),
    comments: sectionLength(doc, "comments"),
    postVotes: sectionLength(doc, "postVotes"),
    commentVotes: sectionLength(doc, "commentVotes"),
    categories: sectionLength(doc, "categories"),
    tags: tagCount(doc),
    ribticklers: sectionLength(doc, "ribticklers"),
    about: aboutNodeCount(doc),
    contributors: sectionLength(doc, "contributors"),
    // Older exports predate direct messaging; a missing section counts as 0.
    conversations: sectionLength(doc, "conversations"),
    messages: sectionLength(doc, "messages"),
    settings: doc.settings !== undefined && doc.settings !== null,
  };
}

/** Total number of records a parsed backup will restore. */
export function totalBackupRecords(counts: BackupCounts): number {
  return (
    counts.users +
    counts.posts +
    counts.comments +
    counts.postVotes +
    counts.commentVotes +
    counts.categories +
    counts.tags +
    counts.ribticklers +
    counts.about +
    counts.contributors +
    counts.conversations +
    counts.messages
  );
}
