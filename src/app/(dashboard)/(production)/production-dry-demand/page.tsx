import { PageBanner } from '@/components/shared/PageBanner';
import { ProductionDryDemandPage } from '@/components/store/ProductionDryDemandPage';

export default function Page() {
  return (
    <div className="p-4 sm:p-6">
      <PageBanner className="mb-4" />
      <ProductionDryDemandPage />
    </div>
  );
}
