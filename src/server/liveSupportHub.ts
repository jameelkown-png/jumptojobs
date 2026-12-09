import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Response as ExpressResponse } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';
import { adminAuth } from '../lib/firebase-admin.ts';
import { isAdminEmail } from '../middleware/auth.ts';
import {
  getOrCreateSiteSettings,
  getOrCreateUser,
  getSupportTicketOwnerId,
} from '../db/repository.ts';
import type { SupportTicketRecord } from '../types/career.ts';

interface LiveClientSocket extends WebSocket {
  isAlive?: boolean;
  authenticated?: boolean;
  userId?: number;
  role?: 'user' | 'admin';
  displayName?: string;
}

interface LiveSseClient {
  res: ExpressResponse;
  userId: number;
  role: 'user' | 'admin';
  displayName: string;
  keepaliveTimer: ReturnType<typeof setInterval>;
}

const authFrameSchema = z.object({
  type: z.literal('auth'),
  token: z.string().min(10).max(8192),
});

const typingFrameSchema = z.object({
  type: z.literal('support:typing'),
  ticketId: z.number().int().positive(),
  isTyping: z.boolean(),
});

const pingFrameSchema = z.object({
  type: z.literal('ping'),
});

class LiveSupportHub {
  private wss: WebSocketServer | null = null;
  private adminSockets = new Set<LiveClientSocket>();
  private userSockets = new Map<number, Set<LiveClientSocket>>();
  private adminSseClients = new Set<LiveSseClient>();
  private userSseClients = new Map<number, Set<LiveSseClient>>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  attach(httpServer: HttpServer) {
    if (this.wss) return;

    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: 32 * 1024,
    });

    httpServer.on('upgrade', (req: IncomingMessage, socket, head) => {
      let pathname = '';
      try {
        const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
        pathname = parsedUrl.pathname;
      } catch {
        socket.destroy();
        return;
      }

      if (pathname !== '/ws/support') {
        return;
      }

      this.wss?.handleUpgrade(req, socket, head, (ws) => {
        this.handleConnection(ws as LiveClientSocket);
      });
    });

    this.heartbeatTimer = setInterval(() => {
      if (!this.wss) return;
      for (const client of this.wss.clients) {
        const liveClient = client as LiveClientSocket;
        if (liveClient.isAlive === false) {
          this.removeWsClient(liveClient);
          liveClient.terminate();
          continue;
        }
        liveClient.isAlive = false;
        try {
          liveClient.ping();
        } catch {
          this.removeWsClient(liveClient);
          liveClient.terminate();
        }
      }
    }, 25000);
  }

  /**
   * Registers an authenticated Server-Sent Events (SSE) stream so real-time live chat,
   * presence, and typing work seamlessly across HTTP/HTTPS proxies and Cloud Run.
   */
  addSseClient(
    res: ExpressResponse,
    info: { userId: number; role: 'user' | 'admin'; displayName: string }
  ): () => void {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const keepaliveTimer = setInterval(() => {
      if (res.writableEnded) return;
      try {
        res.write(': keepalive\n\n');
      } catch {
        // Cleanup will run on close
      }
    }, 15000);

    const client: LiveSseClient = {
      res,
      userId: info.userId,
      role: info.role,
      displayName: info.displayName,
      keepaliveTimer,
    };

    if (info.role === 'admin') {
      this.adminSseClients.add(client);
    } else {
      const set = this.userSseClients.get(info.userId) || new Set<LiveSseClient>();
      set.add(client);
      this.userSseClients.set(info.userId, set);
    }

    const isAdmin = info.role === 'admin';
    this.safeSendSse(client, {
      type: 'support:authenticated',
      role: info.role,
      supportOnline: this.isSupportOnline(),
      ...(isAdmin ? { onlineUserIds: this.getOnlineUserIds() } : {}),
    });

    this.broadcastPresence();

    return () => {
      this.removeSseClient(client);
    };
  }

  private isSupportOnline(): boolean {
    return this.adminSockets.size > 0 || this.adminSseClients.size > 0;
  }

  private getOnlineUserIds(): number[] {
    const ids = new Set<number>();
    for (const id of this.userSockets.keys()) ids.add(id);
    for (const id of this.userSseClients.keys()) ids.add(id);
    return Array.from(ids);
  }

  private safeSendWs(ws: LiveClientSocket, payload: Record<string, unknown>) {
    if (ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Cleanup happens on close/heartbeat
    }
  }

  private safeSendSse(client: LiveSseClient, payload: Record<string, unknown>) {
    if (client.res.writableEnded) return;
    try {
      client.res.write(`data: ${JSON.stringify(payload)}\n\n`);
    } catch {
      this.removeSseClient(client);
    }
  }

  private handleConnection(ws: LiveClientSocket) {
    ws.isAlive = true;
    ws.authenticated = false;

    const authTimeout = setTimeout(() => {
      if (!ws.authenticated) {
        this.safeSendWs(ws, { type: 'support:error', error: 'Authentication timed out.' });
        ws.close(4001, 'Auth timeout');
      }
    }, 6000);

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (raw) => {
      void this.handleWsMessage(ws, raw.toString('utf8'), authTimeout);
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      this.removeWsClient(ws);
    });

    ws.on('error', () => {
      clearTimeout(authTimeout);
      this.removeWsClient(ws);
    });
  }

  private async handleWsMessage(
    ws: LiveClientSocket,
    rawText: string,
    authTimeout: ReturnType<typeof setTimeout>
  ) {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      return;
    }

    if (pingFrameSchema.safeParse(parsedJson).success) {
      this.safeSendWs(ws, { type: 'pong' });
      return;
    }

    if (!ws.authenticated) {
      const authParsed = authFrameSchema.safeParse(parsedJson);
      if (!authParsed.success) {
        this.safeSendWs(ws, { type: 'support:error', error: 'Authentication required.' });
        ws.close(4001, 'Unauthorized');
        return;
      }

      try {
        const decoded = await adminAuth.verifyIdToken(authParsed.data.token);
        const isAdmin = isAdminEmail(decoded.email) && decoded.email_verified === true;
        const settings = await getOrCreateSiteSettings();

        if (settings.maintenanceMode && !isAdmin) {
          this.safeSendWs(ws, { type: 'support:error', error: 'Service under maintenance.' });
          ws.close(4003, 'Maintenance');
          return;
        }

        const dbUser = await getOrCreateUser(
          decoded.uid,
          decoded.email || `${decoded.uid}@user.local`,
          decoded.name || null
        );

        if (dbUser.isDisabled && !isAdmin) {
          this.safeSendWs(ws, { type: 'support:error', error: 'Account suspended.' });
          ws.close(4003, 'Account disabled');
          return;
        }

        clearTimeout(authTimeout);
        ws.authenticated = true;
        ws.userId = dbUser.id;
        ws.role = isAdmin ? 'admin' : 'user';
        ws.displayName = isAdmin
          ? 'Customer Support'
          : dbUser.displayName?.trim() || dbUser.email;

        if (isAdmin) {
          this.adminSockets.add(ws);
        } else {
          const set = this.userSockets.get(dbUser.id) || new Set<LiveClientSocket>();
          set.add(ws);
          this.userSockets.set(dbUser.id, set);
        }

        this.safeSendWs(ws, {
          type: 'support:authenticated',
          role: ws.role,
          supportOnline: this.isSupportOnline(),
          ...(isAdmin ? { onlineUserIds: this.getOnlineUserIds() } : {}),
        });

        this.broadcastPresence();
      } catch {
        clearTimeout(authTimeout);
        this.safeSendWs(ws, { type: 'support:error', error: 'Invalid or expired session.' });
        ws.close(4001, 'Invalid token');
      }
      return;
    }

    const typingParsed = typingFrameSchema.safeParse(parsedJson);
    if (typingParsed.success && ws.userId && ws.role) {
      const { ticketId, isTyping } = typingParsed.data;
      try {
        const ownerId = await getSupportTicketOwnerId(ticketId);
        if (!ownerId) return;
        if (ws.role === 'user' && ownerId !== ws.userId) return;

        this.broadcastTyping({
          ticketId,
          ownerUserId: ownerId,
          senderRole: ws.role,
          senderName: ws.role === 'admin' ? 'Customer Support' : ws.displayName || 'User',
          isTyping,
        });
      } catch {
        // Non-fatal typing failure
      }
    }
  }

  private removeWsClient(ws: LiveClientSocket) {
    let presenceChanged = false;

    if (this.adminSockets.delete(ws)) {
      presenceChanged = true;
    }

    if (ws.userId !== undefined) {
      const set = this.userSockets.get(ws.userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          this.userSockets.delete(ws.userId);
          presenceChanged = true;
        }
      }
    }

    if (presenceChanged) {
      this.broadcastPresence();
    }
  }

  private removeSseClient(client: LiveSseClient) {
    clearInterval(client.keepaliveTimer);
    let presenceChanged = false;

    if (this.adminSseClients.delete(client)) {
      presenceChanged = true;
    }

    const set = this.userSseClients.get(client.userId);
    if (set && set.delete(client)) {
      if (set.size === 0) {
        this.userSseClients.delete(client.userId);
        presenceChanged = true;
      }
    }

    if (presenceChanged) {
      this.broadcastPresence();
    }
  }

  private broadcastPresence() {
    const supportOnline = this.isSupportOnline();
    const onlineUserIds = this.getOnlineUserIds();

    const adminPayload = {
      type: 'support:presence',
      supportOnline,
      onlineUserIds,
    };
    for (const adminWs of this.adminSockets) {
      this.safeSendWs(adminWs, adminPayload);
    }
    for (const adminSse of this.adminSseClients) {
      this.safeSendSse(adminSse, adminPayload);
    }

    const userPayload = {
      type: 'support:presence',
      supportOnline,
    };
    for (const sockets of this.userSockets.values()) {
      for (const userWs of sockets) {
        this.safeSendWs(userWs, userPayload);
      }
    }
    for (const clients of this.userSseClients.values()) {
      for (const userSse of clients) {
        this.safeSendSse(userSse, userPayload);
      }
    }
  }

  private emitToAdmins(payload: Record<string, unknown>) {
    for (const adminWs of this.adminSockets) {
      this.safeSendWs(adminWs, payload);
    }
    for (const adminSse of this.adminSseClients) {
      this.safeSendSse(adminSse, payload);
    }
  }

  private emitToUser(userId: number, payload: Record<string, unknown>) {
    const targetWs = this.userSockets.get(userId);
    if (targetWs) {
      for (const userWs of targetWs) {
        this.safeSendWs(userWs, payload);
      }
    }
    const targetSse = this.userSseClients.get(userId);
    if (targetSse) {
      for (const userSse of targetSse) {
        this.safeSendSse(userSse, payload);
      }
    }
  }

  private emitToTicketParticipants(userId: number, payload: Record<string, unknown>) {
    this.emitToAdmins(payload);
    this.emitToUser(userId, payload);
  }

  broadcastTyping(params: {
    ticketId: number;
    ownerUserId: number;
    senderRole: 'user' | 'admin';
    senderName: string;
    isTyping: boolean;
  }) {
    const payload = {
      type: 'support:typing',
      ticketId: params.ticketId,
      senderRole: params.senderRole,
      senderName: params.senderName,
      isTyping: params.isTyping,
    };

    if (params.senderRole === 'user') {
      this.emitToAdmins(payload);
    } else {
      this.emitToUser(params.ownerUserId, payload);
    }
  }

  broadcastTicketCreated(ticket: SupportTicketRecord) {
    this.emitToTicketParticipants(ticket.userId, {
      type: 'support:ticket_created',
      ticket,
    });
  }

  broadcastMessageCreated(ticket: SupportTicketRecord) {
    const latestMessage = ticket.messages[ticket.messages.length - 1] || null;
    this.emitToTicketParticipants(ticket.userId, {
      type: 'support:message_created',
      ticket,
      latestMessage,
    });
  }

  broadcastTicketUpdated(ticket: SupportTicketRecord) {
    this.emitToTicketParticipants(ticket.userId, {
      type: 'support:ticket_updated',
      ticket,
    });
  }

  broadcastTicketRead(ticketId: number, userId: number, readerRole: 'user' | 'admin') {
    this.emitToTicketParticipants(userId, {
      type: 'support:ticket_read',
      ticketId,
      readerRole,
    });
  }
}

export const liveSupportHub = new LiveSupportHub();
