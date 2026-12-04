import type { ReactNode } from "react";

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-xl border border-line bg-white ${className}`}>
      {children}
    </section>
  );
}

export function Button({
  children,
  tone = "secondary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  tone?: "primary" | "secondary" | "danger";
}) {
  const tones = {
    primary: "bg-primary text-white hover:bg-[#5549bd]",
    secondary: "border border-line bg-white text-ink hover:bg-slate-50",
    danger: "border border-red-200 bg-white text-red-600 hover:bg-red-50",
  };
  return (
    <button
      className={`inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold transition ${tones[tone]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Pagination({ page, pageSize, total, onChange, disabled = false }: {
  page: number; pageSize: number; total: number; onChange: (page: number) => void; disabled?: boolean;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav aria-label="페이지 이동" className="mt-4 flex items-center justify-center gap-4 text-sm">
      <Button type="button" disabled={disabled || page <= 1} onClick={() => onChange(page - 1)}>이전</Button>
      <span>{page} / {pages} · 총 {total}개</span>
      <Button type="button" disabled={disabled || page >= pages} onClick={() => onChange(page + 1)}>다음</Button>
    </nav>
  );
}
