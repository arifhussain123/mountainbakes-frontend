import { PageBanner } from '@/components/shared/PageBanner';
import { AdminProductionStockPage } from '@/components/admin/AdminProductionStockPage';

export default function Page() {
  return (
    <div className="p-4 sm:p-6">
      <PageBanner className="mb-4" />
      <AdminProductionStockPage />
    </div>
  );
}
