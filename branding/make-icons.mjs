// Renders the logo SVGs to the PNG sizes Chrome needs (public/icon/<size>.png).
// Small sizes use a simplified mark so it stays crisp in the toolbar.
import sharp from 'sharp';
const jobs = [[16, 'lifted-line-small'], [32, 'lifted-line-small'], [48, 'lifted-line'], [128, 'lifted-line']];
for (const [size, name] of jobs) {
  await sharp(new URL(`./${name}.svg`, import.meta.url).pathname, { density: 384 }).resize(size, size).png().toFile(`public/icon/${size}.png`);
}
await sharp(new URL('./lifted-line.svg', import.meta.url).pathname, { density: 768 }).resize(512, 512).png().toFile('branding/logo-512.png');
console.log('icons written');
