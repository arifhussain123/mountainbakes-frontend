import { PageBanner } from '@/components/shared/PageBanner';
import { ProductionReportsPage } from '@/components/production/ProductionReportsPage';

export default function Page() {
  return (
    <div className="p-4 sm:p-6">
      <PageBanner className="mb-4" />
      <ProductionReportsPage />
    </div>
  );
}
