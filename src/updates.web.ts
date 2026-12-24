/** The web app is updated by deploying the site. Only the window around it, the desktop app, has versions of its own. */
export { DesktopNotice as AutoUpdate } from './DesktopNotice';
export const updateLabel = () => 'web';
export async function checkNow(_notify?: (m: string) => void): Promise<string> { return 'The web app is always up to date. Refresh the page.'; }
