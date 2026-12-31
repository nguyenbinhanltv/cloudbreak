import type { HatId } from '../racing/hats';
import { svg } from './dom';

/** The hats of the snowmen, on a 64 unit grid. As in findIcons: flat, two or three tones, light from the upper left. */
const PICTURES: Record<HatId, string> = {
  beanie: `<circle cx="32" cy="13" r="7" fill="#efe8da"/><path d="M12 46c0-19 8-29 20-29s20 10 20 29z" fill="#c3202c"/><path d="M32 17c12 0 20 10 20 29H40c2-12-1-22-8-29z" fill="#000" opacity=".14"/>
    <path d="M14 34c5-3 31-3 36 0l1 5c-6-3-32-3-38 0z" fill="#efe8da"/><rect x="9" y="43" width="46" height="11" rx="5.5" fill="#efe8da"/><path d="M40 43h9.500a5.500 5.500 0 0 1 0 11H40z" fill="#000" opacity=".1"/>`,
  pot: `<path d="M13 14h38l3 36H10z" fill="#a9b4bb"/><path d="M40 14h11l3 36H42z" fill="#000" opacity=".16"/><path d="M19 18h5l-2 28h-5z" fill="#fff" opacity=".45"/><rect x="7" y="48" width="50" height="6" rx="3" fill="#8d9aa3"/>
    <path d="M12 25H6v11h5M52 25h6v11h-5" fill="none" stroke="#3a4147" stroke-width="4" stroke-linejoin="round"/>`,
  cone: `<path d="M28 8h8l13 41H15z" fill="#ff5a12"/><path d="M24.500 20h15l3.500 11H21zM17.500 41h29l2.500 8H15z" fill="#f6f3ea"/><path d="M34 8h2l13 41H38z" fill="#000" opacity=".14"/><path d="M8 48h48v7H8z" fill="#e24a08"/>`,
  'top-hat': `<path d="M18 9h28l-2 38H20z" fill="#2b2e36"/><path d="M38 9h8l-2 38h-7z" fill="#000" opacity=".3"/><path d="M19.500 37h25l-.5 9H20z" fill="#b3202a"/><path d="M22 12h4l1 23h-4z" fill="#fff" opacity=".16"/>
    <ellipse cx="32" cy="49" rx="26" ry="5.500" fill="#23262d"/>`,
  party: `<path d="M32 12 50 54H14z" fill="#e8368f"/><path d="m28.500 20 7 .2 3.500 7.900H25zM21.500 36.500h21l3.500 8.500H18z" fill="#ffd23a"/><path d="M32 12 50 54H38z" fill="#000" opacity=".13"/>
    <path d="m32 3 2.400 4.800 5.200.7-3.800 3.700.9 5.200L32 15l-4.700 2.400.9-5.200-3.800-3.700 5.200-.7z" fill="#ffd23a"/>`,
  'non-la': `<path d="M32 14 60 47c-10 6-46 6-56 0z" fill="#e9d49b"/><path d="M32 14 60 47c-4 2.500-11 4-19 4.400z" fill="#000" opacity=".12"/>
    <path d="M24 24c4 2 12 2 16 0M17 32c7 3.500 23 3.500 30 0M10 40c10 5 34 5 44 0" fill="none" stroke="#c09c52" stroke-width="2"/><path d="M4 47c10 6 46 6 56 0" fill="none" stroke="#a98542" stroke-width="2.600" stroke-linecap="round"/>`,
  helmet: `<path d="M9 40C7 21 17 10 33 10s25 11 23 29l-2 9H13z" fill="#d1222c"/><path d="M29 10c3-.3 6-.3 8 0 3 4 4 9 4 15H27c0-6 0-11 2-15z" fill="#f4f1ea"/><path d="M40 10.800C52 14 57.500 25 56 39l-2 9h-9c5-12 3-27-5-37.200z" fill="#000" opacity=".14"/>
    <path d="M22 27h33c1 5 1 9 .5 13H24c-3-3-4-8-2-13z" fill="#15181c"/><path d="M26 30h15l-3 4H26z" fill="#fff" opacity=".28"/><path d="M13 48h41v5H15z" fill="#8f141c"/>`,
};

export const hatIcon = (hat: HatId): Element => svg(`<svg class="hat" viewBox="0 0 64 64" aria-hidden="true">${PICTURES[hat]}</svg>`);
