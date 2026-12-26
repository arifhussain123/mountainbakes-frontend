import { PageBanner } from '@/components/shared/PageBanner';
import { BranchStockMatrix } from '@/components/production/BranchStockMatrix';

export default function Page() {
  return (
    <div className="p-4 sm:p-6">
      <PageBanner className="mb-4" />
      <BranchStockMatrix />
    </div>
  );
}
