import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { paginationMeta } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { ListConversationsQueryDto } from './dto/list-conversations-query.dto';
import { UpdateConversationDto } from './dto/update-conversation.dto';

const conversationInclude = {
  contact: { select: { id: true, name: true, phone: true } },
  assignee: { select: { id: true, name: true } },
} as const;

@Injectable()
export class ConversationsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateConversationDto) {
    const open = await this.prisma.conversation.findFirst({
      where: { contactId: dto.contactId, status: 'OPEN' },
    });
    if (open) {
      throw new ConflictException('Este contato já tem uma conversa aberta');
    }

    try {
      return await this.prisma.conversation.create({
        data: { contactId: dto.contactId },
        include: conversationInclude,
      });
    } catch (error) {
      if (this.errorCode(error) === 'P2003') {
        throw new NotFoundException('Contato não encontrado');
      }
      throw error;
    }
  }

  async findAll(query: ListConversationsQueryDto) {
    const { page, limit, status, contactId } = query;
    const where = {
      ...(status ? { status } : {}),
      ...(contactId ? { contactId } : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.conversation.findMany({
        where,
        include: conversationInclude,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.conversation.count({ where }),
    ]);

    return { data, meta: paginationMeta(total, page, limit) };
  }

  async findOne(id: string) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id },
      include: conversationInclude,
    });
    if (!conversation) {
      throw new NotFoundException('Conversa não encontrada');
    }
    return conversation;
  }

    async findOrCreateOpenForContact(contactId: string) {
    const open = await this.prisma.conversation.findFirst({
      where: { contactId, status: 'OPEN' },
      orderBy: { createdAt: 'desc' },
    });
    if (open) {
      return open;
    }
    return await this.prisma.conversation.create({ data: { contactId } });
  }

  async update(id: string, dto: UpdateConversationDto) {
    const current = await this.findOne(id);

    if (dto.status === 'OPEN' && current.status !== 'OPEN') {
      const other = await this.prisma.conversation.findFirst({
        where: { contactId: current.contact.id, status: 'OPEN', NOT: { id } },
      });
      if (other) {
        throw new ConflictException(
          'Este contato já tem outra conversa aberta',
        );
      }
    }

    try {
      return await this.prisma.conversation.update({
        where: { id },
        data: dto,
        include: conversationInclude,
      });
    } catch (error) {
      if (this.errorCode(error) === 'P2003') {
        throw new NotFoundException('Atendente não encontrado');
      }
      throw error;
    }
  }

  private errorCode(error: unknown): string | undefined {
    return (error as { code?: string }).code;
  }
}