import { useCallback, useEffect, useRef, useState } from 'react';
import { auth } from './firebase.ts';
import type { SupportMessageRecord, SupportTicketRecord } from '../types/career.ts';

export type LiveConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface LiveTypingState {
  senderRole: 'user' | 'admin';
  senderName: string;
}

interface UseSupportLiveSocketOptions {
  enabled: boolean;
  onTicketCreated?: (ticket: SupportTicketRecord) => void;
  onMessageCreated?: (
    ticket: SupportTicketRecord,
    latestMessage: SupportMessageRecord | null
  ) => void;
  onTicketUpdated?: (ticket: SupportTicketRecord) => void;
  onTicketRead?: (ticketId: number, readerRole: 'user' | 'admin') => void;
  onReconnected?: () => void;
}

/**
 * Idempotently merges an incoming ticket record into an existing ticket list,
 * deduplicating messages by message ID and sorting threads by latest activity.
 */
export function mergeSupportTicketIdempotent(
  prev: SupportTicketRecord[],
  incoming: SupportTicketRecord
): SupportTicketRecord[] {
  const existing = prev.find((t) => t.id === incoming.id);
  let mergedMessages = incoming.messages;

  if (existing) {
    const msgById = new Map<number, SupportMessageRecord>();
    for (const m of existing.messages) msgById.set(m.id, m);
    for (const m of incoming.messages) msgById.set(m.id, m);
    mergedMessages = Array.from(msgById.values()).sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.id - b.id
    );
  }

  const mergedTicket: SupportTicketRecord = {
    ...incoming,
    messages: mergedMessages,
  };

  const next = [mergedTicket, ...prev.filter((t) => t.id !== incoming.id)];
  return next.sort(
    (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
  );
}

/**
 * Connects to the server-authoritative real-time support event stream (/api/support/stream)
 * via authenticated Server-Sent Events over HTTPS so instant chat, typing, and presence work
 * reliably behind reverse proxies and Cloud Run without needing page refreshes.
 */
export function useSupportLiveSocket({
  enabled,
  onTicketCreated,
  onMessageCreated,
  onTicketUpdated,
  onTicketRead,
  onReconnected,
}: UseSupportLiveSocketOptions) {
  const [connectionState, setConnectionState] = useState<LiveConnectionState>('disconnected');
  const [supportOnline, setSupportOnline] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<number[]>([]);
  const [typingByTicket, setTypingByTicket] = useState<Record<number, LiveTypingState | null>>({});

  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const typingExpireTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const lastTypingEmitRef = useRef<{ ticketId: number; isTyping: boolean; at: number } | null>(null);
  const hasConnectedOnceRef = useRef(false);

  const callbacksRef = useRef({
    onTicketCreated,
    onMessageCreated,
    onTicketUpdated,
    onTicketRead,
    onReconnected,
  });
  callbacksRef.current = {
    onTicketCreated,
    onMessageCreated,
    onTicketUpdated,
    onTicketRead,
    onReconnected,
  };

  const clearTypingIndicator = useCallback((ticketId: number) => {
    const existingTimer = typingExpireTimersRef.current.get(ticketId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      typingExpireTimersRef.current.delete(ticketId);
    }
    setTypingByTicket((prev) => {
      if (!prev[ticketId]) return prev;
      const copy = { ...prev };
      delete copy[ticketId];
      return copy;
    });
  }, []);

  const sendTyping = useCallback((ticketId: number, isTyping: boolean) => {
    const now = Date.now();
    const last = lastTypingEmitRef.current;
    if (isTyping && last && last.ticketId === ticketId && last.isTyping && now - last.at < 1400) {
      return;
    }
    lastTypingEmitRef.current = { ticketId, isTyping, at: now };

    const currentUser = auth.currentUser;
    if (!currentUser) return;

    void currentUser
      .getIdToken()
      .then((token) =>
        fetch('/api/support/typing', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ ticketId, isTyping }),
        })
      )
      .catch(() => {
        // Non-fatal typing signal error
      });
  }, []);

  useEffect(() => {
    if (!enabled) {
      setConnectionState('disconnected');
      setSupportOnline(false);
      setOnlineUserIds([]);
      setTypingByTicket({});
      return;
    }

    let disposed = false;

    const handleEventPayload = (data: Record<string, unknown>) => {
      const eventType = data.type;

      if (eventType === 'support:authenticated') {
        const wasReconnect = hasConnectedOnceRef.current;
        hasConnectedOnceRef.current = true;
        reconnectAttemptRef.current = 0;
        setConnectionState('connected');
        setSupportOnline(Boolean(data.supportOnline));
        if (Array.isArray(data.onlineUserIds)) {
          setOnlineUserIds(data.onlineUserIds.filter((n): n is number => typeof n === 'number'));
        }
        if (wasReconnect) {
          callbacksRef.current.onReconnected?.();
        }
        return;
      }

      if (eventType === 'support:presence') {
        setSupportOnline(Boolean(data.supportOnline));
        if (Array.isArray(data.onlineUserIds)) {
          setOnlineUserIds(data.onlineUserIds.filter((n): n is number => typeof n === 'number'));
        }
        return;
      }

      if (eventType === 'support:ticket_created' && data.ticket) {
        callbacksRef.current.onTicketCreated?.(data.ticket as SupportTicketRecord);
        return;
      }

      if (eventType === 'support:message_created' && data.ticket) {
        const ticket = data.ticket as SupportTicketRecord;
        clearTypingIndicator(ticket.id);
        callbacksRef.current.onMessageCreated?.(
          ticket,
          (data.latestMessage as SupportMessageRecord | null) ?? null
        );
        return;
      }

      if (eventType === 'support:ticket_updated' && data.ticket) {
        callbacksRef.current.onTicketUpdated?.(data.ticket as SupportTicketRecord);
        return;
      }

      if (
        eventType === 'support:ticket_read' &&
        typeof data.ticketId === 'number' &&
        (data.readerRole === 'user' || data.readerRole === 'admin')
      ) {
        callbacksRef.current.onTicketRead?.(data.ticketId, data.readerRole);
        return;
      }

      if (
        eventType === 'support:typing' &&
        typeof data.ticketId === 'number' &&
        (data.senderRole === 'user' || data.senderRole === 'admin')
      ) {
        const ticketId = data.ticketId;
        const isTyping = Boolean(data.isTyping);
        const senderName =
          typeof data.senderName === 'string' ? data.senderName : 'Customer Support';

        if (!isTyping) {
          clearTypingIndicator(ticketId);
        } else {
          const prevTimer = typingExpireTimersRef.current.get(ticketId);
          if (prevTimer) clearTimeout(prevTimer);

          setTypingByTicket((prev) => ({
            ...prev,
            [ticketId]: { senderRole: data.senderRole as 'user' | 'admin', senderName },
          }));

          const timer = setTimeout(() => {
            clearTypingIndicator(ticketId);
          }, 8000);
          typingExpireTimersRef.current.set(ticketId, timer);
        }
      }
    };

    const scheduleReconnect = () => {
      if (disposed) return;
      reconnectAttemptRef.current += 1;
      const delay = Math.min(
        10000,
        1000 * Math.pow(2, Math.min(reconnectAttemptRef.current - 1, 3))
      );
      setConnectionState('reconnecting');
      reconnectTimerRef.current = setTimeout(() => {
        if (!disposed) void connectSse();
      }, delay);
    };

    const connectSse = async () => {
      if (disposed) return;
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }

      const currentUser = auth.currentUser;
      if (!currentUser) {
        scheduleReconnect();
        return;
      }

      let idToken: string;
      try {
        idToken = await currentUser.getIdToken();
      } catch {
        scheduleReconnect();
        return;
      }

      if (disposed) return;

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setConnectionState(hasConnectedOnceRef.current ? 'reconnecting' : 'connecting');

      try {
        const response = await fetch('/api/support/stream', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${idToken}`,
            Accept: 'text/event-stream',
          },
          cache: 'no-store',
          signal: controller.signal,
        });

        if (response.status === 401 || response.status === 403 || response.status === 503) {
          if (response.status === 403) {
            setConnectionState('disconnected');
            return;
          }
          scheduleReconnect();
          return;
        }

        if (!response.ok || !response.body) {
          scheduleReconnect();
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (!disposed) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let separatorIdx = buffer.indexOf('\n\n');
          while (separatorIdx !== -1) {
            const rawEvent = buffer.slice(0, separatorIdx);
            buffer = buffer.slice(separatorIdx + 2);

            const lines = rawEvent.split('\n');
            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed || trimmed.startsWith(':')) continue;
              if (trimmed.startsWith('data:')) {
                const jsonStr = trimmed.slice(5).trim();
                if (!jsonStr) continue;
                try {
                  const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
                  handleEventPayload(parsed);
                } catch {
                  // Ignore malformed event chunk
                }
              }
            }

            separatorIdx = buffer.indexOf('\n\n');
          }
        }

        if (!disposed) {
          scheduleReconnect();
        }
      } catch (err: unknown) {
        if (disposed || (err instanceof Error && err.name === 'AbortError')) {
          return;
        }
        scheduleReconnect();
      }
    };

    void connectSse();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      for (const timer of typingExpireTimersRef.current.values()) {
        clearTimeout(timer);
      }
      typingExpireTimersRef.current.clear();
    };
  }, [enabled, clearTypingIndicator]);

  // Safety sync only while reconnecting so messages never stall behind aggressive proxies
  useEffect(() => {
    if (!enabled || connectionState === 'connected') return;
    const fallbackTimer = setInterval(() => {
      callbacksRef.current.onReconnected?.();
    }, 3500);
    return () => clearInterval(fallbackTimer);
  }, [enabled, connectionState]);

  return {
    connectionState,
    supportOnline,
    onlineUserIds,
    typingByTicket,
    sendTyping,
  };
}
