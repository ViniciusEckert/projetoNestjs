import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtPayload } from '../auth/jwt-auth.guard';
import type { Message } from '../generated/prisma/client';

export const ATTENDANTS_ROOM = 'attendants';

export interface MessageCreatedPayload {
  message: Message;
  contact: { id: string; name: string; phone: string };
}

@WebSocketGateway()
export class RealtimeGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(private readonly jwtService: JwtService) {}

  // Roda uma vez, quando o servidor de sockets sobe.
  // O middleware abaixo é executado no handshake de CADA nova conexão.
  afterInit(server: Server) {
    server.use(async (socket, next) => {
      const token = this.extractToken(socket);
      if (!token) {
        return next(new Error('Token ausente'));
      }

      try {
        const payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
          algorithms: ['HS256'],
        });
        socket.data.user = payload;
        next();
      } catch {
        next(new Error('Token inválido ou expirado'));
      }
    });
  }

  handleConnection(client: Socket) {
    const user = client.data.user as JwtPayload;
    void client.join(ATTENDANTS_ROOM);
    this.logger.log(`Conectado: ${user.email} (${client.id})`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Desconectado: ${client.id}`);
  }

  emitMessageCreated(payload: MessageCreatedPayload) {
    this.server.to(ATTENDANTS_ROOM).emit('message.created', payload);
  }

  private extractToken(socket: Socket): string | undefined {
    const authToken: unknown = socket.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.length > 0) {
      return authToken;
    }

    const header = socket.handshake.headers.authorization;
    const [type, value] = header?.split(' ') ?? [];
    return type === 'Bearer' ? value : undefined;
  }
}
