import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const inventoryItems = await prisma.inventoryItem.findMany({
      orderBy: { name: 'asc' }, // Order inventory items alphabetically
    });
    return NextResponse.json(inventoryItems);
  } catch (error: any) {
    console.error('Error fetching inventory items:', error);
    return NextResponse.json({ error: 'Failed to fetch inventory items' }, { status: 500 });
  }
}