import Skeleton from './Skeleton';

export default function TaskLoader({ children }) {
  return (
    <div role="status" className="space-y-sm rounded-md border border-outline-variant bg-surface-container-low p-md">
      <div className="flex items-center gap-sm text-label-md text-on-surface-variant">
        <span aria-hidden="true" className="h-4 w-4 rounded-full border-2 border-primary border-t-transparent motion-safe:animate-spin" />
        {children}
      </div>
      <div className="space-y-xs">
        <Skeleton className="h-3 w-3/4" />
        <Skeleton className="h-3 w-1/2" />
      </div>
    </div>
  );
}
