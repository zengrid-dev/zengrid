import { renderToString } from 'react-dom/server';
import { app } from './app.js';
console.log(
  'HTML_START<html><head></head><body><div id="orders">' + renderToString(app) + '</div></body></html>'
);
