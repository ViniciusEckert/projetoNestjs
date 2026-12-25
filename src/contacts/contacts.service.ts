import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateContactDto } from './dto/create-contact.dto';
import { ListContactsQueryDto } from './dto/list-contacts-query.dto';
import { UpdateContactDto } from './dto/update-contact.dto';
import { paginationMeta } from '../common/pagination';

@Injectable()
export class ContactsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateContactDto) {
    try {
      return await this.prisma.contact.create({ data: dto });
    } catch (error) {
      this.handleKnownErrors(error);
    }
  }

    findOrCreateByPhone(phone: string, name?: string) {
    return this.prisma.contact.upsert({
      where: { phone },
      update: {},
      create: { phone, name: name ?? phone },
    });
  }

  async findAll(query: ListContactsQueryDto) {
    const { page, limit, search } = query;
    const where = search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' as const } },
            { phone: { contains: search } },
          ],
        }
      : {};

    const [data, total] = await this.prisma.$transaction([
      this.prisma.contact.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.contact.count({ where }),
    ]);

    return { data, meta: paginationMeta(total, page, limit) };
  }

  async findOne(id: string) {
    const contact = await this.prisma.contact.findUnique({ where: { id } });
    if (!contact) {
      throw new NotFoundException('Contato não encontrado');
    }
    return contact;
  }

  async update(id: string, dto: UpdateContactDto) {
    try {
      return await this.prisma.contact.update({ where: { id }, data: dto });
    } catch (error) {
      this.handleKnownErrors(error);
    }
  }

  async remove(id: string): Promise<void> {
    try {
      await this.prisma.contact.delete({ where: { id } });
    } catch (error) {
      this.handleKnownErrors(error);
    }
  }

  private handleKnownErrors(error: unknown): never {
    const code = (error as { code?: string }).code;
    if (code === 'P2002') {
      throw new ConflictException('Já existe um contato com este telefone');
    }
    if (code === 'P2025') {
      throw new NotFoundException('Contato não encontrado');
    }
    throw error;
  }
}
