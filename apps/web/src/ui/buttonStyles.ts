export type ButtonTone = 'primary' | 'secondary' | 'danger' | 'ghost'

export type ButtonSize = 'sm' | 'md'

export const buttonBaseClasses =
  'inline-flex items-center justify-center whitespace-nowrap rounded-[var(--dm-radius-control)] text-sm font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-55 disabled:active:scale-100'

export const buttonSizeClasses: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3 py-1.5',
  md: 'min-h-11 px-4 py-2.5',
}

export const buttonToneClasses: Record<ButtonTone, string> = {
  primary:
    'bg-[var(--dm-primary)] text-[var(--dm-on-primary)] shadow-[var(--dm-shadow-primary)] hover:bg-[var(--dm-primary-hover)] focus-visible:outline-[var(--dm-focus)]',
  secondary:
    'border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] text-[var(--dm-text)] shadow-[var(--dm-shadow-surface)] hover:border-[var(--dm-primary)] hover:bg-[var(--dm-surface-muted)] focus-visible:outline-[var(--dm-focus)]',
  danger:
    'bg-[var(--dm-danger)] text-[var(--dm-on-danger)] hover:bg-[var(--dm-danger-hover)] focus-visible:outline-[var(--dm-danger)]',
  ghost:
    'text-[var(--dm-text-muted)] hover:bg-[var(--dm-surface-muted)] hover:text-[var(--dm-text)] focus-visible:outline-[var(--dm-focus)]',
}

export function buttonClasses(tone: ButtonTone = 'secondary', size: ButtonSize = 'md') {
  return [buttonBaseClasses, buttonSizeClasses[size], buttonToneClasses[tone]]
}
