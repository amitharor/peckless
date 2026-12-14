/** The auth library is fetched only when it is first needed. */
export const loadClient = async () => (await import("./authClient.js")).authClient;

/** A passkey's name: the kind of device and when it was added. */
export function deviceName(): string {
  const agent = navigator.userAgent;
  const device = /iPhone/.test(agent)
    ? "iPhone"
    : /iPad/.test(agent)
      ? "iPad"
      : /Android/.test(agent)
        ? "Android"
        : /Mac/.test(agent)
          ? "Mac"
          : /Windows/.test(agent)
            ? "Windows PC"
            : "This device";
  return `${device}, ${new Date().toLocaleDateString(undefined, { month: "short", year: "numeric" })}`;
}
