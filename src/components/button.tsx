import Link from "next/link";

const base =
  "inline-flex items-center justify-center rounded-md px-4 h-10 text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed";
const variants = {
  primary: "bg-ink text-white hover:bg-ink/85",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-canvas",
  quiet: "text-ink-muted hover:text-ink px-2",
};
type Variant = keyof typeof variants;

export function buttonClass(variant: Variant = "primary", extra = "") {
  return `${base} ${variants[variant]} ${extra}`;
}

export function ButtonLink({
  href,
  variant = "primary",
  children,
}: {
  href: string;
  variant?: Variant;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={buttonClass(variant)}>
      {children}
    </Link>
  );
}
