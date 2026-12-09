import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bot,
  Bug,
  CheckCircle2,
  Clock,
  Flame,
  Headphones,
  Layers,
  Loader2,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  mergeSupportTicketIdempotent,
  useSupportLiveSocket,
} from '../lib/useSupportLiveSocket.ts';
import type {
  AdminOverviewData,
  PlanTier,
  SiteSettings,
  SupportTicketPriority,
  SupportTicketRecord,
  SupportTicketStatus,
} from '../types/career.ts';

interface AdminConsoleViewProps {
  onSettingsUpdated: (settings: SiteSettings) => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

type AdminTab = 'analytics' | 'users' | 'support' | 'controls';
type UserFilter = 'all' | 'paid' | 'verified' | 'unverified' | 'suspended';
type SupportFilter = 'all' | 'open' | 'bug' | 'chat' | 'unread' | 'urgent' | 'resolved';

const PLAN_LABELS: Record<PlanTier, string> = {
  free: 'Free',
  pro_monthly: 'Pro Monthly',
  job_pass: '3-Mo Pass',
  lifetime: 'Lifetime',
};

const TICKET_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

const TICKET_PRIORITY_LABELS: Record<SupportTicketPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatShortDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDayLabel(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[1]}/${parts[2]}`;
}

function formatDurationMinutes(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes)) return '—';
  if (minutes < 1) return '< 1m';
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const hours = minutes / 60;
  if (hours < 24) return `${hours.toFixed(1)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}

export function AdminConsoleView({ onSettingsUpdated, onToast }: AdminConsoleViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('analytics');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);

  // User table state
  const [searchQuery, setSearchQuery] = useState('');
  const [userFilter, setUserFilter] = useState<UserFilter>('all');
  const [busyUserId, setBusyUserId] = useState<number | null>(null);
  const [confirmResetUserId, setConfirmResetUserId] = useState<number | null>(null);

  // Site controls state
  const [settingsDraft, setSettingsDraft] = useState<SiteSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Customer Support & Bug Reports inbox state
  const [supportTickets, setSupportTickets] = useState<SupportTicketRecord[]>([]);
  const [supportFilter, setSupportFilter] = useState<SupportFilter>('all');
  const [supportPageFilter, setSupportPageFilter] = useState<string | null>(null);
  const [supportPriorityFilter, setSupportPriorityFilter] = useState<SupportTicketPriority | null>(
    null
  );
  const [supportSearch, setSupportSearch] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState<number | null>(null);
  const [adminReplyDraft, setAdminReplyDraft] = useState('');
  const [sendingAdminReply, setSendingAdminReply] = useState(false);
  const [updatingTicketId, setUpdatingTicketId] = useState<number | null>(null);

  const adminMessagesEndRef = useRef<HTMLDivElement | null>(null);
  const adminTypingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const selectedTicketIdRef = useRef(selectedTicketId);
  selectedTicketIdRef.current = selectedTicketId;

  const loadOverview = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [data, supportRes] = await Promise.all([
        apiRequest<AdminOverviewData>('/api/admin/overview'),
        apiRequest<{ tickets: SupportTicketRecord[] }>('/api/admin/support/tickets'),
      ]);
      setOverview(data);
      setSettingsDraft(data.siteSettings);
      const nextTickets = supportRes.tickets || [];
      setSupportTickets(nextTickets);
      setSelectedTicketId((prev) => {
        if (prev && nextTickets.some((t) => t.id === prev)) return prev;
        return nextTickets[0]?.id ?? null;
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load admin analytics.';
      setError(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  // Real-time WebSocket connection for instant user live chats, bug reports, typing, and online presence
  const { onlineUserIds, typingByTicket, sendTyping } = useSupportLiveSocket({
    enabled: true,
    onTicketCreated: (ticket) => {
      setSupportTickets((prev) => mergeSupportTicketIdempotent(prev, ticket));
      setSelectedTicketId((prev) => prev ?? ticket.id);
      onToast(
        ticket.type === 'bug'
          ? `New bug report from ${ticket.userEmail}: ${ticket.subject}`
          : `New live chat from ${ticket.userEmail}: ${ticket.subject}`,
        'success'
      );
    },
    onMessageCreated: (ticket, latestMessage) => {
      setSupportTickets((prev) => mergeSupportTicketIdempotent(prev, ticket));
      if (latestMessage?.senderRole === 'user') {
        const viewingThisTicket =
          activeTabRef.current === 'support' && selectedTicketIdRef.current === ticket.id;
        if (viewingThisTicket) {
          void apiRequest(`/api/admin/support/tickets/${ticket.id}/read`, { method: 'POST' })
            .then(() => {
              setSupportTickets((prev) =>
                prev.map((item) =>
                  item.id === ticket.id ? { ...item, hasUnreadUserMessage: false } : item
                )
              );
            })
            .catch(() => {
              // Non-fatal
            });
        } else {
          onToast(`New message from ${ticket.userEmail}`, 'success');
        }
      }
    },
    onTicketUpdated: (ticket) => {
      setSupportTickets((prev) => mergeSupportTicketIdempotent(prev, ticket));
    },
    onTicketRead: (ticketId, readerRole) => {
      setSupportTickets((prev) =>
        prev.map((item) =>
          item.id === ticketId
            ? readerRole === 'admin'
              ? { ...item, hasUnreadUserMessage: false }
              : { ...item, hasUnreadAdminReply: false }
            : item
        )
      );
    },
    onReconnected: () => {
      void apiRequest<{ tickets: SupportTicketRecord[] }>('/api/admin/support/tickets')
        .then((res) => {
          setSupportTickets(res.tickets || []);
        })
        .catch(() => {
          // Silent resync error
        });
    },
  });

  const onlineUserSet = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);

  useEffect(() => {
    return () => {
      if (adminTypingStopTimerRef.current) clearTimeout(adminTypingStopTimerRef.current);
    };
  }, []);

  const filteredUsers = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();
    return overview.users.filter((u) => {
      if (userFilter === 'paid' && u.plan === 'free') return false;
      if (userFilter === 'verified' && !u.isVerified) return false;
      if (userFilter === 'unverified' && u.isVerified) return false;
      if (userFilter === 'suspended' && !u.isDisabled) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        (u.displayName || '').toLowerCase().includes(q)
      );
    });
  }, [overview, searchQuery, userFilter]);

  const filteredSupportTickets = useMemo(() => {
    const q = supportSearch.trim().toLowerCase();
    return supportTickets.filter((t) => {
      if (supportFilter === 'open' && t.status !== 'open' && t.status !== 'in_progress') {
        return false;
      }
      if (supportFilter === 'bug' && t.type !== 'bug') return false;
      if (supportFilter === 'chat' && t.type !== 'chat') return false;
      if (supportFilter === 'unread' && !t.hasUnreadUserMessage) return false;
      if (
        supportFilter === 'urgent' &&
        t.priority !== 'urgent' &&
        t.priority !== 'high'
      ) {
        return false;
      }
      if (supportFilter === 'resolved' && t.status !== 'resolved' && t.status !== 'closed') {
        return false;
      }
      if (supportPriorityFilter && t.priority !== supportPriorityFilter) {
        return false;
      }
      if (supportPageFilter) {
        const normalizedPage = t.pageContext?.trim() || 'General / Unspecified';
        if (normalizedPage !== supportPageFilter) return false;
      }
      if (!q) return true;
      return (
        t.subject.toLowerCase().includes(q) ||
        t.userEmail.toLowerCase().includes(q) ||
        (t.userDisplayName || '').toLowerCase().includes(q) ||
        (t.pageContext || '').toLowerCase().includes(q) ||
        (t.errorDetails || '').toLowerCase().includes(q) ||
        t.messages.some((m) => m.body.toLowerCase().includes(q))
      );
    });
  }, [supportTickets, supportFilter, supportPriorityFilter, supportPageFilter, supportSearch]);

  const selectedSupportTicket =
    supportTickets.find((t) => t.id === selectedTicketId) || null;

  const supportInsights = useMemo(() => {
    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

    let totalChats = 0;
    let totalBugs = 0;
    let openCount = 0;
    let inProgressCount = 0;
    let resolvedCount = 0;
    let closedCount = 0;
    let openBugs = 0;
    let resolvedBugs = 0;
    let bugsWithDiagnostics = 0;
    let unreadCount = 0;
    let urgentOrHighActive = 0;
    let last7DaysCount = 0;
    const responseMinutesList: number[] = [];

    const severityCounts: Record<SupportTicketPriority, { total: number; active: number }> = {
      urgent: { total: 0, active: 0 },
      high: { total: 0, active: 0 },
      normal: { total: 0, active: 0 },
      low: { total: 0, active: 0 },
    };

    const pageMap = new Map<
      string,
      { page: string; total: number; bugs: number; chats: number; openCount: number }
    >();

    // Prepare last 14 days map
    const dailyMap = new Map<string, { date: string; bugs: number; chats: number }>();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      dailyMap.set(key, { date: key, bugs: 0, chats: 0 });
    }

    for (const t of supportTickets) {
      const isActive = t.status === 'open' || t.status === 'in_progress';
      if (t.type === 'bug') {
        totalBugs += 1;
        if (isActive) openBugs += 1;
        else resolvedBugs += 1;
        if (t.errorDetails && t.errorDetails.trim().length > 0) {
          bugsWithDiagnostics += 1;
        }
      } else {
        totalChats += 1;
      }

      if (t.status === 'open') openCount += 1;
      else if (t.status === 'in_progress') inProgressCount += 1;
      else if (t.status === 'resolved') resolvedCount += 1;
      else if (t.status === 'closed') closedCount += 1;

      if (t.hasUnreadUserMessage) unreadCount += 1;

      const sev = severityCounts[t.priority] || severityCounts.normal;
      sev.total += 1;
      if (isActive) {
        sev.active += 1;
        if (t.priority === 'urgent' || t.priority === 'high') {
          urgentOrHighActive += 1;
        }
      }

      const createdTs = new Date(t.createdAt).getTime();
      if (!Number.isNaN(createdTs) && now - createdTs <= sevenDaysMs) {
        last7DaysCount += 1;
      }

      const dayKey = t.createdAt.slice(0, 10);
      const dayBucket = dailyMap.get(dayKey);
      if (dayBucket) {
        if (t.type === 'bug') dayBucket.bugs += 1;
        else dayBucket.chats += 1;
      }

      const firstAdminReply = t.messages.find((m) => m.senderRole === 'admin');
      if (firstAdminReply && !Number.isNaN(createdTs)) {
        const replyTs = new Date(firstAdminReply.createdAt).getTime();
        if (!Number.isNaN(replyTs) && replyTs >= createdTs) {
          responseMinutesList.push((replyTs - createdTs) / 60000);
        }
      }

      const pageName = t.pageContext?.trim() || 'General / Unspecified';
      const pageEntry = pageMap.get(pageName) || {
        page: pageName,
        total: 0,
        bugs: 0,
        chats: 0,
        openCount: 0,
      };
      pageEntry.total += 1;
      if (t.type === 'bug') pageEntry.bugs += 1;
      else pageEntry.chats += 1;
      if (isActive) pageEntry.openCount += 1;
      pageMap.set(pageName, pageEntry);
    }

    const totalTickets = supportTickets.length;
    const activeTickets = openCount + inProgressCount;
    const completedTickets = resolvedCount + closedCount;
    const resolutionRate =
      totalTickets > 0 ? Math.round((completedTickets / totalTickets) * 100) : null;
    const avgFirstResponseMinutes =
      responseMinutesList.length > 0
        ? responseMinutesList.reduce((acc, v) => acc + v, 0) / responseMinutesList.length
        : null;

    const pageBreakdown = Array.from(pageMap.values()).sort(
      (a, b) => b.openCount - a.openCount || b.total - a.total
    );

    const dailySupportTrend = Array.from(dailyMap.values());
    const maxDailySupport = Math.max(
      1,
      ...dailySupportTrend.map((d) => d.bugs + d.chats)
    );

    const priorityScore = (p: SupportTicketPriority) =>
      p === 'urgent' ? 4 : p === 'high' ? 3 : p === 'normal' ? 2 : 1;

    const recentAttentionTickets = [...supportTickets]
      .filter((t) => t.status === 'open' || t.status === 'in_progress' || t.hasUnreadUserMessage)
      .sort((a, b) => {
        if (a.hasUnreadUserMessage !== b.hasUnreadUserMessage) {
          return a.hasUnreadUserMessage ? -1 : 1;
        }
        const pDiff = priorityScore(b.priority) - priorityScore(a.priority);
        if (pDiff !== 0) return pDiff;
        return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
      })
      .slice(0, 4);

    return {
      totalTickets,
      totalChats,
      totalBugs,
      openCount,
      inProgressCount,
      resolvedCount,
      closedCount,
      activeTickets,
      completedTickets,
      openBugs,
      resolvedBugs,
      bugsWithDiagnostics,
      unreadCount,
      urgentOrHighActive,
      last7DaysCount,
      resolutionRate,
      avgFirstResponseMinutes,
      severityCounts,
      pageBreakdown,
      dailySupportTrend,
      maxDailySupport,
      recentAttentionTickets,
    };
  }, [supportTickets]);

  const openTicketCount = supportInsights.activeTickets;
  const unreadTicketCount = supportInsights.unreadCount;
  const openBugCount = supportInsights.openBugs;

  const handleSelectAdminTicket = (ticket: SupportTicketRecord) => {
    setSelectedTicketId(ticket.id);
    if (ticket.hasUnreadUserMessage) {
      void apiRequest(`/api/admin/support/tickets/${ticket.id}/read`, { method: 'POST' })
        .then(() => {
          setSupportTickets((prev) =>
            prev.map((item) =>
              item.id === ticket.id ? { ...item, hasUnreadUserMessage: false } : item
            )
          );
        })
        .catch(() => {
          // Non-fatal
        });
    }
  };

  const handleJumpToSupportTicket = (ticket: SupportTicketRecord) => {
    setActiveTab('support');
    setSupportFilter('all');
    setSupportPageFilter(null);
    setSupportPriorityFilter(null);
    handleSelectAdminTicket(ticket);
  };

  const selectedTicketTyping = selectedSupportTicket
    ? typingByTicket[selectedSupportTicket.id]
    : null;

  useEffect(() => {
    if (activeTab === 'support' && selectedSupportTicket) {
      adminMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [
    activeTab,
    selectedSupportTicket?.id,
    selectedSupportTicket?.messages.length,
    Boolean(selectedTicketTyping),
  ]);

  const triggerAdminTypingSignal = (ticketId: number, value: string) => {
    if (adminTypingStopTimerRef.current) clearTimeout(adminTypingStopTimerRef.current);
    if (!value.trim()) {
      sendTyping(ticketId, false);
      return;
    }
    sendTyping(ticketId, true);
    adminTypingStopTimerRef.current = setTimeout(() => {
      sendTyping(ticketId, false);
    }, 2500);
  };

  const handleAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupportTicket || sendingAdminReply) return;
    const body = adminReplyDraft.trim();
    if (!body) return;

    setSendingAdminReply(true);
    try {
      sendTyping(selectedSupportTicket.id, false);
      const res = await apiRequest<{ ticket: SupportTicketRecord }>(
        `/api/admin/support/tickets/${selectedSupportTicket.id}/messages`,
        {
          method: 'POST',
          body: { body },
        }
      );
      setSupportTickets((prev) => mergeSupportTicketIdempotent(prev, res.ticket));
      setAdminReplyDraft('');
    } catch (err: unknown) {
      onToast(
        err instanceof Error ? err.message : 'Could not send customer support reply.',
        'error'
      );
    } finally {
      setSendingAdminReply(false);
    }
  };

  const handleUpdateSupportTicket = async (
    ticketId: number,
    patch: { status?: SupportTicketStatus; priority?: SupportTicketPriority }
  ) => {
    setUpdatingTicketId(ticketId);
    try {
      const res = await apiRequest<{ ticket: SupportTicketRecord }>(
        `/api/admin/support/tickets/${ticketId}`,
        {
          method: 'PATCH',
          body: patch,
        }
      );
      setSupportTickets((prev) => prev.map((t) => (t.id === ticketId ? res.ticket : t)));
      onToast('Support ticket updated.', 'success');
    } catch (err: unknown) {
      onToast(
        err instanceof Error ? err.message : 'Could not update support ticket.',
        'error'
      );
    } finally {
      setUpdatingTicketId(null);
    }
  };

  const handleToggleUserDisabled = async (userId: number, nextDisabled: boolean, email: string) => {
    setBusyUserId(userId);
    try {
      const updatedOverview = await apiRequest<AdminOverviewData>(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        body: { isDisabled: nextDisabled },
      });
      setOverview(updatedOverview);
      onToast(
        nextDisabled
          ? `Suspended access for ${email}.`
          : `Restored access for ${email}.`,
        'success'
      );
    } catch (err: unknown) {
      onToast(
        err instanceof Error ? err.message : 'Could not update user account status.',
        'error'
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleChangeUserPlan = async (userId: number, nextPlan: PlanTier, email: string) => {
    setBusyUserId(userId);
    try {
      const updatedOverview = await apiRequest<AdminOverviewData>(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        body: { plan: nextPlan },
      });
      setOverview(updatedOverview);
      onToast(`Updated ${email} to ${PLAN_LABELS[nextPlan]}.`, 'success');
    } catch (err: unknown) {
      onToast(
        err instanceof Error ? err.message : 'Could not update user subscription plan.',
        'error'
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetUserProfile = async (userId: number, email: string) => {
    setBusyUserId(userId);
    try {
      const updatedOverview = await apiRequest<AdminOverviewData>(
        `/api/admin/users/${userId}/reset-profile`,
        { method: 'POST' }
      );
      setOverview(updatedOverview);
      setConfirmResetUserId(null);
      onToast(`Reset Master Career Profile for ${email} to blank.`, 'success');
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Could not reset user profile.', 'error');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsDraft) return;
    setSavingSettings(true);
    try {
      const saved = await apiRequest<SiteSettings>('/api/admin/settings', {
        method: 'PUT',
        body: {
          siteName: settingsDraft.siteName,
          siteTagline: settingsDraft.siteTagline,
          announcementBanner: settingsDraft.announcementBanner,
          maintenanceMode: settingsDraft.maintenanceMode,
          allowNewSignups: settingsDraft.allowNewSignups,
          enableMasterAtsScore: settingsDraft.enableMasterAtsScore,
          enableJobProcessing: settingsDraft.enableJobProcessing,
        },
      });
      setSettingsDraft(saved);
      setOverview((prev) => (prev ? { ...prev, siteSettings: saved } : prev));
      onSettingsUpdated(saved);
      onToast('Website controls saved and applied live.', 'success');
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Failed to save website controls.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  if (loading && !overview) {
    return (
      <div className="space-y-6">
        <div className="h-32 bg-white border border-[#E5E7EB] animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 bg-white border border-[#E5E7EB] animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-[#E5E7EB] animate-pulse" />
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div className="bg-white border border-[#B91C1C]/30 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-2.5 text-sm text-[#B91C1C]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview(false)}
          className="px-4 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!overview) return null;

  const { kpis, statusBreakdown, categoryBreakdown, dailyTrend, recentActivity } = overview;
  const maxDailyValue = Math.max(
    1,
    ...dailyTrend.map((d) => Math.max(d.jobsAnalyzed, d.resumesGenerated, d.newUsers))
  );
  const totalStatusJobs = Math.max(
    1,
    statusBreakdown.reduce((sum, s) => sum + s.count, 0)
  );

  return (
    <div className="space-y-6">
      {/* Header & Navigation Tabs */}
      <div className="bg-white border border-[#E5E7EB] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4D70EB]">
              <ShieldCheck className="w-4 h-4" />
              <span>Administrator Console · Full Platform Control</span>
            </div>
            <h1 className="text-2xl font-semibold text-[#18181B]">
              Platform Analytics & Website Controls
            </h1>
            <p className="text-sm text-[#52525B]">
              Track account adoption, resume tailoring volume, ATS performance, and manage live website settings from one console.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#18181B] bg-[#FAFAFA] border border-[#E5E7EB] rounded-md whitespace-nowrap">
              <span className="w-2 h-2 rounded-full bg-[#10B981]" />
              <span>
                Live Chat Active ·{' '}
                <strong className="font-mono tabular-nums">{onlineUserIds.length}</strong>{' '}
                {onlineUserIds.length === 1 ? 'user' : 'users'} online
              </span>
            </div>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void loadOverview(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#18181B] border border-[#E5E7EB] bg-white hover:bg-[#F4F4F5] rounded-md whitespace-nowrap"
            >
              {refreshing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              {refreshing ? 'Refreshing...' : 'Refresh Analytics'}
            </button>
          </div>
        </div>

        {/* Segmented Tab Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#E5E7EB]">
          {[
            { id: 'analytics' as AdminTab, label: 'Full Analytics', icon: BarChart3 },
            {
              id: 'users' as AdminTab,
              label: `Users (${overview.users.length})`,
              icon: Users,
            },
            {
              id: 'support' as AdminTab,
              label: `Support & Bugs (${openTicketCount})`,
              icon: Headphones,
              highlight: unreadTicketCount > 0,
            },
            { id: 'controls' as AdminTab, label: 'Website Controls', icon: SlidersHorizontal },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#4D70EB] text-white'
                    : 'text-[#52525B] bg-[#F4F4F5] hover:bg-[#E5E7EB] hover:text-[#18181B]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {'highlight' in tab && tab.highlight && !active && (
                  <span className="px-1.5 py-0.5 rounded bg-[#4D70EB] text-white font-mono text-[10px] font-bold">
                    {unreadTicketCount} new
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: FULL ANALYTICS */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          {/* Customer Service & Bug Insights Executive Summary */}
          <div className="bg-white border border-[#E5E7EB] p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4D70EB]">
                  <Headphones className="w-3.5 h-3.5" />
                  <span>Customer Service, Support & Bug Insights</span>
                </div>
                <h2 className="text-base font-semibold text-[#18181B] mt-1">
                  Live User Support & Issue Health
                </h2>
                <p className="text-xs text-[#52525B] mt-0.5">
                  Real-time overview of customer service chats, reported bugs, affected pages, and response performance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('support')}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md whitespace-nowrap"
              >
                Open Service & Bug Console
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 bg-[#FAFAFA] border border-[#E5E7EB] rounded-md space-y-1">
                <div className="text-[11px] text-[#52525B]">Total Support Volume</div>
                <div className="text-xl font-mono font-semibold tabular-nums text-[#18181B]">
                  {supportInsights.totalTickets}
                </div>
                <div className="text-[11px] text-[#78716C]">
                  <span className="font-mono text-[#4D70EB]">{supportInsights.totalChats}</span> chats ·{' '}
                  <span className="font-mono text-[#B45309]">{supportInsights.totalBugs}</span> bugs
                </div>
              </div>

              <div className="p-3.5 bg-[#FAFAFA] border border-[#E5E7EB] rounded-md space-y-1">
                <div className="text-[11px] text-[#52525B]">Open Queue & Urgent</div>
                <div className="text-xl font-mono font-semibold tabular-nums text-[#18181B]">
                  {supportInsights.activeTickets}
                </div>
                <div className="text-[11px] text-[#78716C]">
                  <span className="font-mono text-[#B91C1C] font-semibold">
                    {supportInsights.urgentOrHighActive}
                  </span>{' '}
                  high/urgent ·{' '}
                  <span className="font-mono text-[#B45309]">{openBugCount}</span> open bugs
                </div>
              </div>

              <div className="p-3.5 bg-[#FAFAFA] border border-[#E5E7EB] rounded-md space-y-1">
                <div className="text-[11px] text-[#52525B]">Awaiting Your Reply</div>
                <div className="text-xl font-mono font-semibold tabular-nums text-[#4D70EB]">
                  {unreadTicketCount}
                </div>
                <div className="text-[11px] text-[#78716C]">
                  Avg 1st reply:{' '}
                  <span className="font-mono text-[#18181B]">
                    {formatDurationMinutes(supportInsights.avgFirstResponseMinutes)}
                  </span>
                </div>
              </div>

              <div className="p-3.5 bg-[#FAFAFA] border border-[#E5E7EB] rounded-md space-y-1">
                <div className="text-[11px] text-[#52525B]">Resolution Rate</div>
                <div className="text-xl font-mono font-semibold tabular-nums text-[#10B981]">
                  {supportInsights.resolutionRate !== null
                    ? `${supportInsights.resolutionRate}%`
                    : '—'}
                </div>
                <div className="text-[11px] text-[#78716C]">
                  <span className="font-mono text-[#18181B]">
                    {supportInsights.completedTickets}
                  </span>{' '}
                  resolved ·{' '}
                  <span className="font-mono text-[#18181B]">
                    {supportInsights.last7DaysCount}
                  </span>{' '}
                  in last 7d
                </div>
              </div>
            </div>

            {supportInsights.recentAttentionTickets.length > 0 && (
              <div className="pt-3 border-t border-[#E5E7EB] space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#18181B]">
                    Active Issues & Chats Needing Attention
                  </span>
                  {supportInsights.pageBreakdown[0] && (
                    <span className="text-[11px] text-[#52525B]">
                      Top Hotspot:{' '}
                      <strong className="text-[#18181B]">
                        {supportInsights.pageBreakdown[0].page}
                      </strong>{' '}
                      ({supportInsights.pageBreakdown[0].total})
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {supportInsights.recentAttentionTickets.map((ticket) => (
                    <button
                      key={ticket.id}
                      type="button"
                      onClick={() => handleJumpToSupportTicket(ticket)}
                      className="p-3 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] hover:border-[#4D70EB] text-left transition-colors flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          {ticket.type === 'bug' ? (
                            <Bug className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                          ) : (
                            <MessageSquare className="w-3.5 h-3.5 text-[#4D70EB] shrink-0" />
                          )}
                          <span className="text-xs font-semibold text-[#18181B] truncate">
                            {ticket.subject}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#52525B] truncate">
                          {ticket.userEmail}
                          {ticket.pageContext ? ` · ${ticket.pageContext}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {ticket.hasUnreadUserMessage && (
                          <span className="px-1.5 py-0.5 rounded bg-[#4D70EB] text-white text-[10px] font-semibold">
                            New
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-semibold uppercase ${
                            ticket.priority === 'urgent'
                              ? 'text-[#B91C1C]'
                              : ticket.priority === 'high'
                                ? 'text-[#B45309]'
                                : 'text-[#78716C]'
                          }`}
                        >
                          {TICKET_PRIORITY_LABELS[ticket.priority]}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Primary KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E5E7EB] p-5 space-y-1.5">
              <div className="text-xs text-[#52525B]">Total Registered Users</div>
              <div className="text-3xl font-mono font-semibold tabular-nums text-[#18181B]">
                {kpis.totalUsers}
              </div>
              <div className="text-xs text-[#78716C]">
                <span className="font-mono text-[#4D70EB] font-semibold">{kpis.paidUsers}</span> paid ·{' '}
                <span className="font-mono text-[#10B981]">{kpis.verifiedProfiles}</span> verified ·{' '}
                <span className="font-mono text-[#18181B]">{kpis.activeUsersLast7Days}</span> active 7d
                {kpis.disabledUsers > 0 && (
                  <>
                    {' '}· <span className="font-mono text-[#B91C1C]">{kpis.disabledUsers}</span> suspended
                  </>
                )}
              </div>
            </div>

            <div className="bg-white border border-[#E5E7EB] p-5 space-y-1.5">
              <div className="text-xs text-[#52525B]">Jobs Analyzed</div>
              <div className="text-3xl font-mono font-semibold tabular-nums text-[#18181B]">
                {kpis.totalJobsAnalyzed}
              </div>
              <div className="text-xs text-[#78716C]">
                <span className="font-mono text-[#18181B]">{kpis.totalResumesGenerated}</span> tailored CVs ·{' '}
                <span className="font-mono text-[#18181B]">{kpis.totalCoverLetters}</span> cover letters
              </div>
            </div>

            <div className="bg-white border border-[#E5E7EB] p-5 space-y-1.5">
              <div className="text-xs text-[#52525B]">Applications Submitted</div>
              <div className="text-3xl font-mono font-semibold tabular-nums text-[#18181B]">
                {kpis.totalApplicationsSubmitted}
              </div>
              <div className="text-xs text-[#78716C]">
                <span className="font-mono text-[#18181B]">{kpis.totalInterviews}</span> interviews ·{' '}
                <span className="font-mono text-[#10B981]">{kpis.totalOffers}</span> offers
              </div>
            </div>

            <div className="bg-white border border-[#E5E7EB] p-5 space-y-1.5">
              <div className="text-xs text-[#52525B]">Average Tailored ATS Score</div>
              <div className="text-3xl font-mono font-semibold tabular-nums text-[#18181B]">
                {kpis.avgTailoredAtsScore !== null ? `${kpis.avgTailoredAtsScore}/100` : '—'}
              </div>
              <div className="text-xs text-[#78716C]">
                Master Resume avg:{' '}
                <span className="font-mono text-[#18181B]">
                  {kpis.avgMasterAtsScore !== null ? `${kpis.avgMasterAtsScore}/100` : 'Not scored'}
                </span>
              </div>
            </div>
          </div>

          {/* 14-Day Daily Activity Trend */}
          <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#18181B]">
                  14-Day Platform Activity Trend
                </h2>
                <p className="text-xs text-[#52525B] mt-0.5">
                  Daily signups, job analyses, and tailored resume generations across all accounts.
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-[#52525B]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-[#4D70EB] inline-block" />
                  Jobs Analyzed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-[#10B981]/70 inline-block" />
                  Resumes Generated
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-[#78716C] inline-block" />
                  New Users
                </span>
              </div>
            </div>

            <div className="overflow-x-auto pt-2">
              <div className="min-w-[640px] grid grid-cols-[repeat(14,minmax(0,1fr))] gap-2 items-end h-40 border-b border-[#E5E7EB] pb-2">
                {dailyTrend.map((point) => {
                  const jobsPct = Math.round((point.jobsAnalyzed / maxDailyValue) * 100);
                  const resPct = Math.round((point.resumesGenerated / maxDailyValue) * 100);
                  const usrPct = Math.round((point.newUsers / maxDailyValue) * 100);
                  return (
                    <div
                      key={point.date}
                      title={`${point.date}: ${point.jobsAnalyzed} jobs, ${point.resumesGenerated} resumes, ${point.newUsers} new users`}
                      className="flex flex-col items-center justify-end h-full gap-1.5"
                    >
                      <div className="flex items-end justify-center gap-0.5 w-full flex-1">
                        <div
                          className="w-2 bg-[#4D70EB] transition-all"
                          style={{ height: point.jobsAnalyzed > 0 ? `${Math.max(8, jobsPct)}%` : '2px' }}
                        />
                        <div
                          className="w-2 bg-[#10B981]/70 transition-all"
                          style={{
                            height: point.resumesGenerated > 0 ? `${Math.max(8, resPct)}%` : '2px',
                          }}
                        />
                        <div
                          className="w-2 bg-[#78716C] transition-all"
                          style={{ height: point.newUsers > 0 ? `${Math.max(8, usrPct)}%` : '2px' }}
                        />
                      </div>
                      <span className="text-[10px] font-mono tabular-nums text-[#78716C]">
                        {formatDayLabel(point.date)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Pipeline Breakdown & Top Categories */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[#18181B]">
                  Application Pipeline Funnel
                </h2>
                <p className="text-xs text-[#52525B] mt-0.5">
                  Distribution of tracked job applications by current stage.
                </p>
              </div>
              {statusBreakdown.length === 0 ? (
                <p className="text-xs text-[#78716C] py-6">No tracked jobs yet.</p>
              ) : (
                <div className="space-y-3">
                  {statusBreakdown.map((item) => {
                    const pct = Math.round((item.count / totalStatusJobs) * 100);
                    return (
                      <div key={item.status} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#18181B] font-medium">{item.status}</span>
                          <span className="font-mono tabular-nums text-[#52525B]">
                            {item.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-[#F4F4F5]">
                          <div
                            className="h-full bg-[#4D70EB]"
                            style={{ width: `${Math.max(2, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-[#18181B]">
                  Top Job Categories & ATS Averages
                </h2>
                <p className="text-xs text-[#52525B] mt-0.5">
                  Most frequently analyzed role tracks across all workspaces.
                </p>
              </div>
              {categoryBreakdown.length === 0 ? (
                <p className="text-xs text-[#78716C] py-6">No job categories recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] text-[#78716C]">
                        <th className="py-2 font-medium">Category</th>
                        <th className="py-2 font-medium text-right">Jobs</th>
                        <th className="py-2 font-medium text-right">Avg Est. ATS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB]">
                      {categoryBreakdown.map((cat) => (
                        <tr key={cat.category}>
                          <td className="py-2.5 text-[#18181B] font-medium">{cat.category}</td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-[#52525B]">
                            {cat.count}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-[#18181B]">
                            {cat.avgScore !== null ? `${cat.avgScore}/100` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Recent Platform Activity */}
          <div className="bg-white border border-[#E5E7EB]">
            <div className="px-6 py-4 border-b border-[#E5E7EB]">
              <h2 className="text-base font-semibold text-[#18181B]">Recent Platform Activity</h2>
              <p className="text-xs text-[#52525B] mt-0.5">
                Latest job analyses created across all user accounts.
              </p>
            </div>
            {recentActivity.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#78716C]">
                No recent job analyses recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] text-[#78716C] bg-[#FAFAFA]">
                      <th className="px-6 py-2.5 font-medium">User</th>
                      <th className="px-4 py-2.5 font-medium">Role & Company</th>
                      <th className="px-4 py-2.5 font-medium">Stage</th>
                      <th className="px-4 py-2.5 font-medium text-right">Est. ATS</th>
                      <th className="px-6 py-2.5 font-medium text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {recentActivity.map((item) => (
                      <tr key={item.id} className="hover:bg-[#FAFAFA]/70">
                        <td className="px-6 py-3 text-[#52525B]">{item.userEmail}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#18181B]">{item.jobTitle}</div>
                          <div className="text-[#78716C]">
                            {item.company} · {item.jobCategory}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[#52525B]">{item.status}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-[#18181B]">
                          {item.atsScore !== null ? `${item.atsScore}/100` : '—'}
                        </td>
                        <td className="px-6 py-3 text-right text-[#78716C] whitespace-nowrap">
                          {formatShortDate(item.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: USERS MANAGEMENT */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E5E7EB] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search users by email or name..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'paid', label: 'Paid Plans' },
                  { id: 'verified', label: 'Verified' },
                  { id: 'unverified', label: 'Draft' },
                  { id: 'suspended', label: 'Suspended' },
                ] as Array<{ id: UserFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setUserFilter(f.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    userFilter === f.id
                      ? 'bg-[#18181B] text-white'
                      : 'bg-[#F4F4F5] text-[#52525B] hover:bg-[#E5E7EB]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#E5E7EB] overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#FAFAFA] text-[#78716C]">
                  <th className="px-6 py-3 font-medium">Account</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="px-4 py-3 font-medium">Master Profile & ATS</th>
                  <th className="px-4 py-3 font-medium">Workspace Activity</th>
                  <th className="px-4 py-3 font-medium">Last Active</th>
                  <th className="px-6 py-3 font-medium text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-[#78716C]">
                      No accounts match this filter.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const isBusy = busyUserId === u.id;
                    const confirmingReset = confirmResetUserId === u.id;
                    return (
                      <tr key={u.id} className="hover:bg-[#FAFAFA]/70 align-top">
                        <td className="px-6 py-4 space-y-0.5">
                          <div className="font-medium text-[#18181B] flex items-center gap-2">
                            <span>{u.displayName || 'Unnamed User'}</span>
                            {u.isAdmin && (
                              <span className="text-[11px] font-semibold text-[#4D70EB]">
                                · Admin
                              </span>
                            )}
                            {u.isDisabled && (
                              <span className="text-[11px] font-semibold text-[#B91C1C]">
                                · Suspended
                              </span>
                            )}
                          </div>
                          <div className="text-[#52525B]">{u.email}</div>
                        </td>

                        <td className="px-4 py-4 whitespace-nowrap">
                          {u.isAdmin ? (
                            <span className="font-mono text-[11px] font-semibold text-[#4D70EB]">
                              Admin Unlimited
                            </span>
                          ) : (
                            <select
                              aria-label={`Subscription plan for ${u.email}`}
                              value={u.plan}
                              disabled={isBusy}
                              onChange={(e) =>
                                void handleChangeUserPlan(
                                  u.id,
                                  e.target.value as PlanTier,
                                  u.email
                                )
                              }
                              className="px-2 py-1 text-xs bg-[#FAFAFA] border border-[#E5E7EB] rounded-md text-[#18181B] focus:outline-none focus:border-[#4D70EB]"
                            >
                              <option value="free">Free</option>
                              <option value="pro_monthly">Pro Monthly ($19)</option>
                              <option value="job_pass">3-Mo Pass ($45)</option>
                              <option value="lifetime">Lifetime ($129)</option>
                            </select>
                          )}
                        </td>

                        <td className="px-4 py-4 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            {u.isVerified ? (
                              <span className="inline-flex items-center gap-1 font-medium text-[#10B981]">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Verified
                              </span>
                            ) : (
                              <span className="text-[#B45309] font-medium">Draft / Blank</span>
                            )}
                            <span className="text-[#A1A1AA]" aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-[#18181B]">
                              Master ATS: {u.masterAtsScore !== null ? `${u.masterAtsScore}/100` : '—'}
                            </span>
                          </div>
                          {u.uploadedCvName && (
                            <div className="text-[#78716C] truncate max-w-[220px]">
                              CV: {u.uploadedCvName}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-4 space-y-0.5 font-mono tabular-nums text-[#52525B]">
                          <div>
                            <span className="text-[#18181B]">{u.jobsCount}</span> jobs ·{' '}
                            <span className="text-[#18181B]">{u.resumesCount}</span> CVs ·{' '}
                            <span className="text-[#18181B]">{u.appliedCount}</span> applied
                          </div>
                          <div className="text-[#78716C]">
                            Avg Job ATS: {u.avgJobAtsScore !== null ? `${u.avgJobAtsScore}/100` : '—'}
                          </div>
                        </td>

                        <td className="px-4 py-4 space-y-0.5 text-[#52525B] whitespace-nowrap">
                          <div>{formatShortDate(u.lastActiveAt || u.createdAt)}</div>
                          <div className="text-[#78716C]">Joined {formatShortDate(u.createdAt)}</div>
                        </td>

                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          {u.isAdmin ? (
                            <span className="text-[#78716C]">Protected Admin</span>
                          ) : confirmingReset ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleResetUserProfile(u.id, u.email)}
                                className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-md"
                              >
                                {isBusy ? 'Resetting...' : 'Confirm Reset'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmResetUserId(null)}
                                className="px-2.5 py-1.5 text-xs font-medium text-[#52525B] bg-[#F4F4F5] hover:bg-[#E5E7EB] rounded-md"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleToggleUserDisabled(u.id, !u.isDisabled, u.email)
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border ${
                                  u.isDisabled
                                    ? 'border-[#10B981] text-[#10B981] hover:bg-[#10B981]/5'
                                    : 'border-[#E5E7EB] text-[#B91C1C] hover:bg-[#FAFAFA]'
                                }`}
                              >
                                {u.isDisabled ? (
                                  <>
                                    <UserCheck className="w-3.5 h-3.5" />
                                    Restore
                                  </>
                                ) : (
                                  <>
                                    <UserX className="w-3.5 h-3.5" />
                                    Suspend
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmResetUserId(u.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#52525B] border border-[#E5E7EB] bg-white hover:bg-[#F4F4F5] rounded-md"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Reset Profile
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: WEBSITE CONTROLS */}
      {activeTab === 'controls' && settingsDraft && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#18181B]">
                Website Branding & Global Banner
              </h2>
              <p className="text-xs text-[#52525B] mt-0.5">
                Changes apply immediately to all visitors and signed-in workspaces.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">Website Name</label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={settingsDraft.siteName}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, siteName: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#52525B]">Workspace Tagline</label>
                <input
                  type="text"
                  maxLength={100}
                  value={settingsDraft.siteTagline}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, siteTagline: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#52525B]">
                Global Announcement Banner (leave blank to hide)
              </label>
              <textarea
                rows={2}
                maxLength={280}
                value={settingsDraft.announcementBanner}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, announcementBanner: e.target.value })
                }
                placeholder="Optional site-wide notice displayed at the top of the workspace..."
                className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
              />
            </div>
          </div>

          <div className="bg-white border border-[#E5E7EB] p-6 space-y-1">
            <div className="pb-3">
              <h2 className="text-base font-semibold text-[#18181B]">
                Access & Feature Controls
              </h2>
              <p className="text-xs text-[#52525B] mt-0.5">
                Server-enforced controls for site availability, signups, and AI tools. Your admin account always retains full access.
              </p>
            </div>

            <div className="divide-y divide-[#E5E7EB]">
              {[
                {
                  key: 'maintenanceMode' as const,
                  title: 'Maintenance Mode',
                  description:
                    'Temporarily restricts non-admin users from accessing workspaces while you perform updates.',
                  tone: 'danger' as const,
                },
                {
                  key: 'allowNewSignups' as const,
                  title: 'Allow New User Signups',
                  description:
                    'Allows new Google accounts to register and create blank workspaces. Existing users remain unaffected.',
                  tone: 'normal' as const,
                },
                {
                  key: 'enableMasterAtsScore' as const,
                  title: 'Enable Master Resume ATS Score',
                  description:
                    'Shows the general ATS Readiness audit option on every user’s Master Resume page.',
                  tone: 'normal' as const,
                },
                {
                  key: 'enableJobProcessing' as const,
                  title: 'Enable AI Job Analysis & Tailoring',
                  description:
                    'Allows users to analyze new job descriptions and generate tailored resumes and cover letters.',
                  tone: 'normal' as const,
                },
              ].map((toggle) => {
                const enabled = settingsDraft[toggle.key];
                return (
                  <div
                    key={toggle.key}
                    className="py-4 flex items-center justify-between gap-4"
                  >
                    <div className="space-y-0.5">
                      <div className="text-sm font-medium text-[#18181B]">{toggle.title}</div>
                      <div className="text-xs text-[#52525B]">{toggle.description}</div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      onClick={() =>
                        setSettingsDraft({
                          ...settingsDraft,
                          [toggle.key]: !enabled,
                        })
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                        enabled
                          ? toggle.tone === 'danger'
                            ? 'bg-[#B91C1C]'
                            : 'bg-[#4D70EB]'
                          : 'bg-[#D6D3CD]'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          enabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white border border-[#E5E7EB] p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#78716C]">
              Last saved {formatShortDate(settingsDraft.updatedAt)}
            </span>
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] disabled:opacity-60 rounded-md"
            >
              {savingSettings ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {savingSettings ? 'Saving Controls...' : 'Save Website Controls'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: CUSTOMER SERVICE, SUPPORT & BUG INSIGHTS + INBOX */}
      {activeTab === 'support' && (
        <div className="space-y-5">
          {/* Top Service & Bug Insights KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E5E7EB] p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#52525B]">
                <span>Total Service Requests</span>
                <Headphones className="w-3.5 h-3.5 text-[#4D70EB]" />
              </div>
              <div className="text-3xl font-mono font-semibold tabular-nums text-[#18181B]">
                {supportInsights.totalTickets}
              </div>
              <div className="text-xs text-[#78716C]">
                <span className="font-mono text-[#4D70EB] font-semibold">
                  {supportInsights.totalChats}
                </span>{' '}
                chats ·{' '}
                <span className="font-mono text-[#B45309] font-semibold">
                  {supportInsights.totalBugs}
                </span>{' '}
                bugs ·{' '}
                <span className="font-mono text-[#18181B]">{supportInsights.last7DaysCount}</span>{' '}
                last 7d
              </div>
            </div>

            <div className="bg-white border border-[#E5E7EB] p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#52525B]">
                <span>Active Queue & Priority</span>
                <Flame className="w-3.5 h-3.5 text-[#B91C1C]" />
              </div>
              <div className="text-3xl font-mono font-semibold tabular-nums text-[#18181B]">
                {supportInsights.activeTickets}
              </div>
              <div className="text-xs text-[#78716C]">
                <span className="font-mono text-[#4D70EB] font-semibold">{unreadTicketCount}</span>{' '}
                unread ·{' '}
                <span className="font-mono text-[#B91C1C] font-semibold">
                  {supportInsights.urgentOrHighActive}
                </span>{' '}
                urgent/high
              </div>
            </div>

            <div className="bg-white border border-[#E5E7EB] p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#52525B]">
                <span>Bug Reports Health</span>
                <Bug className="w-3.5 h-3.5 text-[#B45309]" />
              </div>
              <div className="text-3xl font-mono font-semibold tabular-nums text-[#B45309]">
                {supportInsights.openBugs}
              </div>
              <div className="text-xs text-[#78716C]">
                open bugs ·{' '}
                <span className="font-mono text-[#10B981]">{supportInsights.resolvedBugs}</span>{' '}
                fixed ·{' '}
                <span className="font-mono text-[#18181B]">
                  {supportInsights.bugsWithDiagnostics}
                </span>{' '}
                with error logs
              </div>
            </div>

            <div className="bg-white border border-[#E5E7EB] p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#52525B]">
                <span>Resolution & Speed</span>
                <Clock className="w-3.5 h-3.5 text-[#10B981]" />
              </div>
              <div className="text-3xl font-mono font-semibold tabular-nums text-[#10B981]">
                {supportInsights.resolutionRate !== null
                  ? `${supportInsights.resolutionRate}%`
                  : '—'}
              </div>
              <div className="text-xs text-[#78716C]">
                avg 1st reply:{' '}
                <span className="font-mono text-[#18181B] font-semibold">
                  {formatDurationMinutes(supportInsights.avgFirstResponseMinutes)}
                </span>{' '}
                · <span className="font-mono text-[#18181B]">{supportInsights.completedTickets}</span>{' '}
                closed
              </div>
            </div>
          </div>

          {/* Service & Bug Insights Deep-Dive Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Bug & Issue Hotspots by Page / Feature */}
            <div className="bg-white border border-[#E5E7EB] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#18181B] flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-[#4D70EB]" />
                    Bug & Support Hotspots by Page / Feature
                  </h2>
                  <p className="text-xs text-[#52525B] mt-0.5">
                    Click any feature area below to filter the inbox to issues reported there.
                  </p>
                </div>
                {supportPageFilter && (
                  <button
                    type="button"
                    onClick={() => setSupportPageFilter(null)}
                    className="text-[11px] font-medium text-[#4D70EB] hover:underline shrink-0"
                  >
                    Clear page filter
                  </button>
                )}
              </div>

              {supportInsights.pageBreakdown.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#78716C]">
                  No user support chats or bug reports recorded yet. Feature hotspots will appear here automatically.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[210px] overflow-y-auto pr-1">
                  {supportInsights.pageBreakdown.map((item) => {
                    const pct = Math.round(
                      (item.total / Math.max(1, supportInsights.totalTickets)) * 100
                    );
                    const isActiveFilter = supportPageFilter === item.page;
                    return (
                      <button
                        key={item.page}
                        type="button"
                        onClick={() =>
                          setSupportPageFilter((prev) => (prev === item.page ? null : item.page))
                        }
                        className={`w-full text-left p-2.5 rounded-md border transition-colors space-y-1.5 ${
                          isActiveFilter
                            ? 'border-[#4D70EB] bg-[#4D70EB]/5'
                            : 'border-[#E5E7EB] bg-[#FAFAFA] hover:border-[#4D70EB]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[#18181B] truncate">{item.page}</span>
                          <span className="font-mono tabular-nums text-[11px] text-[#52525B] shrink-0">
                            <strong className="text-[#18181B]">{item.total}</strong> total ·{' '}
                            <span className="text-[#B45309]">{item.bugs} bugs</span> ·{' '}
                            <span className="text-[#4D70EB]">{item.chats} chats</span>
                          </span>
                        </div>
                        <div className="h-1.5 w-full bg-[#E5E7EB] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#4D70EB]"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 14-Day Support & Bug Trend + Severity & Status Breakdown */}
            <div className="bg-white border border-[#E5E7EB] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#18181B]">
                    14-Day Ticket Trend & Severity Breakdown
                  </h2>
                  <p className="text-xs text-[#52525B] mt-0.5">
                    Daily incoming bug reports vs customer chats and current priority load.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-[#52525B]">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 bg-[#D97706] inline-block" />
                    Bugs
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 bg-[#4D70EB] inline-block" />
                    Chats
                  </span>
                </div>
              </div>

              {/* 14-day mini bar chart */}
              <div className="grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1.5 items-end h-24 border-b border-[#E5E7EB] pb-2">
                {supportInsights.dailySupportTrend.map((day) => {
                  const bugPct = Math.round((day.bugs / supportInsights.maxDailySupport) * 100);
                  const chatPct = Math.round((day.chats / supportInsights.maxDailySupport) * 100);
                  return (
                    <div
                      key={day.date}
                      title={`${day.date}: ${day.bugs} bugs, ${day.chats} chats`}
                      className="flex flex-col items-center justify-end h-full gap-1"
                    >
                      <div className="flex items-end justify-center gap-0.5 w-full flex-1">
                        <div
                          className="w-1.5 bg-[#D97706]"
                          style={{ height: day.bugs > 0 ? `${Math.max(12, bugPct)}%` : '2px' }}
                        />
                        <div
                          className="w-1.5 bg-[#4D70EB]"
                          style={{ height: day.chats > 0 ? `${Math.max(12, chatPct)}%` : '2px' }}
                        />
                      </div>
                      <span className="text-[9px] font-mono tabular-nums text-[#78716C]">
                        {formatDayLabel(day.date)}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Severity Click-to-Filter + Status Pipeline */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'urgent' as SupportTicketPriority, label: 'Urgent', tone: 'text-[#B91C1C]' },
                    { id: 'high' as SupportTicketPriority, label: 'High', tone: 'text-[#B45309]' },
                    { id: 'normal' as SupportTicketPriority, label: 'Normal', tone: 'text-[#4D70EB]' },
                    { id: 'low' as SupportTicketPriority, label: 'Low', tone: 'text-[#52525B]' },
                  ] as const
                ).map((sev) => {
                  const statsObj = supportInsights.severityCounts[sev.id];
                  const active = supportPriorityFilter === sev.id;
                  return (
                    <button
                      key={sev.id}
                      type="button"
                      onClick={() =>
                        setSupportPriorityFilter((prev) => (prev === sev.id ? null : sev.id))
                      }
                      className={`p-2 rounded-md border text-left transition-colors ${
                        active
                          ? 'border-[#4D70EB] bg-[#4D70EB]/8'
                          : 'border-[#E5E7EB] bg-[#FAFAFA] hover:border-[#4D70EB]/50'
                      }`}
                    >
                      <div className={`text-[10.5px] font-semibold uppercase ${sev.tone}`}>
                        {sev.label}
                      </div>
                      <div className="text-sm font-mono font-semibold tabular-nums text-[#18181B]">
                        {statsObj.total}
                      </div>
                      <div className="text-[10px] text-[#78716C]">{statsObj.active} active</div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#52525B] pt-1">
                <span>
                  Pipeline: <strong className="font-mono text-[#18181B]">{supportInsights.openCount}</strong> open ·{' '}
                  <strong className="font-mono text-[#4D70EB]">{supportInsights.inProgressCount}</strong> in progress ·{' '}
                  <strong className="font-mono text-[#10B981]">{supportInsights.resolvedCount}</strong> resolved ·{' '}
                  <strong className="font-mono text-[#78716C]">{supportInsights.closedCount}</strong> closed
                </span>
              </div>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="bg-white border border-[#E5E7EB] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all' as SupportFilter, label: `All (${supportTickets.length})` },
                    { id: 'open' as SupportFilter, label: `Open (${openTicketCount})` },
                    {
                      id: 'bug' as SupportFilter,
                      label: `Bug Reports (${supportInsights.totalBugs})`,
                    },
                    {
                      id: 'chat' as SupportFilter,
                      label: `Support Chats (${supportInsights.totalChats})`,
                    },
                    { id: 'unread' as SupportFilter, label: `Unread (${unreadTicketCount})` },
                    {
                      id: 'urgent' as SupportFilter,
                      label: `Urgent / High (${
                        supportInsights.severityCounts.urgent.total +
                        supportInsights.severityCounts.high.total
                      })`,
                    },
                    {
                      id: 'resolved' as SupportFilter,
                      label: `Resolved (${supportInsights.completedTickets})`,
                    },
                  ] as const
                ).map((chip) => {
                  const active = supportFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setSupportFilter(chip.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#18181B] text-white'
                          : 'bg-[#F4F4F5] text-[#52525B] hover:text-[#18181B]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              <div className="relative min-w-[220px] flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={supportSearch}
                  onChange={(e) => setSupportSearch(e.target.value)}
                  placeholder="Search user email, bug, or message..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAFAFA] border border-[#E5E7EB] rounded-md text-[#18181B] focus:outline-none focus:border-[#4D70EB]"
                />
              </div>
            </div>

            {(supportPageFilter || supportPriorityFilter) && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5E7EB] text-xs">
                <span className="text-[#78716C]">Active insight filters:</span>
                {supportPageFilter && (
                  <button
                    type="button"
                    onClick={() => setSupportPageFilter(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#4D70EB]/10 text-[#4D70EB] font-medium"
                  >
                    <span>Page: {supportPageFilter}</span>
                    <X className="w-3 h-3" />
                  </button>
                )}
                {supportPriorityFilter && (
                  <button
                    type="button"
                    onClick={() => setSupportPriorityFilter(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#4D70EB]/10 text-[#4D70EB] font-medium"
                  >
                    <span>Severity: {TICKET_PRIORITY_LABELS[supportPriorityFilter]}</span>
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Split-Pane Inbox */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left List */}
            <div className="lg:col-span-5 bg-white border border-[#E5E7EB] divide-y divide-[#E5E7EB] max-h-[680px] overflow-y-auto">
              {filteredSupportTickets.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#52525B]">
                  No customer chats or bug reports match this filter yet.
                </div>
              ) : (
                filteredSupportTickets.map((ticket) => {
                  const isSelected = selectedSupportTicket?.id === ticket.id;
                  const lastMsg = ticket.messages[ticket.messages.length - 1];
                  return (
                    <button
                      key={ticket.id}
                      type="button"
                      onClick={() => handleSelectAdminTicket(ticket)}
                      className={`w-full p-4 text-left transition-colors space-y-1.5 ${
                        isSelected
                          ? 'bg-[#4D70EB]/8 border-l-2 border-l-[#4D70EB]'
                          : 'hover:bg-[#FAFAFA]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5 min-w-0">
                          {ticket.type === 'bug' ? (
                            <Bug className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                          ) : (
                            <MessageSquare className="w-3.5 h-3.5 text-[#4D70EB] shrink-0" />
                          )}
                          <span className="text-xs font-semibold text-[#18181B] truncate">
                            {ticket.subject}
                          </span>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                            ticket.status === 'resolved'
                              ? 'bg-[#10B981]/12 text-[#047857]'
                              : ticket.status === 'in_progress'
                                ? 'bg-[#4D70EB]/12 text-[#4D70EB]'
                                : ticket.status === 'closed'
                                  ? 'bg-[#F4F4F5] text-[#52525B]'
                                  : 'bg-amber-500/15 text-amber-800'
                          }`}
                        >
                          {TICKET_STATUS_LABELS[ticket.status]}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[#52525B] truncate">
                          {onlineUserSet.has(ticket.userId) && (
                            <span
                              title="User is online right now"
                              className="w-2 h-2 rounded-full bg-[#10B981] shrink-0"
                            />
                          )}
                          <span className="truncate">{ticket.userEmail}</span>
                        </span>
                        <span
                          className={`font-semibold uppercase text-[10px] shrink-0 ${
                            ticket.priority === 'urgent'
                              ? 'text-[#B91C1C]'
                              : ticket.priority === 'high'
                                ? 'text-[#B45309]'
                                : 'text-[#78716C]'
                          }`}
                        >
                          {TICKET_PRIORITY_LABELS[ticket.priority]}
                        </span>
                      </div>

                      {lastMsg && (
                        <p className="text-xs text-[#52525B] line-clamp-2 leading-relaxed">
                          {lastMsg.body}
                        </p>
                      )}

                      <div className="flex items-center justify-between text-[10.5px] text-[#78716C]">
                        <span>
                          {ticket.type === 'bug' ? 'Bug Report' : 'Support Chat'}
                          {ticket.pageContext ? ` · ${ticket.pageContext}` : ''}
                        </span>
                        <div className="flex items-center gap-2">
                          {ticket.hasUnreadUserMessage && (
                            <span className="px-1.5 py-0.5 rounded bg-[#4D70EB] text-white text-[10px] font-semibold">
                              Unread
                            </span>
                          )}
                          <span>{formatDateTime(ticket.lastMessageAt)}</span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Right Ticket Detail & Admin Reply Workspace */}
            <div className="lg:col-span-7 bg-white border border-[#E5E7EB] flex flex-col min-h-[540px] max-h-[680px]">
              {!selectedSupportTicket ? (
                <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-2">
                  <Headphones className="w-7 h-7 text-[#A1A1AA]" />
                  <div className="text-sm font-semibold text-[#18181B]">
                    Select a support chat or bug report
                  </div>
                  <p className="text-xs text-[#52525B] max-w-sm">
                    Every customer service inquiry and bug report submitted by users appears here so you can triage status, inspect error details, and reply directly.
                  </p>
                </div>
              ) : (
                <>
                  {/* Ticket Triage Header */}
                  <div className="p-4 border-b border-[#E5E7EB] bg-[#FAFAFA] space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          {selectedSupportTicket.type === 'bug' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-900 text-[10.5px] font-semibold">
                              <Bug className="w-3 h-3" />
                              Bug / Error Report
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#4D70EB]/12 text-[#4D70EB] text-[10.5px] font-semibold">
                              <MessageSquare className="w-3 h-3" />
                              Customer Chat
                            </span>
                          )}
                          <span className="text-[11px] font-mono text-[#78716C]">
                            #{selectedSupportTicket.id}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold text-[#18181B]">
                          {selectedSupportTicket.subject}
                        </h3>
                        <div className="text-xs text-[#52525B] flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="inline-flex items-center gap-1.5">
                            {onlineUserSet.has(selectedSupportTicket.userId) && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#10B981]/12 text-[#047857] text-[10px] font-semibold">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                                Online
                              </span>
                            )}
                            <span>
                              From:{' '}
                              <strong className="text-[#18181B]">
                                {selectedSupportTicket.userDisplayName ||
                                  selectedSupportTicket.userEmail}
                              </strong>{' '}
                              <span className="font-mono text-[11px]">
                                ({selectedSupportTicket.userEmail})
                              </span>
                            </span>
                          </span>
                          {selectedSupportTicket.pageContext && (
                            <span>
                              Page:{' '}
                              <strong className="text-[#18181B]">
                                {selectedSupportTicket.pageContext}
                              </strong>
                            </span>
                          )}
                          <span>Opened {formatDateTime(selectedSupportTicket.createdAt)}</span>
                        </div>
                      </div>

                      {/* Status & Priority Controls */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          aria-label="Ticket status"
                          disabled={updatingTicketId === selectedSupportTicket.id}
                          value={selectedSupportTicket.status}
                          onChange={(e) =>
                            void handleUpdateSupportTicket(selectedSupportTicket.id, {
                              status: e.target.value as SupportTicketStatus,
                            })
                          }
                          className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] rounded-md text-[#18181B] focus:outline-none focus:border-[#4D70EB]"
                        >
                          <option value="open">Status: Open</option>
                          <option value="in_progress">Status: In Progress</option>
                          <option value="resolved">Status: Resolved</option>
                          <option value="closed">Status: Closed</option>
                        </select>

                        <select
                          aria-label="Ticket priority"
                          disabled={updatingTicketId === selectedSupportTicket.id}
                          value={selectedSupportTicket.priority}
                          onChange={(e) =>
                            void handleUpdateSupportTicket(selectedSupportTicket.id, {
                              priority: e.target.value as SupportTicketPriority,
                            })
                          }
                          className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E5E7EB] rounded-md text-[#18181B] focus:outline-none focus:border-[#4D70EB]"
                        >
                          <option value="low">Priority: Low</option>
                          <option value="normal">Priority: Normal</option>
                          <option value="high">Priority: High</option>
                          <option value="urgent">Priority: Urgent</option>
                        </select>
                      </div>
                    </div>

                    {selectedSupportTicket.errorDetails && (
                      <div className="p-3 rounded-md bg-amber-50 border border-amber-200 space-y-1">
                        <div className="text-[11px] font-semibold text-amber-900 flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Captured Error / Diagnostic Details
                        </div>
                        <pre className="text-[11px] font-mono text-amber-900 whitespace-pre-wrap break-words">
                          {selectedSupportTicket.errorDetails}
                        </pre>
                      </div>
                    )}
                  </div>

                  {/* Conversation History */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FAFAFA]/40">
                    {selectedSupportTicket.messages.map((msg) => {
                      const isAdminMsg = msg.senderRole === 'admin';
                      const isBotMsg = isAdminMsg && msg.senderName === 'Support Bot';
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isAdminMsg ? 'items-end' : 'items-start'}`}
                        >
                          <div className="text-[10.5px] text-[#78716C] mb-1 px-1 inline-flex items-center gap-1">
                            {isBotMsg && <Bot className="w-3 h-3 text-[#4D70EB]" />}
                            <span>
                              {isBotMsg
                                ? 'Support Bot (Auto-Reply)'
                                : isAdminMsg
                                  ? 'You (Customer Support)'
                                  : msg.senderName}{' '}
                              · {formatDateTime(msg.createdAt)}
                            </span>
                          </div>
                          <div
                            className={`max-w-[82%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                              isBotMsg
                                ? 'bg-[#EEF2FF] border border-[#4D70EB]/25 text-[#18181B]'
                                : isAdminMsg
                                  ? 'bg-[#4D70EB] text-white'
                                  : 'bg-white border border-[#E5E7EB] text-[#18181B]'
                            }`}
                          >
                            {msg.body}
                          </div>
                        </div>
                      );
                    })}
                    {selectedTicketTyping && selectedTicketTyping.senderRole === 'user' && (
                      <div className="flex flex-col items-start">
                        <div className="text-[10.5px] text-[#78716C] mb-1 px-1">
                          {selectedTicketTyping.senderName} is typing…
                        </div>
                        <div className="px-3.5 py-2.5 rounded-lg bg-white border border-[#E5E7EB] inline-flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#4D70EB] animate-bounce" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#4D70EB] animate-bounce [animation-delay:120ms]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#4D70EB] animate-bounce [animation-delay:240ms]" />
                        </div>
                      </div>
                    )}
                    <div ref={adminMessagesEndRef} />
                  </div>

                  {/* Admin Live Reply Box */}
                  <form
                    onSubmit={handleAdminReply}
                    className="p-4 border-t border-[#E5E7EB] bg-white space-y-2.5"
                  >
                    <textarea
                      rows={3}
                      value={adminReplyDraft}
                      onChange={(e) => {
                        setAdminReplyDraft(e.target.value);
                        triggerAdminTypingSignal(selectedSupportTicket.id, e.target.value);
                      }}
                      onBlur={() => sendTyping(selectedSupportTicket.id, false)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                          e.preventDefault();
                          void handleAdminReply(e);
                        }
                      }}
                      disabled={sendingAdminReply}
                      placeholder={`Reply live to ${selectedSupportTicket.userEmail} as Customer Support... (Ctrl/⌘ + Enter to send)`}
                      className="w-full px-3.5 py-2.5 text-xs bg-[#FAFAFA] border border-[#E5E7EB] rounded-lg text-[#18181B] focus:outline-none focus:border-[#4D70EB] resize-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-[#78716C]">
                        Delivered instantly in real time to the user’s Live Chat widget
                      </span>
                      <div className="flex items-center gap-2">
                        {selectedSupportTicket.status !== 'resolved' && (
                          <button
                            type="button"
                            disabled={updatingTicketId === selectedSupportTicket.id}
                            onClick={() =>
                              void handleUpdateSupportTicket(selectedSupportTicket.id, {
                                status: 'resolved',
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#047857] bg-[#10B981]/10 hover:bg-[#10B981]/20 rounded-md whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Mark Resolved
                          </button>
                        )}
                        <button
                          type="submit"
                          disabled={sendingAdminReply || !adminReplyDraft.trim()}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] disabled:opacity-50 rounded-md whitespace-nowrap"
                        >
                          {sendingAdminReply ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Sending...
                            </>
                          ) : (
                            <>
                              <Send className="w-3.5 h-3.5" />
                              Send Reply
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
