/** Identify each provider while keeping the project contact URL consistent. */
export function providerUserAgent(name) {
  return `neverest-${name}-proxy/1.0`;
}
