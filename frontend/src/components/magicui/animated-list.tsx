import React from 'react';
import { cn } from '../../lib/utils';

interface AnimatedListProps {
  className?: string;
  children: React.ReactNode;
  delayMs?: number;
}

export const AnimatedList: React.FC<AnimatedListProps> = ({
  className,
  children,
  delayMs = 55,
}) => {
  const items = React.Children.toArray(children);

  return (
    <div className={cn('flex flex-col', className)}>
      {items.map((child, idx) => (
        <div
          key={(React.isValidElement(child) && child.key) || idx}
          className="animate-[vyuhamListSlideIn_340ms_cubic-bezier(0.22,1,0.36,1)_both]"
          style={{ animationDelay: `${Math.min(idx, 10) * delayMs}ms` }}
        >
          {child}
        </div>
      ))}
    </div>
  );
};
