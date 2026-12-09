import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Bug,
  CheckCircle2,
  Headphones,
  Loader2,
  LogIn,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  UserRound,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  mergeSupportTicketIdempotent,
  useSupportLiveSocket,
} from '../lib/useSupportLiveSocket.ts';
import type {
  SupportTicketPriority,
  SupportTicketRecord,
  SupportTicketStatus,
} from '../types/career.ts';

export interface BugPrefillPayload {
  subject?: string;
  errorDetails?: string;
  pageContext?: string;
}

interface CustomerSupportWidgetProps {
  isSignedIn: boolean;
  currentPageContext: string;
  externalBugRequest?: { id: number; payload: BugPrefillPayload } | null;
  onSignIn: () => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

type WidgetTab = 'live_chat' | 'bug' | 'history';

const QUICK_CHAT_TOPICS = [
  'Resume Export / PDF',
  'ATS Score Help',
  'Job Tailoring Question',
  'Billing & Plans',
];

const STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

function statusBadgeClass(status: SupportTicketStatus): string {
  switch (status) {
    case 'resolved':
      return 'bg-[#10B981]/12 text-[#047857] dark:text-[#10B981]';
    case 'in_progress':
      return 'bg-[#4D70EB]/12 text-[#4D70EB]';
    case 'closed':
      return 'bg-[#F4F4F5] dark:bg-[#27272A] text-[#52525B] dark:text-[#A1A1AA]';
    default:
      return 'bg-amber-500/12 text-amber-700 dark:text-amber-400';
  }
}

function formatMessageTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function CustomerSupportWidget({
  isSignedIn,
  currentPageContext,
  externalBugRequest,
  onSignIn,
  onToast,
}: CustomerSupportWidgetProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<WidgetTab>('live_chat');
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [selectedHistoryTicketId, setSelectedHistoryTicketId] = useState<number | null>(null);
  const [activeLiveChatId, setActiveLiveChatId] = useState<number | null>(null);
  const [startingNewChat, setStartingNewChat] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Live Chat composer state
  const [newChatTopic, setNewChatTopic] = useState('');
  const [chatDraft, setChatDraft] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [escalatingHuman, setEscalatingHuman] = useState(false);

  // Raise Bug / Error Report form
  const [bugSubject, setBugSubject] = useState('');
  const [bugPriority, setBugPriority] = useState<SupportTicketPriority>('high');
  const [bugPage, setBugPage] = useState(currentPageContext);
  const [bugErrorDetails, setBugErrorDetails] = useState('');
  const [bugDescription, setBugDescription] = useState('');
  const [submittingBug, setSubmittingBug] = useState(false);

  // History thread reply composer
  const [historyReplyDraft, setHistoryReplyDraft] = useState('');
  const [sendingHistoryReply, setSendingHistoryReply] = useState(false);

  const liveChatEndRef = useRef<HTMLDivElement | null>(null);
  const historyEndRef = useRef<HTMLDivElement | null>(null);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openRef = useRef(open);
  openRef.current = open;

  const activeLiveChat = useMemo(() => {
    if (startingNewChat) return null;
    if (activeLiveChatId !== null) {
      const found = tickets.find((t) => t.id === activeLiveChatId);
      if (found) return found;
    }
    return (
      tickets.find((t) => t.type === 'chat' && t.status !== 'closed') || null
    );
  }, [tickets, activeLiveChatId, startingNewChat]);

  const selectedHistoryTicket = useMemo(
    () => tickets.find((t) => t.id === selectedHistoryTicketId) || null,
    [tickets, selectedHistoryTicketId]
  );

  const unreadCount = useMemo(
    () => tickets.filter((t) => t.hasUnreadAdminReply).length,
    [tickets]
  );

  const loadTickets = useCallback(
    async (silent = false) => {
      if (!isSignedIn) {
        setTickets([]);
        return;
      }
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await apiRequest<{ tickets: SupportTicketRecord[] }>('/api/support/tickets');
        setTickets(res.tickets || []);
      } catch (err: unknown) {
        if (!silent) {
          setError(
            err instanceof Error ? err.message : 'Unable to load your live support conversations.'
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [isSignedIn]
  );

  // Real-time WebSocket connection for instant messages, typing, and support presence
  const { supportOnline, typingByTicket, sendTyping } = useSupportLiveSocket({
    enabled: isSignedIn,
    onTicketCreated: (ticket) => {
      setTickets((prev) => mergeSupportTicketIdempotent(prev, ticket));
    },
    onMessageCreated: (ticket, latestMessage) => {
      setTickets((prev) => mergeSupportTicketIdempotent(prev, ticket));
      if (latestMessage?.senderRole === 'admin' && !openRef.current) {
        onToast('New live reply from Customer Support.', 'success');
      }
    },
    onTicketUpdated: (ticket) => {
      setTickets((prev) => mergeSupportTicketIdempotent(prev, ticket));
    },
    onTicketRead: (ticketId, readerRole) => {
      if (readerRole === 'user') {
        setTickets((prev) =>
          prev.map((t) => (t.id === ticketId ? { ...t, hasUnreadAdminReply: false } : t))
        );
      }
    },
    onReconnected: () => {
      void loadTickets(true);
    },
  });

  // Initial state sync on sign-in
  useEffect(() => {
    if (isSignedIn) {
      void loadTickets(true);
    } else {
      setTickets([]);
      setSelectedHistoryTicketId(null);
      setActiveLiveChatId(null);
      setStartingNewChat(false);
    }
  }, [isSignedIn, loadTickets]);

  // Keep pageContext synced for new bug reports
  useEffect(() => {
    setBugPage(currentPageContext);
  }, [currentPageContext]);

  // Open bug report pre-filled when triggered from an error banner or error toast
  useEffect(() => {
    if (!externalBugRequest) return;
    const { payload } = externalBugRequest;
    setOpen(true);
    setSelectedHistoryTicketId(null);
    setActiveTab('bug');
    setBugSubject(payload.subject || 'Error encountered in workspace');
    setBugErrorDetails(payload.errorDetails || '');
    setBugPage(payload.pageContext || currentPageContext);
    setBugPriority('high');
  }, [externalBugRequest, currentPageContext]);

  // Mark admin replies read automatically when viewing an active live chat or history thread
  const viewedTicket =
    activeTab === 'live_chat'
      ? activeLiveChat
      : activeTab === 'history'
        ? selectedHistoryTicket
        : null;

  useEffect(() => {
    if (!open || !viewedTicket || !viewedTicket.hasUnreadAdminReply) return;
    void apiRequest(`/api/support/tickets/${viewedTicket.id}/read`, { method: 'POST' })
      .then(() => {
        setTickets((prev) =>
          prev.map((t) => (t.id === viewedTicket.id ? { ...t, hasUnreadAdminReply: false } : t))
        );
      })
      .catch(() => {
        // Non-fatal
      });
  }, [open, viewedTicket?.id, viewedTicket?.hasUnreadAdminReply]);

  // Auto-scroll active live chat on new messages or admin typing
  const liveTyping = activeLiveChat ? typingByTicket[activeLiveChat.id] : null;
  const historyTyping = selectedHistoryTicket ? typingByTicket[selectedHistoryTicket.id] : null;

  useEffect(() => {
    if (open && activeTab === 'live_chat' && activeLiveChat) {
      liveChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, activeTab, activeLiveChat?.id, activeLiveChat?.messages.length, Boolean(liveTyping)]);

  useEffect(() => {
    if (open && activeTab === 'history' && selectedHistoryTicket) {
      historyEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [
    open,
    activeTab,
    selectedHistoryTicket?.id,
    selectedHistoryTicket?.messages.length,
    Boolean(historyTyping),
  ]);

  useEffect(() => {
    return () => {
      if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    };
  }, []);

  const triggerTypingSignal = (ticketId: number, value: string) => {
    if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    if (!value.trim()) {
      sendTyping(ticketId, false);
      return;
    }
    sendTyping(ticketId, true);
    typingStopTimerRef.current = setTimeout(() => {
      sendTyping(ticketId, false);
    }, 2500);
  };

  const handleEscalateToHuman = async (ticketId: number) => {
    if (escalatingHuman) return;
    setEscalatingHuman(true);
    setError(null);
    try {
      const res = await apiRequest<{ ticket: SupportTicketRecord }>(
        `/api/support/tickets/${ticketId}/escalate`,
        { method: 'POST' }
      );
      setTickets((prev) => mergeSupportTicketIdempotent(prev, res.ticket));
      onToast('Human support has been notified and will join live.', 'success');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not notify human support.');
    } finally {
      setEscalatingHuman(false);
    }
  };

  const handleSendLiveChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingChat) return;
    const body = chatDraft.trim();
    if (!body) return;

    setSendingChat(true);
    setError(null);
    try {
      if (activeLiveChat && !startingNewChat) {
        sendTyping(activeLiveChat.id, false);
        const res = await apiRequest<{ ticket: SupportTicketRecord }>(
          `/api/support/tickets/${activeLiveChat.id}/messages`,
          {
            method: 'POST',
            body: { body },
          }
        );
        setTickets((prev) => mergeSupportTicketIdempotent(prev, res.ticket));
        setChatDraft('');
      } else {
        const subject = newChatTopic.trim() || 'Live Support Chat';
        const res = await apiRequest<{ ticket: SupportTicketRecord }>('/api/support/tickets', {
          method: 'POST',
          body: {
            type: 'chat',
            subject,
            message: body,
            priority: 'normal',
            pageContext: currentPageContext,
          },
        });
        setTickets((prev) => mergeSupportTicketIdempotent(prev, res.ticket));
        setActiveLiveChatId(res.ticket.id);
        setStartingNewChat(false);
        setNewChatTopic('');
        setChatDraft('');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send live chat message.');
    } finally {
      setSendingChat(false);
    }
  };

  const handleSubmitBug = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingBug) return;
    if (bugSubject.trim().length < 3) {
      setError('Please enter a short summary of the bug or error.');
      return;
    }
    if (bugDescription.trim().length < 3) {
      setError('Please describe what happened so our team can reproduce and fix it.');
      return;
    }

    setSubmittingBug(true);
    setError(null);
    try {
      const res = await apiRequest<{ ticket: SupportTicketRecord }>('/api/support/tickets', {
        method: 'POST',
        body: {
          type: 'bug',
          subject: bugSubject.trim(),
          message: bugDescription.trim(),
          priority: bugPriority,
          pageContext: bugPage.trim() || currentPageContext,
          errorDetails: bugErrorDetails.trim() || null,
        },
      });
      setTickets((prev) => mergeSupportTicketIdempotent(prev, res.ticket));
      setSelectedHistoryTicketId(res.ticket.id);
      setActiveTab('history');
      setBugSubject('');
      setBugErrorDetails('');
      setBugDescription('');
      onToast('Bug report submitted live to our support team.', 'success');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not submit your bug report.');
    } finally {
      setSubmittingBug(false);
    }
  };

  const handleSendHistoryReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedHistoryTicket || sendingHistoryReply) return;
    const body = historyReplyDraft.trim();
    if (!body) return;

    setSendingHistoryReply(true);
    setError(null);
    try {
      sendTyping(selectedHistoryTicket.id, false);
      const res = await apiRequest<{ ticket: SupportTicketRecord }>(
        `/api/support/tickets/${selectedHistoryTicket.id}/messages`,
        {
          method: 'POST',
          body: { body },
        }
      );
      setTickets((prev) => mergeSupportTicketIdempotent(prev, res.ticket));
      setHistoryReplyDraft('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send reply.');
    } finally {
      setSendingHistoryReply(false);
    }
  };

  return (
    <div className="no-print fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      {/* Slide-Up Live Chat & Bug Report Panel */}
      {open && (
        <section
          aria-label="Live Customer Service Chat and Bug Report"
          className="w-[min(92vw,410px)] h-[min(78vh,600px)] bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-xl shadow-[0_20px_56px_rgba(10,10,10,0.18)] flex flex-col overflow-hidden"
        >
          {/* Header with Live Presence */}
          <div className="px-4 py-3.5 bg-[#FAFAFA] dark:bg-[#18181B] border-b border-[#E5E7EB] dark:border-[#27272A] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative w-8 h-8 rounded-lg bg-[#4D70EB] text-white flex items-center justify-center shrink-0">
                <Headphones className="w-4 h-4" />
                <span
                  aria-label="Live support active"
                  className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#10B981] ring-2 ring-white dark:ring-[#18181B]"
                />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#0A0A0A] dark:text-[#FAFAFA] truncate">
                  Live Support & AI Assistant
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-[#52525B] dark:text-[#A1A1AA] truncate">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-[#10B981]" />
                  <span className="truncate">
                    {supportOnline
                      ? 'Support Team & Bot Online · Live'
                      : 'Support Bot Online 24/7 · Instant Replies'}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {isSignedIn && (
                <button
                  type="button"
                  onClick={() => void loadTickets(false)}
                  title="Sync messages"
                  aria-label="Sync support messages"
                  className="p-1.5 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] rounded-md"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close support panel"
                className="p-1.5 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {!isSignedIn ? (
            <div className="flex-1 p-6 flex flex-col items-center justify-center text-center space-y-4">
              <div className="w-11 h-11 rounded-lg bg-[#4D70EB]/10 text-[#4D70EB] flex items-center justify-center">
                <LogIn className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  Sign in to start Live Chat
                </h3>
                <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
                  Sign in or create an account so Customer Support can chat with you live and track any bugs you report.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onSignIn();
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-lg"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In / Create Account
              </button>
            </div>
          ) : (
            <>
              {/* 3-Tab Switcher */}
              <div className="px-3 py-2 border-b border-[#E5E7EB] dark:border-[#27272A] flex items-center gap-1 bg-white dark:bg-[#111113]">
                {(
                  [
                    { id: 'live_chat' as WidgetTab, label: 'Live Chat', icon: MessageSquare },
                    { id: 'bug' as WidgetTab, label: 'Report Bug', icon: Bug },
                    {
                      id: 'history' as WidgetTab,
                      label: `History (${tickets.length})`,
                      icon: CheckCircle2,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(tab.id);
                        if (tab.id !== 'history') setSelectedHistoryTicketId(null);
                        setError(null);
                      }}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#4D70EB] text-white font-semibold'
                          : 'text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#F4F4F5] dark:hover:bg-[#18181B] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {error && (
                <div className="mx-3 mt-3 px-3 py-2 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-[11px] text-red-700 dark:text-red-300 flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {/* TAB 1: REAL-TIME LIVE CHAT */}
              {activeTab === 'live_chat' && (
                <div className="flex-1 flex flex-col min-h-0">
                  {/* Live Chat Context Bar */}
                  {activeLiveChat ? (
                    <div className="px-3.5 py-2 border-b border-[#E5E7EB] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#18181B] flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-2">
                        <span className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA] truncate">
                          {activeLiveChat.subject}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${statusBadgeClass(
                            activeLiveChat.status
                          )}`}
                        >
                          {STATUS_LABELS[activeLiveChat.status]}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {!activeLiveChat.messages.some(
                          (m) =>
                            (m.senderRole === 'admin' && m.senderName !== 'Support Bot') ||
                            (m.senderName === 'Support Bot' &&
                              m.body.includes('Human support has been notified'))
                        ) && (
                          <button
                            type="button"
                            disabled={escalatingHuman}
                            onClick={() => void handleEscalateToHuman(activeLiveChat.id)}
                            title="Connect with human customer support"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-medium text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] border border-[#E5E7EB] dark:border-[#27272A] bg-white dark:bg-[#111113] rounded-md"
                          >
                            <UserRound className="w-3 h-3" />
                            <span>{escalatingHuman ? 'Connecting...' : 'Human'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setStartingNewChat(true);
                            setActiveLiveChatId(null);
                            setNewChatTopic('');
                            setChatDraft('');
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#4D70EB] hover:bg-[#4D70EB]/10 rounded-md shrink-0"
                        >
                          <Plus className="w-3 h-3" />
                          New
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="px-3.5 py-2 border-b border-[#E5E7EB] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#18181B] flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                        New Live Support Conversation
                      </span>
                      {tickets.some((t) => t.type === 'chat' && t.status !== 'closed') && (
                        <button
                          type="button"
                          onClick={() => setStartingNewChat(false)}
                          className="text-[11px] font-medium text-[#4D70EB] hover:underline shrink-0"
                        >
                          Resume active chat
                        </button>
                      )}
                    </div>
                  )}

                  {/* Messages Stream */}
                  <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                    {activeLiveChat ? (
                      <>
                        {activeLiveChat.messages.map((msg) => {
                          const isAdminMsg = msg.senderRole === 'admin';
                          const isBotMsg = isAdminMsg && msg.senderName === 'Support Bot';
                          return (
                            <div
                              key={msg.id}
                              className={`flex flex-col ${isAdminMsg ? 'items-start' : 'items-end'}`}
                            >
                              <div className="text-[10px] text-[#71717A] mb-1 px-1 inline-flex items-center gap-1">
                                {isBotMsg && <Bot className="w-3 h-3 text-[#4D70EB]" />}
                                <span>
                                  {isBotMsg
                                    ? 'Support Bot'
                                    : isAdminMsg
                                      ? 'Customer Support'
                                      : 'You'}{' '}
                                  · {formatMessageTime(msg.createdAt)}
                                </span>
                              </div>
                              <div
                                className={`max-w-[85%] rounded-lg px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                                  isAdminMsg
                                    ? 'bg-[#F4F4F5] dark:bg-[#18181B] text-[#0A0A0A] dark:text-[#FAFAFA] border border-[#E5E7EB] dark:border-[#27272A]'
                                    : 'bg-[#4D70EB] text-white'
                                }`}
                              >
                                {msg.body}
                              </div>
                            </div>
                          );
                        })}

                        {liveTyping && liveTyping.senderRole === 'admin' && (
                          <div className="flex flex-col items-start">
                            <div className="text-[10px] text-[#71717A] mb-1 px-1">
                              {liveTyping.senderName} is typing…
                            </div>
                            <div className="px-3 py-2 rounded-lg bg-[#F4F4F5] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] inline-flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#4D70EB] animate-bounce" />
                              <span className="w-1.5 h-1.5 rounded-full bg-[#4D70EB] animate-bounce [animation-delay:120ms]" />
                              <span className="w-1.5 h-1.5 rounded-full bg-[#4D70EB] animate-bounce [animation-delay:240ms]" />
                            </div>
                          </div>
                        )}
                        <div ref={liveChatEndRef} />
                      </>
                    ) : (
                      <div className="space-y-4">
                        <div className="flex flex-col items-start">
                          <div className="text-[10px] text-[#71717A] mb-1 px-1 inline-flex items-center gap-1">
                            <Bot className="w-3 h-3 text-[#4D70EB]" />
                            <span>Support Bot</span>
                          </div>
                          <div className="max-w-[88%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed bg-[#F4F4F5] dark:bg-[#18181B] text-[#0A0A0A] dark:text-[#FAFAFA] border border-[#E5E7EB] dark:border-[#27272A]">
                            Hi! I’m the ApplyDesk Support Assistant. Ask me anything about ATS templates, PDF/DOCX exports, job tailoring, or plans for an instant live answer—or ask to speak with human support anytime.
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                            Quick topic (optional)
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {QUICK_CHAT_TOPICS.map((topic) => {
                              const selected = newChatTopic === topic;
                              return (
                                <button
                                  key={topic}
                                  type="button"
                                  onClick={() => setNewChatTopic(selected ? '' : topic)}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                                    selected
                                      ? 'border-[#4D70EB] bg-[#4D70EB]/10 text-[#4D70EB]'
                                      : 'border-[#E5E7EB] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#18181B] text-[#52525B] dark:text-[#A1A1AA] hover:border-[#4D70EB]/60'
                                  }`}
                                >
                                  {topic}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Instant Live Chat Composer */}
                  <form
                    onSubmit={handleSendLiveChatMessage}
                    className="p-3 border-t border-[#E5E7EB] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#18181B] flex items-end gap-2"
                  >
                    <textarea
                      rows={2}
                      value={chatDraft}
                      onChange={(e) => {
                        setChatDraft(e.target.value);
                        if (activeLiveChat && !startingNewChat) {
                          triggerTypingSignal(activeLiveChat.id, e.target.value);
                        }
                      }}
                      onBlur={() => {
                        if (activeLiveChat && !startingNewChat) {
                          sendTyping(activeLiveChat.id, false);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendLiveChatMessage(e);
                        }
                      }}
                      disabled={sendingChat}
                      placeholder={
                        activeLiveChat
                          ? 'Type a live message... (Enter to send)'
                          : 'Ask anything to start live chat... (Enter to send)'
                      }
                      className="flex-1 px-3 py-2 text-xs bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-lg text-[#0A0A0A] dark:text-[#FAFAFA] focus:outline-none focus:border-[#4D70EB] resize-none"
                    />
                    <button
                      type="submit"
                      disabled={sendingChat || !chatDraft.trim()}
                      aria-label="Send live chat message"
                      className="p-2.5 rounded-lg bg-[#4D70EB] hover:bg-[#3B5BDB] disabled:opacity-50 text-white shrink-0"
                    >
                      {sendingChat ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                    </button>
                  </form>
                </div>
              )}

              {/* TAB 2: RAISE A BUG / ERROR REPORT */}
              {activeTab === 'bug' && (
                <form onSubmit={handleSubmitBug} className="flex-1 overflow-y-auto p-4 space-y-3">
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                      Raise a Bug or Error Report
                    </div>
                    <p className="text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                      Found a glitch or error? Report it here so our team receives it immediately and can reply live.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                      Bug / Error Summary *
                    </label>
                    <input
                      type="text"
                      value={bugSubject}
                      onChange={(e) => setBugSubject(e.target.value)}
                      disabled={submittingBug}
                      placeholder="e.g., Error uploading PDF resume or layout issue"
                      className="w-full px-3 py-2 text-xs bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-md text-[#0A0A0A] dark:text-[#FAFAFA] focus:outline-none focus:border-[#4D70EB]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                        Page / Feature
                      </label>
                      <input
                        type="text"
                        value={bugPage}
                        onChange={(e) => setBugPage(e.target.value)}
                        disabled={submittingBug}
                        className="w-full px-2.5 py-1.5 text-xs bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-md text-[#0A0A0A] dark:text-[#FAFAFA] focus:outline-none focus:border-[#4D70EB]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                        Severity
                      </label>
                      <select
                        value={bugPriority}
                        onChange={(e) => setBugPriority(e.target.value as SupportTicketPriority)}
                        disabled={submittingBug}
                        className="w-full px-2.5 py-1.5 text-xs bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-md text-[#0A0A0A] dark:text-[#FAFAFA] focus:outline-none focus:border-[#4D70EB]"
                      >
                        <option value="low">Low (Minor UI)</option>
                        <option value="normal">Normal</option>
                        <option value="high">High (Feature Broken)</option>
                        <option value="urgent">Urgent (Blocking Work)</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                      What happened & steps to reproduce *
                    </label>
                    <textarea
                      rows={3}
                      value={bugDescription}
                      onChange={(e) => setBugDescription(e.target.value)}
                      disabled={submittingBug}
                      placeholder="Describe what you clicked and what went wrong..."
                      className="w-full px-3 py-2 text-xs bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-md text-[#0A0A0A] dark:text-[#FAFAFA] focus:outline-none focus:border-[#4D70EB] resize-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
                      Error Message (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={bugErrorDetails}
                      onChange={(e) => setBugErrorDetails(e.target.value)}
                      disabled={submittingBug}
                      placeholder="Paste any error text shown on screen"
                      className="w-full px-3 py-1.5 text-[11px] font-mono bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-md text-[#0A0A0A] dark:text-[#FAFAFA] focus:outline-none focus:border-[#4D70EB] resize-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submittingBug}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-[#0A0A0A] dark:bg-[#4D70EB] hover:bg-[#27272A] dark:hover:bg-[#3B5BDB] disabled:opacity-60 rounded-lg transition-colors"
                  >
                    {submittingBug ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Submitting Report...
                      </>
                    ) : (
                      <>
                        <Bug className="w-3.5 h-3.5" />
                        Raise Bug / Error Report
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* TAB 3: HISTORY & TICKET THREAD VIEW */}
              {activeTab === 'history' &&
                (selectedHistoryTicket ? (
                  <div className="flex-1 flex flex-col min-h-0">
                    <div className="px-3.5 py-2.5 border-b border-[#E5E7EB] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#18181B] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedHistoryTicketId(null)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] shrink-0"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        Back
                      </button>
                      <div className="min-w-0 flex-1 px-1">
                        <div className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA] truncate">
                          {selectedHistoryTicket.subject}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${statusBadgeClass(
                          selectedHistoryTicket.status
                        )}`}
                      >
                        {STATUS_LABELS[selectedHistoryTicket.status]}
                      </span>
                    </div>

                    <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                      {selectedHistoryTicket.type === 'bug' && selectedHistoryTicket.errorDetails && (
                        <div className="p-2.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-[11px] space-y-1">
                          <div className="font-semibold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                            <Bug className="w-3 h-3" />
                            Captured Error Details
                          </div>
                          <p className="font-mono text-[10.5px] text-amber-800 dark:text-amber-200 break-words whitespace-pre-wrap">
                            {selectedHistoryTicket.errorDetails}
                          </p>
                        </div>
                      )}

                      {selectedHistoryTicket.messages.map((msg) => {
                        const isAdminMsg = msg.senderRole === 'admin';
                        const isBotMsg = isAdminMsg && msg.senderName === 'Support Bot';
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${isAdminMsg ? 'items-start' : 'items-end'}`}
                          >
                            <div className="text-[10px] text-[#71717A] mb-1 px-1 inline-flex items-center gap-1">
                              {isBotMsg && <Bot className="w-3 h-3 text-[#4D70EB]" />}
                              <span>
                                {isBotMsg
                                  ? 'Support Bot'
                                  : isAdminMsg
                                    ? 'Customer Support'
                                    : 'You'}{' '}
                                · {formatMessageTime(msg.createdAt)}
                              </span>
                            </div>
                            <div
                              className={`max-w-[85%] rounded-lg px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                                isAdminMsg
                                  ? 'bg-[#F4F4F5] dark:bg-[#18181B] text-[#0A0A0A] dark:text-[#FAFAFA] border border-[#E5E7EB] dark:border-[#27272A]'
                                  : 'bg-[#4D70EB] text-white'
                              }`}
                            >
                              {msg.body}
                            </div>
                          </div>
                        );
                      })}

                      {historyTyping && historyTyping.senderRole === 'admin' && (
                        <div className="flex flex-col items-start">
                          <div className="text-[10px] text-[#71717A] mb-1 px-1">
                            {historyTyping.senderName} is typing…
                          </div>
                          <div className="px-3 py-2 rounded-lg bg-[#F4F4F5] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] inline-flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#4D70EB] animate-bounce" />
                            <span className="w-1.5 h-1.5 rounded-full bg-[#4D70EB] animate-bounce [animation-delay:120ms]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-[#4D70EB] animate-bounce [animation-delay:240ms]" />
                          </div>
                        </div>
                      )}
                      <div ref={historyEndRef} />
                    </div>

                    <form
                      onSubmit={handleSendHistoryReply}
                      className="p-3 border-t border-[#E5E7EB] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#18181B] flex items-end gap-2"
                    >
                      <textarea
                        rows={2}
                        value={historyReplyDraft}
                        onChange={(e) => {
                          setHistoryReplyDraft(e.target.value);
                          triggerTypingSignal(selectedHistoryTicket.id, e.target.value);
                        }}
                        onBlur={() => sendTyping(selectedHistoryTicket.id, false)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSendHistoryReply(e);
                          }
                        }}
                        disabled={sendingHistoryReply}
                        placeholder="Write a live reply... (Enter to send)"
                        className="flex-1 px-3 py-2 text-xs bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-lg text-[#0A0A0A] dark:text-[#FAFAFA] focus:outline-none focus:border-[#4D70EB] resize-none"
                      />
                      <button
                        type="submit"
                        disabled={sendingHistoryReply || !historyReplyDraft.trim()}
                        aria-label="Send reply"
                        className="p-2.5 rounded-lg bg-[#4D70EB] hover:bg-[#3B5BDB] disabled:opacity-50 text-white shrink-0"
                      >
                        {sendingHistoryReply ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                      </button>
                    </form>
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto p-3 space-y-2">
                    {loading && tickets.length === 0 ? (
                      <div className="py-10 flex items-center justify-center text-xs text-[#52525B]">
                        <Loader2 className="w-4 h-4 animate-spin mr-2 text-[#4D70EB]" />
                        Loading conversations...
                      </div>
                    ) : tickets.length === 0 ? (
                      <div className="py-10 px-4 text-center space-y-3">
                        <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                          You haven’t started a live chat or reported any issues yet.
                        </p>
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveTab('live_chat')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#4D70EB] rounded-md"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Start Live Chat
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab('bug')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA] border border-[#E5E7EB] dark:border-[#27272A] rounded-md"
                          >
                            <Bug className="w-3.5 h-3.5" />
                            Report Bug
                          </button>
                        </div>
                      </div>
                    ) : (
                      tickets.map((ticket) => {
                        const lastMsg = ticket.messages[ticket.messages.length - 1];
                        return (
                          <button
                            key={ticket.id}
                            type="button"
                            onClick={() => {
                              if (ticket.type === 'chat' && ticket.status !== 'closed') {
                                setActiveLiveChatId(ticket.id);
                                setStartingNewChat(false);
                                setActiveTab('live_chat');
                              } else {
                                setSelectedHistoryTicketId(ticket.id);
                              }
                            }}
                            className={`w-full p-3 rounded-lg border text-left transition-colors space-y-1.5 ${
                              ticket.hasUnreadAdminReply
                                ? 'border-[#4D70EB] bg-[#4D70EB]/5'
                                : 'border-[#E5E7EB] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#18181B] hover:border-[#4D70EB]/60'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="inline-flex items-center gap-1.5 min-w-0">
                                {ticket.type === 'bug' ? (
                                  <Bug className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                ) : (
                                  <MessageSquare className="w-3.5 h-3.5 text-[#4D70EB] shrink-0" />
                                )}
                                <span className="text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA] truncate">
                                  {ticket.subject}
                                </span>
                              </div>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${statusBadgeClass(
                                  ticket.status
                                )}`}
                              >
                                {STATUS_LABELS[ticket.status]}
                              </span>
                            </div>

                            {lastMsg && (
                              <p className="text-[11px] text-[#52525B] dark:text-[#A1A1AA] line-clamp-2">
                                <span className="font-medium text-[#0A0A0A] dark:text-[#FAFAFA]">
                                  {lastMsg.senderRole === 'admin' ? 'Support: ' : 'You: '}
                                </span>
                                {lastMsg.body}
                              </p>
                            )}

                            <div className="flex items-center justify-between text-[10px] text-[#71717A]">
                              <span>{ticket.type === 'bug' ? 'Bug Report' : 'Live Chat'}</span>
                              <div className="flex items-center gap-2">
                                {ticket.hasUnreadAdminReply && (
                                  <span className="font-semibold text-[#4D70EB]">Unread reply</span>
                                )}
                                <span>{formatMessageTime(ticket.lastMessageAt)}</span>
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                ))}
            </>
          )}
        </section>
      )}

      {/* Floating Live Chat & Bug Report Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#0A0A0A] dark:bg-[#4D70EB] text-white text-xs font-semibold shadow-[0_8px_24px_rgba(10,10,10,0.22)] hover:bg-[#27272A] dark:hover:bg-[#3B5BDB] transition-colors whitespace-nowrap"
      >
        {open ? (
          <>
            <X className="w-4 h-4" />
            <span>Close Live Chat</span>
          </>
        ) : (
          <>
            <span className="relative inline-flex items-center">
              <Headphones className="w-4 h-4" />
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#10B981] ring-1 ring-[#0A0A0A]" />
            </span>
            <span>Live Chat & Support</span>
            {unreadCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-[#4D70EB] dark:bg-white text-white dark:text-[#0A0A0A] font-mono text-[10px] font-bold tabular-nums">
                {unreadCount}
              </span>
            )}
          </>
        )}
      </button>
    </div>
  );
}
