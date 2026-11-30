import fs from 'node:fs';
for(const file of ['guide.js','guidance.js','powerups.js','tutorialLessons.js','tutorialData.js']){
 const path='src/'+file;const s=fs.readFileSync(path,'utf8').replaceAll('the frog','Mosskip').replaceAll('The frog','Mosskip');fs.writeFileSync(path,s);
}
