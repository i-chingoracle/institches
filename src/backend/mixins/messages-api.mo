import Principal "mo:core/Principal";
import Map "mo:core/Map";
import Result "mo:core/Result";
import Types "../types/messages";
import UserTypes "../types/users";
import MessagesLib "../lib/messages";

mixin (
  conversations : Map.Map<Nat, Types.Conversation>,
  messages : Map.Map<Nat, Types.Message>,
  conversationByPair : Map.Map<(Principal, Principal), Nat>,
  conversationReads : Map.Map<(Principal, Nat), Nat>,
  nextConversationId : { var next : Nat },
  nextMessageId : { var next : Nat },
  users : Map.Map<Principal, UserTypes.User>,
) {
  // Starts a conversation with `other`, or returns the existing thread id when
  // one already exists. Anonymous callers get #anonymous.
  public shared ({ caller }) func startConversation(other : Principal) : async Types.StartConversationResult {
    MessagesLib.startConversation(conversations, conversationByPair, nextConversationId, users, caller, other);
  };

  // Alias of startConversation for the "message this member" entry point.
  public shared ({ caller }) func getOrCreateConversationWith(other : Principal) : async Types.StartConversationResult {
    MessagesLib.startConversation(conversations, conversationByPair, nextConversationId, users, caller, other);
  };

  // The caller's own conversations, newest activity first, each carrying the
  // caller's unread count for that thread.
  public query ({ caller }) func listMyConversations() : async [Types.ConversationSummary] {
    MessagesLib.listMyConversations(conversations, messages, conversationReads, users, caller);
  };

  // The messages of one conversation, oldest first. Only a participant may read.
  public query ({ caller }) func getConversationMessages(conversationId : Nat) : async Result.Result<[Types.Message], Types.MessageError> {
    MessagesLib.getConversationMessages(conversations, messages, caller, conversationId);
  };

  // Sends a message in a conversation the caller participates in.
  public shared ({ caller }) func sendMessage(conversationId : Nat, body : Text) : async Types.SendMessageResult {
    MessagesLib.sendMessage(conversations, messages, conversationReads, nextMessageId, users, caller, conversationId, body);
  };

  // The caller's unread state across all conversations: the total unread count
  // and the per-conversation counts. Drives the red dot on the Messages link.
  public query ({ caller }) func getMyUnreadSummary() : async Types.UnreadSummary {
    MessagesLib.getMyUnreadSummary(conversations, messages, conversationReads, caller);
  };

  // Marks one conversation read for the caller. Only a participant may mark it
  // read; a non-participant gets #notParticipant and an unknown id gets
  // #unknownConversation. Returns the caller's unread summary after the update.
  public shared ({ caller }) func markConversationRead(conversationId : Nat) : async Types.MarkReadResult {
    MessagesLib.markConversationRead(conversations, messages, conversationReads, caller, conversationId);
  };

  // Members matching `term` by username, excluding the caller. Not admin-gated.
  public query ({ caller }) func searchMembers(term : Text) : async [UserTypes.User] {
    MessagesLib.searchMembers(users, caller, term);
  };
};
