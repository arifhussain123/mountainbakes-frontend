'use client';

import { formatDistanceToNow } from 'date-fns';

import { useNotifications } from '@/hooks/useNotifications';
import { cn } from '@/lib/utils';

import { Panel, PanelEmpty } from './parts';

export function LatestNotes() {
  const { notifications, markAsRead } = useNotifications();
  const rows = notifications.slice(0, 4);
  return (
    <Panel title="Notifications" bodyClassName="px-2 pt-2 pb-2">
      {rows.length === 0 ? (
        <PanelEmpty>Nothing new.</PanelEmpty>
      ) : (
        <ul>
          {rows.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => markAsRead(n.id)}
                className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span aria-hidden className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.isRead ? 'bg-border' : 'bg-primary')} />
                <span className="min-w-0">
                  <span className={cn('block truncate text-[13px]', n.isRead ? 'text-muted-foreground' : 'font-medium')}>
                    {n.title}
                    {!n.isRead && <span className="sr-only"> (not read)</span>}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {n.createdAt ? formatDistanceToNow(new Date(n.createdAt), { addSuffix: true }) : ''}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
