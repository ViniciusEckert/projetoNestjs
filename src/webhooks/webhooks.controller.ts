import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { IncomingMessageDto } from './dto/incoming-message.dto';
import { WebhookSecretGuard } from './webhook-secret.guard';
import { WebhooksService } from './webhooks.service';

@ApiTags('webhooks')
@ApiHeader({ name: 'x-webhook-secret', required: true })
@UseGuards(WebhookSecretGuard)
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly webhooksService: WebhooksService) {}

  @Post('messages')
  @HttpCode(HttpStatus.OK)
  receiveMessage(@Body() dto: IncomingMessageDto) {
    return this.webhooksService.receiveMessage(dto);
  }
}