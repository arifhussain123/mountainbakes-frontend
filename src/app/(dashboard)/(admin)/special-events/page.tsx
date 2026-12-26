import { PageBanner } from '@/components/shared/PageBanner';
import { SpecialEventsPage } from '@/components/special-events/SpecialEventsPage';

export default function Page() {
  return (
    <div className="p-4 sm:p-6">
      <PageBanner className="mb-4" />
      <SpecialEventsPage />
    </div>
  );
}
