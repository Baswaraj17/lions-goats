/**
 * Where the ASP.NET API lives.
 * On your own computer it is http://localhost:5080. Online, it is the Render address below.
 */
const PRODUCTION_API = 'https://lions-goats-api.onrender.com/api';

const onThisComputer = ['localhost', '127.0.0.1'].includes(location.hostname);
export const API_URL = onThisComputer ? 'http://localhost:5080/api' : PRODUCTION_API;

/** SignalR hub for online matches (same server, different path). */
export const HUB_URL = API_URL.replace(/\/api$/, '') + '/hubs/game';