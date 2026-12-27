/**
 * The host that every lab build asks for its remote flags. As with the usage counts, it leads nowhere until a lab
 * browser maps it to a server of its own run.
 */
export const LAB_FLAGS_HOST = 'flags.localhost';

/**
 * The value of `import.meta.env.OC_FLAGS_ADDRESS` as code: the flags address of a lab build. It is undefined in every
 * other build, which then uses the constant in the source.
 */
export function labFlagsAddress(env: NodeJS.ProcessEnv): string {
  return env.OC_LAB === '1' && env.OC_STORE !== '1'
    ? JSON.stringify(`http://${LAB_FLAGS_HOST}/flags.json`)
    : 'undefined';
}
