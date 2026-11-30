import fs from 'node:fs';
const backup='tools/home-mosskip/integration-before';fs.mkdirSync(backup,{recursive:true});
const files=['art.jsx','Home.jsx','Customize.jsx','Splash.jsx','species.js','Game.jsx','HowToPlay.jsx','Tutorial.jsx','meta.js','Board.jsx'];
for(const file of files)fs.copyFileSync('src/'+file,backup+'/'+file);
let s=fs.readFileSync('src/art.jsx','utf8');
let a=s.indexOf('const FACE_ART ='), b=s.indexOf('/* Which way Mosskip looks',a);
s=s.slice(0,a)+`// All saved cast IDs now use the complete Mosskip rig. Keep IDs stable so
// ownership, equipped choices and progress survive the artwork migration.
const MOSSKIP_ART = import.meta.glob('./assets/mosskip/*.webp', { eager: true, import: 'default' });
const mosskipArt = (state) => MOSSKIP_ART[\`./assets/mosskip/mosskip-\${state}.webp\`];
export const faceArt = (_id, mood) => mosskipArt(mood) || mosskipArt('idle');
export const heroArt = (_id) => mosskipArt('hero');
const poseArt = (_id, pose) => mosskipArt(pose === 'leap' || pose === 'cheer' ? \`pose-\${pose}\` : pose) || mosskipArt('pose-cheer');
// Color variants share registered animation frames, including gaze and blink.
const MOSSKIP_HUES = { classic: 0, lagoon: -35, gold: 55, coral: 175, violet: -105, midnight: 115, prism: 145 };
export const mosskipStyle = (id) => MOSSKIP_HUES[id] ? { filter: \`hue-rotate(\${MOSSKIP_HUES[id]}deg)\` } : undefined;

`+s.slice(b);
a=s.indexOf('  if (sp.id === \'classic\') {',s.indexOf('export function Frog('));b=s.indexOf('\n/* How long Mosskip',a);
s=s.slice(0,a)+`  return <MossFrog className={className} mood={mood} shielded={shielded} pad={pad} gaze={gaze} glance={glance} speciesId={sp.id} />;
}
`+s.slice(b);
s=s.replace('function MossFrog({ className, mood, shielded, pad, gaze, glance })','function MossFrog({ className, mood, shielded, pad, gaze, glance, speciesId })');
s=s.replace('<span className="frog-art">','<span className="frog-art" style={mosskipStyle(speciesId)}>');
a=s.indexOf('  // Mosskip drums on his pad:');b=s.indexOf('\n/**',a);
s=s.slice(0,a)+`  return (
    <span className={\`drummer drummer--mosskip \${className}\`} aria-hidden="true">
      <img className="mosskip__pad" src={mosskipArt('pad')} alt="" draggable="false" />
      <span className="drummer__body" style={mosskipStyle(sp.id)}>{beats}</span>
    </span>
  );
}
`+s.slice(b);
s=s.replace('src={poseArt(sp.id, pose)} alt=""','style={mosskipStyle(sp.id)} src={poseArt(sp.id, pose)} alt=""');
fs.writeFileSync('src/art.jsx',s);
for(const file of ['Home.jsx','Customize.jsx']){
 s=fs.readFileSync('src/'+file,'utf8').replace('UiIcon, heroArt','UiIcon, heroArt, mosskipStyle');
 if(file==='Home.jsx'){
  s=s.replace('playedDailyToday, getCoins','playedDailyToday, getCoins, getSkin').replace('  const coins = getCoins(meta);','  const coins = getCoins(meta);\n  const skin = getSkin(meta);');
  s=s.replaceAll("src={heroArt('classic')}","src={heroArt(skin)} style={mosskipStyle(skin)}");
 } else {
  s=s.replaceAll('src={heroArt(sk.id)}','src={heroArt(sk.id)} style={mosskipStyle(sk.id)}').replaceAll('Previous frog','Previous Mosskip').replaceAll('Next frog','Next Mosskip').replace('`Frog ${at','`Mosskip ${at');
 }
 fs.writeFileSync('src/'+file,s);
}
s=fs.readFileSync('src/species.js','utf8');
const labels={'Bullfrog':'Meadow Mosskip','Blue poison dart frog':'Blue Mosskip','Tomato frog':'Coral Mosskip','Golden mantella':'Golden Mosskip','Horned frog':'Violet Mosskip','Glass frog':'Rose Mosskip'};
for(const [old,value] of Object.entries(labels))s=s.replace(`species: '${old}'`,`species: '${value}'`);
s=s.replace('Heavy, loud and sure of himself. His croak moves the reeds.','A big-hearted companion with a soft spot for adventure.').replace('You can almost see through her. Rarely seen at all.','A rosy little dreamer with a taste for adventure.');
fs.writeFileSync('src/species.js',s);
for(const file of ['Game.jsx','HowToPlay.jsx','Tutorial.jsx']){
 s=fs.readFileSync('src/'+file,'utf8').replaceAll('the frog can','Mosskip can').replaceAll('the frog’s shield','Mosskip’s shield').replaceAll('The frog can','Mosskip can');
 fs.writeFileSync('src/'+file,s);
}
s=fs.readFileSync('src/meta.js','utf8').replace("name: 'Centurion frog'","name: 'Centurion Mosskip'");fs.writeFileSync('src/meta.js',s);
s=fs.readFileSync('src/Board.jsx','utf8').replace('// Mosskip brings his own starting pad (`pad`); the other frogs have none.','// Every Mosskip variant brings its own starting pad (`pad`).');fs.writeFileSync('src/Board.jsx',s);
