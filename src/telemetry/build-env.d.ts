interface ImportMetaEnv {
  /** Set by `vite.define` in `wxt.config.ts`; missing in unit tests. */
  readonly OC_USAGE_SERVER?: string;
  /** `HANDLE_QUESTION_ON`. Read it only as `import.meta.env.OC_HANDLE_QUESTION`, or the texts of the question stay in the package. */
  readonly OC_HANDLE_QUESTION?: boolean;
}
