import { ChoiceCard } from "@dimwitlabs/youdimwit";
import type { ReactNode } from "react";

export function Tile({
  icon,
  title,
  hint,
  pressed,
  disabled,
  add,
  onClick,
  children,
}: {
  icon: string;
  title: string;
  hint: ReactNode;
  pressed?: boolean;
  disabled?: boolean;
  add?: boolean;
  onClick: () => void;
  children?: ReactNode;
}) {
  return (
    <ChoiceCard
      className="ptile"
      size="s"
      mark="none"
      look={add ? "add" : undefined}
      pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      leading={
        <span className="ms big" aria-hidden="true">
          {icon}
        </span>
      }
      title={title}
      note={hint}
      trailing={children}
    />
  );
}
