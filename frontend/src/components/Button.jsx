export default function Button({ secondary = false, icon, children, className = '', type = 'button', ...props }) {
  const colors = secondary
    ? 'bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low'
    : 'bg-primary text-on-primary hover:bg-primary-hover';
  return (
    <button type={type} {...props}
      className={`inline-flex items-center justify-center gap-sm min-h-[44px] px-lg py-sm rounded-md font-label text-label-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 transition-colors duration-state-change ease-state-change disabled:opacity-60 ${colors} ${className}`}>
      {icon && <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{icon}</span>}
      {children}
    </button>
  );
}
