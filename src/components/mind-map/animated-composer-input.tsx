'use client';

import { useEffect, useState, useSyncExternalStore, type ComponentPropsWithRef } from 'react';
import { cn } from '@/lib/utils';
import styles from './animated-composer-input.module.css';

const MOBILE_QUERY = '(max-width: 639px)';
function subscribeToMobile(onChange: () => void) {
  const query = window.matchMedia?.(MOBILE_QUERY);
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
}
function readMobile() {
  return window.matchMedia?.(MOBILE_QUERY)?.matches ?? false;
}
const readServerMobile = () => false;

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const EXAMPLE_INTERVAL_MS = 4200;
const TYPE_STEP_MS = 45;

function subscribeToMotionPreference(onChange: () => void) {
  const query = window.matchMedia?.(REDUCED_MOTION_QUERY);
  query?.addEventListener('change', onChange);
  return () => query?.removeEventListener('change', onChange);
}

function readMotionPreference() {
  return window.matchMedia?.(REDUCED_MOTION_QUERY)?.matches ?? false;
}

function readServerMotionPreference() {
  return true;
}

type ExampleList = readonly [string, string, ...string[]];

function AnimatedExample({ examples, className }: { examples: ExampleList; className?: string }) {
  const [text, setText] = useState(examples[0]);
  useEffect(() => {
    let index = 0;
    let timer: number;

    const nextExample = () => {
      index = (index + 1) % examples.length;
      const phrase = examples[index];
      let length = 1;
      const typeCharacter = () => {
        setText(phrase.slice(0, length));
        if (length < phrase.length) {
          length += 1;
          timer = window.setTimeout(typeCharacter, TYPE_STEP_MS);
        } else {
          // Keep both Compare inputs on the same cadence, regardless of phrase length.
          const elapsed = (phrase.length - 1) * TYPE_STEP_MS;
          timer = window.setTimeout(nextExample, Math.max(1800, EXAMPLE_INTERVAL_MS - elapsed));
        }
      };
      typeCharacter();
    };

    timer = window.setTimeout(nextExample, EXAMPLE_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [examples]);

  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-y-0 left-[13px] right-[13px] flex min-w-0 items-center text-base font-medium text-muted-foreground',
        className,
      )}
    >
      <span className="min-w-0 truncate">{text}</span>
      <span className={styles.cursor} />
    </span>
  );
}

type AnimatedComposerInputProps = Omit<ComponentPropsWithRef<'input'>, 'placeholder' | 'value' | 'autoComplete'> & {
  examples: ExampleList;
  mobileExamples?: ExampleList;
  value: string;
  exampleClassName?: string;
  placeholderText?: string;
};

/** Keep the animated example separate from the real value, label and native caret. */
export function AnimatedComposerInput({
  examples,
  mobileExamples,
  value,
  exampleClassName,
  placeholderText,
  disabled,
  className,
  onFocus,
  onBlur,
  ...inputProps
}: AnimatedComposerInputProps) {
  const [hasFocus, setHasFocus] = useState(false);
  const reduceMotion = useSyncExternalStore(subscribeToMotionPreference, readMotionPreference, readServerMotionPreference);
  const isMobile = useSyncExternalStore(subscribeToMobile, readMobile, readServerMobile);
  const displayExamples = isMobile && mobileExamples ? mobileExamples : examples;
  const showAnimation = !value && !hasFocus && !disabled && !reduceMotion && !placeholderText;

  return (
    <div className="relative min-w-0">
      <input
        {...inputProps}
        autoComplete="off"
        value={value}
        disabled={disabled}
        placeholder={placeholderText ?? displayExamples[0]}
        className={cn('block', className, showAnimation && styles.animatedInput)}
        onFocus={(event) => {
          setHasFocus(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setHasFocus(false);
          onBlur?.(event);
        }}
      />
      {showAnimation && <AnimatedExample key={displayExamples[0]} examples={displayExamples} className={exampleClassName} />}
    </div>
  );
}
