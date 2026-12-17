/** The web app is updated by deploying the site; nothing to do here. */
export const updateLabel = () => 'web';
export function AutoUpdate() { return null; }
export async function checkNow(_notify?: (m: string) => void): Promise<string> { return 'The web app is always up to date. Refresh the page.'; }
