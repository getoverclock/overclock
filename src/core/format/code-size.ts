/** Lines and bytes of `code`, as in "84 lines, 2.1 KB". */
export function codeSize(code: string): string {
  const lines = code.split('\n').length;
  const bytes = new TextEncoder().encode(code).length;
  return `${lines} ${lines === 1 ? 'line' : 'lines'}, ${bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`}`;
}
