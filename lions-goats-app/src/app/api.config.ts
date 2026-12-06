/**
 * Where the ASP.NET API lives.
 * On your own computer it is http://localhost:5080. After you deploy the API, put its public address in
 * PRODUCTION_API (it must end with /api), then build and publish the site.
 */
const PRODUCTION_API = 'https://YOUR-API-HOST/api';

const onThisComputer = ['localhost', '127.0.0.1'].includes(location.hostname);
export const API_URL = onThisComputer ? 'http://localhost:5080/api' : PRODUCTION_API;

/** SignalR hub for online matches (same server, different path). */
export const HUB_URL = API_URL.replace(/\/api$/, '') + '/hubs/game';
