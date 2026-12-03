interface KanakLogoProps {
  className?: string;
}

export function KanakLogo({ className = 'h-5 w-auto' }: KanakLogoProps) {
  return (
    <img
      src="/kanak-logo.svg"
      alt="KANAK POS"
      width={100}
      height={19}
      decoding="async"
      className={`select-none object-contain ${className}`}
    />
  );
}
