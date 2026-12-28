import ErrorState from "@/components/ErrorState";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import {
  useGetConversationMessages,
  useGetMyUnreadSummary,
  useGetUserByUsername,
  useListMyConversations,
  useMarkConversationRead,
  useSearchMembers,
  useSendMessage,
  useStartConversation,
} from "@/lib/api";
import { MessageError } from "@/lib/backend";
import type { ConversationSummary, Message, User } from "@/lib/backend";
import { formatRelativeTime, formatStitcherName } from "@/lib/format";
import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  ArrowLeft,
  LogIn,
  MessageSquare,
  MessagesSquare,
  Plus,
  Search,
  Send,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** Human-readable text for a backend message error variant. */
function messageErrorText(err: MessageError): string {
  switch (err) {
    case MessageError.anonymous:
      return "You need to be signed in to send messages.";
    case MessageError.selfMessage:
      return "You can't start a conversation with yourself.";
    case MessageError.unknownRecipient:
      return "That member could not be found.";
    case MessageError.notParticipant:
      return "You're not a participant in this conversation.";
    case MessageError.unknownConversation:
      return "This conversation no longer exists.";
    case MessageError.emptyBody:
      return "Write a message before sending.";
    case MessageError.bodyTooLong:
      return "That message is too long. Keep it under 2,000 characters.";
    default:
      return "Something went wrong. Please try again.";
  }
}

function initials(name: string): string {
  return name.slice(0, 1).toUpperCase();
}

function ConversationRow({
  conversation,
  active,
  index,
  onSelect,
}: {
  conversation: ConversationSummary;
  active: boolean;
  index: number;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      data-ocid={`messages.conversation_row.${index + 1}`}
      onClick={onSelect}
      aria-current={active ? "true" : undefined}
      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition-colors ${
        active
          ? "border-primary/40 bg-accent/10"
          : "border-transparent hover:bg-muted/60"
      }`}
    >
      <Avatar className="size-10 shrink-0">
        <AvatarFallback className="bg-accent text-accent-foreground">
          {initials(conversation.otherUsername)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-medium text-foreground">
            {formatStitcherName(conversation.otherUsername)}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground">
            {formatRelativeTime(conversation.lastMessageAt)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm text-muted-foreground">
            {conversation.lastMessageBody ?? "No messages yet"}
          </p>
          {conversation.unreadCount > 0n ? (
            <span
              data-ocid={`messages.conversation_unread.${index + 1}`}
              className="shrink-0 rounded-full bg-destructive px-2 py-0.5 text-[11px] font-semibold text-destructive-foreground"
            >
              {conversation.unreadCount.toString()}
            </span>
          ) : null}
        </div>
      </div>
    </button>
  );
}

function MessageBubble({ message, mine }: { message: Message; mine: boolean }) {
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-2.5 sm:max-w-[70%] ${
          mine
            ? "bg-primary text-primary-foreground"
            : "border bg-muted/60 text-foreground"
        }`}
      >
        <p className="whitespace-pre-wrap break-words text-sm">
          {message.body}
        </p>
        <p
          className={`mt-1 text-right text-[11px] ${
            mine ? "text-primary-foreground/70" : "text-muted-foreground"
          }`}
        >
          {formatRelativeTime(message.createdAt)}
        </p>
      </div>
    </div>
  );
}

function RecipientPicker({
  onPick,
  onClose,
  pending,
  error,
}: {
  onPick: (user: User) => void;
  onClose: () => void;
  pending: boolean;
  error: string | null;
}) {
  const [term, setTerm] = useState("");
  const { data: results, isLoading } = useSearchMembers(term);
  const members = results ?? [];

  return (
    <div
      data-ocid="messages.recipient_picker"
      className="rounded-2xl border bg-card p-4 card-shadow"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold text-foreground">
          New message
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          data-ocid="messages.recipient_close_button"
          className="rounded-full"
          aria-label="Close recipient picker"
          onClick={onClose}
        >
          <X className="size-4" />
        </Button>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          data-ocid="messages.search_input"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Search members by name…"
          aria-label="Search members"
          className="rounded-full bg-background pl-9"
          autoFocus
        />
      </div>
      {error && (
        <p
          data-ocid="messages.start_error"
          className="mt-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      <div className="mt-3 max-h-72 overflow-y-auto">
        {term.trim().length === 0 ? (
          <p className="px-1 py-6 text-center text-sm text-muted-foreground">
            Type a name to find a member to message.
          </p>
        ) : isLoading ? (
          <div className="space-y-2" data-ocid="messages.search_loading_state">
            {Array.from({ length: 3 }, (_, i) => `member-skeleton-${i}`).map(
              (id) => (
                <Skeleton key={id} className="h-12 w-full rounded-xl" />
              ),
            )}
          </div>
        ) : members.length === 0 ? (
          <p
            data-ocid="messages.search_empty_state"
            className="px-1 py-6 text-center text-sm text-muted-foreground"
          >
            No members match “{term.trim()}”.
          </p>
        ) : (
          <ul className="space-y-1">
            {members.map((member, index) => (
              <li key={member.id.toString()}>
                <button
                  type="button"
                  data-ocid={`messages.member_row.${index + 1}`}
                  onClick={() => onPick(member)}
                  disabled={pending}
                  className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted/60 disabled:opacity-60"
                >
                  <Avatar className="size-9 shrink-0">
                    {member.avatar ? (
                      <AvatarImage
                        src={member.avatar.getDirectURL()}
                        alt={`${member.username}'s avatar`}
                      />
                    ) : null}
                    <AvatarFallback className="bg-accent text-accent-foreground">
                      {initials(member.username)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="truncate font-medium text-foreground">
                    {formatStitcherName(member.username)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function MessagesPage() {
  const navigate = useNavigate();
  const { to } = useSearch({ strict: false }) as { to?: string };
  const { isAuthenticated, isLoggingIn, login, identity } = useAuth();
  const callerPrincipal = identity?.getPrincipal().toString() ?? null;

  const [activeId, setActiveId] = useState<bigint | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);

  const conversationsQuery = useListMyConversations(isAuthenticated);
  const conversations = conversationsQuery.data ?? [];

  const messagesQuery = useGetConversationMessages(activeId, isAuthenticated);
  const sendMessage = useSendMessage();
  const startConversation = useStartConversation();
  const markConversationRead = useMarkConversationRead();
  const { mutate: markRead } = markConversationRead;
  // Refresh the unread summary when the panel mounts/opens so the navbar dot
  // reflects current backend state (criterion: refresh on panel open).
  const unreadSummaryQuery = useGetMyUnreadSummary(isAuthenticated);
  const { refetch: refetchUnread } = unreadSummaryQuery;

  // Mark the active conversation read whenever it changes (row click or the
  // `?to=` deep link resolving to a thread). The backend clears that
  // conversation's unread state and returns the refreshed summary, which the
  // mutation seeds into the cache so the navbar dot clears immediately.
  useEffect(() => {
    if (!isAuthenticated || activeId === null) return;
    markRead(activeId);
  }, [isAuthenticated, activeId, markRead]);

  // Refresh the unread summary once when the panel opens.
  useEffect(() => {
    if (!isAuthenticated) return;
    void refetchUnread();
  }, [isAuthenticated, refetchUnread]);

  // Resolve a `?to=<username>` deep link (from a profile's Message button) into
  // a conversation once, then strip the param so a reload doesn't re-trigger.
  const { data: targetUser } = useGetUserByUsername(
    isAuthenticated && to ? to : "",
  );
  const handledTargetRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isAuthenticated || !to || !targetUser) return;
    if (handledTargetRef.current === to) return;
    handledTargetRef.current = to;
    if (targetUser.id.toString() === callerPrincipal) {
      setStartError("You can't start a conversation with yourself.");
      return;
    }
    startConversation.mutate(targetUser.id, {
      onSuccess: (result) => {
        if (result.__kind__ === "ok") {
          setActiveId(result.ok);
          setStartError(null);
        } else {
          setStartError(messageErrorText(result.err));
        }
      },
      onError: () => setStartError("Could not start the conversation."),
    });
    void navigate({ to: "/messages", search: {}, replace: true });
  }, [
    isAuthenticated,
    to,
    targetUser,
    callerPrincipal,
    startConversation,
    navigate,
  ]);

  // Keep the newest message in view when a thread loads or grows.
  const messageCount =
    messagesQuery.data?.__kind__ === "ok" ? messagesQuery.data.ok.length : 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-scroll when the thread or its message count changes
  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ block: "end" });
  }, [messageCount, activeId]);

  // A thread the caller can no longer read (not a participant / gone) drops
  // back to the conversation list with the reason shown.
  const threadError =
    messagesQuery.data?.__kind__ === "err" ? messagesQuery.data.err : null;
  useEffect(() => {
    if (!threadError) return;
    setStartError(messageErrorText(threadError));
    setActiveId(null);
  }, [threadError]);

  if (!isAuthenticated) {
    return (
      <div className="container py-16">
        <div
          data-ocid="messages.login_prompt"
          className="card-shadow mx-auto max-w-md rounded-2xl border bg-card p-8 text-center"
        >
          <div className="mx-auto mb-4 flex size-14 items-center justify-center rounded-full bg-accent/15">
            <LogIn className="size-7 text-accent" />
          </div>
          <h1 className="font-display text-2xl font-bold text-foreground">
            Sign in to read your messages
          </h1>
          <p className="mt-2 text-muted-foreground">
            Direct messages are private to you and the member you're talking to.
            Log in with Internet Identity to get started.
          </p>
          <Button
            data-ocid="messages.login_button"
            className="mt-6 rounded-full bg-primary text-primary-foreground"
            onClick={() => login()}
            disabled={isLoggingIn}
          >
            {isLoggingIn ? "Signing in…" : "Sign in"}
          </Button>
        </div>
      </div>
    );
  }

  const activeConversation =
    conversations.find((c) => c.id === activeId) ?? null;
  const threadMessages =
    messagesQuery.data?.__kind__ === "ok" ? messagesQuery.data.ok : [];

  const handlePick = (user: User) => {
    setStartError(null);
    startConversation.mutate(user.id, {
      onSuccess: (result) => {
        if (result.__kind__ === "ok") {
          setActiveId(result.ok);
          setPickerOpen(false);
        } else {
          setStartError(messageErrorText(result.err));
        }
      },
      onError: () => setStartError("Could not start the conversation."),
    });
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeId === null) return;
    const body = draft.trim();
    if (body.length === 0) return;
    setSendError(null);
    setDraft("");
    sendMessage.mutate(
      { conversationId: activeId, body },
      {
        onSuccess: (result) => {
          if (result.__kind__ === "err") {
            setSendError(messageErrorText(result.err));
            setDraft((current) => (current === "" ? body : current));
          }
        },
        onError: () => {
          setSendError("Could not send your message. Please try again.");
          setDraft((current) => (current === "" ? body : current));
        },
      },
    );
  };

  const canSend = draft.trim().length > 0 && !sendMessage.isPending;

  return (
    <div data-ocid="messages.page" className="container py-8 sm:py-10">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-foreground">
            Messages
          </h1>
          <p className="mt-1 text-muted-foreground">
            Private conversations with other In Stitches members.
          </p>
        </div>
        <Button
          type="button"
          data-ocid="messages.new_button"
          className="rounded-full bg-primary text-primary-foreground"
          onClick={() => {
            setStartError(null);
            setPickerOpen((open) => !open);
          }}
        >
          <Plus className="size-4" />
          New message
        </Button>
      </header>

      {startError && (
        <p
          data-ocid="messages.error_state"
          className="mb-4 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          {startError}
        </p>
      )}

      {pickerOpen && (
        <div className="mb-6">
          <RecipientPicker
            onPick={handlePick}
            onClose={() => setPickerOpen(false)}
            pending={startConversation.isPending}
            error={null}
          />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
        {/* Conversation list */}
        <Card
          data-ocid="messages.conversation_list"
          className={`card-shadow flex h-[28rem] flex-col overflow-hidden rounded-2xl ${
            activeId !== null ? "hidden lg:flex" : ""
          }`}
        >
          <CardContent className="min-h-0 flex-1 overflow-y-auto p-2">
            {conversationsQuery.isLoading ? (
              <div
                className="space-y-2 p-2"
                data-ocid="messages.list_loading_state"
              >
                {Array.from({ length: 4 }, (_, i) => `conv-skeleton-${i}`).map(
                  (id) => (
                    <Skeleton key={id} className="h-16 w-full rounded-xl" />
                  ),
                )}
              </div>
            ) : conversationsQuery.isError ? (
              <div className="p-2">
                <ErrorState
                  dataOcid="messages.list_error_state"
                  title="Couldn't load conversations"
                  description="We couldn't fetch your messages. Please try again."
                  onRetry={() => conversationsQuery.refetch()}
                />
              </div>
            ) : conversations.length === 0 ? (
              <div
                data-ocid="messages.empty_state"
                className="flex flex-col items-center gap-3 px-4 py-12 text-center"
              >
                <div className="flex size-14 items-center justify-center rounded-full bg-muted/50">
                  <MessagesSquare className="size-7 text-muted-foreground" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-semibold text-foreground">
                    No conversations yet
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Start a private chat with another member using “New
                    message”.
                  </p>
                </div>
              </div>
            ) : (
              <ul className="space-y-1">
                {conversations.map((conversation, index) => (
                  <li key={conversation.id.toString()}>
                    <ConversationRow
                      conversation={conversation}
                      active={conversation.id === activeId}
                      index={index}
                      onSelect={() => {
                        setStartError(null);
                        setSendError(null);
                        setActiveId(conversation.id);
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Thread */}
        <Card
          data-ocid="messages.thread"
          className={`card-shadow flex h-[28rem] flex-col overflow-hidden rounded-2xl ${
            activeId === null ? "hidden lg:flex" : "flex"
          }`}
        >
          {activeId === null ? (
            <CardContent className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center">
              <div className="flex size-14 items-center justify-center rounded-full bg-muted/50">
                <MessageSquare className="size-7 text-muted-foreground" />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-foreground">
                  Select a conversation
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Choose a conversation on the left, or start a new one.
                </p>
              </div>
            </CardContent>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b px-4 py-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  data-ocid="messages.back_button"
                  className="rounded-full lg:hidden"
                  aria-label="Back to conversations"
                  onClick={() => setActiveId(null)}
                >
                  <ArrowLeft className="size-4" />
                </Button>
                <Avatar className="size-9 shrink-0">
                  <AvatarFallback className="bg-accent text-accent-foreground">
                    {initials(activeConversation?.otherUsername ?? "?")}
                  </AvatarFallback>
                </Avatar>
                <h2 className="truncate font-display text-lg font-semibold text-foreground">
                  {activeConversation
                    ? formatStitcherName(activeConversation.otherUsername)
                    : "Conversation"}
                </h2>
              </div>

              <div
                data-ocid="messages.message_list"
                className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4"
              >
                {messagesQuery.isLoading ? (
                  <div
                    className="space-y-3"
                    data-ocid="messages.thread_loading_state"
                  >
                    {Array.from(
                      { length: 3 },
                      (_, i) => `msg-skeleton-${i}`,
                    ).map((id) => (
                      <Skeleton key={id} className="h-12 w-2/3 rounded-2xl" />
                    ))}
                  </div>
                ) : threadMessages.length === 0 ? (
                  <p
                    data-ocid="messages.thread_empty_state"
                    className="py-10 text-center text-sm text-muted-foreground"
                  >
                    No messages yet. Say hello to start the conversation.
                  </p>
                ) : (
                  threadMessages.map((message) => (
                    <MessageBubble
                      key={message.id.toString()}
                      message={message}
                      mine={message.sender.toString() === callerPrincipal}
                    />
                  ))
                )}
                <div ref={threadEndRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="border-t px-4 py-3"
                data-ocid="messages.composer"
              >
                {sendError && (
                  <p
                    data-ocid="messages.send_error"
                    className="mb-2 text-sm text-destructive"
                  >
                    {sendError}
                  </p>
                )}
                <div className="flex items-end gap-2">
                  <Textarea
                    data-ocid="messages.composer_input"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={`Message ${
                      activeConversation
                        ? formatStitcherName(activeConversation.otherUsername)
                        : ""
                    }…`}
                    aria-label="Message"
                    rows={2}
                    maxLength={2000}
                    className="min-h-[2.75rem] flex-1 resize-none rounded-xl bg-background"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if (canSend) handleSend(e);
                      }
                    }}
                  />
                  <Button
                    type="submit"
                    data-ocid="messages.send_button"
                    disabled={!canSend}
                    className="rounded-full bg-primary text-primary-foreground"
                  >
                    <Send className="size-4" />
                    <span className="hidden sm:inline">Send</span>
                  </Button>
                </div>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
