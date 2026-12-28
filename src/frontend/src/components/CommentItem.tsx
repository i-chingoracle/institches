import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import {
  useDeleteOwnComment,
  useGetUserProfile,
  useUpdateComment,
} from "@/lib/api";
import type { Comment } from "@/lib/backend";
import { formatRelativeTime, formatStitcherName } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  MessageCircle,
  Pencil,
  Trash2,
} from "lucide-react";
import { useState } from "react";

interface CommentItemProps {
  comment: Comment;
  childrenMap: Map<bigint, Comment[]>;
  depth: number;
  onReply: (parentId: bigint) => void;
  onVote: (commentId: bigint, value: bigint) => void;
}

/**
 * A single comment in a threaded discussion. Renders the author, relative
 * time, body, vote arrows, and a reply button, then recursively renders any
 * nested replies indented beneath it. When the signed-in user is the comment
 * author, Edit and Delete controls appear: Edit swaps the body into an inline
 * textarea (saved via useUpdateComment) and Delete requires confirmation
 * before removing the comment and its replies (useDeleteOwnComment).
 */
export default function CommentItem({
  comment,
  childrenMap,
  depth,
  onReply,
  onVote,
}: CommentItemProps) {
  const { data: author } = useGetUserProfile(comment.author);
  const { identity } = useAuth();
  const updateComment = useUpdateComment();
  const deleteComment = useDeleteOwnComment();
  const [vote, setVote] = useState<1 | -1 | 0>(0);
  const [editing, setEditing] = useState(false);
  const [editBody, setEditBody] = useState("");
  const [voteError, setVoteError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isAuthor =
    identity?.getPrincipal().toString() === comment.author.toString();

  const handleVote = (value: 1 | -1) => {
    const next = vote === value ? 0 : value;
    setVote(next);
    setVoteError(null);
    onVote(comment.id, BigInt(next));
  };

  const startEdit = () => {
    setEditBody(comment.body);
    setEditError(null);
    setEditing(true);
  };

  const handleSaveEdit = () => {
    const trimmed = editBody.trim();
    if (!trimmed) return;
    const captured = trimmed;
    setEditError(null);
    updateComment.mutate(
      { commentId: comment.id, body: captured },
      {
        onSuccess: () => setEditing(false),
        onError: (err) => {
          setEditError(
            err instanceof Error
              ? err.message
              : "Couldn't save your edit. Please try again.",
          );
          // Keep the edited text so the user doesn't lose their work.
          setEditBody((current) => (current === "" ? captured : current));
        },
      },
    );
  };

  const handleDelete = () => {
    setDeleteError(null);
    deleteComment.mutate(comment.id, {
      onError: (err) =>
        setDeleteError(
          err instanceof Error
            ? err.message
            : "Couldn't delete this comment. Please try again.",
        ),
    });
  };

  const authorName = author?.username ?? comment.author.toString().slice(0, 8);
  const displayName = formatStitcherName(authorName);
  const replies = childrenMap.get(comment.id) ?? [];

  return (
    <div
      data-ocid="comment_item"
      className={cn(
        "flex gap-3",
        depth > 0 && "ml-6 border-l-2 border-border pl-4",
      )}
    >
      <div className="flex flex-col items-center gap-0.5 pt-1">
        <button
          data-ocid="comment.vote_up"
          type="button"
          aria-label="Upvote comment"
          onClick={() => handleVote(1)}
          className={cn(
            "flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent/20 hover:text-accent",
            vote === 1 && "bg-accent/20 text-accent",
          )}
        >
          <ChevronUp className="size-5" />
        </button>
        <span
          data-ocid="comment.score"
          className="min-w-6 text-center text-sm font-semibold tabular-nums text-foreground"
        >
          {comment.score.toString()}
        </span>
        <button
          data-ocid="comment.vote_down"
          type="button"
          aria-label="Downvote comment"
          onClick={() => handleVote(-1)}
          className={cn(
            "flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent/20 hover:text-accent",
            vote === -1 && "bg-accent/20 text-accent",
          )}
        >
          <ChevronDown className="size-5" />
        </button>
      </div>

      <div className="min-w-0 flex-1">
        {voteError && (
          <p
            data-ocid="comment.vote_error_state"
            className="mb-2 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0-safe break-safe">{voteError}</span>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          <Link
            to="/user/$username"
            params={{ username: authorName }}
            search={{}}
            className="font-semibold text-primary hover:underline"
          >
            {displayName}
          </Link>
          <span className="text-muted-foreground">
            {formatRelativeTime(comment.createdAt)}
          </span>
        </div>

        {editing ? (
          <div className="mt-1 space-y-2">
            <Textarea
              data-ocid="comment.edit_input"
              value={editBody}
              onChange={(e) => {
                setEditBody(e.target.value);
                if (editError) setEditError(null);
              }}
              rows={3}
              className="resize-none"
            />
            {editError && (
              <p
                data-ocid="comment.edit_error_state"
                className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span className="min-w-0-safe break-safe">{editError}</span>
              </p>
            )}
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                data-ocid="comment.save_button"
                onClick={handleSaveEdit}
                disabled={!editBody.trim() || updateComment.isPending}
              >
                {updateComment.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Check className="size-4" />
                )}
                Save
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                data-ocid="comment.cancel_edit_button"
                onClick={() => setEditing(false)}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <p className="mt-1 whitespace-pre-wrap break-words text-foreground">
            {comment.body}
          </p>
        )}

        {comment.image && (
          <figure data-ocid="comment.image" className="mt-2 max-w-sm">
            <img
              src={comment.image.directURL}
              alt={`Attached by ${displayName}`}
              className="w-full rounded-xl border object-cover"
            />
          </figure>
        )}

        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          <button
            data-ocid="comment.reply_button"
            type="button"
            onClick={() => onReply(comment.id)}
            className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-medium text-primary transition-colors hover:bg-accent/20 hover:text-accent"
          >
            <MessageCircle className="size-4" />
            Reply
          </button>

          {isAuthor && (
            <>
              <button
                data-ocid="comment.edit_button"
                type="button"
                onClick={startEdit}
                className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/20 hover:text-accent"
              >
                <Pencil className="size-4" />
                Edit
              </button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <button
                    data-ocid="comment.delete_button"
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                    Delete
                  </button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete comment?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This will permanently remove this comment and its replies.
                      This action cannot be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel data-ocid="comment.cancel_delete_button">
                      Cancel
                    </AlertDialogCancel>
                    <AlertDialogAction
                      data-ocid="comment.confirm_delete_button"
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      onClick={handleDelete}
                    >
                      Delete
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>
          )}
        </div>

        {deleteError && (
          <p
            data-ocid="comment.delete_error_state"
            className="mt-2 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0-safe break-safe">{deleteError}</span>
          </p>
        )}

        {replies.length > 0 && (
          <div className="mt-3 space-y-3">
            {replies.map((child) => (
              <CommentItem
                key={child.id.toString()}
                comment={child}
                childrenMap={childrenMap}
                depth={depth + 1}
                onReply={onReply}
                onVote={onVote}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
