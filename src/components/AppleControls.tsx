interface AppleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}

export function AppleSwitch({
  checked,
  onChange,
  label,
  disabled = false,
}: AppleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[26px] w-[44px] shrink-0 cursor-pointer items-center rounded-full p-[2px] transition-colors duration-200 focus-visible:ring-4 focus-visible:ring-[#0071E3]/25 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? 'bg-[#34C759]' : 'bg-black/15'
      }`}
    >
      <span
        className={`inline-block h-[22px] w-[22px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.22)] transition-transform duration-200 ${
          checked ? 'translate-x-[18px]' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface AppleSegmentedProps<T extends string> {
  value: T;
  onChange: (val: T) => void;
  options: readonly SegmentedOption<T>[];
  fullWidth?: boolean;
  size?: 'sm' | 'md';
}

export function AppleSegmented<T extends string>({
  value,
  onChange,
  options,
  fullWidth = false,
  size = 'md',
}: AppleSegmentedProps<T>) {
  return (
    <div
      className={`inline-flex max-w-full overflow-x-auto rounded-[11px] bg-black/[0.055] p-[3px] ${
        fullWidth ? 'w-full' : ''
      }`}
      role="tablist"
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`${
              fullWidth ? 'flex-1' : ''
            } shrink-0 whitespace-nowrap rounded-[8.5px] font-semibold tracking-[-0.01em] transition-all duration-150 ${
              size === 'sm' ? 'px-2.5 py-1.5 text-xs sm:px-3' : 'px-3 py-2 text-xs sm:px-3.5 sm:text-[13px]'
            } ${
              active
                ? 'bg-white text-[#1D1D1F] shadow-[0_1px_3px_rgba(0,0,0,0.12),0_1px_1px_rgba(0,0,0,0.04)]'
                : 'text-[#6E6E73] hover:text-[#1D1D1F]'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
