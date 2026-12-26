import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { ConversationsService } from './conversations.service';

const prismaMock = {
  conversation: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  $transaction: jest.fn(),
};

describe('ConversationsService', () => {
  let service: ConversationsService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        ConversationsService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();
    service = moduleRef.get(ConversationsService);
  });

  describe('create', () => {
    it('recusa (409) quando o contato já tem conversa aberta', async () => {
      prismaMock.conversation.findFirst.mockResolvedValue({ id: 'conv1' });

      await expect(service.create({ contactId: 'c1' })).rejects.toThrow(
        ConflictException,
      );
      expect(prismaMock.conversation.findFirst).toHaveBeenCalledWith({
        where: { contactId: 'c1', status: 'OPEN' },
      });
      expect(prismaMock.conversation.create).not.toHaveBeenCalled();
    });

    it('cria a conversa quando não há nenhuma aberta', async () => {
      const created = { id: 'conv1', status: 'OPEN' };
      prismaMock.conversation.findFirst.mockResolvedValue(null);
      prismaMock.conversation.create.mockResolvedValue(created);

      await expect(service.create({ contactId: 'c1' })).resolves.toBe(created);
      expect(prismaMock.conversation.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: { contactId: 'c1' } }),
      );
    });

    it('contato inexistente (P2003) vira 404', async () => {
      prismaMock.conversation.findFirst.mockResolvedValue(null);
      prismaMock.conversation.create.mockRejectedValue({ code: 'P2003' });

      await expect(service.create({ contactId: 'c1' })).rejects.toThrow(
        new NotFoundException('Contato não encontrado'),
      );
    });

    it('outros erros do banco não são escondidos', async () => {
      prismaMock.conversation.findFirst.mockResolvedValue(null);
      prismaMock.conversation.create.mockRejectedValue(new Error('banco caiu'));

      await expect(service.create({ contactId: 'c1' })).rejects.toThrow(
        'banco caiu',
      );
    });
  });

  describe('findAll', () => {
    it('aplica filtros e calcula a paginação', async () => {
      prismaMock.conversation.findMany.mockReturnValue('find-op');
      prismaMock.conversation.count.mockReturnValue('count-op');
      prismaMock.$transaction.mockResolvedValue([[{ id: 'conv1' }], 25]);

      const result = await service.findAll({
        page: 2,
        limit: 10,
        status: 'OPEN',
      });

      expect(prismaMock.conversation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: 'OPEN' },
          skip: 10,
          take: 10,
        }),
      );
      expect(result).toEqual({
        data: [{ id: 'conv1' }],
        meta: { total: 25, page: 2, limit: 10, totalPages: 3 },
      });
    });
  });

  describe('findOne', () => {
    it('devolve a conversa quando existe', async () => {
      const conversation = { id: 'conv1' };
      prismaMock.conversation.findUnique.mockResolvedValue(conversation);

      await expect(service.findOne('conv1')).resolves.toBe(conversation);
    });

    it('dá 404 quando não existe', async () => {
      prismaMock.conversation.findUnique.mockResolvedValue(null);

      await expect(service.findOne('nope')).rejects.toThrow(NotFoundException);
    });
  });

  describe('findOrCreateOpenForContact', () => {
    it('reaproveita a conversa aberta, sem criar outra', async () => {
      const open = { id: 'conv1', status: 'OPEN' };
      prismaMock.conversation.findFirst.mockResolvedValue(open);

      await expect(service.findOrCreateOpenForContact('c1')).resolves.toBe(
        open,
      );
      expect(prismaMock.conversation.create).not.toHaveBeenCalled();
    });

    it('abre uma conversa nova quando não há aberta', async () => {
      const created = { id: 'conv2', status: 'OPEN' };
      prismaMock.conversation.findFirst.mockResolvedValue(null);
      prismaMock.conversation.create.mockResolvedValue(created);

      await expect(service.findOrCreateOpenForContact('c1')).resolves.toBe(
        created,
      );
      expect(prismaMock.conversation.create).toHaveBeenCalledWith({
        data: { contactId: 'c1' },
      });
    });
  });

  describe('update', () => {
    const closed = { id: 'conv1', status: 'CLOSED', contact: { id: 'c1' } };
    const open = { id: 'conv1', status: 'OPEN', contact: { id: 'c1' } };

    it('conversa inexistente dá 404 antes de qualquer alteração', async () => {
      prismaMock.conversation.findUnique.mockResolvedValue(null);

      await expect(
        service.update('conv1', { status: 'CLOSED' }),
      ).rejects.toThrow(NotFoundException);
      expect(prismaMock.conversation.update).not.toHaveBeenCalled();
    });

    it('reabrir com outra conversa aberta do contato dá 409', async () => {
      prismaMock.conversation.findUnique.mockResolvedValue(closed);
      prismaMock.conversation.findFirst.mockResolvedValue({ id: 'conv2' });

      await expect(service.update('conv1', { status: 'OPEN' })).rejects.toThrow(
        ConflictException,
      );
      expect(prismaMock.conversation.findFirst).toHaveBeenCalledWith({
        where: { contactId: 'c1', status: 'OPEN', NOT: { id: 'conv1' } },
      });
      expect(prismaMock.conversation.update).not.toHaveBeenCalled();
    });

    it('reabrir sem outra aberta funciona', async () => {
      prismaMock.conversation.findUnique.mockResolvedValue(closed);
      prismaMock.conversation.findFirst.mockResolvedValue(null);
      prismaMock.conversation.update.mockResolvedValue({
        ...closed,
        status: 'OPEN',
      });

      await service.update('conv1', { status: 'OPEN' });

      expect(prismaMock.conversation.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'conv1' },
          data: { status: 'OPEN' },
        }),
      );
    });

    it('fechar não consulta outras conversas abertas', async () => {
      prismaMock.conversation.findUnique.mockResolvedValue(open);
      prismaMock.conversation.update.mockResolvedValue({
        ...open,
        status: 'CLOSED',
      });

      await service.update('conv1', { status: 'CLOSED' });

      expect(prismaMock.conversation.findFirst).not.toHaveBeenCalled();
    });

    it('salvar OPEN numa conversa já aberta não dispara a checagem', async () => {
      prismaMock.conversation.findUnique.mockResolvedValue(open);
      prismaMock.conversation.update.mockResolvedValue(open);

      await service.update('conv1', { status: 'OPEN' });

      expect(prismaMock.conversation.findFirst).not.toHaveBeenCalled();
    });

    it('atendente inexistente (P2003) vira 404', async () => {
      prismaMock.conversation.findUnique.mockResolvedValue(open);
      prismaMock.conversation.update.mockRejectedValue({ code: 'P2003' });

      await expect(
        service.update('conv1', { assigneeId: 'ninguem' }),
      ).rejects.toThrow(new NotFoundException('Atendente não encontrado'));
    });
  });
});
