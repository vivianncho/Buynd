import Link from "next/link";

export function Wordmark({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="text-[17px] font-semibold tracking-tight text-ink">
      Buynd
    </Link>
  );
}
