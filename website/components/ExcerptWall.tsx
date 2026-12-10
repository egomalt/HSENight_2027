import { excerpts } from '../data/excerpts';
import './poster-type.css';

const wall = Array.from({ length: 24 }, (_, pass) => {
  const start = pass % excerpts.length;
  return [...excerpts.slice(start), ...excerpts.slice(0, start)].map(item => item.line).join('　 ');
}).join('　 ');

export function ExcerptWall() {
  return <p className="liner-wall" aria-hidden="true" lang="en">{wall}</p>;
}
