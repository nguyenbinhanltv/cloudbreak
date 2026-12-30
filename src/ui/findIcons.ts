import type { AlbumId } from '../racing/finds';
import { svg } from './dom';

/** Pictures of what the snow gives back, on a 64 unit grid. Flat shapes in two or three tones, light from the upper left. */
const wrap = (body: string): string => `<svg class="find" viewBox="0 0 64 64" aria-hidden="true">${body}</svg>`;

const PICTURES: Record<AlbumId, string> = {
  'li-xi': `<path d="M15 8h34v48H15z" fill="#c8202a"/><path d="M15 8h34L32 27z" fill="#e23a3a"/><path d="M49 8v48H32z" fill="#000" opacity=".12"/>
    <circle cx="32" cy="35" r="10.5" fill="#f2b63c"/><path d="M28.5 31.5h7v7h-7z" fill="#c8202a"/><path d="M20 50.500h24" stroke="#f2b63c" stroke-width="2.2"/>`,
  'banh-chung': `<path d="M32 9 56 22v22L32 57 8 44V22z" fill="#2f6b34"/><path d="M32 9 56 22 32 35 8 22z" fill="#4f9448"/><path d="M32 35v22L8 44V22z" fill="#3b7d3b"/>
    <path d="m20 15.500 24 13v22M44 15.500l-24 13v22" fill="none" stroke="#ead9a4" stroke-width="2.6"/>`,
  'canh-dao': `<path d="M8 57C22 48 27 38 33 28 38 19 46 13 57 9M29 35c-5-4-11-6-17-6M36 24c6 3 12 4 18 3" fill="none" stroke="#7a4a32" stroke-width="3.4" stroke-linecap="round"/>
    ${[[14, 27, 6.4], [30, 37, 7.6], [40, 18, 7.2], [53, 28, 6.4], [54, 11, 5.4]].map(([x, y, r]) => `<g transform="translate(${x} ${y}) scale(${r / 7})"><g fill="#f58fae">${[0, 72, 144, 216, 288].map((a) => `<ellipse cy="-4.6" rx="3.6" ry="4.4" transform="rotate(${a})"/>`).join('')}</g><circle r="2.3" fill="#ffd9a0"/></g>`).join('')}`,
  'mut-gung': `<path d="M10 36h44l-5 17a4 4 0 0 1-4 3H19a4 4 0 0 1-4-3z" fill="#b5432f"/><path d="M10 36h44l-1.500 5h-41z" fill="#d9694d"/>
    <g fill="#f0c25a" stroke="#d49a34" stroke-width="1.6"><path d="M14 35c-2-9 5-14 11-11 6 2 5 9 1 11z"/><path d="M38 35c-3-8 3-15 10-12 5 3 5 9 1 12z"/><path d="M23 35c-4-9 0-19 9-19s12 10 8 19z"/></g>
    <path d="M28 27c1-3 3-5 6-5" fill="none" stroke="#fff3cf" stroke-width="2" stroke-linecap="round"/>`,
  'hat-de': `<path d="M20 50C9 47 6 36 12 27c4-6 10-7 14-13 3 7 12 10 12 21 0 9-8 17-18 15z" fill="#7c3f22"/><path d="M12 41c4 6 13 9 22 6-4 4-9 4-14 3-4-1-7-5-8-9z" fill="#d9a873"/>
    <path d="M42 57c-9-1-14-9-11-17 2-6 8-8 11-14 4 6 12 8 13 17 1 8-5 15-13 14z" fill="#93502c"/><path d="M32 48c4 5 14 7 22 3-3 5-7 6-12 6-4 0-8-4-10-9z" fill="#e8bd88"/>
    <path d="M18 31c1-3 3-5 6-6M39 41c1-3 2-4 5-5" fill="none" stroke="#c98a5f" stroke-width="2.2" stroke-linecap="round"/>`,
  'tao-meo': `<path d="M22 22C10 21 6 31 9 41s14 12 20 6c8-6 6-24-7-25z" fill="#8fae3c"/><path d="M22 22c-6 0-11 3-12 9 6-4 14-3 20 3-1-7-4-11-8-12z" fill="#b6cc5a"/>
    <path d="M43 27c-10-2-17 5-16 15s11 16 20 12 12-24-4-27z" fill="#c9a033"/><path d="M43 27c-7-1-13 2-15 8 8-3 17-1 25 7 0-8-3-14-10-15z" fill="#e2c250"/>
    <path d="M22 22c0-5 2-9 6-12M43 27c1-6 1-9 5-13" fill="none" stroke="#6d4a2c" stroke-width="2.600" stroke-linecap="round"/><path d="M28 10c6-4 11-3 14 0-4 5-10 5-14 0z" fill="#4f8a3c"/>`,
  'khan-len': `<path d="M10 25c4-9 40-11 45 0 3 8-6 13-23 13S8 33 10 25z" fill="#c33a3f"/><path d="M17 26c5-4 26-5 31 0 1 3-6 5-15 5s-17-2-16-5z" fill="#7f1f2a"/>
    <path d="M20 35l12 3-3 17H16z" fill="#d74d4d"/><path d="M34 38l12-3 2 12H35z" fill="#b22f38"/><path d="M18.500 43h12M17.400 49h12M35 42.500l12-1.500" stroke="#f6e7cf" stroke-width="3"/>
    <path d="M17 55v5M21.500 55v5M26 55v5M37 47v5M41 47v5M45.500 47v5" stroke="#f6e7cf" stroke-width="2"/>`,
  'den-bao': `<path d="M20 22C10 28 10 46 20 52M44 22c10 6 10 24 0 30" fill="none" stroke="#5b6670" stroke-width="2.800"/><path d="M22 12h20l3 9H19z" fill="#8796a1"/><path d="M26 7a6 6 0 0 1 12 0" fill="none" stroke="#5b6670" stroke-width="2.600"/>
    <path d="M22 21h20c5 8 5 18 0 26H22c-5-8-5-18 0-26z" fill="#ffd884" opacity=".5"/><path d="M32 26c6 7 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12z" fill="#ff9a26"/><path d="M32 33c3 3 3 5 3 6.500a3 3 0 0 1-6 0c0-2 1-4 3-6.500z" fill="#fff3da"/>
    <path d="M18 47h28v4H18zM15 51h34v7H15z" fill="#8796a1"/><path d="M15 55h34v3H15z" fill="#5b6670"/>`,
  'luc-lac': `<path d="M12 10c12-5 28-5 40 0v7c-12-5-28-5-40 0z" fill="#8a4b2a"/><path d="M29 14h6v8h-6z" fill="#5e3019"/><path d="M32 20c12 0 18 9 18 19H14c0-10 6-19 18-19z" fill="#e0a93a"/>
    <path d="M14 39h36v5H14z" fill="#b57f22"/><path d="M14 44h36c0 7-8 12-18 12s-18-5-18-12z" fill="#cc9530"/><path d="M19 49h26" stroke="#57380c" stroke-width="3.400" stroke-linecap="round"/><path d="M21 34c1-5 4-8 9-9" fill="none" stroke="#fff0c0" stroke-width="2.600" stroke-linecap="round"/>`,
  khen: `<path d="M20 9 27 55M27 6l4 48M34 6l1 47M41 9l-3 44" stroke="#c98f4a" stroke-width="4.200" stroke-linecap="round"/><path d="M20 9 27 55M34 6l1 47" stroke="#a66d30" stroke-width="1.200"/>
    <path d="M20 34c8-6 18-6 23 0 1 7-1 12-3 15H25c-3-4-5-9-5-15z" fill="#7d4522"/><path d="M42 40l16 12-3 4-16-10z" fill="#93552c"/><path d="M22 34h20M24 44h16" stroke="#e8cf9a" stroke-width="2.200"/>`,
  'vong-bac': `<path d="M18 13C4 25 8 48 27 53M46 13c14 12 10 35-9 40" fill="none" stroke="#aeb9c2" stroke-width="6.500" stroke-linecap="round"/><path d="M17 14C5 26 9 45 25 51M45 15c10 9 10 24 1 31" fill="none" stroke="#eef3f6" stroke-width="1.800" stroke-linecap="round"/>
    <path d="M24 51h16l-2.500 5h-11z" fill="#8f9ba5"/><path d="M27 56v5M32 56v6M37 56v5" stroke="#d7dee3" stroke-width="2.400" stroke-linecap="round"/><circle cx="18" cy="13" r="4.200" fill="#d7dee3"/><circle cx="46" cy="13" r="4.200" fill="#d7dee3"/>`,
  'la-ban': `<circle cx="32" cy="35" r="23" fill="#a87429"/><circle cx="32" cy="35" r="18" fill="#f3e6c6"/><path d="M28 6h8v7h-8z" fill="#a87429"/><path d="M32 20v4M32 46v4M17 35h4M43 35h4" stroke="#7a5a30" stroke-width="2.200"/>
    <path d="M42 24 35 37l-6-5z" fill="#c8202a"/><path d="M22 46l7-14 6 5z" fill="#46525c"/><circle cx="32" cy="34.500" r="2.200" fill="#f2b63c"/><path d="M15 28a19 19 0 0 1 11-10" fill="none" stroke="#fff" stroke-width="2" opacity=".7" stroke-linecap="round"/>`,
  'sao-la': `<path d="M27 28C23 19 21 11 21 3M36 28c4-9 6-17 7-25" fill="none" stroke="#2c2320" stroke-width="3.400" stroke-linecap="round"/><path d="M20 31 9 27c1 6 5 9 11 9zM44 31l11-4c-1 6-5 9-11 9z" fill="#7a4a2c"/>
    <path d="M32 25c9 0 13 5 12 12l-5 17c-1 5-4 7-7 7s-6-2-7-7l-5-17c-1-7 3-12 12-12z" fill="#8a5432"/><path d="M39 54c-1 5-4 7-7 7s-6-2-7-7c2-4 12-4 14 0z" fill="#3a2a24"/>
    <path d="M23 34c2-2 5-2 7 0M34 34c2-2 5-2 7 0M25 43l3 6M39 43l-3 6M30 53.500h4" fill="none" stroke="#fbf3e6" stroke-width="2.300" stroke-linecap="round"/><circle cx="26.500" cy="37.500" r="1.900" fill="#15100e"/><circle cx="37.500" cy="37.500" r="1.900" fill="#15100e"/>`,
};

export const findPicture = (id: string): SVGSVGElement => svg(wrap(PICTURES[id as AlbumId] ?? PICTURES['li-xi']));

/** One cloven hoofprint, for the counter of the race display. */
export const HOOF = '<svg class="hoof" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.800 3C6 5 4 11 5.200 17c.4 2.600 4.600 3 5.200.5.800-4 .8-10 .4-14.500zM13.200 3c4.800 2 6.800 8 5.600 14-.4 2.600-4.600 3-5.200.5-.8-4-.8-10-.4-14.500z"/></svg>';
/** A car from behind: the best run of the day, which drives along. */
export const RIVAL = '<svg class="rival" viewBox="0 0 32 24" aria-hidden="true"><path d="M9.500 3h13l3.700 7.200 2.800 2V19h-2.600v3h-4.600v-3H10.200v3H5.600v-3H3v-6.800l2.800-2zM11.200 5.600 8.900 10h14.200l-2.300-4.400zM5.600 13v2.400h5V13zm15.800 0v2.400h5V13z" fill-rule="evenodd"/></svg>';
/** Four-pointed spark: a heap with nothing but light in it. */
export const EMBER = '<svg class="find" viewBox="0 0 64 64" aria-hidden="true"><path d="M34 5c10 13 19 21 19 34a21 21 0 0 1-42 0c0-8 5-12 9-18 1 5 3 8 6 9 0-10 2-17 8-25z" fill="#ff7a1a"/><path d="M33 28c6 7 9 10 9 17a10 10 0 0 1-20 0c0-4 2-6 4-9 1 3 2 4 4 4 0-5 1-8 3-12z" fill="#ffd884"/></svg>';
