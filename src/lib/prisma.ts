import { PrismaClient } from '@prisma/client';

// Add prisma to the NodeJS global type
// This prevents multiple PrismaClient instances in development.
// Learn more: https://www.prisma.io/docs/guides/other/troubleshooting-connections/help-articles/nextjs-prisma-client-best-practices

const globalForPrisma = global as unknown as { prisma: PrismaClient };

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    log: ['query', 'info', 'warn', 'error'], // Log all database queries for debugging
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;