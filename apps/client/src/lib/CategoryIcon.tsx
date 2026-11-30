import { DynamicIcon, iconNames, type IconName } from "lucide-react/dynamic";

const known = new Set<string>(iconNames);

export const isIconName = (name: string | null | undefined): name is IconName =>
  !!name && known.has(name);

// Renders a stored icon name, or nothing for an unknown or missing one. Size it with className.
export function CategoryIcon({
  name,
  className,
  strokeWidth = 1.75,
}: {
  name: string | null | undefined;
  className?: string;
  strokeWidth?: number;
}) {
  if (!isIconName(name)) return null;
  return (
    <DynamicIcon
      name={name}
      className={className}
      strokeWidth={strokeWidth}
      aria-hidden="true"
    />
  );
}
