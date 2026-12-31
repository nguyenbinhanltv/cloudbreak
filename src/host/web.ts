import { onPage } from './page';

/** A page of its own on the open web. */
export default onPage(() => `${location.origin}${location.pathname}`);
