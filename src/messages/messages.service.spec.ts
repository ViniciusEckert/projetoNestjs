import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConversationsService } from '../conversations/conversations.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { MessagesService } from './messages.service';

const prismaMock = {
  message: { create: jest.fn(), findMany: jest.fn(), count: jest.fn() },
  conversation: { update: jest.fn() },
  $transaction: jest.fn(),
};
const conversationsMock = { findOne: jest.fn() };
const realtimeMock = { emitMessageCreated: jest.fn() };

const contact = { id: 'c1', name: 'Maria', phone: '+5541999990001' };
const openConversation = { id: 'conv1', status: 'OPEN', contact };
const savedMessage = {
  id: 'm1',
  content: 'oi',
  direction: 'INBOUND',
  conversationId: 'conv1',
  senderId: null,
  createdAt: new Date(),
};

describe('MessagesService', () => {
  let service: MessagesService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        MessagesService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: ConversationsService, useValue: conversationsMock },
        { provide: RealtimeGateway, useValue: realtimeMock },
      ],
    }).compile();
    service = moduleRef.get(MessagesService);
  });

  describe('create', () => {
    function arrangeSuccess() {
      conversationsMock.findOne.mockResolvedValue(openConversation);
      prismaMock.message.create.mockReturnValue('create-op');
      prismaMock.conversation.update.mockReturnValue('update-op');
      prismaMock.$transaction.mockResolvedValue([savedMessage, {}]);
    }

    it('grava a mensagem e atualiza a conversa na mesma transação', async () => {
      arrangeSuccess();

      const result = await service.create({
        conversationId: 'conv1',
        content: 'oi',
        direction: 'INBOUND',
      });

      expect(result).toBe(savedMessage);
      expect(prismaMock.message.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          content: 'oi',
          direction: 'INBOUND',
          conversationId: 'conv1',
        }),
      });
      expect(prismaMock.conversation.update).toHaveBeenCalledWith({
        where: { id: 'conv1' },
        data: { updatedAt: expect.any(Date) },
      });
      expect(prismaMock.$transaction).toHaveBeenCalledWith([
        'create-op',
        'update-op',
      ]);
    });

    it('repassa o senderId quando o atendente envia', async () => {
      arrangeSuccess();

      await service.create({
        conversationId: 'conv1',
        content: 'oi',
        direction: 'OUTBOUND',
        senderId: 'u1',
      });

      expect(prismaMock.message.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          senderId: 'u1',
          direction: 'OUTBOUND',
        }),
      });
    });

    it('avisa os atendentes com a mensagem e o contato', async () => {
      arrangeSuccess();

      await service.create({
        conversationId: 'conv1',
        content: 'oi',
        direction: 'INBOUND',
      });

      expect(realtimeMock.emitMessageCreated).toHaveBeenCalledTimes(1);
      expect(realtimeMock.emitMessageCreated).toHaveBeenCalledWith({
        message: savedMessage,
        contact,
      });
    });

    it('só emite DEPOIS de a transação ser confirmada', async () => {
      arrangeSuccess();

      await service.create({
        conversationId: 'conv1',
        content: 'oi',
        direction: 'INBOUND',
      });

      const transactionOrder =
        prismaMock.$transaction.mock.invocationCallOrder[0];
      const emitOrder =
        realtimeMock.emitMessageCreated.mock.invocationCallOrder[0];
      expect(transactionOrder).toBeLessThan(emitOrder);
    });

    it('se a transação falha, ninguém é avisado', async () => {
      arrangeSuccess();
      prismaMock.$transaction.mockRejectedValue(new Error('banco caiu'));

      await expect(
        service.create({
          conversationId: 'conv1',
          content: 'oi',
          direction: 'INBOUND',
        }),
      ).rejects.toThrow('banco caiu');
      expect(realtimeMock.emitMessageCreated).not.toHaveBeenCalled();
    });

    it('conversa fechada dá 409 e não grava nem avisa', async () => {
      conversationsMock.findOne.mockResolvedValue({
        ...openConversation,
        status: 'CLOSED',
      });

      await expect(
        service.create({
          conversationId: 'conv1',
          content: 'oi',
          direction: 'INBOUND',
        }),
      ).rejects.toThrow(new ConflictException('A conversa está fechada'));
      expect(prismaMock.$transaction).not.toHaveBeenCalled();
      expect(realtimeMock.emitMessageCreated).not.toHaveBeenCalled();
    });

    it('conversa inexistente propaga o 404', async () => {
      conversationsMock.findOne.mockRejectedValue(
        new NotFoundException('Conversa não encontrada'),
      );

      await expect(
        service.create({
          conversationId: 'nope',
          content: 'oi',
          direction: 'INBOUND',
        }),
      ).rejects.toThrow(NotFoundException);
      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('pagina da mais nova para a mais antiga e monta o meta', async () => {
      conversationsMock.findOne.mockResolvedValue(openConversation);
      prismaMock.message.findMany.mockReturnValue('find-op');
      prismaMock.message.count.mockReturnValue('count-op');
      prismaMock.$transaction.mockResolvedValue([[savedMessage], 45]);

      const result = await service.findAll('conv1', { page: 2, limit: 20 });

      expect(prismaMock.message.findMany).toHaveBeenCalledWith({
        where: { conversationId: 'conv1' },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: 20,
        take: 20,
      });
      expect(result).toEqual({
        data: [savedMessage],
        meta: { total: 45, page: 2, limit: 20, totalPages: 3 },
      });
    });

    it('conversa inexistente dá 404 sem consultar mensagens', async () => {
      conversationsMock.findOne.mockRejectedValue(new NotFoundException());

      await expect(
        service.findAll('nope', { page: 1, limit: 20 }),
      ).rejects.toThrow(NotFoundException);
      expect(prismaMock.message.findMany).not.toHaveBeenCalled();
    });
  });
});
