# Atendimento API

API de atendimento ao cliente (backend), feita em **NestJS** como projeto de
estudo e portfólio. Recebe mensagens de clientes por webhook, organiza em
contatos e conversas, e avisa os atendentes em tempo real por WebSocket.

> Projeto pessoal de estudo, sem uso em produção. Foi feito para aprender
> NestJS, PostgreSQL/Prisma, autenticação JWT e WebSocket.

## O que faz

- Cadastro e login de atendentes (JWT).
- CRUD de contatos, com busca e paginação.
- Conversas por contato, com regra de **uma conversa aberta por contato**,
  atribuição de atendente, fechamento e reabertura.
- Mensagens dentro das conversas (envio pelo atendente, listagem paginada).
- **Webhook público** que recebe mensagens de clientes, cria o contato e a
  conversa se ainda não existirem e grava a mensagem.
- **Tempo real:** atendentes conectados por socket.io recebem o evento
  `message.created` a cada mensagem nova.
- Documentação interativa em Swagger.

## Stack

| Área | Tecnologia |
| --- | --- |
| Framework | NestJS 12 (CommonJS), TypeScript |
| Banco | PostgreSQL + Prisma 7 (driver adapter `pg`) |
| Autenticação | `@nestjs/jwt` + bcrypt, guard próprio (sem Passport) |
| Validação | class-validator / class-transformer (DTOs); Zod nas variáveis de ambiente |
| Documentação | Swagger (`@nestjs/swagger`) |
| Tempo real | `@nestjs/websockets` + socket.io |
| Testes | Jest (unitários) |

## Estrutura

```
prisma/             schema e migrations
scripts/            cliente de teste do WebSocket
src/
  auth/             registro, login, JwtAuthGuard
  contacts/         CRUD de contatos
  conversations/    conversas (regras de abertura/fechamento)
  messages/         mensagens de uma conversa
  webhooks/         entrada de mensagens de clientes + guard de segredo
  realtime/         gateway socket.io (autenticado por JWT)
  prisma/           PrismaService
  config/           validação das variáveis de ambiente (Zod)
  common/           paginação e normalização de telefone
```

## Como rodar

### Pré-requisitos

- Node.js 24 (desenvolvido e testado com 24.x) e npm
- Um PostgreSQL acessível (veja as opções abaixo)

### Passo a passo

```bash
git clone https://github.com/ViniciusEckert/projetoNestjs.git
cd projetoNestjs
npm install
cp .env.example .env        # depois edite o .env (veja "Variáveis de ambiente")
npx prisma generate         # obrigatório: o client do Prisma não vai no repositório
npx prisma migrate deploy   # cria as tabelas
npm run start:dev
```

A API sobe em `http://localhost:8080` e o Swagger em `http://localhost:8080/api`.

> `npx prisma generate` é necessário depois de clonar: o client gerado fica em
> `src/generated` e está no `.gitignore`. Sem ele, o build e os testes falham.

### Banco de dados

Qualquer PostgreSQL serve: crie um banco e coloque a URL em `DATABASE_URL`.

Para desenvolvimento local sem instalar o Postgres, o Prisma tem um servidor
local (recurso em *preview*, pode ser instável):

```bash
npx prisma dev --detach
```

Ele imprime a `DATABASE_URL` a usar no `.env`. Se ele parar (por exemplo, depois
de reiniciar o computador), `npx prisma dev start default` sobe de novo.
O plano é trocar isso por Postgres em Docker (veja o roadmap).

### Variáveis de ambiente

Copie `.env.example` para `.env`. O `.env` nunca vai para o Git. As variáveis
são validadas na inicialização: se alguma estiver ausente ou inválida, a
aplicação não sobe e diz qual.

| Variável | Obrigatória | Descrição |
| --- | --- | --- |
| `DATABASE_URL` | sim | URL de conexão do PostgreSQL |
| `JWT_SECRET` | sim | segredo do JWT, no mínimo 32 caracteres |
| `WEBHOOK_SECRET` | sim | segredo do webhook, no mínimo 32 caracteres |
| `JWT_EXPIRES_IN` | não | validade do token, ex.: `15m`, `1d` (padrão `1d`) |
| `PORT` | não | porta da API (padrão `8080`) |
| `NODE_ENV` | não | `development`, `test` ou `production` |
| `CORS_ORIGIN` | não | origem do front (padrão `http://localhost:3000`). Validada, mas o CORS ainda não está ligado |

Para gerar um segredo:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## API

Documentação interativa: `http://localhost:8080/api` (JSON em `/api-json`).
Para as rotas protegidas, faça login, copie o `accessToken` e use o botão
**Authorize** do Swagger.

| Método | Rota | Auth | Descrição |
| --- | --- | --- | --- |
| POST | `/auth/register` | não | cria um atendente |
| POST | `/auth/login` | não | devolve o `accessToken` |
| GET | `/auth/me` | JWT | dados do usuário logado |
| POST, GET | `/contacts` | JWT | cria / lista (busca por nome ou telefone, paginação) |
| GET, PATCH, DELETE | `/contacts/:id` | JWT | detalhe / altera / remove |
| POST, GET | `/conversations` | JWT | abre / lista (filtros `status`, `contactId`) |
| GET, PATCH | `/conversations/:id` | JWT | detalhe / altera status ou atendente |
| POST, GET | `/conversations/:id/messages` | JWT | envia / lista mensagens (mais novas primeiro) |
| POST | `/webhooks/messages` | segredo | recebe mensagem de cliente |

Telefones usam o formato internacional, por exemplo `+5541999998888`
(espaços, parênteses, pontos e hífens são removidos antes de validar).

### Exemplo: mensagem de um cliente pelo webhook

```bash
curl -X POST http://localhost:8080/webhooks/messages \
  -H "Content-Type: application/json" \
  -H "x-webhook-secret: $WEBHOOK_SECRET" \
  -d '{"phone":"+5541999990001","name":"Maria","content":"Ola"}'
```

Resposta: `{ "contactId": "...", "conversationId": "...", "messageId": "..." }`.
Se o contato ou a conversa aberta não existirem, são criados.

### Tempo real (WebSocket)

O socket.io usa a mesma porta da API. A conexão exige o JWT do login em
`auth.token` (ou no header `Authorization: Bearer ...`). Sem token válido, a
conexão é recusada no handshake. Atendentes conectados recebem:

```json
{
  "event": "message.created",
  "message": { "id": "...", "content": "Ola", "direction": "INBOUND",
               "conversationId": "...", "senderId": null, "createdAt": "..." },
  "contact": { "id": "...", "name": "Maria", "phone": "+5541999990001" }
}
```

(`event` é o nome do evento no socket; o payload é `{ message, contact }`.)

Para ver isso funcionando, com a API no ar:

```bash
node scripts/ws-listen.mjs http://localhost:8080 "<accessToken>"
```

e envie uma mensagem pelo webhook ou por `POST /conversations/:id/messages`.

## Testes

```bash
npm test
```

56 testes unitários (7 suítes), sem precisar de banco. Cobrem normalização de
telefone, guards (webhook e JWT), `AuthService`, `ConversationsService` e
`MessagesService`, incluindo as regras de negócio (conversa única aberta,
conversa fechada, evento emitido só depois da transação).

`npm run test:e2e` roda apenas o teste de fumaça gerado pelo Nest: ele sobe a
aplicação inteira e por isso precisa de `.env` e de um banco no ar. **Ainda não
há testes de integração por rota.**

`npm run lint` (oxlint) e `npm run format` (prettier) também estão disponíveis.

## Decisões de projeto

- **Guard JWT próprio, sem Passport:** menos camadas e fácil de explicar; o
  algoritmo é fixado em HS256.
- **Login sem vazar quais e-mails existem:** e-mail inexistente e senha errada
  retornam o mesmo 401.
- **Webhook protegido por segredo compartilhado**, comparado com
  `crypto.timingSafeEqual` sobre hashes SHA-256 (tamanho fixo, sem erro nem
  vazamento por tamanho).
- **Autenticação do socket no handshake**, em um middleware do socket.io, e não
  em `handleConnection`: o Nest não espera um `handleConnection` assíncrono, então
  verificar ali deixaria o cliente conectado antes da verificação terminar.
- **Evento `message.created` só depois da transação:** a mensagem e a atualização
  da conversa são gravadas juntas; ninguém é avisado de algo que não foi gravado.
- **Prisma 7 fixado em 7.10.1** (o client é gerado em `src/generated`, com driver
  adapter `pg`) e `passwordHash` nunca sai nas respostas (`omit`).
- **Variáveis de ambiente validadas no boot** (Zod): falha rápida com mensagem clara.

## Limitações conhecidas

- A regra de "uma conversa aberta por contato" é garantida só na aplicação, não
  por uma restrição do banco; duas requisições simultâneas poderiam abrir duas.
- O webhook não é idempotente: reenviar a mesma mensagem a duplica.
- Todo atendente autenticado enxerga todos os contatos e conversas (sem papéis
  nem permissões por conversa).
- No WebSocket, todos os atendentes recebem todos os eventos (uma sala única).
- O CORS (da API e do socket) ainda não usa `CORS_ORIGIN`.
- Sem rate limit nem `helmet`.
- Sem testes de integração por rota (dependem de um banco de teste separado).
- Sem refresh token.

## Roadmap

- Postgres e Redis em Docker (`docker-compose`), Dockerfile da API.
- Testes de integração com Supertest e banco de teste separado.
- Cache de listagem com Redis.
- GitHub Actions rodando os testes.
- Rate limit, `helmet`, CORS, assinatura HMAC no webhook.