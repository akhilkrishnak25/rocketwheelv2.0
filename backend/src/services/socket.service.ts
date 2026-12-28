import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { env } from '../config/env';
import { verifyAccessToken } from '../utils/auth';
import { prisma } from '../config/prisma';

let io: SocketIOServer | null = null;

export function initSocketIO(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.CORS_ORIGINS,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket: Socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (typeof socket.handshake.headers.authorization === 'string'
          ? socket.handshake.headers.authorization.replace(/^Bearer\s+/i, '')
          : null);

      if (!token) {
        return next(new Error('Authentication required'));
      }

      const payload = verifyAccessToken(token);
      const user = await prisma.user.findUnique({
        where: { id: payload.userId },
        include: { vendor: true, customer: true, deliveryPartner: true },
      });

      if (!user || !user.isActive || user.deletedAt) {
        return next(new Error('Account inactive'));
      }

      socket.data.user = user;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user;
    if (!user) return;

    socket.join(`user:${user.id}`);

    if (user.role === 'SUPER_ADMIN' || user.role === 'SUB_ADMIN') {
      socket.join('admin:all');
    }
    if (user.vendor?.id) {
      socket.join(`vendor:${user.vendor.id}`);
    }
    if (user.customer?.id) {
      socket.join(`customer:${user.customer.id}`);
    }
    if (user.deliveryPartner?.id) {
      socket.join(`delivery:${user.deliveryPartner.id}`);
    }

    socket.on('order:join', (orderId: string) => {
      if (orderId && typeof orderId === 'string') {
        socket.join(`order:${orderId}`);
      }
    });

    socket.on('order:leave', (orderId: string) => {
      if (orderId && typeof orderId === 'string') {
        socket.leave(`order:${orderId}`);
      }
    });

    socket.on('delivery:location', async (data: { assignmentId?: string; latitude: number; longitude: number; heading?: number; speed?: number }) => {
      try {
        if (!user.deliveryPartner?.id) return;
        if (typeof data?.latitude !== 'number' || typeof data?.longitude !== 'number') return;

        await prisma.deliveryPartner.update({
          where: { id: user.deliveryPartner.id },
          data: {
            currentLatitude: data.latitude,
            currentLongitude: data.longitude,
            lastLocationAt: new Date(),
          },
        });

        if (data.assignmentId) {
          const assignment = await prisma.deliveryAssignment.findUnique({
            where: { id: data.assignmentId },
            include: { vendorOrder: true },
          });
          if (assignment && assignment.deliveryPartnerId === user.deliveryPartner.id) {
            await prisma.deliveryTracking.create({
              data: {
                assignmentId: assignment.id,
                deliveryPartnerId: user.deliveryPartner.id,
                latitude: data.latitude,
                longitude: data.longitude,
                heading: data.heading,
                speed: data.speed,
              },
            });
            io?.to(`order:${assignment.vendorOrder.orderId}`).emit('delivery:location_update', {
              vendorOrderId: assignment.vendorOrderId,
              assignmentId: assignment.id,
              latitude: data.latitude,
              longitude: data.longitude,
              heading: data.heading,
              speed: data.speed,
              timestamp: new Date().toISOString(),
            });
            io?.to('admin:all').emit('delivery:location_update', {
              deliveryPartnerId: user.deliveryPartner.id,
              vendorOrderId: assignment.vendorOrderId,
              latitude: data.latitude,
              longitude: data.longitude,
              timestamp: new Date().toISOString(),
            });
          }
        }
      } catch (err) {
        console.error('[SOCKET] delivery:location error:', err);
      }
    });
  });

  return io;
}

export function getIO(): SocketIOServer | null {
  return io;
}

export function emitToRoom(room: string, event: string, data: unknown): void {
  if (io) {
    io.to(room).emit(event, data);
  }
}
