/**
 * The name at the top of an edit screen. `label` says what it names ("Habit"), not "Name": iOS would
 * offer the user's own contact card for that.
 */
export function NameInput({
  label,
  value,
  onChange,
  placeholder = label,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength: number;
}) {
  return (
    <input
      aria-label={label}
      placeholder={placeholder}
      autoComplete="off"
      enterKeyHint="done"
      className="h-14 w-full border-b border-line bg-transparent text-[20px] font-semibold outline-none placeholder:text-ink-3"
      value={value}
      maxLength={maxLength}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}
