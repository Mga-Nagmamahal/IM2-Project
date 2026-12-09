const SIZE_CLASSES = {
  sm: 'h-4 w-4',
  md: 'h-6 w-6',
  lg: 'h-8 w-8',
};

/**
 * Reusable accessible loading spinner matching the HOPE, Inc. CMS slate theme.
 */
export function LoadingSpinner({
  size = 'md',
  label = 'Loading...',
  fullScreen = false,
  className = '',
}) {
  const sizeClass = SIZE_CLASSES[size] ?? SIZE_CLASSES.md;
  const hasLabel = typeof label === 'string' ? label.trim().length > 0 : Boolean(label);

  const spinnerNode = (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center gap-3 text-center ${className}`.trim()}
    >
      <svg
        className={`${sizeClass} animate-spin text-slate-900`}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="4"
        />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4Z"
        />
      </svg>
      {hasLabel ? (
        <p className="text-sm font-medium text-slate-700">{label}</p>
      ) : (
        <span className="sr-only">Loading...</span>
      )}
    </div>
  );

  if (fullScreen) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8 text-slate-900">
        {spinnerNode}
      </div>
    );
  }

  return spinnerNode;
}

export default LoadingSpinner;
