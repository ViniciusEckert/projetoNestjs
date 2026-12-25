import { ConflictException, Injectable } from '@nestjs/common';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { paginationMeta } from '../common/pagination';
import { ConversationsService } from '../conversations/conversations.service';
import type { MessageDirection } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

interface CreateMessageInput {
  conversationId: string;
  content: string;
  direction: MessageDirection;
  senderId?: string;
}

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conversations: ConversationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async create(input: CreateMessageInput) {
    const conversation = await this.conversations.findOne(
      input.conversationId,
    );
    if (conversation.status !== 'OPEN') {
      throw new ConflictException('A conversa está fechada');
    }

    const [message] = await this.prisma.$transaction([
      this.prisma.message.create({
        data: {
          content: input.content,
          direction: input.direction,
          conversationId: input.conversationId,
          senderId: input.senderId,
        },
      }),
      this.prisma.conversation.update({
        where: { id: input.conversationId },
        data: { updatedAt: new Date() },
      }),
    ]);

    // Só avisamos os atendentes depois que a transação foi confirmada.
    this.realtime.emitMessageCreated({
      message,
      contact: conversation.contact,
    });

    return message;
  }

  async findAll(conversationId: string, query: PaginationQueryDto) {
    await this.conversations.findOne(conversationId);

    const { page, limit } = query;
    const where = { conversationId };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.message.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.message.count({ where }),
    ]);

    return { data, meta: paginationMeta(total, page, limit) };
  }
}