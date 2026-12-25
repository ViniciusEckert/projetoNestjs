import { Injectable } from '@nestjs/common';
import { ContactsService } from '../contacts/contacts.service';
import { ConversationsService } from '../conversations/conversations.service';
import { MessagesService } from '../messages/messages.service';
import { IncomingMessageDto } from './dto/incoming-message.dto';

@Injectable()
export class WebhooksService {
  constructor(
    private readonly contacts: ContactsService,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
  ) {}

  async receiveMessage(dto: IncomingMessageDto) {
    const contact = await this.contacts.findOrCreateByPhone(
      dto.phone,
      dto.name,
    );
    const conversation = await this.conversations.findOrCreateOpenForContact(
      contact.id,
    );
    const message = await this.messages.create({
      conversationId: conversation.id,
      content: dto.content,
      direction: 'INBOUND',
    });

    return {
      contactId: contact.id,
      conversationId: conversation.id,
      messageId: message.id,
    };
  }
}