import type { ReactNode } from 'react';

// Original ingredient studies for the Food Hero editions. The same image works
// at card size and as a lightweight thumbnail; no requests to a photo service.
const shapes:Record<string, ReactNode> = {
  egg:<><path d="M37 67c-7-17 1-47 16-52 15-5 33 23 30 42-3 22-38 31-46 10Z" fill="#fcf1d7"/><ellipse cx="62" cy="55" rx="14" ry="15" fill="#eab14e"/></>,
  grain:<>{[0,1,2].map(n=><g key={n} transform={`translate(${n*15} ${n===1?-6:0}) rotate(${n*13-13} 57 70)`}><path d="M45 77 51 20" stroke="#847644" strokeWidth="2"/>{[0,1,2,3].map(j=><g key={j} transform={`translate(${j} ${-j*10})`}><path d="M47 58Q30 54 34 44q13 1 13 14Z" fill="#b4944c"/><path d="M48 54q15-1 16-14-13 2-16 14Z" fill="#c6a85b"/></g>)}</g>)}</>,
  zucchini:<g transform="rotate(-32 64 48)"><rect x="22" y="33" width="86" height="32" rx="17" fill="#537b4f"/><path d="M32 44q27-8 65 0m-61 11q33-7 58-2" stroke="#94a767" strokeWidth="3" fill="none"/><ellipse cx="27" cy="50" rx="8" ry="15" fill="#cbd7a2"/></g>,
  pepper:<><path d="M62 36q-5-17 4-23l5 3q-10 9-5 21Z" fill="#476748"/><path d="M64 34c-23-14-36 3-31 22 4 22 16 28 28 19 13 9 29-1 33-20 6-24-9-33-30-21Z" fill="#ce694a"/><path d="M52 39q-10 12-3 27m23-28q8 11 2 28" stroke="#eaa279" strokeWidth="3" fill="none"/></>,
  potato:<>{[0,1,2].map(n=><g key={n} transform={`rotate(${n*30-30} 63 65)`}><path d="M48 63q-10-25 2-45 18 2 25 38l-8 11Z" fill="#c58140" stroke="#785c3c" strokeWidth="1.5"/><path d="m51 24 11 35" stroke="#f0bb70" strokeWidth="6"/></g>)}</>,
  cauliflower:<><path d="M62 76Q30 76 24 49q29 1 38 27Zm0 0q1-29 37-34-4 27-37 34Z" fill="#728956"/><path d="M37 52q-12-19 6-26 6-18 25-11 19-2 23 18 13 17-11 25-11 10-25 4-13 2-18-10Z" fill="#fff1ce"/><path d="m48 41 7 3m9-14 8 4m0 12 6 3" stroke="#d4c098" strokeWidth="3"/></>,
  pea:<><path d="M22 68q11-45 82-47-10 51-82 47Z" fill="#51754a"/><path d="M27 64q32-30 72-40" fill="none" stroke="#a9bf73" strokeWidth="2"/>{[[43,52],[61,44],[79,36]].map(([x,y])=><circle key={x} cx={x} cy={y} r="9" fill="#a9c87a" stroke="#739555" strokeWidth="2"/>)}</>,
  banana:<><path d="M21 36q38 44 79-19l7 3q-12 69-65 53-18-6-24-30Z" fill="#e6bc57"/><path d="M29 49q34 40 65-10" fill="none" stroke="#b48b38" strokeWidth="3"/><path d="m99 18 4-8 7 3-4 9Z" fill="#6c7351"/></>,
};
const subjects:Record<string,string[]> = {
  'foodhero-stovetop-quinoa':['grain'], 'foodhero-sauteed-zucchini':['zucchini'],
  'foodhero-potato-wedges':['potato'], 'foodhero-perfect-hard-cooked-eggs':['egg'],
  'foodhero-sauteed-peppers':['pepper'], 'foodhero-roasted-cauliflower-steaks':['cauliflower'],
  'foodhero-veggie-skillet-eggs':['pepper','egg'], 'foodhero-green-pea-soup':['pea'],
  'foodhero-breakfast-banana-split':['banana','grain'],
};
export function ingredientPrint(slug?:string) {
  const marks=slug ? subjects[slug] : undefined;
  return marks ? <>{marks.map((key,i)=><g key={key} transform={marks.length===1?'translate(6 0)':`translate(${i*40-4} ${i*10+8}) scale(.78)`}>{shapes[key]}</g>)}</> : null;
}
