import * as React from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Edit3,
  FileText,
  Loader2,
  Lock,
  MessageCircle,
  Mic,
  Paperclip,
  Plus,
  Reply,
  Search,
  Send,
  Square,
  Trash2,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { listMyCircles, type CircleRow } from '@/services/circles';
import { listMyFriends, type FriendItem } from '@/services/friends';
import {
  MAX_MESSAGE_LENGTH,
  createCircleConversation,
  deleteMessage,
  editMessage,
  getOrCreateDirectConversation,
  listConversationMembers,
  listConversationsSummary,
  listMessageAttachments,
  listMessageReactions,
  listMessages,
  markConversationRead,
  searchConversationMessages,
  sendMessage,
  toggleMessageReaction,
  uploadMessageAttachment,
  type ConversationMemberRow,
  type ConversationSummary,
  type HydratedAttachment,
  type MessageReactionRow,
  type MessageRow,
  type SearchMessageResult,
} from '@/services/messages';

const QUICK_EMOJIS = ['❤️', '😂', '👍', '🔥', '✨'];

function getConversationTitle(conv: ConversationSummary): string {
  if (conv.type === 'direct') return conv.other_display_name || conv.other_username || 'Direct chat';
  return conv.title || 'Circle group';
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function MessagesPage() {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const recorder = useVoiceRecorder();

  const [conversations, setConversations] = React.useState<ConversationSummary[]>([]);
  const [convSearch, setConvSearch] = React.useState('');
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [isLoadingConvs, setIsLoadingConvs] = React.useState(true);

  const [messages, setMessages] = React.useState<MessageRow[]>([]);
  const [attachments, setAttachments] = React.useState<HydratedAttachment[]>([]);
  const [reactions, setReactions] = React.useState<MessageReactionRow[]>([]);
  const [members, setMembers] = React.useState<ConversationMemberRow[]>([]);
  const [isLoadingThread, setIsLoadingThread] = React.useState(false);

  const [draft, setDraft] = React.useState('');
  const [pendingFile, setPendingFile] = React.useState<File | null>(null);
  const [replyTo, setReplyTo] = React.useState<MessageRow | null>(null);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editDraft, setEditDraft] = React.useState('');
  const [isSending, setIsSending] = React.useState(false);

  const [isOnline, setIsOnline] = React.useState(true);
  const [typingUsers, setTypingUsers] = React.useState<string[]>([]);
  const [showMsgSearch, setShowMsgSearch] = React.useState(false);
  const [msgQuery, setMsgQuery] = React.useState('');
  const [searchResults, setSearchResults] = React.useState<SearchMessageResult[] | null>(null);

  const [newOpen, setNewOpen] = React.useState(false);
  const [newTab, setNewTab] = React.useState<'direct' | 'group'>('direct');
  const [friends, setFriends] = React.useState<FriendItem[]>([]);
  const [circles, setCircles] = React.useState<CircleRow[]>([]);
  const [groupCircleId, setGroupCircleId] = React.useState('');
  const [groupTitle, setGroupTitle] = React.useState('');

  const bottomRef = React.useRef<HTMLDivElement | null>(null);
  const typingChannelRef = React.useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const typingTimeoutRef = React.useRef<number | null>(null);

  const activeConv = conversations.find((c) => c.id === activeId) ?? null;

  const loadConversations = React.useCallback(async () => {
    try {
      const data = await listConversationsSummary();
      setConversations(data);
    } catch (err) {
      toast({
        title: 'Could not load conversations',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsLoadingConvs(false);
    }
  }, [toast]);

  React.useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  const loadThread = React.useCallback(async (conversationId: string) => {
    setIsLoadingThread(true);
    try {
      const [msgs, atts, mems] = await Promise.all([
        listMessages(conversationId),
        listMessageAttachments(conversationId),
        listConversationMembers(conversationId),
      ]);
      setMessages(msgs);
      setAttachments(atts);
      setMembers(mems);
      const reacts = await listMessageReactions(msgs.map((m) => m.id));
      setReactions(reacts);
      await markConversationRead(conversationId);
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, unread_count: 0 } : c))
      );
    } catch (err) {
      toast({
        title: 'Could not load messages',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsLoadingThread(false);
    }
  }, [toast]);

  React.useEffect(() => {
    if (!activeId) return;
    setSearchResults(null);
    setMsgQuery('');
    setShowMsgSearch(false);
    void loadThread(activeId);
  }, [activeId, loadThread]);

  // Realtime subscription (postgres changes + typing presence)
  React.useEffect(() => {
    if (!activeId || !supabase || !user) return;

    const channel = supabase
      .channel(`conv:${activeId}`, {
        config: { presence: { key: user.id } },
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${activeId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const incoming = payload.new as MessageRow;
            setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
            if (incoming.sender_id !== user.id) {
              void markConversationRead(activeId);
            }
            void loadConversations();
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as MessageRow;
            setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
          } else if (payload.eventType === 'DELETE') {
            const removed = payload.old as { id: string };
            setMessages((prev) => prev.filter((m) => m.id !== removed.id));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'message_reactions' },
        () => {
          void listMessages(activeId).then((msgs) =>
            listMessageReactions(msgs.map((m) => m.id)).then(setReactions)
          );
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'conversation_members', filter: `conversation_id=eq.${activeId}` },
        (payload) => {
          const updated = payload.new as ConversationMemberRow;
          setMembers((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        }
      )
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{ typing?: boolean; name?: string }>();
        const activeNames: string[] = [];
        Object.entries(state).forEach(([uid, entries]) => {
          if (uid !== user.id && entries.some((e) => e.typing)) {
            activeNames.push(entries[0]?.name || 'Someone');
          }
        });
        setTypingUsers(activeNames);
      })
      .subscribe((status) => {
        setIsOnline(status === 'SUBSCRIBED');
      });

    typingChannelRef.current = channel;

    return () => {
      typingChannelRef.current = null;
      void supabase?.removeChannel(channel);
    };
  }, [activeId, user, loadConversations]);

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeId]);

  React.useEffect(() => {
    if (recorder.error) {
      toast({ title: recorder.error, variant: 'error' });
    }
  }, [recorder.error, toast]);

  const emitTyping = (typing: boolean) => {
    const ch = typingChannelRef.current;
    if (!ch || !user) return;
    void ch.track({ typing, name: profile?.display_name || user.email || 'Member' });
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    emitTyping(Boolean(value.trim()));
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => emitTyping(false), 2000);
  };

  const handleSend = async (e?: React.FormEvent<HTMLFormElement>, voiceFile?: File | null) => {
    e?.preventDefault();
    if (!activeId || !user) return;
    const attachmentFile = voiceFile ?? pendingFile;
    if (!draft.trim() && !attachmentFile) return;

    setIsSending(true);
    emitTyping(false);
    try {
      const msg = await sendMessage({
        conversationId: activeId,
        senderId: user.id,
        body: draft,
        replyToId: replyTo?.id ?? null,
      });

      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));

      if (attachmentFile) {
        const uploaded = await uploadMessageAttachment({
          conversationId: activeId,
          messageId: msg.id,
          userId: user.id,
          file: attachmentFile,
        });
        setAttachments((prev) => [...prev, uploaded]);
      }

      setDraft('');
      setPendingFile(null);
      setReplyTo(null);
      await loadConversations();
    } catch (err) {
      toast({
        title: 'Failed to send message',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleStopVoiceAndSend = async () => {
    const file = await recorder.stop();
    if (file) {
      await handleSend(undefined, file);
    }
  };

  const handleSaveEdit = async (messageId: string) => {
    try {
      const updated = await editMessage(messageId, editDraft);
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setEditingId(null);
      setEditDraft('');
    } catch (err) {
      toast({
        title: 'Could not edit message',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleDelete = async (messageId: string) => {
    try {
      await deleteMessage(messageId);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, body: null, deleted_at: new Date().toISOString() } : m
        )
      );
    } catch (err) {
      toast({
        title: 'Could not delete message',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleReaction = async (messageId: string, emoji: string) => {
    if (!user) return;
    const existing = reactions.find(
      (r) => r.message_id === messageId && r.user_id === user.id && r.emoji === emoji
    );
    try {
      await toggleMessageReaction({ messageId, userId: user.id, emoji, existingId: existing?.id });
      const refreshed = await listMessageReactions(messages.map((m) => m.id));
      setReactions(refreshed);
    } catch (err) {
      toast({
        title: 'Could not update reaction',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleSearchMessages = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!activeId || !msgQuery.trim()) return;
    try {
      const results = await searchConversationMessages(activeId, msgQuery);
      setSearchResults(results);
    } catch (err) {
      toast({
        title: 'Search failed',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const openNewDialog = async () => {
    setNewOpen(true);
    try {
      const [friendRows, circleRows] = await Promise.all([listMyFriends(), listMyCircles()]);
      setFriends(friendRows);
      setCircles(circleRows);
      if (circleRows[0] && !groupCircleId) setGroupCircleId(circleRows[0].id);
    } catch {
      // handled gracefully inside modal
    }
  };

  const handleStartDirect = async (friendId: string) => {
    try {
      const convId = await getOrCreateDirectConversation(friendId);
      setNewOpen(false);
      await loadConversations();
      setActiveId(convId);
    } catch (err) {
      toast({
        title: 'Cannot start conversation',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleCreateGroup = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!groupCircleId || !groupTitle.trim()) return;
    try {
      const convId = await createCircleConversation(groupCircleId, groupTitle.trim());
      setGroupTitle('');
      setNewOpen(false);
      await loadConversations();
      setActiveId(convId);
    } catch (err) {
      toast({
        title: 'Cannot create group chat',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const filteredConvs = conversations.filter((c) =>
    getConversationTitle(c).toLowerCase().includes(convSearch.trim().toLowerCase())
  );

  const peerMembers = members.filter((m) => m.user_id !== user?.id);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Messages"
        description="Private 1-to-1 and circle group chats with real-time delivery."
        actions={
          <Button
            onClick={() => void openNewDialog()}
            className="bg-gradient-brand text-white shadow-glow-sm"
          >
            <Plus className="h-4 w-4" />
            New chat
          </Button>
        }
      />

      <div className="grid h-[calc(100vh-14.5rem)] min-h-[480px] gap-4 lg:grid-cols-3">
        {/* Conversation list */}
        <Card
          className={cn(
            'flex flex-col overflow-hidden border-border/80 bg-card/85',
            activeId ? 'hidden lg:flex' : 'flex'
          )}
        >
          <div className="border-b border-border/70 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search conversations"
                placeholder="Search conversations..."
                value={convSearch}
                onChange={(e) => setConvSearch(e.target.value)}
                className="h-9 pl-8 text-xs"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {isLoadingConvs ? (
              <div className="flex items-center justify-center py-10 text-xs text-muted-foreground">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Loading chats...
              </div>
            ) : filteredConvs.length === 0 ? (
              <p className="px-3 py-10 text-center text-xs text-muted-foreground">
                No conversations yet. Start a chat with an accepted friend or circle.
              </p>
            ) : (
              filteredConvs.map((conv) => {
                const title = getConversationTitle(conv);
                const selected = conv.id === activeId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => setActiveId(conv.id)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus-ring',
                      selected
                        ? 'border border-primary/40 bg-primary/15'
                        : 'border border-transparent hover:bg-secondary/70'
                    )}
                  >
                    <Avatar className="h-9 w-9 shrink-0">
                      <AvatarFallback>
                        {conv.type === 'direct' ? title.slice(0, 2).toUpperCase() : <Users className="h-4 w-4" />}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium text-foreground">{title}</p>
                        {conv.unread_count > 0 && (
                          <Badge className="h-5 min-w-5 justify-center px-1.5 text-[10px]">
                            {conv.unread_count}
                          </Badge>
                        )}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {conv.last_message_body || 'No messages yet'}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </Card>

        {/* Active chat panel */}
        <Card
          className={cn(
            'flex flex-col overflow-hidden border-border/80 bg-card/85 lg:col-span-2',
            activeId ? 'flex' : 'hidden lg:flex'
          )}
        >
          {!activeConv ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState
                icon={MessageCircle}
                title="Select a conversation"
                description="Choose an existing chat or start a new private thread with a friend or circle."
                className="w-full border-0 bg-transparent"
              />
            </div>
          ) : (
            <>
              {/* Header */}
              <div className="flex items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="lg:hidden"
                    aria-label="Back to conversations"
                    onClick={() => setActiveId(null)}
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-semibold text-foreground">
                      {getConversationTitle(activeConv)}
                    </p>
                    <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      {isOnline ? (
                        <Wifi className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <WifiOff className="h-3 w-3 text-amber-400" />
                      )}
                      {isOnline ? 'Connected · Realtime' : 'Reconnecting...'}
                      <span className="inline-flex items-center gap-0.5">
                        <Lock className="h-2.5 w-2.5 text-lavender" />
                        Private
                      </span>
                    </p>
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Search in conversation"
                  onClick={() => setShowMsgSearch((v) => !v)}
                >
                  <Search className="h-4 w-4" />
                </Button>
              </div>

              {showMsgSearch && (
                <form
                  onSubmit={(e) => void handleSearchMessages(e)}
                  className="flex items-center gap-2 border-b border-border/70 bg-secondary/40 px-3 py-2"
                >
                  <Input
                    placeholder="Search messages in this chat..."
                    value={msgQuery}
                    onChange={(e) => setMsgQuery(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <Button type="submit" size="sm">
                    Search
                  </Button>
                  {searchResults && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      onClick={() => {
                        setSearchResults(null);
                        setMsgQuery('');
                      }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </form>
              )}

              {/* Messages body */}
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {searchResults ? (
                  <div className="space-y-2">
                    <p className="text-xs text-muted-foreground">
                      {searchResults.length} matching message(s)
                    </p>
                    {searchResults.map((res) => (
                      <div key={res.id} className="rounded-lg border border-border bg-secondary/50 p-2.5 text-sm">
                        <p className="text-foreground">{res.body}</p>
                        <p className="mt-1 text-[10px] text-muted-foreground">
                          {new Date(res.created_at).toLocaleString()}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : isLoadingThread ? (
                  <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Loading history...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                    No messages yet. Say hello!
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.sender_id === user?.id;
                    const msgAttachments = attachments.filter((a) => a.message_id === msg.id);
                    const msgReactions = reactions.filter((r) => r.message_id === msg.id);
                    const repliedMsg = msg.reply_to_id
                      ? messages.find((m) => m.id === msg.reply_to_id)
                      : null;
                    const seenByPeer =
                      isMine &&
                      peerMembers.some(
                        (pm) => pm.last_read_at && new Date(pm.last_read_at) >= new Date(msg.created_at)
                      );

                    const groupedReactions = msgReactions.reduce<Record<string, { count: number; mine?: string }>>(
                      (acc, r) => {
                        const prev = acc[r.emoji] ?? { count: 0 };
                        prev.count += 1;
                        if (r.user_id === user?.id) prev.mine = r.id;
                        acc[r.emoji] = prev;
                        return acc;
                      },
                      {}
                    );

                    return (
                      <div
                        key={msg.id}
                        className={cn('group flex flex-col gap-1', isMine ? 'items-end' : 'items-start')}
                      >
                        <div
                          className={cn(
                            'max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm',
                            isMine
                              ? 'bg-primary text-primary-foreground rounded-br-sm'
                              : 'bg-secondary text-foreground rounded-bl-sm'
                          )}
                        >
                          {repliedMsg && (
                            <div className="mb-1.5 rounded-lg border-l-2 border-lavender/70 bg-black/20 px-2 py-1 text-[11px] opacity-85">
                              {repliedMsg.deleted_at ? 'Deleted message' : repliedMsg.body}
                            </div>
                          )}

                          {msg.deleted_at ? (
                            <p className="italic opacity-70">Message deleted</p>
                          ) : editingId === msg.id ? (
                            <div className="space-y-2">
                              <Input
                                value={editDraft}
                                onChange={(e) => setEditDraft(e.target.value)}
                                className="h-8 bg-background text-foreground"
                              />
                              <div className="flex justify-end gap-1">
                                <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                                  Cancel
                                </Button>
                                <Button size="sm" onClick={() => void handleSaveEdit(msg.id)}>
                                  Save
                                </Button>
                              </div>
                            </div>
                          ) : (
                            msg.body && <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                          )}

                          {msgAttachments.map((att) => (
                            <div key={att.id} className="mt-2">
                              {att.mime_type.startsWith('image/') && att.signedUrl ? (
                                <img
                                  src={att.signedUrl}
                                  alt={att.file_name}
                                  className="max-h-64 rounded-xl object-cover"
                                />
                              ) : att.mime_type.startsWith('video/') && att.signedUrl ? (
                                <video
                                  src={att.signedUrl}
                                  controls
                                  className="max-h-64 rounded-xl"
                                />
                              ) : att.mime_type.startsWith('audio/') && att.signedUrl ? (
                                <audio src={att.signedUrl} controls className="w-60 max-w-full" />
                              ) : (
                                <a
                                  href={att.signedUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-black/20 px-2.5 py-1.5 text-xs underline"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                  {att.file_name}
                                </a>
                              )}
                            </div>
                          ))}

                          <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] opacity-75">
                            {msg.edited_at && !msg.deleted_at && <span>edited</span>}
                            <span>
                              {new Date(msg.created_at).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {isMine &&
                              (seenByPeer ? (
                                <CheckCheck className="h-3 w-3 text-lavender" />
                              ) : (
                                <Check className="h-3 w-3" />
                              ))}
                          </div>
                        </div>

                        {/* Reactions */}
                        {Object.keys(groupedReactions).length > 0 && (
                          <div className="flex flex-wrap gap-1 px-1">
                            {Object.entries(groupedReactions).map(([emoji, info]) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => void handleReaction(msg.id, emoji)}
                                className={cn(
                                  'rounded-full border px-2 py-0.5 text-[11px] transition-colors',
                                  info.mine
                                    ? 'border-primary/50 bg-primary/20 text-foreground'
                                    : 'border-border bg-secondary/70 text-muted-foreground'
                                )}
                              >
                                {emoji} {info.count}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Hover actions */}
                        {!msg.deleted_at && (
                          <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                            {QUICK_EMOJIS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                onClick={() => void handleReaction(msg.id, emoji)}
                                className="rounded px-1 py-0.5 text-xs hover:bg-secondary"
                                aria-label={`React ${emoji}`}
                              >
                                {emoji}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => setReplyTo(msg)}
                              className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                              aria-label="Reply"
                            >
                              <Reply className="h-3 w-3" />
                            </button>
                            {isMine && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(msg.id);
                                    setEditDraft(msg.body ?? '');
                                  }}
                                  className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                                  aria-label="Edit message"
                                >
                                  <Edit3 className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(msg.id)}
                                  className="rounded p-1 text-muted-foreground hover:bg-secondary hover:text-destructive"
                                  aria-label="Delete message"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {typingUsers.length > 0 && (
                <div className="px-4 pb-1 text-[11px] text-lavender animate-pulse">
                  {typingUsers.join(', ')} typing...
                </div>
              )}

              {replyTo && (
                <div className="flex items-center justify-between gap-2 border-t border-border/70 bg-secondary/40 px-4 py-1.5 text-xs">
                  <span className="truncate text-muted-foreground">
                    Replying to: <span className="text-foreground">{replyTo.body || 'Attachment'}</span>
                  </span>
                  <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply">
                    <X className="h-3.5 w-3.5 text-muted-foreground" />
                  </button>
                </div>
              )}

              {pendingFile && (
                <div className="flex items-center justify-between gap-2 border-t border-border/70 bg-secondary/40 px-4 py-1.5 text-xs">
                  <span className="truncate text-lavender">{pendingFile.name}</span>
                  <button type="button" onClick={() => setPendingFile(null)} aria-label="Remove attachment">
                    <X className="h-3.5 w-3.5 text-muted-foreground" />
                  </button>
                </div>
              )}

              {/* Composer */}
              <div className="border-t border-border/70 p-3">
                {recorder.isRecording ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/10 px-4 py-2">
                    <span className="flex items-center gap-2 text-sm text-lavender">
                      <span className="h-2 w-2 rounded-full bg-destructive animate-pulse" />
                      Recording voice · {formatDuration(recorder.durationSeconds)}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="ghost" onClick={recorder.cancel}>
                        Cancel
                      </Button>
                      <Button size="sm" onClick={() => void handleStopVoiceAndSend()}>
                        <Square className="h-3.5 w-3.5" />
                        Send voice
                      </Button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleSend(e)} className="flex items-center gap-2">
                    <label
                      htmlFor="chat-file"
                      className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-lavender"
                      aria-label="Attach file"
                    >
                      <Paperclip className="h-4 w-4" />
                      <input
                        id="chat-file"
                        type="file"
                        accept="image/*,video/*,audio/*,application/pdf"
                        className="sr-only"
                        onChange={(e) => setPendingFile(e.target.files?.[0] ?? null)}
                      />
                    </label>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Record voice message"
                      onClick={() => void recorder.start()}
                    >
                      <Mic className="h-4 w-4 text-muted-foreground hover:text-lavender" />
                    </Button>
                    <Input
                      aria-label="Message input"
                      placeholder="Write a private message..."
                      maxLength={MAX_MESSAGE_LENGTH}
                      value={draft}
                      onChange={(e) => handleDraftChange(e.target.value)}
                      disabled={isSending}
                    />
                    <Button type="submit" size="icon" disabled={isSending} aria-label="Send message">
                      {isSending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                    </Button>
                  </form>
                )}
              </div>
            </>
          )}
        </Card>
      </div>

      {/* New Conversation Dialog */}
      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New private chat</DialogTitle>
            <DialogDescription>
              Start a 1-to-1 thread with an accepted friend or a group chat inside one of your circles.
            </DialogDescription>
          </DialogHeader>

          <div className="inline-flex rounded-xl border border-border bg-secondary/45 p-1">
            <button
              type="button"
              onClick={() => setNewTab('direct')}
              className={cn(
                'flex-1 rounded-lg px-4 py-1.5 text-xs font-medium transition-colors',
                newTab === 'direct' ? 'bg-primary text-white' : 'text-muted-foreground'
              )}
            >
              Direct (friends)
            </button>
            <button
              type="button"
              onClick={() => setNewTab('group')}
              className={cn(
                'flex-1 rounded-lg px-4 py-1.5 text-xs font-medium transition-colors',
                newTab === 'group' ? 'bg-primary text-white' : 'text-muted-foreground'
              )}
            >
              Circle group
            </button>
          </div>

          {newTab === 'direct' ? (
            <div className="max-h-60 space-y-2 overflow-y-auto">
              {friends.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No accepted friends yet. Add friends on the Friends page first.
                </p>
              ) : (
                friends.map((friend) => (
                  <button
                    key={friend.friend_id}
                    type="button"
                    onClick={() => void handleStartDirect(friend.friend_id)}
                    className="flex w-full items-center justify-between rounded-xl border border-border/70 bg-secondary/40 px-3 py-2.5 text-left hover:border-primary/40"
                  >
                    <div>
                      <p className="text-sm font-medium text-foreground">{friend.display_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {friend.username ? `@${friend.username}` : 'Friend'}
                      </p>
                    </div>
                    <Send className="h-3.5 w-3.5 text-lavender" />
                  </button>
                ))
              )}
            </div>
          ) : (
            <form onSubmit={(e) => void handleCreateGroup(e)} className="space-y-4">
              {circles.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  Join or create a circle first to start a group conversation.
                </p>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="grp-circle">Circle</Label>
                    <select
                      id="grp-circle"
                      value={groupCircleId}
                      onChange={(e) => setGroupCircleId(e.target.value)}
                      className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground"
                    >
                      {circles.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="grp-title">Group chat title</Label>
                    <Input
                      id="grp-title"
                      placeholder="e.g. Trip Planning"
                      value={groupTitle}
                      onChange={(e) => setGroupTitle(e.target.value)}
                      required
                    />
                  </div>
                </>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setNewOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={circles.length === 0}>
                  Create group
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
