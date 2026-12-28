import CommentItem from "@/components/CommentItem";
import ErrorState from "@/components/ErrorState";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { useAddComment, useGetComments, useVoteComment } from "@/lib/api";
import type { Comment } from "@/lib/backend";
import {
  type StagedImage,
  createStagedImageId,
  fileToExternalBlob,
  isValidCommentImageFile,
  stagedImagePreview,
} from "@/lib/upload";
import {
  AlertCircle,
  ImagePlus,
  Loader2,
  MessageCircle,
  X,
} from "lucide-react";
import { useRef, useState } from "react";

interface CommentThreadProps {
  postId: bigint;
}

interface CommentImagePickerProps {
  /** The single staged image, or null when none is selected. */
  image: StagedImage | null;
  /** Replace the staged image (or clear it with null). */
  onChange: (image: StagedImage | null) => void;
  /** Prefix for deterministic `data-ocid` markers, e.g. `comment`. */
  ocidPrefix: string;
  /** Disables the controls while a submit is in flight. */
  disabled?: boolean;
  /** Reports a rejected pick (e.g. too large) so the form can show it. */
  onError?: (message: string) => void;
}

/**
 * A single-image picker for a comment form. Accepts one image at a time, shows
 * a preview with a remove action, and replaces the previous selection when a
 * new file is chosen so a comment can never carry more than one image.
 */
function CommentImagePicker({
  image,
  onChange,
  ocidPrefix,
  disabled = false,
  onError,
}: CommentImagePickerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const validationError = isValidCommentImageFile(file);
    if (validationError) {
      onError?.(validationError);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setUploading(true);
    try {
      const blob = await fileToExternalBlob(file);
      // Replace any previous selection so at most one image is ever staged.
      if (image?.preview) URL.revokeObjectURL(image.preview);
      onChange({
        id: createStagedImageId(),
        blob,
        preview: URL.createObjectURL(file),
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemove = () => {
    if (image?.preview) URL.revokeObjectURL(image.preview);
    onChange(null);
  };

  return (
    <div className="mt-2">
      {image ? (
        <div
          data-ocid={`${ocidPrefix}.image_preview`}
          className="relative inline-block"
        >
          <img
            src={stagedImagePreview(image)}
            alt="Selected attachment preview"
            className="max-h-40 rounded-xl border object-cover"
          />
          <button
            data-ocid={`${ocidPrefix}.remove_image_button`}
            type="button"
            aria-label="Remove attached image"
            onClick={handleRemove}
            disabled={disabled}
            className="absolute -right-2 -top-2 flex size-6 items-center justify-center rounded-full border bg-card text-muted-foreground card-shadow transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : (
        <label
          data-ocid={`${ocidPrefix}.upload_button`}
          aria-disabled={disabled || uploading}
          className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/20 hover:text-accent focus-within:ring-2 focus-within:ring-ring ${
            disabled || uploading
              ? "pointer-events-none opacity-50"
              : "cursor-pointer"
          }`}
        >
          {uploading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <ImagePlus className="size-4" />
          )}
          {uploading ? "Uploading…" : "Add image"}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={disabled || uploading}
            onChange={(e) => void handleFile(e.target.files)}
          />
        </label>
      )}
    </div>
  );
}

/**
 * Threaded comment section for a post. Builds a parent->children tree from the
 * flat comment list, renders a comment input at the top (login required to
 * submit), and renders the recursive CommentItem components for each root.
 * Both the root form and the reply form offer a single-image picker.
 */
export default function CommentThread({ postId }: CommentThreadProps) {
  const {
    data: comments = [],
    isLoading,
    isError,
    refetch,
  } = useGetComments(postId);
  const addComment = useAddComment();
  const voteComment = useVoteComment();
  const { isAuthenticated, login } = useAuth();

  const [body, setBody] = useState("");
  const [image, setImage] = useState<StagedImage | null>(null);
  const [replyTo, setReplyTo] = useState<bigint | null>(null);
  const [replyBody, setReplyBody] = useState("");
  const [replyImage, setReplyImage] = useState<StagedImage | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [replyError, setReplyError] = useState<string | null>(null);

  // Build the tree: parentId -> children, plus the list of root comments.
  const childrenMap = new Map<bigint, Comment[]>();
  const roots: Comment[] = [];
  for (const comment of comments) {
    if (comment.parentId !== undefined) {
      const list = childrenMap.get(comment.parentId) ?? [];
      list.push(comment);
      childrenMap.set(comment.parentId, list);
    } else {
      roots.push(comment);
    }
  }

  const handleSubmit = () => {
    if (!body.trim()) return;
    const captured = body.trim();
    const capturedImage = image;
    setBody("");
    setImage(null);
    setCommentError(null);
    addComment.mutate(
      {
        postId,
        parentId: null,
        body: captured,
        image: capturedImage?.blob ?? null,
      },
      {
        onError: (err) => {
          setCommentError(
            err instanceof Error
              ? err.message
              : "Couldn't post your comment. Please try again.",
          );
          // Restore the typed text so the user doesn't lose their work.
          setBody((current) => (current === "" ? captured : current));
          setImage((current) => current ?? capturedImage);
        },
      },
    );
  };

  const handleReplySubmit = () => {
    if (replyTo === null || !replyBody.trim()) return;
    const capturedReply = replyBody.trim();
    const capturedReplyTo = replyTo;
    const capturedImage = replyImage;
    setReplyBody("");
    setReplyImage(null);
    setReplyError(null);
    addComment.mutate(
      {
        postId,
        parentId: capturedReplyTo,
        body: capturedReply,
        image: capturedImage?.blob ?? null,
      },
      {
        onError: (err) => {
          setReplyError(
            err instanceof Error
              ? err.message
              : "Couldn't post your reply. Please try again.",
          );
          // Restore the typed text so the user doesn't lose their work.
          setReplyBody((current) => (current === "" ? capturedReply : current));
          setReplyImage((current) => current ?? capturedImage);
        },
      },
    );
  };

  const handleVote = (commentId: bigint, value: bigint) => {
    voteComment.mutate({ commentId, value });
  };

  return (
    <section data-ocid="comment_thread" className="mt-8">
      <h2 className="font-display text-xl font-semibold text-foreground">
        Comments
      </h2>

      {/* Comment input at the top of the section */}
      <div className="mt-4 rounded-2xl border bg-card p-4 card-shadow">
        {isAuthenticated ? (
          <>
            <Textarea
              data-ocid="comment.input"
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                if (commentError) setCommentError(null);
              }}
              placeholder="Share your thoughts…"
              rows={3}
              className="resize-none"
            />
            <CommentImagePicker
              image={image}
              onChange={setImage}
              ocidPrefix="comment"
              disabled={addComment.isPending}
              onError={setCommentError}
            />
            {commentError && (
              <p
                data-ocid="comment.error_state"
                className="mt-2 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span className="min-w-0-safe break-safe">{commentError}</span>
              </p>
            )}
            <div className="mt-3 flex justify-end">
              <Button
                data-ocid="comment.submit_button"
                onClick={handleSubmit}
                disabled={!body.trim() || addComment.isPending}
              >
                Post comment
              </Button>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">
              Sign in to join the conversation.
            </p>
            <Button data-ocid="comment.login_button" onClick={() => login()}>
              Sign in to comment
            </Button>
          </div>
        )}
      </div>

      {/* Reply input shown when a reply is active */}
      {replyTo !== null && (
        <div className="mt-4 rounded-2xl border border-accent/40 bg-accent/10 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium text-foreground">
              Replying to comment
            </span>
            <Button
              variant="ghost"
              size="sm"
              data-ocid="comment.cancel_reply"
              onClick={() => setReplyTo(null)}
            >
              <X className="size-4" />
              Cancel
            </Button>
          </div>
          <Textarea
            data-ocid="comment.reply_input"
            value={replyBody}
            onChange={(e) => {
              setReplyBody(e.target.value);
              if (replyError) setReplyError(null);
            }}
            placeholder="Write a reply…"
            rows={2}
            className="resize-none"
          />
          <CommentImagePicker
            image={replyImage}
            onChange={setReplyImage}
            ocidPrefix="comment.reply"
            disabled={addComment.isPending}
            onError={setReplyError}
          />
          {replyError && (
            <p
              data-ocid="comment.reply_error_state"
              className="mt-2 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0-safe break-safe">{replyError}</span>
            </p>
          )}
          <div className="mt-3 flex justify-end">
            <Button
              data-ocid="comment.reply_submit_button"
              onClick={handleReplySubmit}
              disabled={!replyBody.trim() || addComment.isPending}
            >
              Reply
            </Button>
          </div>
        </div>
      )}

      {/* Comment list */}
      {isError ? (
        <div className="mt-6">
          <ErrorState
            dataOcid="comment.error_state"
            title="Couldn't load comments"
            description="We hit a snag fetching the conversation. Please try again."
            onRetry={() => void refetch()}
          />
        </div>
      ) : isLoading ? (
        <div data-ocid="comment.loading_state" className="mt-6 space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      ) : roots.length === 0 ? (
        <div
          data-ocid="comment.empty_state"
          className="mt-6 rounded-2xl border border-dashed bg-card p-8 text-center"
        >
          <MessageCircle className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-2 font-medium text-foreground">No comments yet</p>
          <p className="text-sm text-muted-foreground">
            Be the first to share your thoughts.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {roots.map((comment) => (
            <CommentItem
              key={comment.id.toString()}
              comment={comment}
              childrenMap={childrenMap}
              depth={0}
              onReply={(id) => setReplyTo(id)}
              onVote={handleVote}
            />
          ))}
        </div>
      )}
    </section>
  );
}
