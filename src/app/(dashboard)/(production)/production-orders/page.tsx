import { PageBanner } from '@/components/shared/PageBanner';
import { ProductionOrdersPage } from '@/components/production/ProductionOrdersPage';

export default function Page() {
  return (
    <div className="p-4 sm:p-6">
      <PageBanner className="mb-4" />
      <ProductionOrdersPage />
    </div>
  );
}
