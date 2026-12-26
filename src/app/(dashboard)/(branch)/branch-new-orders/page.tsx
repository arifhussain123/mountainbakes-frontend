import { PageBanner } from '@/components/shared/PageBanner';
import { NewOrdersPage } from '@/components/production-orders/NewOrdersPage';

export default function Page() {
  return (
    <div className="p-4 sm:p-6">
      <PageBanner className="mb-4" />
      <NewOrdersPage />
    </div>
  );
}
