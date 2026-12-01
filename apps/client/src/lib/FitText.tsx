import { useLayoutEffect, useRef } from "react";

// Shrinks its text until it fits the box it sits in, but never below `min`.
// The parent has to give it a definite height (for example a flex-1 child with min-h-0).
export function FitText({
  text,
  max,
  min,
  className = "",
}: {
  text: string;
  max: number;
  min: number;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const outer = box.current;
    const el = inner.current;
    if (!outer || !el) return;

    const fit = () => {
      let size = max;
      el.style.fontSize = `${size}px`;
      while (size > min && el.scrollHeight > outer.clientHeight) {
        size -= 2;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();

    const observer = new ResizeObserver(fit);
    observer.observe(outer);
    return () => observer.disconnect();
  }, [text, max, min]);

  return (
    <div ref={box} className="h-full min-h-0 overflow-hidden">
      <div ref={inner} className={className}>
        {text}
      </div>
    </div>
  );
}
