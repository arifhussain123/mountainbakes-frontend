import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  trend?: { value: number; label: string };
  color?: 'orange' | 'brown' | 'green' | 'blue' | 'red';
  loading?: boolean;
}

// One blue for every icon; only a loss keeps red.
const colorMap = {
  orange: 'bg-accent text-primary',
  brown: 'bg-accent text-primary',
  green: 'bg-accent text-primary',
  blue: 'bg-accent text-primary',
  red: 'bg-red-50 text-red-600 dark:bg-red-950 dark:text-red-400',
};

export function StatCard({ title, value, icon: Icon, trend, color = 'orange', loading }: StatCardProps) {
  return (
    <Card className="mb-tile">
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div className="space-y-1 min-w-0">
            <p className="text-sm text-muted-foreground font-medium">{title}</p>
            {loading ? (
              <div className="h-7 w-24 bg-muted animate-pulse rounded" />
            ) : (
              <p className="text-2xl font-bold text-foreground tabular-nums">{value}</p>
            )}
            {trend && (
              <p className={cn('text-xs font-medium', trend.value >= 0 ? 'text-emerald-600' : 'text-red-500')}>
                {trend.value >= 0 ? '↑' : '↓'} {Math.abs(trend.value)}% {trend.label}
              </p>
            )}
          </div>
          <div className={cn('p-3 rounded-xl flex-shrink-0 mb-tile-icon', colorMap[color])}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
