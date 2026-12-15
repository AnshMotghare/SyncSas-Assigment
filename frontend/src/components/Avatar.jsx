export default function Avatar({ name }) {
  const initials = name.trim().split(/\s+/, 2).map(part => [...part][0]).join('').toUpperCase();
  return (
    <span role="img" aria-label={name} title={name}
      className="w-[36px] h-[36px] shrink-0 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-label text-label-md md:text-label-lg">
      {initials}
    </span>
  );
}
