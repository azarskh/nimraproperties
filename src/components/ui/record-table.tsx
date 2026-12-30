import type { CSSProperties, ReactNode } from "react";

export function RecordTable({ labels, children }: { labels: string[]; children: ReactNode }) {
  const columns = Object.fromEntries(
    labels.map((label, index) => [`--record-label-${index + 1}`, JSON.stringify(label)]),
  ) as CSSProperties;
  return (
    <table role="table" className="record-table w-full text-left text-sm" style={columns}>
      {children}
    </table>
  );
}
