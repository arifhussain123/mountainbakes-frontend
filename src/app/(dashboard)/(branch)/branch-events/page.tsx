import { PageBanner } from '@/components/shared/PageBanner';
import { BranchEventsPage } from '@/components/special-events/BranchEventsPage';

export default function Page() {
  return (
    <div className="p-4 sm:p-6">
      <PageBanner className="mb-4" />
      <BranchEventsPage />
    </div>
  );
}
