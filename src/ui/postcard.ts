import type { HuntResults, Postcard } from '../core/types';
import { t } from '../i18n';
import { findOfDay, SAOLA_PAGE } from '../racing/finds';
import { dayOf } from '../racing/SnowHunt';
import { findPicture } from './findIcons';
import { formatInt } from './format';

/** Pixels. The picture lies on the card with a white rim, and the words stand below it. */
const CARD = { width: 1280, height: 880, rim: 34 } as const;
const STAMP = { width: 128, height: 152, tooth: 8 } as const;
const INK = '#2a2623';
const RED = '#d53a21';

const face = (weight: number, size: number): string => `${weight} ${size}px 'Archivo VN', 'Archivo', system-ui, sans-serif`;

/** Metres that the avalanche was behind, where that was near. */
const missedBy = (hunt: HuntResults): string | null => (hunt.closest !== null && hunt.closest < 30 ? formatInt(Math.max(1, hunt.closest)) : null);

export const wordsOf = ({ moment }: Postcard, hunt: HuntResults): string => t.snow.card.moments[moment](missedBy(hunt));

/** Paper with a bite out of its edge every few pixels, and the thing of the day on it. */
async function stamp(pen: CanvasRenderingContext2D, x: number, y: number, id: string): Promise<void> {
  const { width, height, tooth } = STAMP;
  const drawing = findPicture(id);
  drawing.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  drawing.setAttribute('width', '256');
  drawing.setAttribute('height', '256');
  const icon = new Image();
  icon.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawing.outerHTML)}`;
  await icon.decode();
  pen.save();
  pen.translate(x, y);
  pen.rotate(0.035);
  const paper = new Path2D();
  paper.rect(0, 0, width, height);
  const holes = new Path2D();
  const hole = (cx: number, cy: number): void => {
    holes.moveTo(cx + tooth / 2, cy);
    holes.arc(cx, cy, tooth / 2, 0, 2 * Math.PI);
  };
  for (let i = tooth; i < width; i += tooth * 2) [0, height].forEach((edge) => hole(i, edge));
  for (let i = tooth; i < height; i += tooth * 2) [0, width].forEach((edge) => hole(edge, i));
  // Drawn beside the card first: the holes must not go through the picture behind the stamp.
  const sheet = document.createElement('canvas');
  [sheet.width, sheet.height] = [width, height];
  const cut = sheet.getContext('2d')!;
  cut.fillStyle = '#fffdf7';
  cut.fill(paper);
  cut.fillStyle = '#dfe9f2';
  cut.fillRect(13, 13, width - 26, height - 26);
  cut.drawImage(icon, 22, 22, width - 44, width - 44);
  cut.fillStyle = INK;
  cut.font = face(760, 13);
  cut.textAlign = 'center';
  cut.fillText(t.brand.name, width / 2, height - 21, width - 34);
  cut.globalCompositeOperation = 'destination-out';
  cut.fill(holes);
  pen.shadowColor = 'rgb(0 0 0 / 0.35)';
  pen.shadowBlur = 10;
  pen.shadowOffsetY = 3;
  pen.drawImage(sheet, 0, 0);
  pen.restore();
}

/** Two rings with the date between them, and the waves that run on over the stamp. */
function postmark(pen: CanvasRenderingContext2D, x: number, y: number, date: string): void {
  pen.save();
  pen.translate(x, y);
  pen.rotate(-0.16);
  pen.strokeStyle = pen.fillStyle = 'rgb(255 255 255 / 0.92)';
  pen.shadowColor = 'rgb(20 24 34 / 0.55)';
  pen.shadowBlur = 5;
  pen.lineWidth = 3.5;
  for (const radius of [58, 42]) {
    pen.beginPath();
    pen.arc(0, 0, radius, 0, 2 * Math.PI);
    pen.stroke();
  }
  for (let i = -2; i <= 2; i++) {
    pen.beginPath();
    for (let u = 0; u <= 96; u += 4) pen.lineTo(64 + u, i * 15 + Math.sin(u / 8) * 4);
    pen.stroke();
  }
  pen.font = face(720, 15);
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillText(date, 0, 1, 76);
  pen.restore();
}

/** The whole card. `place`: the name of the pass. `address`: where the game is played, if it may stand there. */
export async function drawPostcard(card: Postcard, hunt: HuntResults, place: string, address: string | null): Promise<HTMLCanvasElement> {
  const { width, height, rim } = CARD;
  const sheet = document.createElement('canvas');
  [sheet.width, sheet.height] = [width, height];
  const pen = sheet.getContext('2d')!;
  pen.fillStyle = '#fbf6ea';
  pen.fillRect(0, 0, width, height);
  const wide = width - 2 * rim;
  const tall = Math.round((wide * card.picture.height) / card.picture.width);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(card.picture, rim, rim, wide, tall);

  const day = hunt.today?.day ?? dayOf(new Date());
  // The snow changes at midnight in London; a postmark has the date on the player's own calendar.
  const now = new Date();
  await stamp(pen, width - rim - STAMP.width - 26, rim + 24, card.moment === 'saola' ? SAOLA_PAGE : findOfDay(day));
  postmark(pen, width - rim - STAMP.width - 92, rim + 128, t.snow.card.date(now.getDate(), now.getMonth() + 1, now.getFullYear()));

  const base = rim + tall;
  const right = width - rim - 6;
  pen.textBaseline = 'alphabetic';
  pen.fillStyle = INK;
  pen.textAlign = 'right';
  pen.font = face(820, 34);
  pen.fillText(t.brand.name, right, base + 64);
  const room = right - pen.measureText(t.brand.name).width - rim - 46;
  pen.fillStyle = RED;
  pen.fillRect(right - pen.measureText(t.brand.name).width, base + 76, pen.measureText(t.brand.name).width, 4);
  pen.font = face(520, 20);
  pen.fillStyle = '#6b625a';
  pen.fillText(address ?? t.modes.snow.name, right, base + 108);
  pen.textAlign = 'left';
  pen.fillStyle = INK;
  pen.font = face(760, 44);
  pen.fillText(wordsOf(card, hunt), rim + 6, base + 66, room);
  pen.fillStyle = '#6b625a';
  pen.font = face(520, 25);
  pen.fillText(`${formatInt(hunt.points - hunt.giftBonus)} ${t.pointsUnit}  ·  ${t.snow.kinds[hunt.kind].name}  ·  ${t.snow.card.from(place)}`, rim + 6, base + 108, room);
  return sheet;
}
