import type { PostImage } from "@/lib/backend";
import { ExternalBlob } from "@caffeineai/object-storage";

/** Maximum number of images a single post may carry. */
export const MAX_POST_IMAGES = 4;

/**
 * Convert a browser `File` into an `ExternalBlob` for upload through the
 * platform object-storage gateway. Pass `file.type` and `file.name` so the
 * gateway stores the correct Content-Type and original filename.
 */
export async function fileToExternalBlob(
  file: File,
  onProgress?: (percentage: number) => void,
): Promise<ExternalBlob> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const blob = ExternalBlob.fromBytes(bytes, file.type, file.name);
  return onProgress ? blob.withUploadProgress(onProgress) : blob;
}

/** True when the file is an image (used to gate image uploads). */
export function isImageFile(file: File): boolean {
  return file.type.startsWith("image/");
}

/**
 * One image staged in an edit form before it is saved. `id` is a stable
 * identity that survives reordering (never the array index), `blob` is the
 * uploaded object, `caption` is the optional per-image caption, and `preview`
 * is a local object URL for a freshly picked file (absent for an image that
 * already belongs to the post, whose preview is `blob.directURL`).
 */
export interface StagedImage {
  id: string;
  blob: ExternalBlob;
  caption?: string;
  preview?: string;
}

/** A monotonically increasing counter backing `createStagedImageId`. */
let stagedImageCounter = 0;

/**
 * Mint a stable identity for a staged image. Prefer a caller-supplied id (for
 * example a stored blob's URL) so an existing image keeps the same identity
 * across edit sessions; otherwise fall back to a unique counter value.
 */
export function createStagedImageId(preferred?: string): string {
  if (preferred && preferred.length > 0) return preferred;
  stagedImageCounter += 1;
  return `staged-image-${stagedImageCounter}`;
}

/**
 * The preview URL for a staged image: the local object URL for a freshly
 * picked file, otherwise the stored blob's direct URL.
 */
export function stagedImagePreview(image: StagedImage): string {
  return image.preview ?? image.blob.directURL;
}

/**
 * Serialize staged images into the backend `PostImage` contract, assigning
 * `position` from the current array order so the saved order matches what the
 * author sees. An empty caption is omitted rather than sent as an empty string.
 */
export function toPostImages(images: StagedImage[]): PostImage[] {
  return images.slice(0, MAX_POST_IMAGES).map((image, index) => {
    const caption = image.caption?.trim();
    return {
      blob: image.blob,
      caption: caption ? caption : undefined,
      position: BigInt(index),
    };
  });
}

/** Maximum image file size in bytes (3 MB) for post uploads. */
export const MAX_POST_IMAGE_BYTES = 3 * 1024 * 1024;

/** Maximum image file size in bytes (2 MB) for comment uploads. */
export const MAX_COMMENT_IMAGE_BYTES = 2 * 1024 * 1024;

/** Maximum avatar file size in bytes (2 MB). */
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

/** The message shown when a picked post image exceeds the 3 MB limit. */
const POST_IMAGE_TOO_LARGE_MESSAGE =
  "That image is too large. Please choose one under 3 MB.";

/** The message shown when a picked comment image exceeds the 2 MB limit. */
const COMMENT_IMAGE_TOO_LARGE_MESSAGE =
  "That image is too large. Please choose one under 2 MB.";

/** The message shown when a picked avatar exceeds the 2 MB limit. */
const AVATAR_TOO_LARGE_MESSAGE =
  "That image is too large. Please choose one under 2 MB.";

/** The message shown when a picked file is not an image. */
const NOT_AN_IMAGE_MESSAGE =
  "Please choose an image file (PNG, JPG, GIF, or WebP).";

/**
 * Validate a post image before upload. Returns a user-facing error message
 * when the file is not an image or exceeds the 3 MB limit, or null when the
 * file is acceptable.
 */
export function isValidPostImageFile(file: File): string | null {
  if (!isImageFile(file)) {
    return NOT_AN_IMAGE_MESSAGE;
  }
  if (file.size > MAX_POST_IMAGE_BYTES) {
    return POST_IMAGE_TOO_LARGE_MESSAGE;
  }
  return null;
}

/**
 * Validate a comment image before upload. Returns a user-facing error message
 * when the file is not an image or exceeds the 2 MB limit, or null when the
 * file is acceptable.
 */
export function isValidCommentImageFile(file: File): string | null {
  if (!isImageFile(file)) {
    return NOT_AN_IMAGE_MESSAGE;
  }
  if (file.size > MAX_COMMENT_IMAGE_BYTES) {
    return COMMENT_IMAGE_TOO_LARGE_MESSAGE;
  }
  return null;
}

/**
 * Backward-compatible alias for the post image validator. Retained for call
 * sites that predate the split (e.g. the profile draft edit form); it applies
 * the 3 MB post limit.
 */
export const isValidImageFile = isValidPostImageFile;

/**
 * Validate an avatar file before upload. Returns a user-facing error message
 * when the file is not an image or exceeds the size limit, or null when the
 * file is acceptable.
 */
export function isValidAvatarFile(file: File): string | null {
  if (!isImageFile(file)) {
    return NOT_AN_IMAGE_MESSAGE;
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return AVATAR_TOO_LARGE_MESSAGE;
  }
  return null;
}
