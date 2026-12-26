import { PageBanner } from '@/components/shared/PageBanner';
import { AdminBranchStockPage } from '@/components/admin/AdminBranchStockPage';

export default function Page() {
  return (
    <div className="p-4 sm:p-6">
      <PageBanner className="mb-4" />
      <AdminBranchStockPage />
    </div>
  );
}
