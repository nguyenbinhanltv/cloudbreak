import { onPage } from './page';

/**
 * The page of the game on itch.io, which shows it in a frame. The frame can do what a page can, but its address is one of
 * the file servers there, and the page around it passes on nothing of a link. So a friend gets the address of the site.
 */
export default onPage(() => 'https://cloudbreak.alandev.io.vn/');
