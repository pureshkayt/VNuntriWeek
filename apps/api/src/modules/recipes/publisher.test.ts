import { describe, expect, it } from 'vitest';
import { extractPublisherLinks } from './publisher.js';

describe('каталог издателя',()=>{
  it('оставляет только рецепты источника, без ссылок на категории, картинок и дублей',()=>{
    const url='https://medlineplus.gov/recipes/savory-oatmeal/';
    expect(extractPublisherLinks(`<a href="${url}"><img src="pic"></a><a href="${url}">Savory Oatmeal</a>
      <a href="${url}">Savory Oatmeal</a><a href="https://medlineplus.gov/recipes/dinner/">Dinner</a>
      <a href="https://example.com/recipe/">Other</a>`)).toEqual([{url,title:'Savory Oatmeal'}]);
  });
  it('не выдаёт пустой результат при изменении разметки',()=>expect(()=>extractPublisherLinks('<h1>Unavailable</h1>')).toThrow());
});
