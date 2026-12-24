/** The proxy, streaming endpoints and Server Actions share the same optional app passcode. */
export function hasAppAccess(request: { cookies: { get(name: string): { value: string } | undefined } }): boolean {
  const passcode = process.env.APP_PASSCODE;
  return !passcode || request.cookies.get('leet_anki_pass')?.value === passcode;
}
