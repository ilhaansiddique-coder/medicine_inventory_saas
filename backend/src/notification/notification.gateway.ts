import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

interface AuthenticatedSocket extends Socket {
  userId?: string;
  tenantId?: string;
  roles?: string[];
}

@WebSocketGateway({
  namespace: '/ws',
  cors: { origin: '*', credentials: true },
  transports: ['websocket', 'polling'],
})
export class NotificationGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(NotificationGateway.name);
  private userSockets = new Map<string, Set<string>>();
  private socketRoles = new Map<string, string[]>();

  constructor(private jwtService: JwtService) {}

  afterInit(server: Server) {
    this.logger.log('Notification WebSocket Gateway initialized on /ws');
  }

  handleConnection(client: AuthenticatedSocket) {
    try {
      const token =
        (client.handshake.auth?.token as string) ||
        (client.handshake.query?.token as string);

      if (!token) {
        this.logger.warn('Connection rejected: missing JWT token');
        client.emit('error', { message: 'Authentication required' });
        client.disconnect();
        return;
      }

      const payload = this.jwtService.verify(token);
      const userId = payload.sub || payload.id;
      const tenantId = payload.tenantId;

      if (!userId || !tenantId) {
        this.logger.warn('Connection rejected: invalid JWT payload');
        client.disconnect();
        return;
      }

      client.userId = userId;
      client.tenantId = tenantId;
      client.roles = payload.roles || [];

      if (!this.userSockets.has(userId)) {
        this.userSockets.set(userId, new Set());
      }
      this.userSockets.get(userId)!.add(client.id);

      if (client.roles) {
        for (const role of client.roles) {
          const room = `tenant:${tenantId}:role:${role}`;
          client.join(room);
        }
      }

      client.join(`tenant:${tenantId}`);
      client.join(`tenant:${tenantId}:user:${userId}`);

      this.logger.log(
        `Client connected: user=${userId}, tenant=${tenantId}, socket=${client.id}`,
      );
    } catch (error: any) {
      this.logger.warn(`Connection rejected: ${error.message}`);
      client.disconnect();
    }
  }

  handleDisconnect(client: AuthenticatedSocket) {
    const userId = client.userId;
    if (userId && this.userSockets.has(userId)) {
      this.userSockets.get(userId)!.delete(client.id);
      if (this.userSockets.get(userId)!.size === 0) {
        this.userSockets.delete(userId);
      }
    }
    this.logger.log(
      `Client disconnected: user=${userId}, socket=${client.id}`,
    );
  }

  @SubscribeMessage('ping')
  handlePing(@ConnectedSocket() client: Socket) {
    client.emit('pong', { timestamp: new Date().toISOString() });
  }

  @SubscribeMessage('subscribe')
  handleSubscribe(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { event: string },
  ) {
    if (data?.event) {
      client.join(`event:${data.event}`);
      this.logger.log(
        `Socket ${client.id} subscribed to event:${data.event}`,
      );
    }
  }

  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { event: string },
  ) {
    if (data?.event) {
      client.leave(`event:${data.event}`);
      this.logger.log(
        `Socket ${client.id} unsubscribed from event:${data.event}`,
      );
    }
  }

  sendToUser(userId: string, tenantId: string, notification: any) {
    this.server
      .to(`tenant:${tenantId}:user:${userId}`)
      .emit('notification', notification);
    this.logger.debug(`Notification sent to user ${userId} in tenant ${tenantId}`);
  }

  sendToTenant(tenantId: string, notification: any) {
    this.server.to(`tenant:${tenantId}`).emit('notification', notification);
    this.logger.debug(`Notification broadcast to tenant ${tenantId}`);
  }

  sendToRole(role: string, notification: any) {
    this.server.emit('notification:role', { role, ...notification });
  }

  broadcastEvent(event: string, data: any) {
    this.server.emit(event, data);
    this.logger.debug(`Event "${event}" broadcast to all connected clients`);
  }
}
