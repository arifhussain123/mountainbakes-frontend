import { PageBanner } from '@/components/shared/PageBanner';
import { ProductionEventsPage } from '@/components/special-events/ProductionEventsPage';

export default function Page() {
  return (
    <div className="p-4 sm:p-6">
      <PageBanner className="mb-4" />
      <ProductionEventsPage />
    </div>
  );
}
