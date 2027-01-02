import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";

// A native defaultValue only applies on mount. Resolve a saved option when
// lookup data arrives, without replacing the operator's subsequent edit.
export function Select({
  defaultValue,
  onChange,
  ...props
}: ComponentPropsWithoutRef<"select">) {
  const ref = useRef<HTMLSelectElement>(null);
  const edited = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (
      !el ||
      edited.current ||
      props.value !== undefined ||
      defaultValue == null
    )
      return;
    const wanted = String(defaultValue);
    if (Array.from(el.options).some((option) => option.value === wanted))
      el.value = wanted;
  }, [defaultValue, props.value, props.children]);
  return (
    <select
      {...props}
      ref={ref}
      defaultValue={defaultValue}
      onChange={(event) => {
        edited.current = true;
        onChange?.(event);
      }}
    />
  );
}
