import { PageBanner } from '@/components/shared/PageBanner';
import { SettingsPage } from '@/components/settings/SettingsPage';

export default function Page() {
  return (
    <div className="p-4 sm:p-6">
      <PageBanner className="mb-4" />
      <SettingsPage />
    </div>
  );
}
