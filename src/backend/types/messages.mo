import Common "../types/common";
import Result "mo:core/Result";

// Direct messaging domain types.
//
// One conversation thread per pair of members. The pair is stored in a
// canonical order (see `conversationByPair` in the implementation) so a pair of
// members always maps to exactly one thread. Messages are text-only and carry
// the sender, the recipient and a timestamp.
//
// Unread tracking: a message counts as unread for its recipient until that
// recipient opens the conversation. The per-member, per-conversation unread
// state lives in the `conversationReads` stable map (see main.mo), keyed by
// (member, conversationId) and holding the id of the newest message the member
// has seen in that conversation. A conversation has unread messages for a
// member when it holds at least one message addressed to that member whose id
// is greater than the stored read marker (or when no marker exists yet).
module {
  public type ConversationId = Nat;

  // The maximum number of characters allowed in a message body.
  public let MAX_MESSAGE_BODY_CHARS : Nat = 2000;

  // A conversation between exactly two members. `participants` always holds
  // exactly two principals, stored in a canonical order so a pair maps to one
  // thread.
  public type Conversation = {
    id : Nat;
    participants : [Common.UserId];
    createdAt : Common.Timestamp;
    lastMessageAt : Common.Timestamp;
  };

  // A single direct message inside a conversation.
  public type Message = {
    id : Nat;
    conversationId : Nat;
    sender : Common.UserId;
    recipient : Common.UserId;
    body : Text;
    createdAt : Common.Timestamp;
  };

  // One row in a member's conversation list: the other participant and a
  // preview of the most recent message. `unreadCount` is the number of messages
  // in this thread addressed to the caller that the caller has not yet seen
  // (0 when the thread is fully read).
  public type ConversationSummary = {
    id : Nat;
    otherParticipant : Common.UserId;
    otherUsername : Text;
    lastMessageBody : ?Text;
    lastMessageAt : Common.Timestamp;
    unreadCount : Nat;
  };

  // The caller's unread state across all of their conversations. `total` is the
  // sum of `perConversation` counts; the red dot on the Messages link shows
  // while `total > 0`.
  public type UnreadSummary = {
    total : Nat;
    perConversation : [ConversationUnread];
  };

  // The unread count for one conversation of the caller.
  public type ConversationUnread = {
    conversationId : ConversationId;
    unreadCount : Nat;
  };

  // The specific reason a direct-message action failed.
  public type MessageError = {
    #anonymous;
    #selfMessage;
    #unknownRecipient;
    #notParticipant;
    #emptyBody;
    #bodyTooLong;
    #unknownConversation;
  };

  public type SendMessageResult = Result.Result<Message, MessageError>;
  public type StartConversationResult = Result.Result<ConversationId, MessageError>;

  // The result of marking a conversation read. `#ok` carries the caller's
  // unread summary after the update, so the frontend can refresh the indicator
  // from the same response.
  public type MarkReadResult = Result.Result<UnreadSummary, MessageError>;
};
