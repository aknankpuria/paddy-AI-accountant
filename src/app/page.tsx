'use client';

import { useState, useEffect, FormEvent } from 'react';
import { type Account, type InventoryItem } from '@prisma/client'; // Import Prisma types for type safety

// Extend the InventoryItem type to include stock in kg for display
interface DisplayInventoryItem extends InventoryItem {
  currentStockInKg?: number;
}

export default function Home() {
  const [transactionText, setTransactionText] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [inventoryItems, setInventoryItems] = useState<DisplayInventoryItem[]>([]);

  // Function to fetch dashboard data
  const fetchDashboardData = async () => {
    try {
      const accountsRes = await fetch('/api/dashboard/accounts');
      const accountsData = await accountsRes.json();
      setAccounts(accountsData);

      const inventoryRes = await fetch('/api/dashboard/inventory');
      const inventoryData: InventoryItem[] = await inventoryRes.json();

      // Calculate currentStockInKg for display
      const inventoryWithKg = inventoryData.map(item => ({
        ...item,
        currentStockInKg: item.unit === 'bags' && item.weightPerUnit
          ? item.currentStock.toNumber() * item.weightPerUnit.toNumber()
          : undefined,
      }));
      setInventoryItems(inventoryWithKg);

    } catch (err) {
      console.error('Failed to fetch dashboard data:', err);
      setError('Failed to load dashboard data.');
    }
  };

  useEffect(() => {
    fetchDashboardData(); // Fetch data when component mounts
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    setError(null);

    try {
      const response = await fetch('/api/process-transaction', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ transactionText }),
      });

      const data = await response.json();

      if (response.ok) {
        setMessage(data.message || 'Transaction processed successfully!');
        setTransactionText(''); // Clear input
        fetchDashboardData(); // Refresh dashboard data
      } else {
        setError(data.error || 'Failed to process transaction.');
      }
    } catch (err: any) {
      console.error('Frontend error:', err);
      setError('An unexpected error occurred: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 p-8 flex flex-col items-center">
      <h1 className="text-5xl font-extrabold text-blue-800 mb-10 mt-4">AI Munim Ji</h1>
      <p className="text-lg text-gray-700 mb-8 max-w-2xl text-center">
        Simplify your bookkeeping. Just type your transaction in plain language and let AI Munim Ji do the rest.
      </p>

      {/* Transaction Input Form */}
      <form onSubmit={handleSubmit} className="w-full max-w-2xl bg-white p-8 rounded-lg shadow-md mb-10">
        <label htmlFor="transactionInput" className="block text-xl font-semibold text-gray-800 mb-4">
          Enter Transaction:
        </label>
        <textarea
          id="transactionInput"
          className="w-full p-4 border border-gray-300 rounded-md text-lg focus:ring-blue-500 focus:border-blue-500 transition duration-150 ease-in-out"
          rows={4}
          placeholder="e.g., 'Bought 100 bags paddy from Ajay on credit for ₹150,000' or 'Sold 50 bags rice bran for cash ₹25,000'"
          value={transactionText}
          onChange={(e) => setTransactionText(e.target.value)}
          disabled={loading}
        ></textarea>
        <button
          type="submit"
          className="mt-6 w-full py-3 px-6 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xl rounded-md shadow-lg transition duration-200 ease-in-out disabled:opacity-50 disabled:cursor-not-allowed"
          disabled={loading || transactionText.trim() === ''}
        >
          {loading ? 'Processing...' : 'Process Transaction'}
        </button>

        {message && (
          <p className="mt-4 text-green-600 bg-green-50 p-3 rounded-md border border-green-200 text-center font-medium">
            {message}
          </p>
        )}
        {error && (
          <p className="mt-4 text-red-600 bg-red-50 p-3 rounded-md border border-red-200 text-center font-medium">
            Error: {error}
          </p>
        )}
      </form>

      {/* Dashboard Section */}
      <div className="w-full max-w-4xl bg-white p-8 rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-900 mb-6">Dashboard Overview</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Financial Overview */}
          <div>
            <h3 className="text-2xl font-semibold text-blue-700 mb-4">Financial Overview</h3>
            {accounts.length === 0 ? (
              <p className="text-gray-600">No accounts found. Please process a transaction.</p>
            ) : (
              <ul className="space-y-2">
                {accounts.map((account) => (
                  <li key={account.id} className="flex justify-between items-center text-lg text-gray-800 border-b pb-2 last:border-b-0 last:pb-0">
                    <span className="font-medium">{account.name} ({account.type})</span>
                    <span className="font-bold text-green-700">₹ {Number(account.currentBalance).toFixed(2)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Inventory Overview */}
          <div>
            <h3 className="text-2xl font-semibold text-green-700 mb-4">Inventory Stock</h3>
            {inventoryItems.length === 0 ? (
              <p className="text-gray-600">No inventory items found. Process a transaction involving stock.</p>
            ) : (
              <ul className="space-y-2">
                {inventoryItems.map((item) => (
                  <li key={item.id} className="flex justify-between items-center text-lg text-gray-800 border-b pb-2 last:border-b-0 last:pb-0">
                    <span className="font-medium">{item.name} ({item.itemType})</span>
                    <div className="text-right">
                      <span className="font-bold text-indigo-700">{item.currentStock.toFixed(3)} {item.unit}</span>
                      {item.currentStockInKg !== undefined && (
                        <span className="block text-sm text-gray-500">({item.currentStockInKg.toFixed(3)} kg)</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}