import { useEffect, useState } from "react";
// Only the presentation interpolates. The accessible value is always the measured result.
export function AnimatedNumber({
  value,
  decimals = 0,
  suffix = "",
}: {
  value: number | null;
  decimals?: number;
  suffix?: string;
}) {
  const [shown, setShown] = useState(value ?? 0);
  useEffect(() => {
    if (value === null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min((now - start) / 450, 1);
      setShown(value * (1 - Math.pow(1 - progress, 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <strong aria-label={value === null ? "Not measured" : `${value.toFixed(decimals)}${suffix}`}>
      <span aria-hidden="true">{value === null ? "—" : `${shown.toFixed(decimals)}${suffix}`}</span>
    </strong>
  );
}
