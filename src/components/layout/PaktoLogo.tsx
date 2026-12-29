import { cn } from '@/utils/cn';

export function PaktoLogo({
  collapsed = false,
  className,
}: {
  collapsed?: boolean;
  className?: string;
}) {
  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <circle cx="16" cy="16" r="15" fill="url(#paktoGrad)" />
        <path
          d="M9.5 16.5C9.5 12.91 12.41 10 16 10H20.5L18.2 7.7M22.5 15.5C22.5 19.09 19.59 22 16 22H11.5L13.8 24.3"
          stroke="white"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <defs>
          <linearGradient id="paktoGrad" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
            <stop stopColor="#48B5FA" />
            <stop offset="1" stopColor="#1A7FE0" />
          </linearGradient>
        </defs>
      </svg>
      {!collapsed && (
        <span className="text-[19px] font-bold tracking-tight text-foreground">Pakto</span>
      )}
    </div>
  );
}
