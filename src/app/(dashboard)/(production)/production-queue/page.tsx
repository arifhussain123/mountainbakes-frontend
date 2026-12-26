import { PageBanner } from '@/components/shared/PageBanner';
import { ProductionQueuePage } from '@/components/production/ProductionQueuePage';

export default function Page() {
  return (
    <div className="p-4 sm:p-6">
      <PageBanner className="mb-4" />
      <ProductionQueuePage />
    </div>
  );
}
