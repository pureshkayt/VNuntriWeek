import type { ReactNode } from 'react';
import { ingredientPrint } from './ingredient-print';

const colors: Record<string,string> = { SOUP:'#efd6ba', MAIN:'#ead6bf', SALAD:'#dbe7c9', BREAKFAST:'#eee4be', DESSERT:'#eed2d0', SNACK:'#e2dfb6' };
/** Original flat-print vignettes; decorative category art, not photos of a specific recipe. */
export function DishArt({ category, label, slug, size='md' }: { category:string; label?:string; slug?:string; size?:'sm'|'md'|'cover' }) {
  const bowl = ['BREAKFAST','SOUP','SAUCE','DRINK'].includes(category);
  return <div aria-hidden="true" title={label} className={size==='cover'?'dish-cover':`grid shrink-0 place-items-center rounded-xl ${size==='sm'?'h-11 w-11':'h-16 w-16'}`} style={{ backgroundColor:colors[category] ?? '#e4e6cc' }}>
    <svg viewBox="0 0 140 94" width={size==='cover'?150:'100%'} height={size==='cover'?104:'95%'} fill="none">
      <ellipse cx="70" cy="79" rx="43" ry="5" fill="#344c351b"/>
      {ingredientPrint(slug) ?? (bowl ? <>
        <path d="M22 43q3 35 48 36t48-36" fill={category==='SOUP'?'#ad5d40':'#486b52'}/>
        <ellipse cx="70" cy="43" rx="48" ry="17" fill="#fff3d4"/><ellipse cx="70" cy="43" rx="42" ry="12" fill={category==='SOUP'?'#e98e51':'#d6b883'}/>
        <path d="M38 43q10-8 20-2m24 7q9-8 18-3" stroke="#f6dbab" strokeWidth="3" strokeLinecap="round"/>
        <path d="M63 40q-12-2-12-13 12 0 12 13Zm0 0q1-13 15-15-1 14-15 15Z" fill="#63804c"/>
        <path d="M49 22q-5-6 0-13m35 16q-5-6 0-13" stroke="#ad9171" strokeWidth="2" strokeLinecap="round"/>
      </> : category==='SNACK'||category==='DESSERT' ? <>
        <path d="M72 32c-24-21-46 6-35 32 7 16 24 20 34 15 13 6 30-7 32-27 4-18-11-31-31-20Z" fill="#d87955"/>
        <path d="M72 34q-3-15 5-23m-3 15q5-18 25-16-5 18-25 16Z" fill="#719058" stroke="#4f6b49" strokeWidth="2"/>
        <path d="M45 51q1-9 9-11" stroke="#f4b790" strokeWidth="4" strokeLinecap="round"/>
      </> : <>
        <ellipse cx="70" cy="54" rx="52" ry="23" fill="#b5ac88"/><ellipse cx="70" cy="51" rx="52" ry="23" fill="#fdf2d5"/>
        <ellipse cx="70" cy="51" rx="42" ry="16" stroke="#d3c59a" strokeWidth="2"/>
        <path d="M39 54q-11-25 21-33 10 26-21 33Z" fill="#6c8e54"/><path d="M48 54q1-27 30-26-1 26-30 26Z" fill="#a5b964"/>
        <path d="M61 54q-7-13 6-21 12-6 20 9 5 14-10 18-11 3-16-6Z" fill="#d87d54"/>
        <path d="M82 54q-5-16 12-20 13 1 11 13-1 11-13 12Z" fill="#e7ac63"/><path d="m43 48 10-17m15 17 7 5m13-3 8-7" stroke="#746541" strokeWidth="2" strokeLinecap="round"/>
      </>)}
    </svg>
  </div>;
}
export function DishArtRow({ category, children }: { category:string; children:ReactNode }) {
  return <div className="flex items-start gap-3"><DishArt category={category}/><div className="min-w-0 flex-1">{children}</div></div>;
}
