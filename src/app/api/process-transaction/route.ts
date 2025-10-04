import { NextResponse } from 'next/server';
import { generateContent, ParsedTransaction, SYSTEM_INSTRUCTIONS } from '@/lib/gemini';
import { prisma } from '@/lib/prisma';
import { AccountType, InventoryItemType, Prisma } from '@prisma/client';

export async function POST(req: Request) {
  try {
    const { transactionText } = await req.json();

    if (!transactionText) {
      return NextResponse.json({ error: 'Transaction text is required' }, { status: 400 });
    }

    // 1. Send to Gemini for parsing
    const geminiPrompt = `${SYSTEM_INSTRUCTIONS}\n\nUser Input: "${transactionText}"`;
    const geminiResponseText = await generateContent(geminiPrompt);

    // Attempt to parse the JSON response from Gemini
    let parsedData: ParsedTransaction;
    try {
      // Clean the response: sometimes Gemini adds markdown ```json ... ```
      const cleanedResponse = geminiResponseText.replace(/```json\n|\n```/g, '').trim();
      parsedData = JSON.parse(cleanedResponse);
    } catch (parseError) {
      console.error('Failed to parse Gemini JSON response:', parseError);
      console.error('Gemini Raw Response:', geminiResponseText);
      return NextResponse.json({ error: 'Failed to parse AI response into JSON', details: geminiResponseText }, { status: 500 });
    }

    // 2. Start a Prisma transaction for atomicity
    // This ensures either ALL changes are saved, or NONE are.
    const result = await prisma.$transaction(async (tx) => {
      // Create the main transaction record
      const transaction = await tx.transaction.create({
        data: {
          description: parsedData.description,
          transactionDate: new Date(), // Use current date for simplicity, can be parsed from text later
        },
      });

      // Process Accounting Entries
      const journalEntriesData = [];
      const accountUpdates = new Map<string, number>(); // Map<accountId, balanceChange>

      for (const entry of parsedData.accountingEntries) {
        // Find or Create Account
        let account = await tx.account.findUnique({
          where: { name: entry.accountName },
        });

        if (!account) {
          if (!entry.accountType) {
            throw new Error(`Account type is required for new account: ${entry.accountName}`);
          }
          account = await tx.account.create({
            data: {
              name: entry.accountName,
              type: entry.accountType as AccountType, // Cast string to enum
              currentBalance: 0, // Initialize to 0, will be updated below
            },
          });
        }

        journalEntriesData.push({
          transactionId: transaction.id,
          accountId: account.id,
          entryType: entry.entryType,
          amount: new Prisma.Decimal(entry.amount),
        });

        // Calculate balance change for account
        const change = entry.entryType === 'DEBIT' ? entry.amount : -entry.amount;
        accountUpdates.set(account.id, (accountUpdates.get(account.id) || 0) + change);
      }

      await tx.journalEntry.createMany({ data: journalEntriesData });

      // Update account balances
      for (const [accountId, change] of accountUpdates.entries()) {
        await tx.account.update({
          where: { id: accountId },
          data: {
            currentBalance: {
              increment: new Prisma.Decimal(change),
            },
          },
        });
      }

      // Process Inventory Changes
      const stockMovementsData = [];
      for (const change of parsedData.inventoryChanges) {
        // Find or Create Inventory Item
        let inventoryItem = await tx.inventoryItem.findUnique({
          where: { name: change.itemName },
        });

        if (!inventoryItem) {
          if (!change.itemType) {
            throw new Error(`Item type is required for new inventory item: ${change.itemName}`);
          }
          inventoryItem = await tx.inventoryItem.create({
            data: {
              name: change.itemName,
              itemType: change.itemType as InventoryItemType, // Cast string to enum
              unit: change.unit,
              weightPerUnit: change.weightPerUnit ? new Prisma.Decimal(change.weightPerUnit) : null,
              currentStock: 0, // Initialize
            },
          });
        }

        stockMovementsData.push({
          inventoryItemId: inventoryItem.id,
          quantity: new Prisma.Decimal(change.quantityChange),
          unit: change.unit,
          movementType: change.quantityChange > 0 ? 'RECEIPT' : 'ISSUE', // Simplified for now, can be more granular
          reference: transaction.id, // Link to the transaction
        });

        // Update inventory item current stock
        await tx.inventoryItem.update({
          where: { id: inventoryItem.id },
          data: {
            currentStock: {
              increment: new Prisma.Decimal(change.quantityChange),
            },
          },
        });
      }

      await tx.stockMovement.createMany({ data: stockMovementsData });

      return { transactionId: transaction.id, message: 'Transaction processed successfully' };
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error: any) {
    console.error('Error processing transaction:', error.message);
    return NextResponse.json({ error: error.message || 'Failed to process transaction' }, { status: 500 });
  }
}