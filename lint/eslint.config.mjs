import globals from 'globals';
const g={...globals.browser};
/* names a page element's id or an old browser global can stand in for: must never be read bare */
for(const k of ['name','status','event','length','top','parent','closed','origin','open','close','stop','find','print','self','focus','blur','external','screen','history'])delete g[k];
export default [{files:['**/*.js'],languageOptions:{ecmaVersion:2024,sourceType:'script',globals:{...g,HUD:'writable',WHERE:'readonly',module:'readonly'}},rules:{'no-undef':'error','no-use-before-define':'off','no-const-assign':'error','no-dupe-keys':'error','no-unreachable':'error','no-dupe-else-if':'error','no-func-assign':'error','no-self-compare':'error','no-unsafe-negation':'error','use-isnan':'error','no-cond-assign':'off'}}];
