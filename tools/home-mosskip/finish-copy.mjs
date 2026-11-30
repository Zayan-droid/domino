import fs from 'node:fs';
let s=fs.readFileSync('src/league.js','utf8');
for(const [a,b] of [['Tadpole','Seedling'],['Froglet','Sprout'],['Treefrog','Leaf Hopper'],['Bullfrog','Moss Champion'],['🐸','🌱']])s=s.replaceAll(a,b);
fs.writeFileSync('src/league.js',s);
s=fs.readFileSync('src/art.jsx','utf8').replace('export const uiArt = (name) => UI_ART',`const MOSSKIP_ICONS = { 'icons/nav-frogs': 'hero', 'tiers/seedling': 'idle', 'tiers/sprout': 'happy', 'tiers/leaf-hopper': 'pose-leap', 'tiers/moss-champion': 'pose-cheer' };
export const uiArt = (name) => (MOSSKIP_ICONS[name] && mosskipArt(MOSSKIP_ICONS[name])) || UI_ART`);
fs.writeFileSync('src/art.jsx',s);
for(const file of ['index.html','vite.config.js','package.json']){
 s=fs.readFileSync(file,'utf8').replaceAll('Frog Pond','Mosskip Pond').replaceAll('guide the frog','guide Mosskip');fs.writeFileSync(file,s);
}
