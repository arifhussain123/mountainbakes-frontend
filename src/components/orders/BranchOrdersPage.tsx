'use client';

import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { OrdersPage } from './OrdersPage';
import { OrderForm } from './OrderForm';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export function BranchOrdersPage() {
  const searchParams = useSearchParams();
  const [showForm, setShowForm] = useState(searchParams.get('new') === '1');
  const [refreshKey, setRefreshKey] = useState(0);

  function handleOrderSuccess() {
    setShowForm(false);
    setRefreshKey((k) => k + 1);
  }

  return (
    <div>
      <OrdersPage refreshKey={refreshKey} title="Branch Orders" onNew={() => setShowForm(true)} />

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="md:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create New Order</DialogTitle>
          </DialogHeader>
          <OrderForm onSuccess={handleOrderSuccess} />
        </DialogContent>
      </Dialog>
    </div>
  );
}
