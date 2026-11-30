import fs from 'node:fs';
let s=fs.readFileSync('src/Home.jsx','utf8');
s=s.replace("import { speciesById } from './species.js';\n",'').replace('getCoins, getSkin','getCoins');
s=s.replace('Frog, Lilypad, Reeds, Dragonfly, PowerIcon, UiIcon, heroArt, faceArt','PowerIcon, UiIcon, heroArt');
s=s.replaceAll("./assets/backdrops/","./assets/backdrops/mosskip/");
const start=s.indexOf('// the two friends either side:');
const end=s.indexOf('const SCENES =',start);
s=s.slice(0,start)+'// Mosskip activity paintings retain the original eight adventures.\n'+s.slice(end);
s=s.replace("const BACKDROP = { src: pickScene(), frogs: 'painted' };","const BACKDROP = { src: pickScene() };");
s=s.replace(/  const hero = speciesById\(getSkin\(\)\);\r?\n  const \[friendL, friendR\] = FRIENDS.filter\(\(id\) => id !== hero.id\);\r?\n/,'');
const a=s.indexOf('      {/* the painted pond:'); const b=s.indexOf('      <div className="home__top">',a);
s=s.slice(0,a)+`      <div className="home__scene home__scene--painted" aria-hidden="true">
        <img className="home__painting" src={BACKDROP.src} alt="" draggable="false" fetchPriority="high" />
      </div>

`+s.slice(b);
s=s.replace('aria-label={`Your frog: ${hero.name}. Change frog`} title="Your frog"','aria-label="Mosskip wardrobe" title="Wardrobe"').replace('<Frog className="cell__art" species={hero} />','<img className="cell__art" src={heroArt(\'classic\')} alt="" draggable="false" />').replace('Spend coins on frogs','Open wardrobe and spend coins');
const c=s.indexOf('      {/* the cast, staged');const d=s.indexOf('      <div className="home__play">',c);
s=s.slice(0,c)+`      <div className="home__stage" aria-hidden="true" onClick={tapScene} />

`+s.slice(d);
s=s.replace("<small>Let's hop!</small>",'<small>Hop with Mosskip</small>');
s=s.replace('aria-label="Your frogs" title="Frogs"','aria-label="Wardrobe" title="Wardrobe"').replace("faceArt(hero.id, 'happy')","heroArt('classic')").replace('>Frogs</span>','>Wardrobe</span>');
fs.writeFileSync('src/Home.jsx',s);
