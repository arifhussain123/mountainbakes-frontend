import { PageBanner } from '@/components/shared/PageBanner';
import { PriceListPage } from '@/components/products/PriceListPage';

export default function Page() {
  return (
    <div className="p-4 sm:p-6">
      <PageBanner className="mb-4" />
      <PriceListPage />
    </div>
  );
}
