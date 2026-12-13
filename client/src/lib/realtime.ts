import { io, Socket } from 'socket.io-client';

let socket: Socket | null = null;

/**
 * One socket for the whole TMS. The shell listens for saved records and an open
 * form announces that it is editing, so both share the same connection instead
 * of opening one per component.
 */
export function getRealtimeSocket(): Socket {
  if (socket) return socket;
  const apiUrl = import.meta.env.VITE_API_URL || 'https://haptrans-production.up.railway.app/api';
  socket = io(apiUrl.replace('/api', ''), {
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    auth: { token: localStorage.getItem('hapcargo_token') || '' },
  });
  return socket;
}
