export default function Skeleton({ className }) {
  return <div aria-hidden="true" className={`rounded-full bg-outline-variant motion-safe:animate-pulse ${className}`} />;
}
