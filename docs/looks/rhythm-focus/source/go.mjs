import {ALL} from './screens.mjs'; import {theme,png} from './lib.mjs';
const only=process.argv.slice(2);
for(const [n,f] of Object.entries(ALL))if(!only.length||only.includes(n))for(const th of ['light','dark'])console.log(n,th,await png(f(theme(th)),390,null,`out/${n}-${th}.png`));
