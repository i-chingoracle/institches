import AboutEditor from "@/components/AboutEditor";
import ErrorState from "@/components/ErrorState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth, useIsAdmin } from "@/hooks/useAuth";
import {
  useAddContributor,
  useAddRibTickler,
  useBanUser,
  useBeginRestore,
  useClaimAdmin,
  useCommitRestore,
  useCreateCategory,
  useCreateTag,
  useDeleteCategory,
  useDeleteComment,
  useDeletePost,
  useDeleteRibTickler,
  useDeleteTag,
  useExportBackup,
  useGetSettings,
  useIsAdminClaimUsed,
  useListAllComments,
  useListAllPosts,
  useListAllTags,
  useListCategories,
  useListContributors,
  useListRibTicklers,
  useListUsers,
  useReactivateUser,
  useRemoveContributor,
  useRenameCategory,
  useRenameTag,
  useResetAdminAssignment,
  useSuspendUser,
  useUpdateSettings,
  useUploadChunk,
} from "@/lib/api";
import { SortMode } from "@/lib/backend";
import type {
  Category,
  Contributor,
  ContributorError,
  RestoreError,
  RestoreSummary,
  Settings,
  Tag,
  User,
  UserStatus,
} from "@/lib/backend";
import {
  backupFilename,
  chunkBytes,
  downloadTextFile,
  parseBackupFile,
  requiresChunkedUpload,
  serializeBackupDocument,
  summarizeBackup,
  totalBackupRecords,
} from "@/lib/backup";
import type { BackupCounts } from "@/lib/backup";
import { tagsByCategoryMap } from "@/lib/categories";
import { fileToExternalBlob, isImageFile } from "@/lib/upload";
import { Link } from "@tanstack/react-router";
import {
  ArrowDownWideNarrow,
  ArrowUpWideNarrow,
  DatabaseBackup,
  Download,
  Hash,
  Loader2,
  LogIn,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

const formatDate = (ns: bigint) =>
  new Date(Number(ns / 1000000n)).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

/** Date and time, for the most-recent-export timestamp. */
const formatDateTime = (ns: bigint) =>
  new Date(Number(ns / 1000000n)).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Human-readable byte size, e.g. "1.5 MB". */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}

const statusVariant: Record<
  UserStatus,
  "default" | "secondary" | "destructive"
> = {
  active: "default",
  suspended: "secondary",
  banned: "destructive",
};

type CommentSort = "post" | "score" | "date" | "posted";

const COMMENT_SORTS: {
  value: CommentSort;
  label: string;
  icon: typeof Hash;
  ariaLabel?: string;
}[] = [
  { value: "post", label: "Post", icon: Hash },
  { value: "score", label: "Score", icon: Star },
  { value: "date", label: "Date", icon: ArrowDownWideNarrow },
  {
    value: "posted",
    label: "Posted",
    icon: ArrowDownWideNarrow,
    ariaLabel: "newest posted",
  },
];

type PostSort = "posted";

const POST_SORTS: {
  value: PostSort;
  label: string;
  icon: typeof Hash;
}[] = [{ value: "posted", label: "Posted", icon: ArrowDownWideNarrow }];

type UserSort = "status" | "klout" | "joined";

const USER_SORTS: {
  value: UserSort;
  label: string;
  icon: typeof Hash;
}[] = [
  { value: "status", label: "Status", icon: ShieldCheck },
  { value: "klout", label: "Klout", icon: Star },
  { value: "joined", label: "Joined", icon: ArrowDownWideNarrow },
];

function InlineMessage({
  kind,
  children,
}: {
  kind: "success" | "error";
  children: React.ReactNode;
}) {
  return (
    <p
      data-ocid={kind === "success" ? "success_state" : "error_state"}
      className={`rounded-lg border px-3 py-2 text-sm ${
        kind === "success"
          ? "border-primary/30 bg-primary/5 text-primary"
          : "border-destructive/30 bg-destructive/5 text-destructive"
      }`}
    >
      {children}
    </p>
  );
}

/** Human-readable fallback for a failed mutation. */
function mutationMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function SectionCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Card data-ocid="admin.section" className="card-shadow">
      <CardHeader>
        <CardTitle className="font-display text-xl">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function PostModeration() {
  const { data: posts, isLoading, isError, refetch } = useListAllPosts();
  const deletePost = useDeletePost();
  const [sort, setSort] = useState<PostSort>("posted");
  const [direction, setDirection] = useState<"desc" | "asc">("desc");
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const handleDelete = (id: bigint) => {
    if (!window.confirm("Delete this post permanently?")) return;
    deletePost.mutate(id, {
      onSuccess: () => setFeedback({ kind: "success", text: "Post deleted." }),
      onError: (error) =>
        setFeedback({
          kind: "error",
          text: mutationMessage(error, "Could not delete post."),
        }),
    });
  };

  const sortedPosts = useMemo(() => {
    if (!posts) return posts;
    const list = [...posts];
    const dir = direction === "asc" ? 1 : -1;
    return list.sort((a, b) => Number(a.createdAt - b.createdAt) * dir);
  }, [posts, direction]);

  const handleSort = (value: PostSort) => {
    if (value === sort) {
      setDirection((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSort(value);
      setDirection("desc");
    }
  };

  return (
    <SectionCard
      title="Post Moderation"
      description="Review and remove posts across the community."
    >
      {feedback ? (
        <InlineMessage kind={feedback.kind}>{feedback.text}</InlineMessage>
      ) : null}
      {isLoading ? (
        <p data-ocid="loading_state" className="text-muted-foreground">
          Loading posts…
        </p>
      ) : isError ? (
        <ErrorState
          title="Couldn't load posts"
          description="The post list failed to load. Check your connection and try again."
          onRetry={() => void refetch()}
          dataOcid="admin.posts.error_state"
        />
      ) : sortedPosts && sortedPosts.length > 0 ? (
        <>
          <fieldset
            aria-label="Sort posts"
            data-ocid="admin.posts.sort_toggle"
            className="m-0 mb-4 flex min-w-0 flex-wrap items-center rounded-full border bg-muted p-1"
          >
            {POST_SORTS.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                data-ocid={`admin.posts.sort.${value}`}
                aria-pressed={sort === value}
                aria-label={`Sort posts by ${label.toLowerCase()}${
                  sort === value
                    ? `, ${direction === "desc" ? "descending" : "ascending"}`
                    : ""
                }`}
                onClick={() => handleSort(value)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                  sort === value
                    ? "bg-card text-foreground shadow-inset-soft"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="size-4" />
                {label}
                {sort === value ? (
                  direction === "desc" ? (
                    <ArrowDownWideNarrow className="size-3.5 text-muted-foreground" />
                  ) : (
                    <ArrowUpWideNarrow className="size-3.5 text-muted-foreground" />
                  )
                ) : null}
              </button>
            ))}
          </fieldset>
          <div className="table-scroll-x">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead>Comments</TableHead>
                  <TableHead>Posted</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedPosts.map((post, i) => (
                  <TableRow key={post.id.toString()}>
                    <TableCell className="max-w-[260px] truncate font-medium">
                      <Link
                        to="/post/$id"
                        params={{ id: String(post.id) }}
                        data-ocid={`admin.post.link.${i + 1}`}
                        className="text-primary hover:underline"
                      >
                        {post.title}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{post.category}</Badge>
                    </TableCell>
                    <TableCell>{post.score.toString()}</TableCell>
                    <TableCell>{post.commentCount.toString()}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(post.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="destructive"
                        size="sm"
                        data-ocid={`admin.post.delete_button.${i + 1}`}
                        onClick={() => handleDelete(post.id)}
                        disabled={deletePost.isPending}
                      >
                        <Trash2 className="size-4" />
                        Delete
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      ) : (
        <p data-ocid="empty_state" className="text-muted-foreground">
          No posts yet.
        </p>
      )}
    </SectionCard>
  );
}

function CommentModeration() {
  const { data: comments, isLoading, isError, refetch } = useListAllComments();
  const deleteComment = useDeleteComment();
  const [sort, setSort] = useState<CommentSort>("date");
  const [direction, setDirection] = useState<"desc" | "asc">("desc");
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const handleDelete = (id: bigint) => {
    if (!window.confirm("Delete this comment permanently?")) return;
    deleteComment.mutate(id, {
      onSuccess: () =>
        setFeedback({ kind: "success", text: "Comment deleted." }),
      onError: (error) =>
        setFeedback({
          kind: "error",
          text: mutationMessage(error, "Could not delete comment."),
        }),
    });
  };

  const sortedComments = useMemo(() => {
    if (!comments) return comments;
    const list = [...comments];
    const dir = direction === "asc" ? 1 : -1;
    switch (sort) {
      case "post":
        return list.sort((a, b) => {
          const byPost = a.postId - b.postId;
          return byPost !== 0n
            ? Number(byPost) * dir
            : Number(a.createdAt - b.createdAt) * dir;
        });
      case "score":
        return list.sort((a, b) => Number(a.score - b.score) * dir);
      case "posted":
        return list.sort((a, b) => Number(a.createdAt - b.createdAt) * dir);
      default:
        return list.sort((a, b) => Number(a.createdAt - b.createdAt) * dir);
    }
  }, [comments, sort, direction]);

  const handleSort = (value: CommentSort) => {
    if (value === sort) {
      setDirection((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSort(value);
      setDirection("desc");
    }
  };

  return (
    <SectionCard
      title="Comment Moderation"
      description="Review and remove comments across the community."
    >
      {feedback ? (
        <InlineMessage kind={feedback.kind}>{feedback.text}</InlineMessage>
      ) : null}
      {isLoading ? (
        <p data-ocid="loading_state" className="text-muted-foreground">
          Loading comments…
        </p>
      ) : isError ? (
        <ErrorState
          title="Couldn't load comments"
          description="The comment list failed to load. Check your connection and try again."
          onRetry={() => void refetch()}
          dataOcid="admin.comments.error_state"
        />
      ) : sortedComments && sortedComments.length > 0 ? (
        <>
          <fieldset
            aria-label="Sort comments"
            data-ocid="admin.comments.sort_toggle"
            className="m-0 mb-4 flex min-w-0 flex-wrap items-center rounded-full border bg-muted p-1"
          >
            {COMMENT_SORTS.map(({ value, label, icon: Icon, ariaLabel }) => (
              <button
                key={value}
                type="button"
                data-ocid={`admin.comments.sort.${value}`}
                aria-pressed={sort === value}
                aria-label={`Sort comments by ${ariaLabel ?? label.toLowerCase()}${
                  sort === value
                    ? `, ${direction === "desc" ? "descending" : "ascending"}`
                    : ""
                }`}
                onClick={() => handleSort(value)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                  sort === value
                    ? "bg-card text-foreground shadow-inset-soft"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="size-4" />
                {label}
                {sort === value ? (
                  direction === "desc" ? (
                    <ArrowDownWideNarrow className="size-3.5 text-muted-foreground" />
                  ) : (
                    <ArrowUpWideNarrow className="size-3.5 text-muted-foreground" />
                  )
                ) : null}
              </button>
            ))}
          </fieldset>
          <div className="table-scroll-x">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Comment</TableHead>
                  <TableHead>Post</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead>Posted</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedComments.map((comment, i) => (
                  <TableRow key={comment.id.toString()}>
                    <TableCell className="max-w-[320px] truncate">
                      {comment.body}
                    </TableCell>
                    <TableCell>
                      <Link
                        to="/post/$id"
                        params={{ id: String(comment.postId) }}
                        data-ocid={`admin.comment.post_link.${i + 1}`}
                        className="text-primary hover:underline"
                      >
                        #{comment.postId.toString()}
                      </Link>
                    </TableCell>
                    <TableCell>{comment.score.toString()}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(comment.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="destructive"
                        size="sm"
                        data-ocid={`admin.comment.delete_button.${i + 1}`}
                        onClick={() => handleDelete(comment.id)}
                        disabled={deleteComment.isPending}
                      >
                        <Trash2 className="size-4" />
                        Delete
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      ) : (
        <p data-ocid="empty_state" className="text-muted-foreground">
          No comments yet.
        </p>
      )}
    </SectionCard>
  );
}

/**
 * Maximum number of tags a single top-level category may define. Mirrors the
 * backend's cap; the backend is the source of truth and rejects a 7th with a
 * clear reason, which the tag form below surfaces verbatim.
 */
const MAX_TAGS = 6;

/**
 * The tags of one category, alphabetized, with the inline add/rename/delete
 * controls. Each category row owns its own draft state so typing in one
 * category's "Add tag" input never disturbs another.
 */
function CategoryTags({
  category,
  tags,
  index,
  onFeedback,
}: {
  category: string;
  tags: Tag[];
  index: number;
  onFeedback: (feedback: { kind: "success" | "error"; text: string }) => void;
}) {
  const createTag = useCreateTag();
  const renameTag = useRenameTag();
  const deleteTag = useDeleteTag();
  const [newTag, setNewTag] = useState("");
  const [editingId, setEditingId] = useState<bigint | null>(null);
  const [editName, setEditName] = useState("");

  const atCap = tags.length >= MAX_TAGS;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newTag.trim();
    if (!name) return;
    setNewTag("");
    createTag.mutate(
      { category, name },
      {
        onSuccess: () =>
          onFeedback({ kind: "success", text: `Tag "${name}" added.` }),
        onError: (error) =>
          onFeedback({
            kind: "error",
            text: mutationMessage(error, "Could not add tag."),
          }),
      },
    );
  };

  const startEditing = (tag: Tag) => {
    setEditingId(tag.id);
    setEditName(tag.name);
  };

  const handleRename = (e: React.FormEvent, tag: Tag) => {
    e.preventDefault();
    const next = editName.trim();
    if (!next) return;
    if (next === tag.name) {
      setEditingId(null);
      return;
    }
    renameTag.mutate(
      { category, tagId: tag.id, name: next },
      {
        onSuccess: () => {
          setEditingId(null);
          onFeedback({ kind: "success", text: "Tag renamed." });
        },
        onError: (error) =>
          onFeedback({
            kind: "error",
            text: mutationMessage(error, "Could not rename tag."),
          }),
      },
    );
  };

  const handleDelete = (tag: Tag) => {
    if (!window.confirm(`Delete the "${tag.name}" tag?`)) return;
    deleteTag.mutate(
      { category, tagId: tag.id },
      {
        onSuccess: () => onFeedback({ kind: "success", text: "Tag deleted." }),
        onError: (error) =>
          onFeedback({
            kind: "error",
            text: mutationMessage(error, "Could not delete tag."),
          }),
      },
    );
  };

  return (
    <div
      data-ocid={`admin.category.tags.${index + 1}`}
      className="mt-2 space-y-2 rounded-lg border border-l-2 border-l-primary/40 bg-muted/30 p-3"
    >
      {tags.length > 0 ? (
        <ul className="space-y-1.5">
          {tags.map((tag, tagIndex) => (
            <li
              key={tag.id.toString()}
              data-ocid={`admin.category.tag.item.${index + 1}.${tagIndex + 1}`}
              className="flex flex-col gap-2 rounded-md border bg-background px-2.5 py-1.5 sm:flex-row sm:items-center sm:justify-between"
            >
              {editingId === tag.id ? (
                <form
                  onSubmit={(e) => handleRename(e, tag)}
                  className="flex flex-1 items-center gap-2"
                >
                  <Input
                    data-ocid={`admin.category.tag.rename_input.${index + 1}.${tagIndex + 1}`}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    aria-label={`Rename tag ${tag.name}`}
                    className="h-8 flex-1"
                    autoFocus
                  />
                  <Button
                    type="submit"
                    size="sm"
                    data-ocid={`admin.category.tag.save_button.${index + 1}.${tagIndex + 1}`}
                    disabled={renameTag.isPending}
                  >
                    Save
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-ocid={`admin.category.tag.cancel_button.${index + 1}.${tagIndex + 1}`}
                    onClick={() => setEditingId(null)}
                  >
                    Cancel
                  </Button>
                </form>
              ) : (
                <>
                  <span className="min-w-0 truncate text-sm">{tag.name}</span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-ocid={`admin.category.tag.edit_button.${index + 1}.${tagIndex + 1}`}
                      onClick={() => startEditing(tag)}
                    >
                      Rename
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      data-ocid={`admin.category.tag.delete_button.${index + 1}.${tagIndex + 1}`}
                      onClick={() => handleDelete(tag)}
                      disabled={deleteTag.isPending}
                    >
                      <Trash2 className="size-4" />
                      Delete
                    </Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">
          No tags yet. Add up to {MAX_TAGS} tags for this category.
        </p>
      )}

      <form onSubmit={handleAdd} className="flex items-center gap-2">
        <Input
          data-ocid={`admin.category.tag.input.${index + 1}`}
          value={newTag}
          onChange={(e) => setNewTag(e.target.value)}
          placeholder="New tag name"
          aria-label={`Add a tag to ${category}`}
          className="h-8 flex-1"
          disabled={atCap}
        />
        <Button
          type="submit"
          size="sm"
          data-ocid={`admin.category.tag.add_button.${index + 1}`}
          disabled={createTag.isPending || atCap || !newTag.trim()}
        >
          <Plus className="size-4" />
          Add tag
        </Button>
      </form>
      {atCap ? (
        <p className="text-xs text-muted-foreground">
          This category has reached the {MAX_TAGS}-tag limit. Delete a tag
          before adding another.
        </p>
      ) : null}
    </div>
  );
}

function CategoryManagement() {
  const { data: categories, isLoading, isError, refetch } = useListCategories();
  const { data: tagPairs } = useListAllTags();
  const createCategory = useCreateCategory();
  const renameCategory = useRenameCategory();
  const deleteCategory = useDeleteCategory();
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<Category | null>(null);
  const [editName, setEditName] = useState("");
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const list = categories ?? [];
  const tagsByCategory = useMemo(
    () => tagsByCategoryMap(tagPairs ?? []),
    [tagPairs],
  );

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    createCategory.mutate(name, {
      onSuccess: () => {
        setNewName("");
        setFeedback({ kind: "success", text: "Category created." });
      },
      onError: (error) =>
        setFeedback({
          kind: "error",
          text: mutationMessage(error, "Could not create category."),
        }),
    });
  };

  const handleRename = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const next = editName.trim();
    if (!next) return;
    if (next === editing.name) {
      setEditing(null);
      return;
    }
    renameCategory.mutate(
      { oldName: editing.name, newName: next },
      {
        onSuccess: () => {
          setEditing(null);
          setFeedback({ kind: "success", text: "Category updated." });
        },
        onError: (error) =>
          setFeedback({
            kind: "error",
            text: mutationMessage(error, "Could not rename category."),
          }),
      },
    );
  };

  const handleDelete = (category: Category) => {
    if (!window.confirm(`Delete the "${category.name}" category?`)) return;
    deleteCategory.mutate(
      { name: category.name, parent: category.parent ?? null },
      {
        onSuccess: () =>
          setFeedback({ kind: "success", text: "Category deleted." }),
        onError: (error) =>
          setFeedback({
            kind: "error",
            text: mutationMessage(error, "Could not delete category."),
          }),
      },
    );
  };

  const startEditing = (category: Category) => {
    setEditing(category);
    setEditName(category.name);
  };

  const renderRow = (category: Category, index: number) => (
    <li
      key={category.name}
      data-ocid={`admin.category.item.${index + 1}`}
      className="flex flex-col gap-2 rounded-lg border bg-background p-3"
    >
      {editing && editing.name === category.name ? (
        <form
          onSubmit={handleRename}
          className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center"
        >
          <Input
            data-ocid="admin.category.rename_input"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            aria-label="Category name"
            className="flex-1"
            autoFocus
          />
          <div className="flex gap-2">
            <Button
              type="submit"
              size="sm"
              data-ocid="admin.category.save_button"
              disabled={renameCategory.isPending}
            >
              Save
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-ocid="admin.category.cancel_button"
              onClick={() => setEditing(null)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{category.name}</span>
              <span
                data-ocid={`admin.category.tag_count.${index + 1}`}
                className="text-xs text-muted-foreground"
              >
                {(tagsByCategory.get(category.name) ?? []).length} of {MAX_TAGS}{" "}
                tags used
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">
                {formatDate(category.createdAt)}
              </span>
              <Button
                variant="outline"
                size="sm"
                data-ocid={`admin.category.edit_button.${index + 1}`}
                onClick={() => startEditing(category)}
              >
                Rename
              </Button>
              <Button
                variant="destructive"
                size="sm"
                data-ocid={`admin.category.delete_button.${index + 1}`}
                onClick={() => handleDelete(category)}
                disabled={deleteCategory.isPending}
              >
                <Trash2 className="size-4" />
                Delete
              </Button>
            </div>
          </div>
          <CategoryTags
            category={category.name}
            tags={tagsByCategory.get(category.name) ?? []}
            index={index}
            onFeedback={setFeedback}
          />
        </>
      )}
    </li>
  );

  return (
    <SectionCard
      title="Category Management"
      description={`Create, rename, and remove content categories. Each category may define up to ${MAX_TAGS} tags that members can pick from when posting.`}
    >
      {feedback ? (
        <InlineMessage kind={feedback.kind}>{feedback.text}</InlineMessage>
      ) : null}

      <form
        onSubmit={handleCreate}
        className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <div className="flex-1">
          <Label htmlFor="new-category">New category</Label>
          <Input
            id="new-category"
            data-ocid="admin.category.input"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Knitting"
            className="mt-1"
          />
        </div>
        <Button
          type="submit"
          data-ocid="admin.category.add_button"
          disabled={createCategory.isPending || !newName.trim()}
        >
          <Plus className="size-4" />
          Add Category
        </Button>
      </form>

      {isLoading ? (
        <p data-ocid="loading_state" className="text-muted-foreground">
          Loading categories…
        </p>
      ) : isError ? (
        <ErrorState
          title="Couldn't load categories"
          description="The category list failed to load. Check your connection and try again."
          onRetry={() => void refetch()}
          dataOcid="admin.categories.error_state"
        />
      ) : list.length > 0 ? (
        <ul className="space-y-2">
          {list.map((category, i) => renderRow(category, i))}
        </ul>
      ) : (
        <p data-ocid="empty_state" className="text-muted-foreground">
          No categories yet. Add your first one above.
        </p>
      )}
    </SectionCard>
  );
}

function UserManagement() {
  const { data: users, isLoading, isError, refetch } = useListUsers();
  const suspendUser = useSuspendUser();
  const banUser = useBanUser();
  const reactivateUser = useReactivateUser();
  const [sort, setSort] = useState<UserSort>("joined");
  const [direction, setDirection] = useState<"desc" | "asc">("desc");
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const sortedUsers = useMemo(() => {
    if (!users) return users;
    const list = [...users];
    const dir = direction === "asc" ? 1 : -1;
    switch (sort) {
      case "status":
        return list.sort((a, b) => {
          const byStatus = a.status.localeCompare(b.status);
          return byStatus !== 0
            ? byStatus * dir
            : Number(a.joinDate - b.joinDate) * dir;
        });
      case "klout":
        return list.sort((a, b) => {
          const byKlout = Number(a.klout - b.klout);
          return byKlout !== 0
            ? byKlout * dir
            : Number(a.joinDate - b.joinDate) * dir;
        });
      default:
        return list.sort((a, b) => Number(a.joinDate - b.joinDate) * dir);
    }
  }, [users, sort, direction]);

  const handleSort = (value: UserSort) => {
    if (value === sort) {
      setDirection((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSort(value);
      setDirection("desc");
    }
  };

  const handleSuspend = (user: User) => {
    if (!window.confirm(`Suspend @${user.username}?`)) return;
    suspendUser.mutate(user.id, {
      onSuccess: () =>
        setFeedback({ kind: "success", text: `@${user.username} suspended.` }),
      onError: (error) =>
        setFeedback({
          kind: "error",
          text: mutationMessage(error, "Could not suspend user."),
        }),
    });
  };

  const handleBan = (user: User) => {
    if (!window.confirm(`Ban @${user.username}? This is permanent.`)) return;
    banUser.mutate(user.id, {
      onSuccess: () =>
        setFeedback({ kind: "success", text: `@${user.username} banned.` }),
      onError: (error) => {
        // The backend refuses a contributor banning an admin with a specific
        // reason; surface it verbatim so the refusal is clear, and fall back
        // to the generic copy only when no reason is available.
        const reason = mutationMessage(error, "Could not ban user.");
        setFeedback({
          kind: "error",
          text: `Could not ban @${user.username}. ${reason}`,
        });
        // The refused ban changed nothing; refetch so the row stays accurate.
        void refetch();
      },
    });
  };

  const handleReactivate = (user: User) => {
    reactivateUser.mutate(user.id, {
      onSuccess: () =>
        setFeedback({
          kind: "success",
          text: `@${user.username} reactivated.`,
        }),
      onError: (error) =>
        setFeedback({
          kind: "error",
          text: mutationMessage(error, "Could not reactivate user."),
        }),
    });
  };

  return (
    <SectionCard
      title="User Management"
      description="View registered users and manage their access."
    >
      {feedback ? (
        <InlineMessage kind={feedback.kind}>{feedback.text}</InlineMessage>
      ) : null}
      {isLoading ? (
        <p data-ocid="loading_state" className="text-muted-foreground">
          Loading users…
        </p>
      ) : isError ? (
        <ErrorState
          title="Couldn't load users"
          description="The user list failed to load. Check your connection and try again."
          onRetry={() => void refetch()}
          dataOcid="admin.users.error_state"
        />
      ) : users && users.length > 0 ? (
        <>
          <fieldset
            aria-label="Sort users"
            data-ocid="admin.users.sort_toggle"
            className="m-0 mb-4 flex min-w-0 flex-wrap items-center rounded-full border bg-muted p-1"
          >
            {USER_SORTS.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                data-ocid={`admin.users.sort.${value}`}
                aria-pressed={sort === value}
                aria-label={`Sort users by ${label.toLowerCase()}${
                  sort === value
                    ? `, ${direction === "desc" ? "descending" : "ascending"}`
                    : ""
                }`}
                onClick={() => handleSort(value)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                  sort === value
                    ? "bg-card text-foreground shadow-inset-soft"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="size-4" />
                {label}
                {sort === value ? (
                  direction === "desc" ? (
                    <ArrowDownWideNarrow className="size-3.5 text-muted-foreground" />
                  ) : (
                    <ArrowUpWideNarrow className="size-3.5 text-muted-foreground" />
                  )
                ) : null}
              </button>
            ))}
          </fieldset>
          <div className="table-scroll-x">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Principal</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Klout</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedUsers!.map((user, i) => (
                  <TableRow key={user.id.toString()}>
                    <TableCell className="font-medium">
                      <Link
                        to="/user/$username"
                        params={{ username: user.username }}
                        search={{}}
                        className="text-primary hover:underline"
                      >
                        @{user.username}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-[180px] truncate text-muted-foreground">
                      {user.id.toString()}
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusVariant[user.status]}>
                        {user.status}
                      </Badge>
                    </TableCell>
                    <TableCell>{user.klout.toString()}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(user.joinDate)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        {user.status === "active" ? (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              data-ocid={`admin.user.suspend_button.${i + 1}`}
                              onClick={() => handleSuspend(user)}
                              disabled={suspendUser.isPending}
                            >
                              Suspend
                            </Button>
                            <Button
                              variant="destructive"
                              size="sm"
                              data-ocid={`admin.user.ban_button.${i + 1}`}
                              onClick={() => handleBan(user)}
                              disabled={banUser.isPending}
                            >
                              Ban
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            data-ocid={`admin.user.reactivate_button.${i + 1}`}
                            onClick={() => handleReactivate(user)}
                            disabled={reactivateUser.isPending}
                          >
                            Reactivate
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      ) : (
        <p data-ocid="empty_state" className="text-muted-foreground">
          No registered users yet.
        </p>
      )}
    </SectionCard>
  );
}

/** The maximum number of contributors the backend allows at once. */
const CONTRIBUTOR_CAP = 2;

/**
 * Turn the backend's contributor refusal into the message shown to the admin.
 * The cap reason is surfaced verbatim (it is the backend's own explanation of
 * why a third contributor was refused); the other variants get a clear,
 * specific sentence.
 */
function contributorErrorMessage(error: ContributorError): string {
  switch (error.__kind__) {
    case "capReached":
      return error.capReached.reason;
    case "invalidPrincipal":
      return `"${error.invalidPrincipal}" is not a valid principal ID.`;
    case "alreadyContributor":
      return "That principal is already a contributor.";
    case "notContributor":
      return "That principal is not a contributor.";
    case "notCanonicalAdmin":
      return "Only the canonical admin can manage contributors.";
  }
}

/**
 * Contributors hold full admin access, identical to the canonical admin. Only
 * the canonical admin can add or remove them; the backend refuses every other
 * caller, and that refusal is surfaced here rather than hiding the controls, so
 * a contributor still sees the whole admin area.
 */
function ContributorManagement() {
  const {
    data: contributors,
    isLoading,
    isError,
    refetch,
  } = useListContributors();
  const addContributor = useAddContributor();
  const removeContributor = useRemoveContributor();
  const [principalText, setPrincipalText] = useState("");
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const count = contributors?.length ?? 0;
  const atCap = count >= CONTRIBUTOR_CAP;

  const handleAdd = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = principalText.trim();
    if (!value) return;
    setPrincipalText("");
    addContributor.mutate(value, {
      onSuccess: (result) => {
        if (result.__kind__ === "ok") {
          setFeedback({
            kind: "success",
            text: `Added ${value} as a contributor.`,
          });
        } else {
          setFeedback({
            kind: "error",
            text: contributorErrorMessage(result.err),
          });
        }
      },
      onError: (error) =>
        setFeedback({
          kind: "error",
          text: mutationMessage(error, "Could not add contributor."),
        }),
    });
  };

  const handleRemove = (contributor: Contributor) => {
    const principal = contributor.principal.toText();
    removeContributor.mutate(principal, {
      onSuccess: (result) => {
        if (result.__kind__ === "ok") {
          setFeedback({
            kind: "success",
            text: `Removed ${principal} as a contributor.`,
          });
        } else {
          setFeedback({
            kind: "error",
            text: contributorErrorMessage(result.err),
          });
        }
      },
      onError: (error) =>
        setFeedback({
          kind: "error",
          text: mutationMessage(error, "Could not remove contributor."),
        }),
    });
  };

  return (
    <SectionCard
      title="Contributors"
      description="Grant full admin access to up to two additional principals. Contributors can use every admin area exactly as the canonical admin can."
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant="secondary" data-ocid="admin.contributors.count">
          {count} of {CONTRIBUTOR_CAP} contributors
        </Badge>
        <span className="text-sm text-muted-foreground">
          At most {CONTRIBUTOR_CAP} contributors
        </span>
      </div>

      {feedback ? (
        <div className="mb-4">
          <InlineMessage kind={feedback.kind}>{feedback.text}</InlineMessage>
        </div>
      ) : null}

      <form
        onSubmit={handleAdd}
        className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end"
      >
        <div className="min-w-0 flex-1">
          <Label htmlFor="contributor-principal">Principal ID</Label>
          <Input
            id="contributor-principal"
            data-ocid="admin.contributors.input"
            value={principalText}
            onChange={(event) => setPrincipalText(event.target.value)}
            placeholder="e.g. exhrt-tsx34-xhgpo-foudg-5a3az-t475e-taivg-ozqqf-zugi3-b5hdh-cae"
            autoComplete="off"
            spellCheck={false}
            className="font-mono text-sm"
          />
        </div>
        <Button
          type="submit"
          data-ocid="admin.contributors.add_button"
          disabled={addContributor.isPending || principalText.trim() === ""}
        >
          {addContributor.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Plus className="size-4" />
          )}
          Add contributor
        </Button>
      </form>

      {isLoading ? (
        <p data-ocid="loading_state" className="text-muted-foreground">
          Loading contributors…
        </p>
      ) : isError ? (
        <ErrorState
          title="Couldn't load contributors"
          description="The contributor list failed to load. Check your connection and try again."
          onRetry={() => void refetch()}
          dataOcid="admin.contributors.error_state"
        />
      ) : contributors && contributors.length > 0 ? (
        <ul data-ocid="admin.contributors.list" className="space-y-2">
          {contributors.map((contributor, index) => {
            const principal = contributor.principal.toText();
            return (
              <li
                key={principal}
                data-ocid={`admin.contributors.item.${index + 1}`}
                className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="break-all font-mono text-sm text-foreground">
                    {principal}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Added {formatDate(contributor.addedAt)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-ocid={`admin.contributors.remove_button.${index + 1}`}
                  disabled={removeContributor.isPending}
                  onClick={() => handleRemove(contributor)}
                >
                  <Trash2 className="size-4" />
                  Remove
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p data-ocid="empty_state" className="text-muted-foreground">
          No contributors yet. Add a principal ID above to grant full admin
          access.
        </p>
      )}

      {atCap ? (
        <p className="mt-4 text-sm text-muted-foreground">
          The contributor limit is reached. Remove a contributor before adding
          another.
        </p>
      ) : null}
    </SectionCard>
  );
}

function RibTicklerManagement() {
  const {
    data: ribTicklers,
    isLoading,
    isError,
    refetch,
  } = useListRibTicklers();
  const addRibTickler = useAddRibTickler();
  const deleteRibTickler = useDeleteRibTickler();
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    try {
      const blob = await fileToExternalBlob(file);
      addRibTickler.mutate(blob, {
        onSuccess: () => {
          setFile(null);
          if (fileInputRef.current) fileInputRef.current.value = "";
          setFeedback({ kind: "success", text: "Rib Tickler added." });
        },
        onError: (error) =>
          setFeedback({
            kind: "error",
            text: mutationMessage(error, "Could not add Rib Tickler."),
          }),
      });
    } catch {
      setFeedback({ kind: "error", text: "Could not read the selected file." });
    }
  };

  const handleDelete = (id: bigint) => {
    if (!window.confirm("Delete this Rib Tickler image?")) return;
    deleteRibTickler.mutate(id, {
      onSuccess: () =>
        setFeedback({ kind: "success", text: "Rib Tickler deleted." }),
      onError: (error) =>
        setFeedback({
          kind: "error",
          text: mutationMessage(error, "Could not delete Rib Tickler."),
        }),
    });
  };

  return (
    <SectionCard
      title="Rib Tickler"
      description="Add and remove cartoon images shown on the Rib Tickler page."
    >
      {feedback ? (
        <InlineMessage kind={feedback.kind}>{feedback.text}</InlineMessage>
      ) : null}

      <form
        onSubmit={handleAdd}
        className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <div className="flex-1">
          <Label htmlFor="ribtickler-file">Cartoon image</Label>
          <Input
            id="ribtickler-file"
            data-ocid="admin.ribtickler.input"
            type="file"
            accept="image/*"
            ref={fileInputRef}
            className="mt-1"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f && isImageFile(f) ? f : null);
            }}
          />
        </div>
        <Button
          type="submit"
          data-ocid="admin.ribtickler.add_button"
          disabled={addRibTickler.isPending || !file}
        >
          {addRibTickler.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Plus className="size-4" />
          )}
          Add Rib Tickler
        </Button>
      </form>

      {isLoading ? (
        <p data-ocid="loading_state" className="text-muted-foreground">
          Loading Rib Ticklers…
        </p>
      ) : isError ? (
        <ErrorState
          title="Couldn't load Rib Ticklers"
          description="The Rib Tickler list failed to load. Check your connection and try again."
          onRetry={() => void refetch()}
          dataOcid="admin.ribtickler.error_state"
        />
      ) : ribTicklers && ribTicklers.length > 0 ? (
        <ul className="space-y-2">
          {ribTicklers.map((ribTickler, i) => (
            <li
              key={ribTickler.id.toString()}
              data-ocid={`admin.ribtickler.item.${i + 1}`}
              className="flex items-center gap-4 rounded-lg border bg-background p-3"
            >
              <img
                src={ribTickler.image.directURL}
                alt="Rib Tickler cartoon"
                className="h-24 w-24 rounded-lg object-cover"
              />
              <div className="flex-1">
                <p className="font-medium">Rib Tickler #{i + 1}</p>
                <p className="text-sm text-muted-foreground">
                  Added {formatDate(ribTickler.createdAt)}
                </p>
              </div>
              <Button
                variant="destructive"
                size="sm"
                data-ocid={`admin.ribtickler.delete_button.${i + 1}`}
                onClick={() => handleDelete(ribTickler.id)}
                disabled={deleteRibTickler.isPending}
              >
                <Trash2 className="size-4" />
                Delete
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p data-ocid="empty_state" className="text-muted-foreground">
          No Rib Tickler images yet. Add one above.
        </p>
      )}
    </SectionCard>
  );
}

function SiteSettings() {
  const { data: settings, isLoading, isError, refetch } = useGetSettings();
  const updateSettings = useUpdateSettings();
  const [siteName, setSiteName] = useState("");
  const [defaultSort, setDefaultSort] = useState<SortMode>(SortMode.hot);
  const [maxPostLength, setMaxPostLength] = useState("");
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (settings) {
      setSiteName(settings.siteName);
      setDefaultSort(settings.defaultSort);
      setMaxPostLength(settings.maxPostLength.toString());
    }
  }, [settings]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const length = BigInt(maxPostLength || "0");
    const next: Settings = {
      siteName: siteName.trim() || "In Stitches",
      defaultSort,
      maxPostLength: length,
    };
    updateSettings.mutate(next, {
      onSuccess: () =>
        setFeedback({ kind: "success", text: "Settings saved." }),
      onError: (error) =>
        setFeedback({
          kind: "error",
          text: mutationMessage(error, "Could not save settings."),
        }),
    });
  };

  return (
    <SectionCard
      title="Site Settings"
      description="Configure site-wide defaults and limits."
    >
      {feedback ? (
        <InlineMessage kind={feedback.kind}>{feedback.text}</InlineMessage>
      ) : null}

      {isLoading ? (
        <p data-ocid="loading_state" className="text-muted-foreground">
          Loading settings…
        </p>
      ) : isError ? (
        <ErrorState
          title="Couldn't load settings"
          description="The site settings failed to load. Check your connection and try again."
          onRetry={() => void refetch()}
          dataOcid="admin.settings.error_state"
        />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="site-name">Site name</Label>
            <Input
              id="site-name"
              data-ocid="admin.settings.site_name_input"
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              className="mt-1"
            />
          </div>

          <div>
            <Label htmlFor="default-sort">Default sort</Label>
            <Select
              value={defaultSort}
              onValueChange={(v) => setDefaultSort(v as SortMode)}
            >
              <SelectTrigger
                id="default-sort"
                data-ocid="admin.settings.default_sort_select"
                className="mt-1"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="hot">Hot</SelectItem>
                <SelectItem value="new">New</SelectItem>
                <SelectItem value="top">Top</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor="max-post-length">Max post length</Label>
            <Input
              id="max-post-length"
              data-ocid="admin.settings.max_post_length_input"
              type="number"
              min={0}
              value={maxPostLength}
              onChange={(e) => setMaxPostLength(e.target.value)}
              className="mt-1"
            />
          </div>

          <Button
            type="submit"
            data-ocid="admin.settings.save_button"
            disabled={updateSettings.isPending}
          >
            {updateSettings.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : null}
            Save Settings
          </Button>
        </form>
      )}
    </SectionCard>
  );
}

/** Human-readable message for each specific backend restore failure reason. */
function restoreErrorMessage(error: RestoreError): string {
  switch (error.__kind__) {
    case "notAdmin":
      return "You are not signed in as an admin, so the restore was rejected.";
    case "noUploadInProgress":
      return "No upload was in progress. Choose the backup file again and retry.";
    case "chunkOutOfOrder":
      return `A chunk arrived out of order (expected ${error.chunkOutOfOrder.expected.toString()}, received ${error.chunkOutOfOrder.received.toString()}). The restore was not applied.`;
    case "chunkTooLarge":
      return `A chunk was too large (${error.chunkTooLarge.size.toString()} bytes, maximum ${error.chunkTooLarge.max.toString()}). The restore was not applied.`;
    case "uploadIncomplete":
      return `The upload was incomplete (received ${error.uploadIncomplete.received.toString()} of ${error.uploadIncomplete.expected.toString()} bytes). The restore was not applied.`;
    case "invalidJson":
      return `The file could not be parsed: ${error.invalidJson}. The restore was not applied.`;
    case "unsupportedVersion":
      return `This backup uses format version ${error.unsupportedVersion.found.toString()}, but this app supports version ${error.unsupportedVersion.supported.toString()}. The restore was not applied.`;
    case "emptyBackup":
      return "The file contained no records to restore. The restore was not applied.";
    case "commitFailed":
      return `The restore failed while writing records: ${error.commitFailed}. Your current content was left unchanged.`;
  }
}

/** One-line summary of what a successful restore wrote. */
function restoreSummaryText(summary: RestoreSummary): string {
  const parts = [
    `${summary.users.toString()} users`,
    `${summary.posts.toString()} posts`,
    `${summary.comments.toString()} comments`,
    `${summary.postVotes.toString()} post votes`,
    `${summary.commentVotes.toString()} comment votes`,
    `${summary.categories.toString()} categories`,
    `${summary.ribticklers.toString()} Rib Ticklers`,
    `${summary.about.toString()} About blocks`,
    `${summary.contributors.toString()} contributors`,
    `${summary.conversations.toString()} conversations`,
    `${summary.messages.toString()} messages`,
  ];
  if (summary.settings) parts.push("site settings");
  return parts.join(", ");
}

/** The confirmation summary rows shown before a restore is committed. */
const BACKUP_COUNT_ROWS: { key: keyof BackupCounts; label: string }[] = [
  { key: "users", label: "Users" },
  { key: "posts", label: "Posts" },
  { key: "comments", label: "Comments" },
  { key: "postVotes", label: "Post votes" },
  { key: "commentVotes", label: "Comment votes" },
  { key: "categories", label: "Categories" },
  { key: "tags", label: "Tags" },
  { key: "ribticklers", label: "Rib Ticklers" },
  { key: "about", label: "About blocks" },
  { key: "contributors", label: "Contributors" },
  { key: "conversations", label: "Conversations" },
  { key: "messages", label: "Messages" },
];

/**
 * Admin-only Backup & Restore. Export downloads the complete app content as a
 * single timestamped `.json` file. Restore accepts a previously exported file,
 * validates it, and requires an explicit confirmation before any write. Files
 * above the 256 KiB threshold are uploaded in 256 KiB chunks in sequence, then
 * committed; on any failure the current content is left unchanged and the
 * specific backend reason is shown.
 */
function BackupRestore() {
  const exportBackup = useExportBackup();
  const beginRestore = useBeginRestore();
  const uploadChunk = useUploadChunk();
  const commitRestore = useCommitRestore();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [lastExportAt, setLastExportAt] = useState<bigint | null>(null);
  const [exportFeedback, setExportFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const [pendingFile, setPendingFile] = useState<{
    name: string;
    bytes: Uint8Array;
    counts: BackupCounts;
  } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [uploadedBytes, setUploadedBytes] = useState(0);
  const [restoreFeedback, setRestoreFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const restoring =
    beginRestore.isPending || uploadChunk.isPending || commitRestore.isPending;

  const handleExport = async () => {
    setExportFeedback(null);
    setExporting(true);
    try {
      const result = await exportBackup.refetch();
      if (result.error) throw result.error;
      const doc = result.data;
      if (!doc) throw new Error("The export returned no data.");
      const text = await serializeBackupDocument(doc);
      downloadTextFile(backupFilename(doc.exportedAt), text);
      setLastExportAt(doc.exportedAt);
      setExportFeedback({
        kind: "success",
        text: "Backup downloaded. Keep the file somewhere safe.",
      });
    } catch (error) {
      setExportFeedback({
        kind: "error",
        text: mutationMessage(error, "Could not export the backup."),
      });
    } finally {
      setExporting(false);
    }
  };

  const handleFileSelected = async (file: File | null) => {
    setRestoreFeedback(null);
    setConfirming(false);
    setUploadedBytes(0);
    if (!file) {
      setPendingFile(null);
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const text = new TextDecoder().decode(bytes);
      const { document, error } = parseBackupFile(text);
      if (error || !document) {
        setPendingFile(null);
        setRestoreFeedback({
          kind: "error",
          text: error ?? "That file is not a valid backup.",
        });
        return;
      }
      setPendingFile({
        name: file.name,
        bytes,
        counts: summarizeBackup(document),
      });
    } catch {
      setPendingFile(null);
      setRestoreFeedback({
        kind: "error",
        text: "Could not read the selected file.",
      });
    }
  };

  const handleRestore = async () => {
    if (!pendingFile) return;
    setRestoreFeedback(null);
    setUploadedBytes(0);
    try {
      const totalBytes = BigInt(pendingFile.bytes.byteLength);
      await beginRestore.mutateAsync(totalBytes);
      const chunks = chunkBytes(pendingFile.bytes);
      let sent = 0;
      for (let index = 0; index < chunks.length; index += 1) {
        const chunk = chunks[index];
        await uploadChunk.mutateAsync({ index: BigInt(index), data: chunk });
        sent += chunk.byteLength;
        setUploadedBytes(sent);
      }
      const result = await commitRestore.mutateAsync();
      if (result.__kind__ === "err") {
        setRestoreFeedback({
          kind: "error",
          text: restoreErrorMessage(result.err),
        });
        return;
      }
      setConfirming(false);
      setPendingFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setRestoreFeedback({
        kind: "success",
        text: `Restore completed. Wrote ${restoreSummaryText(result.ok)}.`,
      });
    } catch (error) {
      setRestoreFeedback({
        kind: "error",
        text: mutationMessage(
          error,
          "The restore failed. Your current content was left unchanged.",
        ),
      });
    }
  };

  const totalBytes = pendingFile?.bytes.byteLength ?? 0;
  const chunked = requiresChunkedUpload(totalBytes);
  const progressPercent =
    totalBytes > 0
      ? Math.min(100, Math.round((uploadedBytes / totalBytes) * 100))
      : 0;

  return (
    <SectionCard
      title="Backup & Restore"
      description="Export all app content to a file, or restore it from a previous export."
    >
      <div className="space-y-8">
        <section aria-labelledby="backup-export-heading" className="space-y-3">
          <div className="flex items-center gap-2">
            <Download className="size-4 text-muted-foreground" />
            <h3
              id="backup-export-heading"
              className="font-display text-lg font-semibold"
            >
              Export
            </h3>
          </div>
          <p className="text-sm text-muted-foreground">
            Download every user, post, comment, vote, category, Rib Tickler,
            direct message conversation, message, and the site settings as a
            single timestamped JSON file.
          </p>
          {exportFeedback ? (
            <InlineMessage kind={exportFeedback.kind}>
              {exportFeedback.text}
            </InlineMessage>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              data-ocid="admin.backup.export_button"
              onClick={() => void handleExport()}
              disabled={exporting}
            >
              {exporting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Download className="size-4" />
              )}
              {exporting ? "Assembling backup…" : "Export backup"}
            </Button>
            <span
              data-ocid="admin.backup.last_export"
              className="text-sm text-muted-foreground"
            >
              {lastExportAt !== null
                ? `Last export: ${formatDateTime(lastExportAt)}`
                : "No export yet this session."}
            </span>
          </div>
        </section>

        <section aria-labelledby="backup-restore-heading" className="space-y-3">
          <div className="flex items-center gap-2">
            <Upload className="size-4 text-muted-foreground" />
            <h3
              id="backup-restore-heading"
              className="font-display text-lg font-semibold"
            >
              Restore
            </h3>
          </div>
          <p className="text-sm text-muted-foreground">
            Choose a previously exported backup file. You will review what it
            contains and confirm before anything is written.
          </p>

          <div>
            <Label htmlFor="backup-file">Backup file (.json)</Label>
            <Input
              id="backup-file"
              data-ocid="admin.backup.file_input"
              type="file"
              accept="application/json,.json"
              ref={fileInputRef}
              className="mt-1"
              disabled={restoring}
              onChange={(e) =>
                void handleFileSelected(e.target.files?.[0] ?? null)
              }
            />
          </div>

          {restoreFeedback ? (
            <InlineMessage kind={restoreFeedback.kind}>
              {restoreFeedback.text}
            </InlineMessage>
          ) : null}

          {pendingFile ? (
            <div
              data-ocid="admin.backup.confirm_panel"
              className="space-y-4 rounded-lg border border-destructive/30 bg-destructive/5 p-4"
            >
              <div className="flex items-start gap-3">
                <DatabaseBackup className="mt-0.5 size-5 shrink-0 text-destructive" />
                <div className="min-w-0">
                  <p className="font-medium text-foreground">
                    Restore from {pendingFile.name}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    This will <strong>overwrite all current content</strong>{" "}
                    with the contents of this file. This cannot be undone.
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
                {BACKUP_COUNT_ROWS.map(({ key, label }) => (
                  <div key={key} className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-medium tabular-nums">
                      {pendingFile.counts[key]}
                    </dd>
                  </div>
                ))}
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Site settings</dt>
                  <dd className="font-medium">
                    {pendingFile.counts.settings ? "Included" : "Not included"}
                  </dd>
                </div>
              </dl>

              <p className="text-xs text-muted-foreground">
                {totalBackupRecords(pendingFile.counts)} records ·{" "}
                {formatBytes(totalBytes)} ·{" "}
                {chunked
                  ? `uploaded in ${chunkBytes(pendingFile.bytes).length} chunks of 256 KiB`
                  : "uploaded in a single chunk"}
              </p>

              {restoring ? (
                <div className="space-y-2">
                  <Progress
                    data-ocid="admin.backup.progress"
                    value={progressPercent}
                    aria-label="Restore upload progress"
                  />
                  <p className="text-xs text-muted-foreground">
                    Uploading… {formatBytes(uploadedBytes)} of{" "}
                    {formatBytes(totalBytes)} ({progressPercent}%)
                  </p>
                </div>
              ) : confirming ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    data-ocid="admin.backup.confirm_button"
                    onClick={() => void handleRestore()}
                    disabled={restoring}
                  >
                    <DatabaseBackup className="size-4" />
                    Yes, overwrite and restore
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    data-ocid="admin.backup.cancel_button"
                    onClick={() => setConfirming(false)}
                    disabled={restoring}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  data-ocid="admin.backup.restore_button"
                  onClick={() => setConfirming(true)}
                  disabled={restoring}
                >
                  <DatabaseBackup className="size-4" />
                  Restore this backup
                </Button>
              )}
            </div>
          ) : null}
        </section>
      </div>
    </SectionCard>
  );
}

/**
 * Read-only identity panel shown on the Access Denied screen. It displays the
 * signed-in caller's OWN current principal so the owner can read it at the
 * exact moment admin login fails — for example to compare it against the
 * backend's hardcoded admin principal. It grants nothing, changes nothing, and
 * never shows another user's identity.
 */
function IdentityPanel() {
  const { identity, isAuthenticated, isInitializing, isLoggingIn, login } =
    useAuth();
  const principal = identity?.getPrincipal().toString() ?? null;

  return (
    <Card
      data-ocid="admin.identity.panel"
      className="card-shadow mx-auto mt-8 max-w-xl text-left"
    >
      <CardHeader>
        <CardTitle className="font-display text-xl">
          Your account identity
        </CardTitle>
        <CardDescription>
          This is the principal ID for the account signed in right now. It is
          read-only, shown only to you, and is the exact account that claiming
          admin below would bind to.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isAuthenticated && principal ? (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Signed-in account principal ID
            </p>
            <p
              data-ocid="admin.identity.value"
              className="select-all break-all rounded-lg border bg-muted px-3 py-2 font-mono text-sm text-foreground"
            >
              {principal}
            </p>
            <p className="text-xs text-muted-foreground">
              Select the text above to copy it.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <p
              data-ocid="admin.identity.empty_state"
              className="text-sm text-muted-foreground"
            >
              You are not signed in, so there is no principal ID to show yet.
              Sign in with the account you want to use as admin, then return to
              this page to read its principal ID and claim admin.
            </p>
            <Button
              type="button"
              variant="secondary"
              data-ocid="admin.identity.login_button"
              onClick={() => login()}
              disabled={isInitializing || isLoggingIn}
            >
              <LogIn className="size-4" />
              {isInitializing
                ? "Loading…"
                : isLoggingIn
                  ? "Signing in…"
                  : "Sign in"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * One-time owner claim, surfaced on the Access Denied screen. Unlike the
 * recovery panel, the claim binds admin to whichever principal is signed in
 * when it runs, which is the escape hatch when the owner's derived principal
 * differs from the backend's hardcoded admin principal. The backend gates the
 * call only on a non-anonymous caller plus the one-time `adminClaimUsed` flag:
 * the first authenticated caller to invoke it is bound to `#admin`, and every
 * later invocation is a no-op. It is therefore not restricted to the owner — a
 * non-owner who claims before the owner is not rejected — but it is not
 * first-login-as-admin either: no principal is granted admin merely by signing
 * in, only by explicitly invoking the claim.
 *
 * Because the backend returns `false` without trapping once the claim has been
 * used, a second invocation resolves successfully even though no role changed,
 * so the panel must not report success on a resolved mutation alone.
 *
 * The action is irreversible and one-time, so it is gated behind an explicit
 * confirmation step rather than firing on a single click.
 */
function AdminClaimPanel() {
  const claimAdmin = useClaimAdmin();
  const { isAuthenticated } = useAuth();
  const {
    data: isAdmin,
    isFetching: isAdminFetching,
    dataUpdatedAt: isAdminUpdatedAt,
  } = useIsAdmin();
  // Whether the one-time claim has already been consumed. Until this query
  // resolves the claim state is unknown, so the claim action is not offered —
  // otherwise a non-admin visiting after the claim was used would still see an
  // action that can no longer succeed.
  const {
    data: claimUsed,
    isLoading: isClaimUsedLoading,
    isFetching: isClaimUsedFetching,
  } = useIsAdminClaimUsed();
  const claimUsedKnown = claimUsed !== undefined;
  const claimUsedValue = claimUsed === true;
  const [confirming, setConfirming] = useState(false);
  // Timestamp of the admin-status data observed when the claim was submitted.
  // The outcome is only resolved once the query reports newer data, so a stale
  // pre-claim value can never be mistaken for the post-claim result.
  const [claimedAt, setClaimedAt] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  // `claimAdmin()` resolves with no value whether or not the claim actually
  // changed anything: the backend returns false without trapping once the
  // one-time claim has been used. The only reliable signal is the refetched
  // admin status, so the outcome message is resolved here once the
  // post-claim `isCallerAdmin` refetch has produced fresh data.
  useEffect(() => {
    if (claimedAt === null) return;
    if (isAdminFetching) return;
    if (isAdminUpdatedAt <= claimedAt) return;
    setClaimedAt(null);
    setFeedback(
      isAdmin
        ? {
            kind: "success",
            text: "Admin access claimed. The dashboard is now available.",
          }
        : {
            kind: "error",
            text: "This claim was already used, so no change was made. Admin access is bound to whichever account claimed it first.",
          },
    );
  }, [claimedAt, isAdminFetching, isAdminUpdatedAt, isAdmin]);

  const handleClaim = () => {
    claimAdmin.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false);
        setClaimedAt(isAdminUpdatedAt);
      },
      onError: (error) => {
        setConfirming(false);
        setFeedback({
          kind: "error",
          text: mutationMessage(
            error,
            "Claim failed. This claim can only be used once, and only by the account owner.",
          ),
        });
      },
    });
  };

  return (
    <Card
      data-ocid="admin.claim.panel"
      className="card-shadow mx-auto mt-8 max-w-xl text-left"
    >
      <CardHeader>
        <CardTitle className="font-display text-xl">
          Claim admin access
        </CardTitle>
        <CardDescription>
          Claiming admin binds the admin role to the account you are signed in
          with right now — the principal ID shown above. Use this if you are the
          account owner and your current sign-in is not recognized as admin.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="space-y-2 text-sm text-muted-foreground">
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-primary">
              •
            </span>
            <span>
              This claim can only be used <strong>once</strong>. After it
              succeeds, it is permanently disabled and no longer offered.
            </span>
          </li>
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-primary">
              •
            </span>
            <span>
              The first signed-in account to use it is bound to admin. If
              someone else has already claimed it, this will have no effect.
            </span>
          </li>
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-primary">
              •
            </span>
            <span>
              It binds admin to the account signed in right now and does not
              affect anyone else&apos;s data.
            </span>
          </li>
        </ul>

        {feedback ? (
          <InlineMessage kind={feedback.kind}>{feedback.text}</InlineMessage>
        ) : null}

        {!isAuthenticated ? (
          <p
            data-ocid="admin.claim.signed_out_state"
            className="rounded-lg border bg-muted px-3 py-2 text-sm text-muted-foreground"
          >
            Sign in first — claiming admin is only available to a signed-in
            account. Use the sign-in button in the identity panel above.
          </p>
        ) : !claimUsedKnown ? (
          <p
            data-ocid="admin.claim.loading_state"
            className="rounded-lg border bg-muted px-3 py-2 text-sm text-muted-foreground"
          >
            {isClaimUsedLoading || isClaimUsedFetching
              ? "Checking whether the one-time claim is still available…"
              : "The claim status could not be determined right now. Reload the page to try again."}
          </p>
        ) : claimUsedValue ? (
          <p
            data-ocid="admin.claim.used_state"
            className="rounded-lg border bg-muted px-3 py-2 text-sm text-muted-foreground"
          >
            The one-time admin claim has already been used, so it is no longer
            offered. Admin access is bound to whichever account claimed it
            first.
          </p>
        ) : confirming ? (
          <div className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
            <p className="text-sm text-foreground">
              This is your one chance to claim admin access. Continue?
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="destructive"
                data-ocid="admin.claim.confirm_button"
                onClick={handleClaim}
                disabled={claimAdmin.isPending}
              >
                {claimAdmin.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : null}
                Yes, claim admin access
              </Button>
              <Button
                type="button"
                variant="ghost"
                data-ocid="admin.claim.cancel_button"
                onClick={() => setConfirming(false)}
                disabled={claimAdmin.isPending}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button
            type="button"
            data-ocid="admin.claim.button"
            onClick={() => {
              setFeedback(null);
              setConfirming(true);
            }}
          >
            <ShieldCheck className="size-4" />
            Claim admin access
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * One-time admin recovery, surfaced on the Access Denied screen so the site
 * owner can re-claim admin from the live or preview address if the canonical
 * sign-in origin ever changes. The backend only accepts the call from the
 * hardcoded admin principal and disables it after the first success, so the
 * panel is safe to show to everyone: a non-owner who tries it is rejected.
 *
 * The action is irreversible and one-time, so it is gated behind an explicit
 * confirmation step rather than firing on a single click.
 */
function AdminRecoveryPanel() {
  const resetAdmin = useResetAdminAssignment();
  const [confirming, setConfirming] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const handleReset = () => {
    resetAdmin.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false);
        setFeedback({
          kind: "success",
          text: "Admin access restored. The dashboard is now available.",
        });
      },
      onError: (error) => {
        setConfirming(false);
        setFeedback({
          kind: "error",
          text: mutationMessage(
            error,
            "Recovery failed. This recovery can only be used once, and only by the account owner.",
          ),
        });
      },
    });
  };

  return (
    <Card
      data-ocid="admin.recovery.panel"
      className="card-shadow mx-auto mt-8 max-w-xl text-left"
    >
      <CardHeader>
        <CardTitle className="font-display text-xl">
          Recover admin access
        </CardTitle>
        <CardDescription>
          If you are the account owner and the site&apos;s sign-in address has
          changed, you can restore admin access here without contacting support.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="space-y-2 text-sm text-muted-foreground">
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-primary">
              •
            </span>
            <span>
              This recovery can only be used <strong>once</strong>. After it
              succeeds, it is permanently disabled.
            </span>
          </li>
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-primary">
              •
            </span>
            <span>
              Only the account owner can use it. Anyone else who tries will be
              rejected.
            </span>
          </li>
          <li className="flex gap-2">
            <span aria-hidden="true" className="text-primary">
              •
            </span>
            <span>
              It restores admin access to the owner&apos;s account and does not
              affect anyone else&apos;s data.
            </span>
          </li>
        </ul>

        {feedback ? (
          <InlineMessage kind={feedback.kind}>{feedback.text}</InlineMessage>
        ) : null}

        {confirming ? (
          <div className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
            <p className="text-sm text-foreground">
              This is your one chance to use this recovery. Continue?
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="destructive"
                data-ocid="admin.recovery.confirm_button"
                onClick={handleReset}
                disabled={resetAdmin.isPending}
              >
                {resetAdmin.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : null}
                Yes, recover admin access
              </Button>
              <Button
                type="button"
                variant="ghost"
                data-ocid="admin.recovery.cancel_button"
                onClick={() => setConfirming(false)}
                disabled={resetAdmin.isPending}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <Button
            type="button"
            data-ocid="admin.recovery.button"
            onClick={() => {
              setFeedback(null);
              setConfirming(true);
            }}
          >
            <ShieldCheck className="size-4" />
            Recover admin access
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

export default function AdminPage() {
  const { data: isAdmin, isLoading } = useIsAdmin();
  // The claim panel must not be offered until the one-time claim state is
  // known, so the Access Denied screen waits for that query too.
  const { isLoading: isClaimUsedLoading } = useIsAdminClaimUsed();

  if (isLoading || isClaimUsedLoading) {
    return (
      <div data-ocid="admin_page" className="container py-8">
        <p className="text-muted-foreground">Checking access…</p>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div data-ocid="admin_page" className="container py-16 text-center">
        <ShieldCheck className="mx-auto mb-4 size-12 text-muted-foreground" />
        <h1 className="font-display text-2xl font-bold">Access Denied</h1>
        <p className="mx-auto mt-2 max-w-xl text-muted-foreground">
          You do not have permission to view the admin dashboard. If you are the
          account owner, sign in with the account you want to use as admin, read
          its principal ID below, and use the one-time claim to bind admin to
          it.
        </p>
        <IdentityPanel />
        <AdminClaimPanel />
        <AdminRecoveryPanel />
      </div>
    );
  }

  return (
    <div data-ocid="admin_page" className="container py-8">
      <div className="mb-6">
        <h1 className="font-display text-3xl font-bold">Admin Dashboard</h1>
        <p className="mt-1 text-muted-foreground">
          Manage posts, comments, categories, users, Rib Ticklers, and site
          settings.
        </p>
      </div>

      <Tabs defaultValue="posts">
        <TabsList className="flex flex-wrap">
          <TabsTrigger value="posts" data-ocid="admin.tab.posts">
            Posts
          </TabsTrigger>
          <TabsTrigger value="comments" data-ocid="admin.tab.comments">
            Comments
          </TabsTrigger>
          <TabsTrigger value="categories" data-ocid="admin.tab.categories">
            Categories
          </TabsTrigger>
          <TabsTrigger value="users" data-ocid="admin.tab.users">
            Users
          </TabsTrigger>
          <TabsTrigger value="ribtickler" data-ocid="admin.tab.ribtickler">
            Rib Tickler
          </TabsTrigger>
          <TabsTrigger value="settings" data-ocid="admin.tab.settings">
            Settings
          </TabsTrigger>
          <TabsTrigger value="about" data-ocid="admin.tab.about">
            About
          </TabsTrigger>
          <TabsTrigger value="backup" data-ocid="admin.tab.backup">
            Backup &amp; Restore
          </TabsTrigger>
          <TabsTrigger value="contributors" data-ocid="admin.tab.contributors">
            Contributors
          </TabsTrigger>
        </TabsList>

        <TabsContent value="posts" className="mt-4">
          <PostModeration />
        </TabsContent>
        <TabsContent value="comments" className="mt-4">
          <CommentModeration />
        </TabsContent>
        <TabsContent value="categories" className="mt-4">
          <CategoryManagement />
        </TabsContent>
        <TabsContent value="users" className="mt-4">
          <UserManagement />
        </TabsContent>
        <TabsContent value="ribtickler" className="mt-4">
          <RibTicklerManagement />
        </TabsContent>
        <TabsContent value="settings" className="mt-4">
          <SiteSettings />
        </TabsContent>
        <TabsContent value="about" className="mt-4">
          <SectionCard
            title="About page"
            description="Write the public About page as one rich-text document, with inline images and YouTube videos placed among the text. Changes go live when you save."
          >
            <AboutEditor />
          </SectionCard>
        </TabsContent>
        <TabsContent value="backup" className="mt-4">
          <BackupRestore />
        </TabsContent>
        <TabsContent value="contributors" className="mt-4">
          <ContributorManagement />
        </TabsContent>
      </Tabs>
    </div>
  );
}
