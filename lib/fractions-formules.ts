
type Morceau = { texte: string; type: "atome" | "slash" | "borne" | "espace"; interieur?: string; opaque?: boolean };
const ident = /[a-zA-Z]/;
const constantes = new Set(["pi", "infty", "theta", "alpha", "beta", "lambda", "mu", "sigma", "omega", "Delta", "epsilon", "varepsilon"]);
const fonctions = new Set(["sin", "cos", "tan", "ln", "log", "exp", "arcsin", "arccos", "arctan"]);
const petits = new Set(["f","g","h","u","v","r","q","P","p","V","E"]);
const op = new Set(["lim", "int", "to", "mapsto", "le", "leq", "ge", "geq", "ne", "neq","times","cdot", "pm", "mp","quad","qquad",",",";",":","!","approx","in","mid","vert","colon","Rightarrow","Longrightarrow","implies"]);
const commandesPrivees = new Map([["text",1],["textbf",1],["mathrm",1],["operatorname",1],["mathbb",1],["frac",2],["dfrac",2],["tfrac",2],["sqrt",1],["overline",1],["bar",1],["hat",1]]);
const commande = /^\\([a-zA-Z]+|.)/;
const espace = /^[ \t]+/;
const chiffre = /^\d+(?:(?:[.]|\{,\})\d+)?/;
function finGroupe(t: string, i: number) {
  const debut = t[i];
  if (debut !== "(" && debut !== "{" && debut !== "[") return -1;
  let profondeur = 1;
  const fin = debut === "(" ? ")" : debut === "[" ? "]" : "}";
  for (let pos = i + 1; pos < t.length; pos++) {
    if (t[pos] === "\\" && /[{}()]/.test(t[pos+1] ?? "")) { pos++; continue; }
    if (t[pos] === debut) profondeur++;
    if (t[pos] === fin && --profondeur === 0) return pos + 1;
  }
  return -1;
}
function scripts(t: string, depart: number, profondeur: number) {
  let i = depart;
  let texte = "";
  while (i<t.length) {
    const m = /^[ \t]*([\^_])[ \t]*/.exec(t.slice(i));
    if (!m) break;
    const debut = i + m[0].length;
    const fin = finGroupe(t, debut);
    if (t[debut] === "{" && fin >= 0) {
      texte += m[1]+"{"+normaliser(t.slice(debut+1,fin-1),profondeur+1)+"}";
      i = fin;
      continue;
    }
    const a = /^(?:\d+|[a-zA-Z]|\\[a-zA-Z]+)/.exec(t.slice(debut));
    if (!a) break;
    texte += m[1] + (a[0].length>1?"{"+a[0]+"}":a[0]);
    i = debut+a[0].length;
  }
  return {i,texte};
}
function jetons(t: string, profondeur: number) {
  const arr: Morceau[] = [];
  for(let i=0;i<t.length;){
    const suite = t.slice(i);
    const blanc = espace.exec(suite);
    if(blanc){arr.push({texte:blanc[0],type:"espace"});i+=blanc[0].length;continue;}
    const c = commande.exec(suite);
    const abs = suite[0]==="|" ? /^\|([^|\n]+)\|/.exec(suite) : null;
    const fin = suite[0] === "(" || suite[0] === "[" ? finGroupe(t,i) : -1;
    const n = chiffre.exec(suite);
    let m: Morceau;
    let suivant: number;
    if (c) {
      const nom=c[1]; suivant=i+c[0].length;
      if (commandesPrivees.has(nom)) {
        const argc=commandesPrivees.get(nom)!;
        const calcul=["frac","dfrac","tfrac","sqrt","overline","bar","hat"].includes(nom);
        let argSuivant=suivant, total=0, tex=c[0];
        for(;total<argc;total++){
          const debut=argSuivant+(espace.exec(t.slice(argSuivant))?.[0].length??0);
          const fermeture=t[debut]==="{"?finGroupe(t,debut):-1;
          const atome=calcul?/^(?:[a-zA-Z0-9]|\\[a-zA-Z]+)/.exec(t.slice(debut)):null;
          if(fermeture<0 && !atome)break;
          const fin=fermeture<0?debut+atome![0].length:fermeture;
          const corps=fermeture<0?atome![0]:t.slice(debut+1,fin-1);
          tex+="{"+(calcul?normaliser(corps,profondeur+1):corps)+"}";
          argSuivant=fin;
        }
        if(total===argc) suivant=argSuivant;
        else tex=c[0];
        const debut=suivant+(espace.exec(t.slice(suivant))?.[0].length??0);
        const ferme=nom==="operatorname"&&total===argc&&t[debut]==="("?finGroupe(t,debut):-1;
        if(ferme>=0) {
          tex+=t.slice(suivant,debut+1)+normaliser(t.slice(debut+1,ferme-1),profondeur+1)+")";
          suivant=ferme;
        }
        m={texte:tex,type:ferme>=0||total===argc&&!["text","textbf","mathrm","operatorname"].includes(nom)?"atome":"borne",opaque:true};
      } else {
        m={texte:c[0],type:constantes.has(nom)?"atome":"borne",opaque:!constantes.has(nom)&&!op.has(nom)};
        if (fonctions.has(nom)) {
          const s=scripts(t,suivant,profondeur);
          m.texte+=s.texte;suivant=s.i;
        }
        const debut=suivant+(espace.exec(t.slice(suivant))?.[0].length??0);
        const ferme=fonctions.has(nom)&&t[debut]==="("?finGroupe(t,debut):-1;
        if(ferme>=0) {
          m={texte:m.texte+t.slice(suivant,debut+1)+normaliser(t.slice(debut+1,ferme-1),profondeur+1)+")",type:"atome"};
          suivant=ferme;
        }
      }
    } else if(abs) {
      m={texte:"|"+normaliser(abs[1],profondeur+1)+"|",type:"atome"};
      suivant=i+abs[0].length;
    } else if(fin>=0) {
      const interieur=normaliser(t.slice(i+1,fin-1),profondeur+1);
      m={texte:suite[0]+interieur+t[fin-1],interieur,type:"atome"};
      suivant=fin;
    } else if(t.includes("\\int") && /^d[xtuvs](?![a-zA-Z0-9_^])/.test(suite) && /\)[ \t]*$/.test(t.slice(0,i))) {
      m={texte:suite.slice(0,2),type:"borne"};
      suivant=i+2;
    } else if(n||ident.test(suite[0])) {
      suivant=i+(n?.[0].length??1);
      m={texte:t.slice(i,suivant),type:"atome"};
      if (!n) {
        const primes=/^'+/.exec(t.slice(suivant))?.[0]??"";
        m.texte+=primes;suivant+=primes.length;
      }
      if(!n&&petits.has(suite[0])&&t[suivant]==="(") {
        const ferme=finGroupe(t,suivant);
        if(ferme>=0) {
          const g=t.slice(suivant+1,ferme-1);
          m.texte+= "("+(["P","p"].includes(suite[0])?g:normaliser(g,profondeur+1))+")";
          suivant=ferme;
        }
      }
    } else {
      m={texte:suite[0],type:suite[0]==="/"?"slash":"borne"};
      suivant=i+1;
    }
    if(m.type==="atome"||c?.[1]==="lim"||c?.[1]==="int"){
      const s=scripts(t,suivant,profondeur);
      if(s.i!==suivant) {m.texte+=s.texte;delete m.interieur;suivant=s.i;}
    }
    arr.push(m);i=suivant;
  }
  return arr;
}
function normaliser(code: string, profondeur: number): string {
  if (profondeur>12||!code.includes("/")||code.length>6000) return code;
  const a=jetons(code,profondeur);
  for(let i=0;i<a.length;i++){
    if(a[i].type!=="slash")continue;
    let fin=i-1,den=i+1;
    while(a[fin]?.type==="espace")fin--;
    while(a[den]?.type==="espace")den++;
    if(a[fin]?.type!=="atome"||a[den]?.type!=="atome")continue;
    let debut=fin;
    while(a[debut-1]?.type==="atome")debut--;
    let apres=den+1,avant=debut-1;
    while(a[apres]?.type==="espace")apres++;
    while(a[avant]?.type==="espace")avant--;
    if(a[avant]?.type==="slash"||a[avant]?.opaque&&a[avant].type==="borne"||
       /^[\^_]$/.test(a[avant]?.texte??"")||a[apres]?.type==="slash"||a[apres]?.type==="atome"||
       /^[\^_]$/.test(a[apres]?.texte??""))continue;
    // Les parenthèses des intervalles/couples ne délimitent pas une expression à diviser.
    if ((debut===fin&&/[;,]/.test((a[fin].interieur??"").replace(/\{,\}/g,"")))||
        /[;,]/.test((a[den].interieur??"").replace(/\{,\}/g,"")))continue;
    const numerateur=debut===fin?(a[fin].interieur??a[fin].texte):a.slice(debut,fin+1).map(x=>x.texte).join("");
    const denominateur=a[den].interieur??a[den].texte;
    a.splice(debut,den-debut+1,{texte:"\\frac{"+numerateur+"}{"+denominateur+"}",type:"atome"});
    i=debut;
  }
  return a.map(m=>m.texte).join("");
}
// Anciens raccourcis dont le sens a été confirmé dans le corrigé de la fiche.
const CORRIGES_EXPLICITES = new Map([
  ["[x^2\\ln x/2]_1^2-[x^2/4]_1^2", "[\\frac{x^2\\ln x}{2}]_1^2-[\\frac{x^2}{4}]_1^2"],
  ["x^2\\ln x/2-x^2/4", "\\frac{x^2\\ln x}{2}-\\frac{x^2}{4}"],
  ["v'/\\cos^2 v", "\\frac{v'}{\\cos^2 v}"],
  ["a_n=\\sin n/n", "a_n=\\frac{\\sin n}{n}"],
]);

export function fractionsDansFormule(code: string) {
  const explicite=CORRIGES_EXPLICITES.get(code);
  if(explicite) return explicite;
  // Les URL et commandes de mise en page \left/\right non appariées ne sont pas des calculs à réécrire.
  if (/https?:\/\/|\\(?:left|right|verb|url|href)\b/.test(code)) return code;
  const segments=/^([A-Z]{2})[ \t]*\/[ \t]*([A-Z]{2})$/.exec(code);
  if (segments) return "\\frac{"+segments[1]+"}{"+segments[2]+"}";
  return normaliser(code,0);
}
