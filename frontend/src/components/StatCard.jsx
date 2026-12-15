/**
 * Clickable KPI / filter card displayed in the 4-column Dashboard summary grid.
 */
export default function StatCard({
  label,
  value,
  icon,
  iconClassName = 'text-on-surface-variant',
  valueClassName = 'text-on-surface',
  hoverClassName = 'hover:border-primary/60 hover:bg-surface-container-low/40',
  selected = false,
  onClick,
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`text-left h-full rounded-md p-sm sm:p-md xl:p-lg shadow-[0_4px_16px_-2px_rgba(20,33,26,0.06)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 transition-colors duration-state-change ease-state-change flex flex-col justify-between gap-sm ${
        selected
          ? 'border-2 border-primary bg-primary-container/20'
          : `bg-surface-container-lowest border border-outline-variant ${hoverClassName}`
      }`}
    >
      <span className="w-full flex items-center justify-between gap-sm">
        <span className="font-label text-label-lg text-on-surface-variant">{label}</span>
        <span className={`material-symbols-outlined text-[20px] ${iconClassName}`} aria-hidden="true">
          {icon}
        </span>
      </span>
      <span className={`font-headline text-headline-lg tabular-nums ${valueClassName}`}>
        {value}
      </span>
    </button>
  );
}
