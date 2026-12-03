import { app } from '../server/app.js';

export const config = {
  runtime: 'nodejs',
};

export default {
  fetch: (request: Request) => app.fetch(request),
};
