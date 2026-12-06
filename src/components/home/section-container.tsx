import { cn } from '@/lib/utils';
import { ReactNode } from 'react';

interface SectionContainerProps {
  badge?: ReactNode;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}

export function SectionContainer({ badge, title, subtitle, children, className, id }: SectionContainerProps) {
  return (
    <section id={id} className={cn('py-20 md:py-28 relative overflow-hidden select-none', className)}>
      {/* Ambient background lighting */}
      <div className="absolute inset-0 pointer-events-none -z-10">
        <div className="absolute top-1/4 left-1/4 w-[30rem] h-[30rem] bg-violet-600/10 rounded-full blur-[150px]" />
        <div className="absolute bottom-1/4 right-1/4 w-[28rem] h-[28rem] bg-cyan-600/10 rounded-full blur-[150px]" />
      </div>

      {(badge || title || subtitle) && (
        <div className="mb-14 md:mb-18 text-center max-w-3xl mx-auto px-6">
          {badge && (
            <div className="flex justify-center mb-4">
              {badge}
            </div>
          )}
          {title && (
            <div className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight text-white mb-4 font-sans">
              {title}
            </div>
          )}
          {subtitle && (
            <p className="text-sm md:text-base text-zinc-400 leading-relaxed font-sans max-w-xl mx-auto">
              {subtitle}
            </p>
          )}
        </div>
      )}
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        {children}
      </div>
    </section>
  );
}
