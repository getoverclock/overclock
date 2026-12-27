interface ImportMetaEnv {
  /** Set by `vite.define` in `wxt.config.ts` for lab builds; absent in every other build. */
  readonly OC_FLAGS_ADDRESS?: string;
  /** Example addresses in a lab build with `OC_LAB_LINKS=1`; absent in every other build. */
  readonly OC_SUPPORT_LINKS?: Readonly<Record<'report' | 'email' | 'site' | 'privacy' | 'uninstall', string>>;
  /**
   * True in the full build and in tests, false in the store build. Read it only as `import.meta.env.OC_EDITOR_SUBMIT`
   * in a condition: then the store build drops the branch and every module that only the branch uses.
   */
  readonly OC_EDITOR_SUBMIT?: boolean;
}
