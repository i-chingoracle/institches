import Principal "mo:core/Principal";
import Map "mo:core/Map";
import Int "mo:core/Int";
import Time "mo:core/Time";
import Result "mo:core/Result";
import Types "../types/messages";
import Common "../types/common";
import UserTypes "../types/users";

module {
  // Canonical ordering of a pair of principals so a pair always maps to exactly
  // one conversation. Principals are compared by their text form, which is a
  // stable total order independent of the underlying byte layout.
  public func canonicalPair(a : Principal, b : Principal) : (Principal, Principal) {
    if (Principal.compare(a, b) == #less) {
      (a, b);
    } else {
      (b, a);
    };
  };

  // Whether `caller` is one of the two participants of `conversation`.
  func isParticipant(conversation : Types.Conversation, caller : Principal) : Bool {
    conversation.participants.any(func p = p == caller);
  };

  // The other participant of a conversation, relative to `caller`.
  func otherParticipant(conversation : Types.Conversation, caller : Principal) : Principal {
    switch (conversation.participants.find(func p = p != caller)) {
      case (?other) { other };
      case null { caller };
    };
  };

  // The newest message id in a conversation (0 when it has no messages).
  func latestMessageId(messages : Map.Map<Nat, Types.Message>, conversationId : Nat) : Nat {
    var latest = 0;
    for (message in messages.values()) {
      if (message.conversationId == conversationId and message.id > latest) {
        latest := message.id;
      };
    };
    latest;
  };

  // The number of messages in a conversation addressed to `member` whose id is
  // greater than the member's stored read marker (absent marker = 0).
  func unreadCountFor(
    messages : Map.Map<Nat, Types.Message>,
    conversationReads : Map.Map<(Principal, Nat), Nat>,
    member : Principal,
    conversationId : Nat,
  ) : Nat {
    let marker = conversationReads.get((member, conversationId)) ?? 0;
    var count = 0;
    for (message in messages.values()) {
      if (message.conversationId == conversationId and message.recipient == member and message.id > marker) {
        count += 1;
      };
    };
    count;
  };

  // Creates the conversation between `caller` and `other` if it does not exist,
  // otherwise returns the existing conversation id. Starting a conversation with
  // an existing partner always opens the existing thread.
  public func startConversation(
    conversations : Map.Map<Nat, Types.Conversation>,
    conversationByPair : Map.Map<(Principal, Principal), Nat>,
    nextConversationId : { var next : Nat },
    users : Map.Map<Principal, UserTypes.User>,
    caller : Principal,
    other : Principal,
  ) : Types.StartConversationResult {
    if (caller.isAnonymous()) {
      return #err(#anonymous);
    };
    if (caller == other) {
      return #err(#selfMessage);
    };
    if (not users.containsKey(other)) {
      return #err(#unknownRecipient);
    };
    let pair = canonicalPair(caller, other);
    switch (conversationByPair.get(pair)) {
      case (?existingId) { #ok(existingId) };
      case null {
        let id = nextConversationId.next;
        nextConversationId.next := id + 1;
        let now = Time.now();
        conversations.add(id, {
          id;
          participants = [pair.0, pair.1];
          createdAt = now;
          lastMessageAt = now;
        });
        conversationByPair.add(pair, id);
        #ok(id);
      };
    };
  };

  // The caller's conversations, newest activity first, with the other
  // participant's username, a preview of the last message body, and the
  // caller's unread count for each thread.
  public func listMyConversations(
    conversations : Map.Map<Nat, Types.Conversation>,
    messages : Map.Map<Nat, Types.Message>,
    conversationReads : Map.Map<(Principal, Nat), Nat>,
    users : Map.Map<Principal, UserTypes.User>,
    caller : Principal,
  ) : [Types.ConversationSummary] {
    if (caller.isAnonymous()) {
      return [];
    };
    let mine = conversations.values().filter(func c = isParticipant(c, caller)).toArray();
    let sorted = mine.sort(func (a, b) = Int.compare(b.lastMessageAt, a.lastMessageAt));
    sorted.map(func (conversation) {
      let other = otherParticipant(conversation, caller);
      let otherUsername = switch (users.get(other)) {
        case (?u) { u.username };
        case null { "" };
      };
      // Find the newest message body by id for the preview.
      var newestId = 0;
      var newestBody : ?Text = null;
      var newestAt = conversation.lastMessageAt;
      for (message in messages.values()) {
        if (message.conversationId == conversation.id and message.id >= newestId) {
          newestId := message.id;
          newestBody := ?message.body;
          newestAt := message.createdAt;
        };
      };
      {
        id = conversation.id;
        otherParticipant = other;
        otherUsername;
        lastMessageBody = newestBody;
        lastMessageAt = newestAt;
        unreadCount = unreadCountFor(messages, conversationReads, caller, conversation.id);
      };
    });
  };

  // The messages of one conversation, oldest first. Only a participant may read
  // them.
  public func getConversationMessages(
    conversations : Map.Map<Nat, Types.Conversation>,
    messages : Map.Map<Nat, Types.Message>,
    caller : Principal,
    conversationId : Nat,
  ) : Result.Result<[Types.Message], Types.MessageError> {
    switch (conversations.get(conversationId)) {
      case null { #err(#unknownConversation) };
      case (?conversation) {
        if (not isParticipant(conversation, caller)) {
          return #err(#notParticipant);
        };
        let thread = messages.values().filter(func m = m.conversationId == conversationId).toArray();
        #ok(thread.sort(func (a, b) = Int.compare(a.id, b.id)));
      };
    };
  };

  // Appends a message to a conversation the caller participates in, and bumps
  // the conversation's last-activity timestamp. Sending never marks the
  // caller's own conversation unread: the caller's read marker is advanced past
  // the message they just sent.
  public func sendMessage(
    conversations : Map.Map<Nat, Types.Conversation>,
    messages : Map.Map<Nat, Types.Message>,
    conversationReads : Map.Map<(Principal, Nat), Nat>,
    nextMessageId : { var next : Nat },
    _users : Map.Map<Principal, UserTypes.User>,
    caller : Principal,
    conversationId : Nat,
    body : Text,
  ) : Types.SendMessageResult {
    if (caller.isAnonymous()) {
      return #err(#anonymous);
    };
    let conversation = switch (conversations.get(conversationId)) {
      case null { return #err(#unknownConversation) };
      case (?c) { c };
    };
    if (not isParticipant(conversation, caller)) {
      return #err(#notParticipant);
    };
    let trimmed = body.trim(#predicate(func (ch) = ch == ' ' or ch == '\n' or ch == '\t' or ch == '\r'));
    if (trimmed.size() == 0) {
      return #err(#emptyBody);
    };
    if (body.size() > Types.MAX_MESSAGE_BODY_CHARS) {
      return #err(#bodyTooLong);
    };
    let recipient = otherParticipant(conversation, caller);
    let id = nextMessageId.next;
    nextMessageId.next := id + 1;
    let now = Time.now();
    let message : Types.Message = {
      id;
      conversationId;
      sender = caller;
      recipient;
      body;
      createdAt = now;
    };
    messages.add(id, message);
    conversations.add(conversationId, { conversation with lastMessageAt = now });
    // Advance the sender's own read marker so their own message is never unread
    // for them.
    conversationReads.add((caller, conversationId), id);
    #ok(message);
  };

  // The caller's unread state across all of their conversations: the total
  // unread count and the per-conversation counts. Anonymous callers get an
  // empty summary.
  public func getMyUnreadSummary(
    conversations : Map.Map<Nat, Types.Conversation>,
    messages : Map.Map<Nat, Types.Message>,
    conversationReads : Map.Map<(Principal, Nat), Nat>,
    caller : Principal,
  ) : Types.UnreadSummary {
    if (caller.isAnonymous()) {
      return { total = 0; perConversation = [] };
    };
    var total = 0;
    let perConversation = conversations.values().filter(func c = isParticipant(c, caller)).map(func (conversation) {
      let count = unreadCountFor(messages, conversationReads, caller, conversation.id);
      total += count;
      { conversationId = conversation.id; unreadCount = count };
    }).toArray();
    { total; perConversation };
  };

  // Marks one conversation read for the caller by advancing the caller's read
  // marker to the newest message in the thread. Only a participant may mark a
  // conversation read; a non-participant gets #notParticipant and an unknown id
  // gets #unknownConversation. Returns the caller's unread summary after the
  // update.
  public func markConversationRead(
    conversations : Map.Map<Nat, Types.Conversation>,
    messages : Map.Map<Nat, Types.Message>,
    conversationReads : Map.Map<(Principal, Nat), Nat>,
    caller : Principal,
    conversationId : Nat,
  ) : Types.MarkReadResult {
    if (caller.isAnonymous()) {
      return #err(#anonymous);
    };
    let conversation = switch (conversations.get(conversationId)) {
      case null { return #err(#unknownConversation) };
      case (?c) { c };
    };
    if (not isParticipant(conversation, caller)) {
      return #err(#notParticipant);
    };
    let latest = latestMessageId(messages, conversationId);
    let current = conversationReads.get((caller, conversationId)) ?? 0;
    if (latest > current) {
      conversationReads.add((caller, conversationId), latest);
    };
    #ok(getMyUnreadSummary(conversations, messages, conversationReads, caller));
  };

  // Members whose username contains `term` (case-insensitive), excluding the
  // caller, capped at 20 results. Returns the public User record.
  public func searchMembers(
    users : Map.Map<Principal, UserTypes.User>,
    caller : Principal,
    term : Text,
  ) : [UserTypes.User] {
    let needle = term.toLower();
    let matches = users.values().filter(func u = u.id != caller and u.username.toLower().contains(#text needle)).toArray();
    matches.sliceToArray(0, if (matches.size() > 20) { 20 } else { matches.size() });
  };
};
