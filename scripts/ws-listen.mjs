import { io } from 'socket.io-client';

const url = process.argv[2] ?? 'http://localhost:8080';
const token = process.argv[3];

const socket = io(url, {
  auth: token ? { token } : {},
  reconnection: false,
});

socket.on('connect', () => console.log('CONECTADO', socket.id));
socket.on('connect_error', (err) => {
  console.log('RECUSADO:', err.message);
  process.exit(0);
});
socket.on('message.created', (msg) =>
  console.log('message.created', JSON.stringify(msg)),
);
socket.on('disconnect', (reason) => console.log('desconectado:', reason));